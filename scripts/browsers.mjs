// Walks through the built app with made-up figures, in Safari's engine by default. Run "npm run build" first.
//   node scripts/browsers.mjs            Safari's engine at iPhone and Mac sizes
//   ENGINE=chromium node scripts/browsers.mjs   the same in Chrome's engine
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import playwright from 'playwright-core'
import { createServer } from 'vite'

const engine = process.env.ENGINE ?? 'webkit', { devices } = playwright, URL = 'http://localhost:4180/', OUT = 'browser-pictures'
const phone = (name) => { const { defaultBrowserType: _, ...d } = devices[name]; return d }
const SIZES = [['iphone-small', phone('iPhone SE')], ['iphone', phone('iPhone 15')], ['mac', { viewport: { width: 1280, height: 850 } }], ['iphone-dark', { ...phone('iPhone 15'), colorScheme: 'dark' }]]
const phoneSize = phone('iPhone 15')
mkdirSync(OUT, { recursive: true })
const server = spawn('npx', ['vite', 'preview', '--port', '4180', '--strictPort'], { stdio: 'ignore', detached: true })
const stop = () => { try { process.kill(-server.pid) } catch {} }
const problems = []

async function walk(browser, name, options) {
  const page = await (await browser.newContext({ ...options, locale: 'en-GB', acceptDownloads: true })).newPage()
  page.setDefaultTimeout(8_000)
  const bad = (what) => problems.push(`${name}: ${what}`)
  page.on('pageerror', (e) => bad(`error on the page: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') bad(`console: ${m.text()}`) })
  /** Nothing may be wider than the screen, and boxes need 16px text, or an iPhone zooms in when one is tapped. */
  const look = async (where) => {
    const seen = await page.evaluate(() => {
      const wide = document.documentElement.scrollWidth - document.documentElement.clientWidth
      const over = [...document.querySelectorAll('main *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && !e.closest('svg,.unseen') }).map((e) => `${e.tagName}.${e.className}`).slice(0, 3)
      const small = matchMedia('(pointer: coarse)').matches ? [...document.querySelectorAll('input:not([type=range]):not([type=checkbox]):not(.unseen),select')].filter((e) => e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => `${e.tagName} ${e.type}`) : []
      return { wide, over, small: [...new Set(small)] }
    })
    if (seen.wide > 0) bad(`${where} is ${seen.wide}px too wide`)
    if (seen.over.length) bad(`${where} runs off the screen: ${seen.over.join(', ')}`)
    if (seen.small.length) bad(`${where} has boxes that make an iPhone zoom in: ${seen.small.join(', ')}`)
    await page.screenshot({ path: `${OUT}/${name}-${where}.png`, fullPage: true })
  }
  const button = (text, exact = true) => page.getByRole('button', { name: text, exact })
  const tool = (text) => page.getByRole('navigation').getByRole('button', { name: text }).click()
  try {
    await page.goto(URL)
    await look('start')
    // The encrypted copy on the device: set up, close, and open again.
    await page.locator('[name=password]').fill('a made-up passphrase')
    await page.locator('[name=password-again]').fill('a made-up passphrase')
    await button('Continue').click()
    await page.getByText('Sign in to Google').waitFor()
    await page.reload()
    await page.locator('[name=password]').fill('a made-up passphrase')
    await button('Unlock').click()
    await page.getByText('Sign in to Google').waitFor()
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
    await page.reload()
    await button('I forgot my passphrase').click()
    await button('Remove and start again').click()

    await button('Look around with made-up figures').click()
    await page.getByText('Show values').first().click()
    await look('overview')
    // Each line in a widget opens the thing it names, in sight.
    const follow = async (widget, line, expect, where) => {
      if (!(await page.getByRole('heading', { name: 'Overview', exact: true }).count())) await tool('Overview')
      await page.locator('main section.card').filter({ has: page.getByRole('heading', { name: widget, exact: true }) }).getByRole('button', { name: line }).first().click()
      const to = expect()
      await to.waitFor(); await page.waitForTimeout(300)
      if (await to.evaluate((e) => { const r = e.getBoundingClientRect(); return r.top < 0 || r.top > innerHeight - 90 })) bad(`${widget} opened out of sight`)
      if (where) await page.screenshot({ path: `${OUT}/${name}-from-${where}.png` })
    }
    const opened = (bank) => () => page.locator('.holdings tr').filter({ hasText: bank }).locator('button[aria-expanded=true]')
    await follow('Savings maturing', /140 days/, opened('Bank C'), 'maturing')
    await button('Income').click(); await button('Holdings').click()
    if (await page.locator('.holdings button.link[aria-expanded=true]').count()) bad('the maturing account opened again after moving away')
    await follow('Values to update', /No date/, opened('Bank C'))
    await follow('Growth on what you paid in', /Growth VCT/, opened('Fund house H'))
    await follow('Coming up', /Tax return due/, () => page.locator('.event').filter({ hasText: 'Tax return due' }), 'coming-up')
    if (await page.locator('.event').count() !== 1) bad('Coming up did not open on one day')
    await tool('Overview'); await page.locator('main section.card').filter({ has: page.getByRole('heading', { name: 'Coming up', exact: true }) }).getByRole('button', { name: /Show all/ }).click()
    // The last date is over a year away, where the calendar leaves out most official dates.
    const last = page.locator('main section.card').filter({ has: page.getByRole('heading', { name: 'Coming up', exact: true }) }).locator('button.tap').last()
    const lastTitle = await last.locator('strong').textContent()
    await last.click(); await page.locator('.event').filter({ hasText: lastTitle }).waitFor()
    await follow('Where it is', /^Pension/, () => button('Showing Pension. Show everything'), 'where-it-is')
    await follow('By owner', /^Sam/, () => page.locator('[aria-label="Whose wealth"] button[aria-pressed=true]').filter({ hasText: 'Sam' }))
    await follow('Passive income', /^VCT dividends/, () => page.getByRole('heading', { name: 'VCT dividends' }))
    await follow('Tax return', /^Sam/, () => page.locator('[aria-label="Whose return"] button[aria-pressed=true]').filter({ hasText: 'Sam' }))
    // The widgets that wait in the library.
    await tool('Overview'); await button('Edit widgets').click()
    for (const w of ['Largest holdings', 'Money coming free', 'Savings rates', 'Income if nothing is renewed', 'VCT', 'Gifts and the seven-year rule', 'Pensions still to come', 'Ways to pay less tax', 'Savings protection by bank']) await button(`Add ${w}`).click()
    await button('Done').click(); await look('overview-more')
    await follow('Largest holdings', /Workplace pension/, opened('Provider E'))
    await follow('Money coming free', /One-year fixed/, opened('Bank B'))
    await follow('Savings rates', /Easy access/, opened('Bank A'))
    await tool('Overview')
    await page.locator('main section.card').filter({ has: page.getByRole('heading', { name: 'Income if nothing is renewed', exact: true }) }).getByRole('button', { name: new RegExp(`^${new Intl.DateTimeFormat('en-GB', { month: 'short' }).format(Date.now() + 12 * 86_400_000)}:`) }).click()
    await follow('Income if nothing is renewed', /One-year fixed/, opened('Bank B'))
    await follow('VCT', 'Open the VCT', opened('Fund house H'))
    await follow('Pensions still to come', /Alex/, () => page.getByRole('heading', { name: 'Pensions that pay an income' }))
    await follow('Ways to pay less tax', /a year/, () => page.locator('.pick.on[aria-expanded=true]'), 'ways')
    await follow('Savings protection by bank', /Bank C/, () => page.locator('tr.here').filter({ hasText: 'Bank C' }), 'bank')
    await tool('Calendar'); await button('One-year fixed matures').first().click(); await opened('Bank B')().waitFor()
    await tool('Portfolio'); await look('holdings')
    await button('Income').click(); await look('income')
    await button('Risk').click(); await look('risk')
    await button('Plan a sale').click()
    await page.getByRole('heading', { name: 'What it does' }).waitFor()
    const slide = async (label, value) => { const s = page.getByLabel(label, { exact: true }); await s.fill(String(value)); await s.dispatchEvent('change') }
    await slide('Sell', 60); await slide('Spread over', 4); await slide('Share price by the last sale', -20)
    await page.getByText('Add other shares on their way').click()
    const soon = new Date(Date.now() + 12 * 86_400_000).toISOString().slice(0, 10)
    await page.getByLabel('Date', { exact: true }).fill(soon)
    await page.getByLabel('Shares you will keep').fill('20')
    await page.getByLabel('Shares you will keep').blur()
    await button('Add').first().click()
    await page.getByText(/shares are matched/).waitFor()
    await page.getByText('2 vesting dates from your sheet, 46 shares kept').click()
    await page.locator('.year button').nth(1).click()
    await page.getByRole('heading', { name: 'The share price so far' }).waitFor()
    await button('A typical fall').click()
    await button('1 year').click(); await button('The largest fall').click()
    await look('plan-a-sale')
    await button('Back to holdings').click()
    await page.getByRole('button', { name: 'Company shares' }).last().click()
    await button('Plan a sale').click()
    await page.getByText('300 shares (60%)').waitFor()

    await tool('Calendar'); await look('calendar')
    await button('Add a date').click(); await look('calendar-add')
    await tool('Planning')
    for (const [who, year] of [['Alex', '1966'], ['Sam', '1971']]) {
      await page.getByLabel(`${who}, month`, { exact: true }).selectOption('05')
      await page.getByLabel(`${who}, year`, { exact: true }).fill(year)
    }
    const group = (text) => page.locator('main button[aria-expanded]').filter({ hasText: text }).first().click()
    /** Where the options do not fit beside the results, the results come first and one press opens the options. */
    const change = async () => { const b = page.locator('.change[aria-expanded=false]'); if (await b.count()) await b.click() }
    const first = async (where) => {
      await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(400)
      if (await page.locator('#plan-result').evaluate((e) => e.getBoundingClientRect().top > innerHeight * .8)) bad(`${where} does not open on its result`)
      await page.screenshot({ path: `${OUT}/${name}-${where}-first.png` })
    }
    await button('Inheritance').waitFor(); await first('retirement'); await look('retirement')
    await change()
    // The result stays in sight while the options are changed.
    if (await page.locator('#plan-result').evaluate((e) => { const b = e.getBoundingClientRect(); return b.top > innerHeight || b.bottom < 0 }) && !(await page.locator('.glance>div').count())) bad('no result is in sight beside the plan options')
    await group('Pension and ISAs'); await button('Compare them').first().click(); await button('Compare them').click(); await look('retirement-pension')
    if (await page.locator('.trio').count() !== 6) bad('the pension comparisons do not show every choice')
    await page.getByRole('button', { name: /^Buy an income for life/ }).click()
    await page.getByLabel('Share of the pension used', { exact: true }).waitFor(); await look('retirement-annuity')
    // One plan, two results: a gift set beside Inheritance is in the options beside Retirement too.
    await button('Inheritance').click()
    if (await button('End of this plan').getAttribute('aria-pressed') !== 'true') bad('Inheritance does not open on the end of the plan')
    await first('inheritance')
    if (await page.locator('.change').count()) { await change() } else await group('All plan options')
    await slide('Give to family', 50000); await look('inheritance-options')
    await button('From April 2027').click(); await page.getByText('plan options do not change it').waitFor()
    await button('Retirement').click(); await change(); await page.getByText(/£50,000 when Alex is/).waitFor()
    await button('Inheritance').click()
    await group('Gifts already made'); await group('Gifts from spare income')
    await page.getByLabel('Other, or everything together').fill('45000')
    await page.getByLabel('Other, or everything together').blur()
    await page.getByText('more could be given this tax year').waitFor()
    const [file] = await Promise.all([page.waitForEvent('download'), button('Save the record').click()])
    if (!readFileSync(await file.path(), 'utf8').includes('Living costs,Total,45000.00')) bad('the saved record is missing its figures')
    await look('inheritance')
    const gift = page.locator('.fold .pick[aria-expanded=true]')
    await follow('Gifts and the seven-year rule', /days|years|months/, () => gift, 'gift')
    await page.getByRole('button', { name: /^See (what is missing|how this)/ }).click()
    await page.getByRole('heading', { name: 'Your home and family' }).waitFor(); await look('details')
    await button('Compare').click(); await look('compare')
    await tool('Tax'); await look('tax')
    await page.locator('.years button').filter({ hasText: '2024/25' }).click()
    await page.getByRole('heading', { name: '2024/25: filed compared with your records' }).waitFor(); await look('tax-earlier-year')
    await button('Pension payments').click(); await group('What £100 of pay'); await look('pension-payments')
    await button('Ways to save').click(); await page.getByRole('heading', { name: /^ISA allowance/ }).waitFor(); await look('ways-to-save')
    await button('Help').click(); await page.getByRole('dialog').waitFor(); await look('help')
    await page.keyboard.press('Escape')
    await button('Settings').first().click(); await look('settings')
    console.log(`${name}: walked through`)
  } catch (e) {
    await page.screenshot({ path: `${OUT}/${name}-stopped.png` }).catch(() => {})
    bad(`stopped: ${e.message.split('\n').slice(0, 4).join(' ')}`)
  }
}

/** Two devices with the same made-up Google account. What is typed on each must reach the other. */
async function twoDevices(browser) {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
  const { demoSheet } = await vite.ssrLoadModule('/src/core/demo.ts')
  await vite.close()
  // Tabs are named as the app looks for them; the share pool's tab name ends in CGT.
  const tabs = Object.entries(demoSheet()).filter(([k]) => !k.startsWith('Gifts') && /^[A-Z]/.test(k)).map(([k, rows]) => [({ 'Share pool': 'Company CGT', Vesting: 'Company vesting', Prices: 'Company prices' })[k] ?? k, rows])
  tabs.push(['Change Log', [['Date', 'Tab', 'Cell', 'Item', 'Old value', 'New value', 'Source', 'Reason', 'Changed by']]])
  const drive = { data: null, writes: 0 }
  const google = async (route) => {
    const q = route.request(), u = new globalThis.URL(q.url()), method = q.method(), headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' }
    const json = (body) => route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(body) })
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (u.hostname === 'accounts.google.com') return route.fulfill({ contentType: 'text/javascript', body: `window.google={accounts:{oauth2:{hasGrantedAllScopes:()=>true,initTokenClient:(o)=>({requestAccessToken:()=>setTimeout(()=>o.callback({access_token:'made-up',expires_in:3600}),0)})}}}` })
    if (u.hostname === 'sheets.googleapis.com') {
      if (u.pathname.endsWith(':batchUpdate')) {
        for (const { updateCells: c, insertDimension: d } of JSON.parse(q.postData()).requests) {
          const rows = tabs[c?.start.sheetId ?? d?.range.sheetId]?.[1]
          if (d) rows.splice(d.range.startIndex, 0, [])
          if (c) rows[c.start.rowIndex][c.start.columnIndex] = Object.values(c.rows[0].values[0].userEnteredValue ?? { empty: '' })[0]
        }
        return json({})
      }
      // The rows a change touches, read again before and after it is saved.
      if (u.searchParams.has('ranges') && !u.pathname.endsWith('values:batchGet')) return json({ sheets: tabs.map(([title, rows], sheetId) => ({ properties: { sheetId, title }, data: u.searchParams.getAll('ranges').filter((x) => x.startsWith(`'${title}'!`)).map((x) => {
        const row = Number(/!A(\d+)/.exec(x)[1]) - 1
        return { startRow: row, rowData: [{ values: (rows[row] ?? []).map((v) => (typeof v === 'number' ? { effectiveValue: { numberValue: v } } : typeof v === 'string' && v.startsWith('=') ? { userEnteredValue: { formulaValue: v }, effectiveValue: { numberValue: 0 } } : v ? { effectiveValue: { stringValue: v } } : {})) }] }
      }) })) })
      if (!u.pathname.endsWith('values:batchGet')) return json({ properties: { title: 'Made-up sheet' }, sheets: tabs.map(([title]) => ({ properties: { title } })) })
      return json({ valueRanges: u.searchParams.getAll('ranges').map((r) => ({ values: tabs.find(([t]) => r.startsWith(`'${t}'!`))[1] })) })
    }
    if (method === 'PATCH') { drive.data = JSON.parse(q.postData()); drive.writes++; return json({}) }
    if (method === 'POST') return json({ id: 'made-up' })
    if (u.pathname.endsWith('/about')) return json({ user: { displayName: 'Alex' } })
    if (u.pathname.endsWith('/files')) return json({ files: u.searchParams.get('q').includes("value='data'") ? [{ id: 'settings' }] : u.searchParams.get('q').includes("value='backups'") ? [{ id: 'folder' }] : [] })
    if (u.searchParams.get('alt') === 'media') return json(drive.data)
    return json({ capabilities: { canEdit: true } })
  }
  const KEY = 'MADE-UP-KEY', asked = []
  const prices = (route) => {
    const u = new globalThis.URL(route.request().url()), headers = { 'Access-Control-Allow-Origin': '*' }
    asked.push(u.search)
    const body = u.searchParams.get('apikey') !== KEY ? { 'Error Message': `the parameter apikey is invalid: ${u.searchParams.get('apikey')}` } : { 'Weekly Adjusted Time Series': Object.fromEntries(Array.from({ length: 300 }, (_, i) => {
      const close = String((180 + 40 * Math.sin(i / 9)).toFixed(4))
      return [new Date(Date.now() - (i * 7 + 2) * 86_400_000).toISOString().slice(0, 10), { '4. close': close, '5. adjusted close': close }]
    })) }
    return route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(body) })
  }
  drive.data = { schema: 9, layouts: {}, sheet: { id: 'sheet', name: 'Made-up sheet', at: 1 } }
  const device = async (options) => {
    const context = await browser.newContext({ ...options, locale: 'en-GB', serviceWorkers: 'block' })
    await context.route(/^https:\/\/([a-z]+\.)*(google|googleapis)\.com\//, google)
    await context.route('https://www.alphavantage.co/**', prices)
    const page = await context.newPage()
    page.setDefaultTimeout(8_000)
    page.on('pageerror', (e) => problems.push(`two devices: ${e.message}`))
    await page.goto(URL)
    await page.locator('[name=password]').fill('a made-up passphrase')
    await page.locator('[name=password-again]').fill('a made-up passphrase')
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByText('Up to date.').waitFor()
    return page
  }
  const press = (page, name) => page.getByRole('button', { name, exact: true }).first().click()
  const costs = (page) => page.getByLabel('Other, or everything together')
  const spare = async (page) => { await press(page, 'Inheritance'); await page.getByRole('button', { name: /^Gifts from spare income/ }).click() }
  const refresh = async (page) => { await press(page, 'Overview'); await press(page, 'Refresh'); await page.getByText('Up to date.').waitFor() }
  let pages = []
  try {
    const phone = await device(phoneSize), mac = await device({ viewport: { width: 1280, height: 850 } })
    pages = [phone, mac]
    await press(phone, 'Planning')
    for (const [who, year] of [['Alex', '1966'], ['Sam', '1971']]) {
      await phone.getByLabel(`${who}, month`, { exact: true }).selectOption('05')
      await phone.getByLabel(`${who}, year`, { exact: true }).fill(year)
    }
    await press(phone, 'Inheritance')
    await refresh(mac)
    // A second refresh soon after the first must still say that it worked.
    await mac.waitForTimeout(3_600); await press(mac, 'Refresh'); await mac.waitForTimeout(1_200)
    if (!(await mac.getByText('Up to date.').count())) problems.push('two devices: a second refresh lost its message')
    // Opened again and not signed in: what is typed waits, the app says so, and one press sends it.
    await phone.reload()
    await phone.locator('[name=password]').fill('a made-up passphrase')
    await press(phone, 'Unlock')
    await press(phone, 'Planning'); await spare(phone); await phone.getByRole('switch').first().click()
    await costs(phone).fill('45000'); await costs(phone).blur()
    await phone.getByText('have not reached your other devices').waitFor()
    await phone.waitForTimeout(600)
    await phone.screenshot({ path: `${OUT}/iphone-waiting.png` })
    // Meanwhile the other device changes something else in the same plans, which used to replace the gift figures.
    await press(mac, 'Planning'); await press(mac, 'Details')
    await mac.getByRole('switch').first().click()
    const before = drive.writes
    await mac.getByLabel('Mortgage and other debts').fill('1234'); await mac.getByLabel('Mortgage and other debts').blur()
    for (let i = 0; i < 50 && drive.writes === before; i++) await mac.waitForTimeout(100)
    await press(phone, 'Send now')
    await phone.getByText('Your changes are saved.').waitFor()
    if (await phone.getByText('have not reached your other devices').count()) problems.push('two devices: still says changes are waiting after sending them')
    await refresh(mac)
    await press(mac, 'Planning'); await spare(mac)
    const facts = drive.data.plans.facts
    if (facts.debts !== 1234 || !JSON.stringify(facts.spare ?? {}).includes('45000')) problems.push('two devices: the saved file lost a change')
    if (!(await costs(mac).inputValue()).replace(/\D/g, '').startsWith('45000')) problems.push('two devices: living costs did not reach the other device')
    await press(phone, 'Details')
    if (!(await phone.getByLabel('Mortgage and other debts').inputValue()).replace(/\D/g, '').startsWith('1234')) problems.push('two devices: the debt did not reach the first device')
    // A fixed account matures: extend it, then move another one to a new account.
    const choose = (name) => phone.locator('.edit').getByRole('button', { name, exact: true }).click()
    const field = (name) => phone.locator('.edit label').filter({ hasText: name }).locator('input,select')
    const fits = async (where) => {
      if (await phone.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)) problems.push(`${where}: too wide for the phone`)
      await phone.waitForTimeout(400)
      await phone.locator('.edit').screenshot({ path: `${OUT}/iphone-${where}.png` })
    }
    const says = async (name, value) => { let got; for (let i = 0; i < 20 && (got = await field(name).inputValue()) !== value; i++) await phone.waitForTimeout(50); if (got !== value) problems.push(`maturity: “${name}” shows ${got} instead of ${value}`) }
    await press(phone, 'Portfolio')
    await phone.locator('.holdings tr', { hasText: 'Bank B' }).getByRole('button').first().click()
    await press(phone, 'It matured or closed')
    if (await phone.getByRole('button', { name: 'Show values' }).count()) await phone.getByRole('button', { name: 'Show values' }).last().click()
    if (await phone.getByRole('button', { name: 'Turn on changes' }).count()) await press(phone, 'Turn on changes')
    await phone.locator('.edit').getByRole('button', { name: 'Extend', exact: true }).waitFor()
    await says('Total paid out', '£83,600')
    await field('Total paid out').fill('83650.25'); await field('Total paid out').blur()
    await says('Amount to extend', '£83,650.25')
    await field('New interest rate').fill('4.1')
    await field('New term').selectOption('12')
    const ends = new Date(Date.now() + 12 * 86_400_000), inYears = (n) => `${ends.getFullYear() + n}-${String(ends.getMonth() + 1).padStart(2, '0')}-${String(ends.getDate()).padStart(2, '0')}`
    await says('New maturity date', inYears(1))
    await field('New term').selectOption('24')
    await says('New maturity date', inYears(2))
    await says('New interest rate', '4.1')
    await says('Interest for the Tax Return tab', '£3,650.25')
    const pays = field('When interest is paid')
    if ((await pays.locator('option').allTextContents()).join() !== 'Not set,Monthly,Yearly,At maturity') problems.push('maturity: a two-year term should offer yearly interest')
    await pays.selectOption('Yearly')
    await fits('extend')
    await choose('Review'); await fits('extend-review')
    await choose('Save to sheet'); await phone.getByText('Saved to your sheet: Extend').waitFor()
    const account = (bank) => tabs.find(([t]) => t === 'Our Portfolio')[1].find((x) => x[0] === bank)
    const taxed = tabs.find(([t]) => t === 'Tax Return')[1].filter((x) => x[0] === 'Bank B' && x[1] === 'Sam')[0]
    if (!taxed.includes(3_650.25) || !taxed.some((x) => /^Annual interest statement Part of/.test(x))) problems.push('maturity: the interest did not reach the Tax Return tab')
    if (account('Bank B')[4] !== 83_650.25 || account('Bank B')[6] !== 0.041) problems.push('maturity: the extended account is wrong in the sheet')
    await phone.locator('.holdings tr', { hasText: 'Bank C' }).getByRole('button').first().click()
    await press(phone, 'It matured or closed'); await choose('Move')
    await field('Move it to').selectOption({ label: 'A new account' })
    await field('Bank or provider').fill('Bank Z'); await field('Account name').fill('1yr fixed')
    await field('Amount to move there').fill('60000'); await field('Amount to move there').blur()
    await field('Where the other').selectOption({ label: 'Bank A, Easy access (Alex)' })
    await field('New interest rate').fill('4.5'); await field('New term').selectOption('12')
    await says('Bank or provider', 'Bank Z'); await says('Amount to move there', '£60,000')
    if (!(await field('Where the other').inputValue()).startsWith('bank a|')) problems.push('maturity: the box for the rest of the money went blank')
    await fits('move')
    await choose('Review'); await fits('move-review')
    await choose('Save to sheet'); await phone.getByText('Saved to your sheet: Move').waitFor()
    if (account('Bank Z')?.[4] !== 60_000 || account('Bank C')[4] !== 0 || account('Bank A')[4] !== 26_820) problems.push('maturity: the moved money is wrong in the sheet')
    // Weekly prices: a wrong key is refused without being repeated, a good one reaches the other device through the settings.
    await press(phone, 'Portfolio'); await press(phone, 'Risk'); await press(phone, 'Plan a sale')
    await phone.getByText('Show a price for every week').click()
    const box = phone.getByLabel('Alpha Vantage key')
    await box.fill('WRONG'); await press(phone, 'Save the key and get prices')
    await phone.getByText('did not accept the key').waitFor()
    await box.fill(KEY); await press(phone, 'Save the key and get prices')
    await phone.getByText(/^Weekly prices up to/).click()
    await phone.getByLabel('Week to look at').fill('100')
    await phone.getByText(/changes between weekly prices/).waitFor()
    if (await phone.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)) problems.push('weekly prices: too wide for the phone')
    await phone.screenshot({ path: `${OUT}/iphone-weekly-prices.png`, fullPage: true })
    if (drive.data.priceKey?.key !== KEY) problems.push('weekly prices: the key did not reach the settings file')
    await refresh(phone); await refresh(mac)
    await press(mac, 'Portfolio'); await press(mac, 'Risk'); await press(mac, 'Plan a sale')
    await mac.getByText(/^Weekly prices up to/).click()
    if (asked.length !== 3) problems.push(`weekly prices: asked ${asked.length} times instead of 3`)
    await press(mac, 'Remove the key and prices')
    await mac.getByText('Show a price for every week').waitFor()
    for (let i = 0; i < 50 && drive.data.priceKey.key; i++) await mac.waitForTimeout(100)
    await refresh(phone)
    await press(phone, 'Portfolio'); await press(phone, 'Risk'); await press(phone, 'Plan a sale')
    await phone.getByText('Show a price for every week').waitFor()
    if (asked.length !== 3 || JSON.stringify(drive.data).includes(KEY)) problems.push('weekly prices: removing the key did not reach the other device')
    if (await phone.evaluate((k) => JSON.stringify(localStorage).includes(k), KEY)) problems.push('weekly prices: the key was kept somewhere it can be read')
    console.log('two devices: walked through')
  } catch (e) {
    await Promise.all(pages.map((p, i) => p.screenshot({ path: `${OUT}/two-devices-stopped-${i}.png` }).catch(() => {})))
    problems.push(`two devices: stopped: ${e.message.split('\n').slice(0, 4).join(' ')} ${e.stack.match(/browsers\.mjs:\d+/g)?.join(', ') ?? ''}`)
  }
}

try {
  for (let i = 0; i < 50; i++) { try { await fetch(URL); break } catch { await new Promise((r) => setTimeout(r, 200)) } }
  const browser = await playwright[engine].launch(process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : {})
  console.log(`${engine} ${browser.version()}`)
  await Promise.all([...SIZES.map(([name, options]) => walk(browser, name, options)), twoDevices(browser)])
  await browser.close()
} finally { stop() }
if (problems.length) { console.error([...new Set(problems)].join('\n')); process.exit(1) }
