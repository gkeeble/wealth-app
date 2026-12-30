// Walks through the built app with made-up figures, in Safari's engine by default. Run "npm run build" first.
//   node scripts/browsers.mjs            Safari's engine at iPhone and Mac sizes
//   ENGINE=chromium node scripts/browsers.mjs   the same in Chrome's engine
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import playwright from 'playwright-core'

const engine = process.env.ENGINE ?? 'webkit', { devices } = playwright, URL = 'http://localhost:4180/', OUT = 'browser-pictures'
const phone = (name) => { const { defaultBrowserType: _, ...d } = devices[name]; return d }
const SIZES = [['iphone-small', phone('iPhone SE')], ['iphone', phone('iPhone 15')], ['mac', { viewport: { width: 1280, height: 850 } }], ['iphone-dark', { ...phone('iPhone 15'), colorScheme: 'dark' }]]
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
    await tool('Portfolio'); await look('holdings')
    await button('Income').click(); await look('income')
    await button('Risk').click(); await look('risk')
    await button('Plan a sale').click()
    await page.getByRole('heading', { name: 'What it does' }).waitFor()
    const slide = async (label, value) => { const s = page.getByLabel(label, { exact: true }); await s.fill(String(value)); await s.dispatchEvent('change') }
    await slide('Sell', 60); await slide('Spread over', 4); await slide('Share price by the last sale', -20)
    await page.getByText('Add shares that will vest').click()
    const soon = new Date(Date.now() + 12 * 86_400_000).toISOString().slice(0, 10)
    await page.getByLabel('Date', { exact: true }).fill(soon)
    await page.getByLabel('Shares you will keep').fill('20')
    await page.getByLabel('Shares you will keep').blur()
    await button('Add').first().click()
    await page.getByText(/20 shares are matched/).waitFor()
    await page.locator('.year button').nth(1).click()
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
    await button('Inheritance').waitFor(); await look('retirement')
    await button('Inheritance').click()
    await page.getByLabel('Other, or everything together').fill('45000')
    await page.getByLabel('Other, or everything together').blur()
    await page.getByText('more could be given this tax year').waitFor()
    const [file] = await Promise.all([page.waitForEvent('download'), button('Save the record').click()])
    if (!readFileSync(await file.path(), 'utf8').includes('Living costs,Total,45000.00')) bad('the saved record is missing its figures')
    await look('inheritance')
    await button('Compare plans').click(); await look('compare')
    await tool('Tax'); await look('tax')
    await button('Save tax').click(); await look('save-tax')
    await button('Help').click(); await page.getByRole('dialog').waitFor(); await look('help')
    await page.keyboard.press('Escape')
    await button('Settings').first().click(); await look('settings')
    console.log(`${name}: walked through`)
  } catch (e) {
    await page.screenshot({ path: `${OUT}/${name}-stopped.png` }).catch(() => {})
    bad(`stopped: ${e.message.split('\n').slice(0, 4).join(' ')}`)
  }
}

try {
  for (let i = 0; i < 50; i++) { try { await fetch(URL); break } catch { await new Promise((r) => setTimeout(r, 200)) } }
  const browser = await playwright[engine].launch(process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : {})
  console.log(`${engine} ${browser.version()}`)
  await Promise.all(SIZES.map(([name, options]) => walk(browser, name, options)))
  await browser.close()
} finally { stop() }
if (problems.length) { console.error([...new Set(problems)].join('\n')); process.exit(1) }
