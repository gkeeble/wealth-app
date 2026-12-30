import { afterResults, afterWindow, nearResults, nextResults, swings } from '../src/core/prices'
import { readWeekly, weeklyDue } from '../src/core/weekly'
import { startingCare } from '../src/core/care'
import { gainOf, topUps, withYears } from '../src/core/topup'
import { exampleRate } from '../src/core/annuity'
import { beforeEach, describe, expect, it } from 'vitest'
import { RULEBOOK, rulesDue } from '../src/core/rules'
import { findHelp, HELP, placeOf, topicOf, WORDS, type HelpId } from '../src/core/help'
import { heightNow, nearestWidth, nextWidth, meterEnd } from '../src/core/size'
import { type AppData, emptyAppData, fromShared, merge, migrate, NewerData, SCHEMA, toShare } from '../src/core/appdata'
import { demoSheet } from '../src/core/demo'
import { addMonths, HIDDEN, fromSheetDay, money, moneyBox, moneyChange, moneyShort, readMoney, showDay, typedMoney } from '../src/core/format'
import { assertAllowed } from '../src/core/google'
import { parseSheet, SheetProblem } from '../src/core/sheet'
import { newKey, openVault, saveVault, WrongPassphrase } from '../src/core/vault'
import { doneKey, entries, isTicked, monthDays, sentKey, toIcs } from '../src/core/calendar'
import { maturingByMonth, dividendsByMonth, ifNotRenewed, passiveIncome, yearlyTotal } from '../src/core/income'
import { aboutOf, addsUp, boxesOf, FORMS, isDone, parseBoxes, progress, sectionsOf, snapshot, whole } from '../src/core/boxes'
import { compare, currentReturn, deadline, interestToEnter, isOpen, lineGap, papersOf, parseTaxReturn } from '../src/core/taxreturn'
import { homeOf, paidInOf, runPlan, startingFacts, startingPlans } from '../src/core/plan'
import { inHundred, PAST, pathOf, PATHS, summarise, swingOf } from '../src/core/market'
import { actualGrowth, inForce, mergeLearning, monthlyDay, savedSheet, sawView, startedWith, startLearning, suggestions, type Learning } from '../src/core/learn'
import { giftKey, netIncome, regularGifts, spareKey, spareOf, spareRecord, spareYears } from '../src/core/spare'
import { basisOf, bestMix, fullYear, companyPays, compareChoices, fullMatch, salaryFrom, taxYearOf, allowanceFor, allowanceYear, chargeOn, lastPound, latest, mostWithoutCharge, parsePay, worthOf } from '../src/core/pay'
import { interestOver, termIn, a1, accountForm, canClose, billForm, clean, maturityForm, confirmForm, differences, dividendForm, FormProblem, formulaCells, FORMULAS, giftForm, holdingForm, homeForm, interestForm, landed, logRows, onlyEdits, paperForm, partsOf, payOptions, pensionForm, requests, undo, type Change, type Look } from '../src/core/edit'
import { openDay, partFor, planSales, poolOf, shareOf, startingSale, type SalePlan } from '../src/core/sell'
import { movable, waysToSave } from '../src/core/ways'
import { bandsFor, bandsNow, estateTax, homeBandPassed, personalTax } from '../src/core/tax'
import { bankOf, measures, mixOf, reachOf, startingChoices, stress } from '../src/core/risk'
import { arrange, byMaturity, chartGroups, dividendTotals, groupBy, growthSteps, joined, kindOf, maturing, outOfDate, rememberGood, totalOf, trend, trendOf, valueHoldings, withCost, yearlyInterest } from '../src/core/wealth'

const DAY = 20_800
const SERIAL = DAY + 25_569
const sheet = () => parseSheet(demoSheet(DAY))

describe('reading the sheet', () => {
  it('reads holdings and leaves out the totals row', () => {
    expect(sheet().holdings).toHaveLength(9)
    expect(sheet().keyDates.map((k) => k.day - DAY)).toEqual([34, 98])
    expect(sheet().sheetTotal).toBeNull()
  })
  it('follows headings when a column moves', () => {
    const raw = demoSheet(DAY)
    raw['Our Portfolio'] = raw['Our Portfolio'].map((r) => ['x', ...r])
    expect(totalOf(valueHoldings(parseSheet(raw), {}))).toBe(totalOf(valueHoldings(sheet(), {})))
  })
  it('stops when a needed tab or heading is gone', () => {
    const raw = demoSheet(DAY)
    raw['Our Portfolio'][0][4] = 'Value'
    expect(() => parseSheet(raw)).toThrow(SheetProblem)
    expect(() => parseSheet({ History: [] })).toThrow(/no Our Portfolio tab/)
  })
  it('converts sheet dates', () => expect(showDay(fromSheetDay(46_379))).toBe('23 Dec 2026'))
})

describe('figures', () => {
  it('uses the last snapshot when the sheet shows an error', () => {
    const shares = valueHoldings(sheet(), {}).find((h) => h.account === 'Company shares')!
    expect(shares).toMatchObject({ value: 69_650, standInFrom: DAY - 5 })
  })
  it('prefers a newer remembered figure', () => {
    const s = sheet()
    const key = s.holdings.find((h) => h.amount == null)!.key
    expect(valueHoldings(s, { [key]: { value: 71_000, day: DAY - 1 } }).find((h) => h.key === key)!.value).toBe(71_000)
    expect(rememberGood(s, { [key]: { value: 71_000, day: DAY - 1 } }, DAY)[key].value).toBe(71_000)
  })
  it('flags a holding with no figure anywhere', () => {
    const s = sheet()
    s.history = []
    expect(valueHoldings(s, {}).filter((h) => h.missing)).toHaveLength(1)
  })
  it('adds up the same however it is split', () => {
    const items = valueHoldings(sheet(), {})
    expect(totalOf(items)).toBe(913_650)
    for (const by of ['holder', 'type', 'assetClass'] as const) expect(groupBy(items, (h) => h[by]).reduce((a, g) => a + g.value, 0)).toBe(913_650)
  })
  it('works out interest, gains, maturities and old values', () => {
    const items = valueHoldings(sheet(), {})
    expect(yearlyInterest(items)).toBeCloseTo(720 + 3_600 + 2_820)
    expect(withCost(items).map((h) => h.gain)).toEqual([30_000, 8_000, -2_000])
    expect(maturing(items).map((h) => h.matures! - DAY)).toEqual([12, 140])
    expect(outOfDate(items, DAY, 30).map((h) => h.institute)).toEqual(['Bank C', 'Bank B'])
  })
  it('draws one point per snapshot plus today, for everyone or one owner', () => {
    const s = sheet()
    expect(trend(s, 1, DAY)).toHaveLength(6)
    const one = trend(s, 1, DAY, 'Sam').at(-2)!
    expect(one.value).toBe(Math.round(80_000 * 0.995) + Math.round(60_000 * 0.995) + Math.round(90_000 * 0.995))
  })
})

describe('hidden amounts', () => {
  it('always look the same', () => {
    for (const v of [0, 5, 3_000_000, -20]) expect([money(v, false), moneyChange(v, false), moneyShort(v, false)]).toEqual([HIDDEN, HIDDEN, HIDDEN])
  })
})

describe('requests to Google', () => {
  const D = 'https://www.googleapis.com'
  it.each([
    ['PUT', 'https://sheets.googleapis.com/v4/spreadsheets/abc/values/A1'],
    ['POST', 'https://sheets.googleapis.com/v4/spreadsheets/abc:batchUpdate'],
    ['PATCH', `${D}/upload/drive/v3/files/abc`],
    ['PATCH', `${D}/drive/v3/files/abc`],
    ['DELETE', `${D}/drive/v3/files/mine`],
    ['POST', `${D}/drive/v3/files/abc/permissions`],
    ['POST', 'https://example.com/drive/v3/files'],
  ])('blocks %s %s', (method, url) => expect(() => assertAllowed(url, method, { ownFileId: 'mine' })).toThrow())
  it('lets only single-cell edits reach only the chosen sheet', () => {
    const url = 'https://sheets.googleapis.com/v4/spreadsheets/abc:batchUpdate'
    const start = { sheetId: 1, rowIndex: 2, columnIndex: 3 }
    const good = { updateCells: { start, rows: [{ values: [{ userEnteredValue: { numberValue: 1 } }] }], fields: 'userEnteredValue' } }
    const send = (requests: unknown[], sheetId = 'abc', to = url) => () => assertAllowed(to, 'POST', { sheetId }, JSON.stringify({ requests }))
    expect(send([good])).not.toThrow()
    expect(send([good], 'other')).toThrow()
    expect(send([good], 'abc', url.replace('abc', 'other'))).toThrow()
    for (const bad of [{ deleteSheet: { sheetId: 1 } }, { deleteDimension: { range: {} } }, { updateCells: { range: { sheetId: 1 }, fields: '*' } }, { updateCells: { ...good.updateCells, fields: '*' } }, { insertDimension: { range: { dimension: 'ROWS', startIndex: 1, endIndex: 9 } } }, { ...good, deleteSheet: {} }]) expect(send([good, bad])).toThrow()
    expect(send([])).toThrow()
  })
  it('allows reading, copying and its own file', () => {
    assertAllowed('https://sheets.googleapis.com/v4/spreadsheets/abc', 'GET')
    assertAllowed(`${D}/drive/v3/files/abc/copy?fields=id`, 'POST')
    assertAllowed(`${D}/upload/drive/v3/files/mine?uploadType=media`, 'PATCH', { ownFileId: 'mine' })
  })
})

describe('settings', () => {
  const layout = (at: number) => ({ order: [String(at)], hidden: [], at })
  it('keeps the newest version of each part', () => {
    const m = merge({ schema: 2, layouts: { phone: layout(1), computer: layout(9) } }, { schema: 2, layouts: { phone: layout(5), computer: layout(2) }, sheet: { id: 'a', name: 'b', at: 1 } })
    expect([m.layouts.phone!.at, m.layouts.computer!.at, m.sheet!.id]).toEqual([5, 9, 'a'])
  })
  it('keeps the changes from both devices when it knows what they last had in common', () => {
    const plans = (facts: object, at: number, spend = 60_000) => { const p = startingPlans(); return { ...p, facts: { ...p.facts, ...facts }, list: [{ ...p.list[0], spend }], at } }
    const of = (p: object, day: object = {}) => ({ ...emptyAppData(), plans: p, ...day }) as any
    const dates = (at: number, ...ids: string[]) => ({ dates: { at, items: ids.map((id) => ({ id, title: id, day: 1, kind: 'Other' })) } })
    const spare = { '2026/27|Alex': { costs: { all: 45_000 } } }
    const common = of(plans({ debts: 5, pay: { Alex: 1 } }, 1), dates(1, 'a', 'b'))
    // The phone has the gift figures. The computer later changed the plan, and removed a figure and a date.
    const phone = of(plans({ debts: 5, pay: { Alex: 1 }, spare }, 2), dates(2, 'a', 'b', 'c')), computer = of(plans({ debts: 5, pay: {} }, 3, 80_000), dates(3, 'a'))
    for (const m of [merge(phone, computer, common), merge(computer, phone, common)]) {
      expect(m.plans).toMatchObject({ at: 3, facts: { spare, debts: 5, pay: {} }, list: [{ spend: 80_000 }] })
      expect(m.dates!.items.map((i) => i.id).sort()).toEqual(['a', 'c'])
      expect(merge(m, computer, common)).toEqual(m)
    }
    // Both changed the same figure: the newer one is kept.
    expect(merge(of(plans({ debts: 7 }, 2)), of(plans({ debts: 9 }, 3)), common).plans!.facts.debts).toBe(9)
    // From a device that has no common copy yet, gift figures are still kept and other parts are the newest.
    const first = merge(phone, computer)
    expect(first.plans).toMatchObject({ facts: { spare, pay: {} }, list: [{ spend: 80_000 }] })
    expect(first.dates!.items).toHaveLength(1)
  })
  it('refuses data from a newer version', () => expect(() => migrate({ schema: 99, layouts: {} })).toThrow(NewerData))
})

describe('the offline copy', () => {
  const box = new Map<string, string>()
  beforeEach(() => {
    box.clear()
    globalThis.localStorage = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) } as Storage
  })
  it('opens only with the right passphrase and stores nothing readable', async () => {
    await saveVault(await newKey('correct horse battery'), { secret: 'Company shares' })
    expect([...box.values()].join()).not.toContain('shares')
    expect((await openVault<any>('correct horse battery')).content.secret).toBe('Company shares')
    await expect(openVault('wrong')).rejects.toThrow(WrongPassphrase)
  })
})

describe('upgrading settings', () => {
  it('moves version 1 settings forward and keeps new parts when merging', () => {
    const old = migrate({ schema: 1, layouts: {}, sheet: { id: 'a', name: 'b', at: 1 } })
    expect(old.schema).toBe(SCHEMA)
    const risk = { ...startingChoices(), at: 5 }
    expect(merge(old, { schema: 2, layouts: {}, risk, dates: { items: [], at: 3 } })).toMatchObject({ sheet: { id: 'a' }, risk: { at: 5 }, dates: { at: 3 } })
    const plans = { ...startingPlans(), at: 4 }
    expect(merge(old, { schema: SCHEMA, layouts: {}, plans }).plans).toEqual(plans)
    // Ticks from two devices are joined one by one, and the later word on each section wins.
    const tick = (at: number, on = true) => ({ at, on, was: {} }), of = (entered: object) => ({ schema: SCHEMA, layouts: {}, entered }) as any
    expect(merge(of({ a: tick(1), b: tick(5) }), of({ b: tick(6, false), c: tick(2) })).entered).toEqual({ a: tick(1), b: tick(6, false), c: tick(2) })
  })
})

describe('growth and dividends', () => {
  it('keeps new money out of growth', () => {
    const s = sheet()
    s.history = [{ key: 'a|b|c|sam', day: 1, value: 100, flow: 0 }, { key: 'a|b|c|sam', day: 9, value: 160, flow: 50 }, { key: 'a|b|c|alex', day: 9, value: 70, flow: 0 }]
    expect(growthSteps(s, 'Sam')).toEqual([{ from: 1, day: 9, flow: 50, growth: 10 }])
  })
  it('adds up the last 12 months only', () => expect(dividendTotals(sheet().dividends, DAY)).toMatchObject({ lastYear: 1_720, byTaxYear: [{ name: '2026/27', value: 1_720 }, { name: '2025/26', value: 1_500 }] }))
})

describe('risk', () => {
  const items = () => valueHoldings(sheet(), {})
  const cash = (institute: string, account: string, value = 1) => ({ ...items()[0], key: institute + account, institute, account, value })
  it('finds the bank behind a savings platform', () => {
    const c = startingChoices()
    expect(['Oak Savings Bank - 1yr fixed', 'Elm 32d Notice', 'Ash Brothers Savings'].map((a) => bankOf(cash('Raisin', a), c))).toEqual(['Oak Savings Bank', 'Elm', 'Ash Brothers'])
    expect(bankOf(cash('Building Society', 'Saver'), c)).toBe('Building Society')
  })
  it('adds accounts at the same bank, per person, and leaves out NS&I', () => {
    const m = measures([cash('Oak', 'One', 70), cash('Raisin', 'Oak - 1yr fixed', 60), { ...cash('Oak', 'Two', 5), holder: 'Sam' }, cash('NS&I', 'Bonds', 900)], startingChoices(), sheet(), DAY)
    expect(m.banks.map((b) => [b.holder, b.value])).toEqual([['Alex', 130], ['Sam', 5]])
  })
  it('sorts money by when it can be reached and never guesses a pension', () => {
    const s = sheet()
    const by = Object.fromEntries(items().map((h) => [h.institute, reachOf(h, startingChoices(), s, DAY)]))
    expect(by).toMatchObject({ 'Bank A': 'days', 'Bank B': 'year', 'Provider E': 'unknown', 'Fund house H': 'later', 'Broker F': 'days' })
    expect(reachOf(cash('Bank', 'Fixed ISA'), startingChoices(), s, DAY)).toBe('unknown')
  })
  it('tests falls only on holdings it knows', () => {
    const s = sheet()
    const c = startingChoices()
    const fund = items().find((h) => h.assetClass === 'Funds')!
    expect(stress([fund], c, s, { market: 0.2, bond: 0, company: 0, dollar: 0 })).toMatchObject({ loss: 0, untestedValue: 150_000 })
    // A fund whose dollar share is not known still falls with share markets.
    c.mix[fund.key] = { shares: 0.5, bonds: 0 }
    const part = stress([fund], c, s, { market: 0.2, bond: 0.1, company: 0, dollar: 0.1 })
    expect(part.loss).toBeCloseTo(150_000 * 0.5 * 0.2)
    expect(part.untested).toEqual([])
    expect(part.noDollars).toEqual([fund])
    c.mix[fund.key] = { shares: 0.5, dollars: 0.4 }
    expect(stress([fund], c, s, { market: 0.2, bond: 0, company: 0, dollar: 0.1 }).loss).toBeCloseTo(150_000 * (1 - 0.9 * 0.96))
    const bonds = { market: 0, bond: 0.1, company: 0, dollar: 0 }
    expect(stress([fund], c, s, bonds).loss).toBeCloseTo(150_000 * 0.5 * 0.1)
    c.mix[fund.key].bonds = 0.2
    expect(stress([fund], c, s, bonds).loss).toBeCloseTo(150_000 * 0.2 * 0.1)
    const shares = items().find((h) => h.type === 'Shares')!
    // An error in the share pool's cost must not drop the shares when the sheet says what they are in.
    const broken = { ...s, shareCost: null }, told = { ...broken, inside: [{ account: shares.account, holder: shares.holder, shares: 1, bonds: 0, dollars: 1, source: '' }] }
    const drop = { market: 0, bond: 0, company: 0.3, dollar: 0.1 }
    expect(stress([shares], c, broken, drop).noDollars).toEqual([shares])
    expect(stress([shares], c, told, drop).loss).toBeCloseTo(69_650 * (1 - 0.7 * 0.9))
    expect(stress([shares], c, s, { market: 0.5, bond: 0.5, company: 0.3, dollar: 0.1 }).loss).toBeCloseTo(69_650 * (1 - 0.7 * 0.9))
  })
})

describe('calendar', () => {
  const from = Date.UTC(2026, 11, 28) / 86_400_000
  it('lists tax dates with the right tax years, once each', () => {
    const s = { ...sheet(), keyDates: [{ event: 'Tax return due', day: Date.UTC(2027, 0, 31) / 86_400_000 }], vct: null }
    const tax = entries(s, [], [], from, from + 365).filter((e) => e.kind === 'Tax' && !e.id.startsWith('gaps'))
    expect(tax.map((e) => `${showDay(e.day)}: ${e.title}`)).toEqual([
      '30 Dec 2026: Send your 2025/26 return by today to pay through your tax code, if you can',
      '31 Jan 2027: Tax return due',
      '5 Apr 2027: Last day to use 2026/27 allowances',
      '31 Jul 2027: Second payment on account, if you make them',
      '5 Oct 2027: Tell HMRC if you need to send a 2026/27 return for the first time',
    ])
  })
  it('leaves only the payment for someone whose return is sent', () => {
    const jan = Date.UTC(2027, 0, 31) / 86_400_000, s = { ...sheet(), keyDates: [{ event: 'Tax return due', day: jan }], vct: null }
    const tax = (done: object, over = {}) => entries({ ...s, ...over }, [], [], from, from + 40, [], done as any).filter((e) => e.kind === 'Tax').map((e) => [e.title.slice(0, 26), e.holder, e.pays, e.value])
    const sent = { [sentKey('2025/26', 'Alex')]: { at: 1, on: true } }
    expect(tax({})).toEqual([['Send your 2025/26 return b', undefined, undefined, undefined], ['Tax return due', undefined, undefined, undefined]])
    expect(tax(sent)).toEqual([['Send your 2025/26 return b', 'Sam', undefined, undefined], ['Pay the tax for 2025/26', 'Alex', 'Alex', undefined], ['Tax return due', 'Sam', undefined, undefined]])
    expect(tax({ [sentKey('2025/26', 'Alex')]: { at: 1, on: false } })).toEqual(tax({}))
    // The sheet's own payment row, with its amount, takes the place of the app's.
    const keyDates = [{ event: "Sam's tax return", day: jan }, { event: "Pay Alex's 2025/26 tax", day: jan, amount: 120 }]
    expect(tax(sent, { keyDates }).slice(1)).toEqual([["Pay Alex's 2025/26 tax", undefined, 'Alex', 120], ["Sam's tax return", undefined, undefined, undefined]])
    expect(tax({}, { keyDates: keyDates.slice(1) }).some((e) => String(e[0]).startsWith('Send your 2025/26 tax return'.slice(0, 26)))).toBe(true)
  })
  it('keeps a passed date for a while, and asks again when an account is renewed', () => {
    const own = [{ id: 'x', title: 'Call the bank', day: from - 5, kind: 'Other' as const }], get = (back: number) => entries({ ...sheet(), keyDates: [], vct: null }, [], own, from, from + 9, [], {}, back)
    expect([get(0).some((e) => e.id === 'x'), get(31).some((e) => e.id === 'x')]).toEqual([false, true])
    const done = { [doneKey({ id: 'mat-a', day: from })]: { at: 1, on: true } }
    expect([isTicked(done, doneKey({ id: 'mat-a', day: from })), isTicked(done, doneKey({ id: 'mat-a', day: from + 365 }))]).toEqual([true, false])
  })
  it('writes a calendar file without amounts', () => {
    const s = sheet()
    const ics = toIcs(entries(s, valueHoldings(s, {}), [{ id: 'x', title: 'Call; bank, '.repeat(9), day: DAY + 3, kind: 'Other' }], DAY, DAY + 900), new Date(0))
    expect(ics).toContain('SUMMARY:One-year fixed matures (Sam)')
    expect(ics).not.toMatch(/80.?000|£/)
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true)
    expect(ics.replace(/\r\n /g, '')).toContain('Call\\; bank\\, ')
  })
})

describe('pensions that pay an income', () => {
  it('are read from the sheet and kept out of the total', () => {
    const raw = demoSheet()
    const s = parseSheet(raw)
    expect(s.pensions).toHaveLength(2)
    expect(s.pensions[0]).toEqual({ name: 'Old employer', holder: 'Alex', yearly: 4_000, from: '65', note: 'Before tax' })
    expect(s.holdings.some((h) => h.account === 'Old employer')).toBe(false)
    expect(parseSheet({ ...raw, Assumptions: [] }).pensions).toEqual([])
  })
  it('the home is read from the sheet, kept out of the total, and gives way to a value typed in the app', () => {
    const raw = demoSheet()
    expect(parseSheet(raw).home).toBeNull()
    const s = parseSheet({ ...raw, Assumptions: [...raw.Assumptions, [], ['Property'], ['Property', 'Holder', 'Value'], ['Home', '', 400_000], [], ['Home', '', 1]] })
    expect(s.home).toBe(400_000)
    expect(s.pensions).toHaveLength(2)
    expect(s.holdings).toEqual(parseSheet(raw).holdings)
    expect(homeOf(s, startingFacts())).toBe(400_000)
    expect(homeOf(s, { ...startingFacts(), home: 500_000 })).toBe(500_000)
  })
})

describe('charts', () => {
  const s = parseSheet(demoSheet(DAY))
  const items = valueHoldings(s, {})
  it('joins the smallest groups and loses nothing', () => {
    const few = chartGroups(items, (h) => h.institute, 3)
    expect(few.map((g) => g.name)).toHaveLength(3)
    expect(few[2].name).toBe('Other')
    expect(few.reduce((a, g) => a + g.value, 0)).toBeCloseTo(totalOf(items))
    expect(few.flatMap((g) => g.names).length).toBe(chartGroups(items, (h) => h.institute, 99).length)
  })
  it('draws a line for only the chosen holdings', () => {
    const cash = items.filter((h) => h.assetClass === 'Cash savings')
    const line = trendOf(s, cash, DAY)
    expect(line.at(-1)).toEqual({ day: DAY, value: totalOf(cash) })
    expect(line[0].value).toBeLessThan(totalOf(cash))
  })
  it('starts weeks on Monday', () => {
    const feb = Date.UTC(2027, 1, 1) / 86_400_000 // a Monday
    expect(monthDays(feb)).toHaveLength(28)
    expect(monthDays(Date.UTC(2028, 1, 1) / 86_400_000)).toEqual([null, ...Array.from({ length: 29 }, (_, i) => Date.UTC(2028, 1, 1 + i) / 86_400_000)])
  })
})

describe('passive income', () => {
  const s = sheet(), items = valueHoldings(s, {})
  it('adds interest at today’s rate to dividends of the last year', () => {
    const all = passiveIncome(s, items, DAY)
    expect(yearlyTotal(all)).toBeCloseTo(yearlyInterest(items) + dividendTotals(s.dividends, DAY).lastYear)
    expect(all.find((x) => x.name === 'Growth VCT')).toMatchObject({ kind: 'VCT dividends', holder: 'Alex', taxFree: true, yearly: 1_600 })
    expect(yearlyTotal(passiveIncome(s, items, DAY, 'Alex')) + yearlyTotal(passiveIncome(s, items, DAY, 'Sam'))).toBeCloseTo(yearlyTotal(all))
    expect(all.some((x) => /pension/i.test(x.name))).toBe(false)
  })
  it('steps down as fixed accounts end, and adds up what was paid', () => {
    const all = passiveIncome(s, items, DAY), ahead = ifNotRenewed(all, DAY)
    expect(ahead[11].value).toBeCloseTo(yearlyTotal(all) - 80_000 * 0.045 - 60_000 * 0.047)
    expect(ahead.flatMap((m) => m.parts)).toHaveLength(2)
    expect(dividendsByMonth(s, all, DAY).reduce((a, m) => a + m.value, 0)).toBe(1_720)
  })
})

describe('tax return', () => {
  const t = sheet().taxReturns!
  it('reads each block of the tab', () => {
    expect(t.people.map((p) => [p.name, p.lines.length])).toEqual([['Alex', 9], ['Sam', 3]])
    expect(t.people[0].lines.map((l) => l.page)).toEqual(['Employment pages', 'Employment pages', 'Main return', 'Main return', 'Foreign pages', 'Foreign pages', 'Checks and estimates', 'Capital gains pages', 'Capital gains pages'])
    expect(t.interest.rows).toHaveLength(3)
    expect(t.papers).toMatchObject({ year: '2025/26' })
    // Each person's papers are their own, a shared row shows for both, and what is not needed is not counted.
    const of = (n: string) => { const p = papersOf(t, n, '2025/26'); return [p.list.length, p.needed.length, p.have] }
    expect([of('Alex'), of('Sam')]).toEqual([[4, 4, 2], [3, 2, 0]])
    expect(papersOf(t, 'Sam', '2024/25').list).toEqual([])
    expect(t.past).toMatchObject({ name: 'Alex', years: ['2023/24', '2024/25'] })
    expect(t.extra.total).toEqual([0, 351])
    expect(isOpen(t.extra.rows[1].note)).toBe(true)
    expect(parseTaxReturn(undefined)).toBeNull()
  })
  it('sets the return out by box', () => {
    const all = sheet().boxes!, alex = boxesOf(all, 'Alex', '2025/26'), box = (f: string, n: string) => alex.find((b) => b.form === f && b.box === n)!
    // Income goes down and tax paid goes up, to whole pounds.
    expect([box('SA100', '2'), box('SA102', '1'), box('SA102', '2')].map((b) => [b.enter, b.state])).toEqual([[730, 'ready'], [96_500, 'ready'], [26_101, 'ready']])
    expect([whole(45.1 + 0.9, 'down'), whole(0.1 + 0.2 + 0.7, 'up'), whole(7, 'up'), whole(0, 'up')]).toEqual([46, 1, 7, 0])
    // Rows for the same box are parts of it, and one missing part leaves the box unfinished.
    expect(box('SA108', '23')).toMatchObject({ enter: 13, state: 'ready' })
    expect(box('SA108', '26')).toMatchObject({ exact: 310.4, enter: 310, state: 'part' })
    expect(box('SA100', 'Q1')).toMatchObject({ enter: null, words: 'Yes', state: 'ready' })
    expect(box('SA101', '10').state).toBe('check')
    expect(progress(alex)).toEqual({ ready: 7, of: 10 })
    // A section can say what it relates to. Those rows are never boxes to fill in.
    const [ireland] = aboutOf(all, 'Alex', '2025/26')
    expect(ireland).toMatchObject({ form: 'SA106', reference: 'Platform D Irish ETFs', relates: 'Payments from two funds based in Ireland' })
    expect(ireland.items.map((i) => i.amount)).toEqual([210.25, 199.75])
    expect(alex.filter((b) => b.form === 'SA106').map((b) => b.box)).toEqual(['B'])
    expect([addsUp(ireland, alex), addsUp({ ...ireland, items: ireland.items.slice(1) }, alex), addsUp({ ...ireland, items: [] }, alex)]).toEqual([true, false, null])
    expect(aboutOf(all, 'Sam', '2025/26')).toEqual([])
    expect(boxesOf(all, 'Alex', '2024/25')).toEqual([])
    expect(new Set(all.list.map((b) => b.form in FORMS))).toEqual(new Set([true]))
    // A status the app does not know, or a ready box with no figure, is never shown as ready.
    const odd = (status: string, amount: unknown) => parseBoxes([['For 2025/26'], ['Who', 'Form', 'Box', 'Amount', 'Status'], ['Sam', 'SA100', '2', amount as number, status]])!.list[0].state
    expect([odd('Fine', 5), odd('Ready', ''), odd('Ready', 0)]).toEqual(['check', 'part', 'ready'])
    expect(parseBoxes(undefined)).toBeNull()
  })
  it('tracks what has been entered with HMRC, and what changed after', () => {
    const list = boxesOf(sheet().boxes!, 'Alex', '2025/26'), first = sectionsOf(list, '2025/26')
    expect(first.map(isDone)).toEqual(first.map(() => false))
    const cg = first.find((s) => s.form === 'SA108')!, all = Object.fromEntries(first.map((s) => [s.key, { at: 1, on: true, was: snapshot(s.boxes) }]))
    expect(sectionsOf(list, '2025/26', all).every(isDone)).toBe(true)
    expect(sectionsOf(list, '2025/26', all).find((s) => s.key === cg.key)!.early.map((b) => b.box)).toEqual(['26'])
    const later = list.map((b) => (b.form === 'SA108' && b.box === '26' ? { ...b, enter: 900 } : b))
    const now = sectionsOf(later, '2025/26', all)
    expect(now.filter((s) => !isDone(s)).map((s) => [s.key, s.changed.map((c) => [c.b.box, c.was])])).toEqual([[cg.key, [['26', 310]]]])
    // Unticked, or ticked for another person or year, counts for nothing.
    expect(sectionsOf(list, '2025/26', { [cg.key]: { at: 2, on: false, was: {} } }).some(isDone)).toBe(false)
    expect(sectionsOf(list, '2026/27', all).some(isDone)).toBe(false)
    // A section with nothing to enter has nothing to tick.
    expect(sectionsOf(list.map((b) => ({ ...b, state: 'blank' as const })), '2025/26')).toEqual([])
  })
  it('knows which lines are waiting', () => {
    const sam = t.people[1].lines
    expect(sam.map((l) => lineGap(l, 2))).toEqual([false, true, false])
    expect(interestToEnter(t, 'Sam', '2025/26')).toHaveLength(2)
    expect(interestToEnter(t, 'Sam', '2024/25')).toHaveLength(0)
  })
  it('moves on after the deadline and compares to the pound', () => {
    const years = t.people[0].years
    expect(currentReturn(years, deadline('2025/26'))).toBe('2025/26')
    expect(currentReturn(years, deadline('2025/26') + 1)).toBe('2026/27')
    expect(showDay(deadline('2025/26'))).toBe('31 Jan 2027')
    expect([compare(88_000, 88_000.9), compare(0, 300), compare(0, 'Not entered')]).toEqual(['same', 'different', 'unknown'])
  })
})

describe('tax rules', () => {
  const at = (other: number, interest = 0, dividends = 0, gains = 0) => { const t = personalTax({ other, interest, dividends, gains }); return Math.round((t.income + t.gains) * 100) / 100 }
  it('matches the GOV.UK worked example for 2027/28', () => expect(at(30_000, 400, 200)).toBe(3_486))
  it('works out the bands by hand', () => {
    expect(at(12_570)).toBe(0)
    expect(at(50_270)).toBe(7_540)
    expect(at(60_000)).toBe(7_540 + 9_730 * 0.4)
    expect(at(125_140)).toBe(37_700 * 0.2 + 87_440 * 0.4) // no allowance left
    expect(at(150_000)).toBeCloseTo(37_700 * 0.2 + 87_440 * 0.4 + 24_860 * 0.45)
  })
  it('gives savings their own allowances', () => {
    expect(at(0, 18_570)).toBe(0) // 12,570 + 5,000 + 1,000
    expect(at(0, 38_570)).toBe(20_000 * 0.24)
    expect(at(20_000, 1_000)).toBe(7_430 * 0.2)
    expect(at(60_000, 1_000)).toBe(7_540 + 9_730 * 0.4 + 500 * 0.44)
    expect(at(0, 0, 13_070)).toBe(0)
    expect(at(20_000, 0, 1_500)).toBeCloseTo(7_430 * 0.2 + 1_000 * 0.1075)
  })
  it('taxes gains above the tax-free amount', () => {
    expect(at(20_000, 0, 0, 13_000)).toBe(1_486 + 1_800)
    expect(at(60_000, 0, 0, 13_000)).toBe(7_540 + 9_730 * 0.4 + 2_400)
  })
})

describe('Inheritance Tax', () => {
  const one = { nilBands: 1, homeBands: 1 }
  it('matches the GOV.UK examples', () => {
    expect(estateTax({ assets: 190_000, home: 300_000, pension: 0, ...one })).toMatchObject({ homeBand: 175_000, taxable: 0 })
    expect(estateTax({ assets: 400_000, home: 100_000, pension: 0, ...one })).toMatchObject({ homeBand: 100_000, taxable: 75_000, tax: 30_000 })
    expect(estateTax({ assets: 250_000, home: 200_000, pension: 0, gifts: [{ amount: 100_000, years: 2 }], ...one })).toMatchObject({ taxable: 50_000, giftTax: 0 })
    expect(estateTax({ assets: 250_000, home: 500_000, pension: 0, gifts: [{ amount: 700_000, years: 1 }], ...one })).toMatchObject({ taxable: 575_000, giftTax: 150_000 })
    const b = { ...bandsNow(), homeBand: 125_000 }
    expect(estateTax({ assets: 1_650_000, home: 450_000, pension: 0, ...one }, b).homeBand).toBe(75_000)
    expect(homeBandPassed(2_100_000, b)).toBe(0.6)
    expect(estateTax({ assets: 1_300_000, home: 500_000, pension: 0, nilBands: 1, homeBands: 1.6 }).homeBand).toBe(280_000)
  })
  it('tapers gifts and drops them after seven years', () => {
    const gift = (years: number) => Math.round(estateTax({ assets: 0, home: 0, pension: 0, gifts: [{ amount: 325_000, years: 6.9 }, { amount: 100_000, years }], ...one }).giftTax)
    expect([1, 3.5, 4.5, 5.5, 6.5].map(gift)).toEqual([40_000, 32_000, 24_000, 16_000, 8_000])
    expect(estateTax({ assets: 0, home: 0, pension: 0, gifts: [{ amount: 900_000, years: 7 }], ...one }).giftsCounted).toBe(0)
  })
  it('shares the tax with the pension in proportion', () => {
    expect(estateTax({ assets: 500_000, home: 500_000, pension: 1_000_000, ...one })).toMatchObject({ tax: 600_000, pensionTax: 300_000 })
  })
  it('fixes the bands until April 2031', () => {
    expect(bandsFor(2030, 0.02).nilBand).toBe(325_000)
    expect(bandsFor(2031, 0.02).nilBand).toBeCloseTo(331_500)
  })
})

describe('plans', () => {
  const s = sheet(), P = startingPlans()
  const facts = { ...startingFacts(), born: { Alex: '1967-06', Sam: '1970-06' } }
  const flat = { ...P.list[0], growth: 0, cash: 0, inflation: 0, alone: 1, lives: { Alex: 90, Sam: 90 } }
  const hold = (value: number, change: object) => [{ ...valueHoldings(s, {})[0], value, rate: 0, paidIn: null, ...change }]
  const quiet = { ...s, pensions: [], gifts: [], taxReturns: null }
  it('reads gifts, with exempt ones and unsure dates marked', () => {
    expect(s.gifts.map((g) => [g.to, g.amount, g.exempt, g.dateUnsure])).toEqual([['Robin', 40_000, false, false], ['Robin', 3_000, false, true], ['Robin', 4_000, true, false]])
    // A child's own money is kept apart, but a payment into a trust fund is still a gift.
    expect(s.notGifts.map((g) => [g.to, g.item, g.amount])).toEqual([['Robin', 'Child Trust Fund', 12_000]])
    const paid = parseSheet({ ...demoSheet(DAY), 'Gifts: Robin': [['Date', 'Item', 'Amount'], [2_024, 'Paid into Child Trust Fund', 500]] })
    expect([paid.gifts.length, paid.notGifts.length]).toEqual([1, 0])
  })
  it('needs both birth months', () => expect(runPlan(valueHoldings(s, {}), s, startingFacts(), P.list[0], DAY)).toBeNull())
  it('takes tax-free cash first, up to the lifetime limit', () => {
    const own = { holder: 'Alex', type: 'Pension', assetClass: 'Pension' }
    const run = (value: number, p: object = {}) => runPlan(hold(value, own), quiet, facts, { ...flat, spend: 20_000, retire: 60, ...p }, DAY)!
    expect(run(400_000, { cashFirst: true }).cash).toBeCloseTo(100_000)
    expect(run(2_000_000, { cashFirst: true }).cash).toBeCloseTo(268_275)
    expect(run(400_000).cash).toBe(0)
    expect(run(400_000, { cashFirst: true }).years[0].pots.Investments).toBeGreaterThan(70_000)
  })
  it('buys an income for life with part of the pension', () => {
    const own = { holder: 'Alex', type: 'Pension', assetClass: 'Pension' }
    const run = (annuity?: object, p: object = {}) => runPlan(hold(400_000, own), quiet, { ...facts, paidIn: { Alex: 0 } }, { ...flat, spend: 5_000, retire: 60, ...p, ...(annuity && { annuity }) } as never, DAY)!
    const r = run({ share: 0.5, age: 65, kind: 'level', quote: 8_000 })
    // Half the pot, a quarter of it tax-free, and £8,000 for each £100,000 of the £150,000 left.
    const pot = run().years.find((y) => y.ages.Alex === 64)!.pots.Pension
    expect(r.bought!.price).toBeCloseTo(pot / 2, 0)
    expect(r.bought!.free).toBeCloseTo(pot / 8, 0)
    expect(r.bought!.yearly).toBeCloseTo(pot * 0.375 * 0.08, 0)
    const of = (x: typeof r, age: number) => x.years.find((y) => y.ages.Alex === age)!.from.Annuity
    expect(of(r, 66)).toBeCloseTo(r.bought!.yearly, 0)
    expect(of(r, 65)).toBeLessThan(of(r, 66))
    expect(of(r, 64)).toBe(0)
    expect(of(run({ share: 0.5, age: 65, kind: 'level', quote: 8_000 }, { inflation: 0.02 }), 85)).toBeLessThan(of(r, 85) * 0.75)
    const rising = run({ share: 0.5, age: 65, kind: 'prices', quote: 5_000 }, { inflation: 0.02 })
    expect(of(rising, 85)).toBeCloseTo(of(rising, 66), 0)
  })
  it('carries on half of a joint income, and none of a single one', () => {
    const items = [...hold(400_000, { holder: 'Alex', type: 'Pension', assetClass: 'Pension' }), ...hold(50_000, { holder: 'Sam' })]
    const run = (kind: string) => runPlan(items, quiet, facts, { ...flat, spend: 5_000, lives: { Alex: 80, Sam: 90 }, annuity: { share: 1, age: 65, kind, quote: 6_000 } } as never, DAY)!
    const last = (r: ReturnType<typeof run>) => r.years.filter((y) => !y.alive.includes('Alex')).at(-1)!.from.Annuity
    const joint = run('joint')
    expect(last(joint)).toBeCloseTo(joint.bought!.yearly / 2, 0)
    expect(last(run('level'))).toBe(0)
  })
  it('works out example rates between the published ages', () => {
    expect([55, 60, 75, 80].map((a) => exampleRate('level', a))).toEqual([7_049, 7_406, 10_208, 10_208])
    expect(exampleRate('joint', 62.5)).toBeCloseTo(7_344)
  })
  it('warns when pension payments and taxable withdrawals share a tax year', () => {
    const items = hold(400_000, { holder: 'Alex', type: 'Pension', assetClass: 'Pension' })
    const run = (paid: number) => runPlan(items, quiet, { ...facts, pay: { Alex: 90_000 }, paidIn: { Alex: paid } }, { ...flat, retire: 63 }, DAY)!
    expect(run(80_000).clash).not.toBeNull()
    expect(run(5_000).clash).toBeNull()
  })
  it('changes spending later in life, and never puts it back up at a death', () => {
    const items = [...hold(3_000_000, { holder: 'Alex' }), ...hold(10_000, { holder: 'Sam' })]
    const run = (p: object) => runPlan(items, quiet, { ...facts, pay: {} }, { ...flat, spend: 40_000, lives: { Alex: 85, Sam: 90 }, ...p }, DAY)!
    const at = (r: ReturnType<typeof run>, age: number) => r.years.find((y) => y.ages.Alex === age)!.wanted
    const r = run({ later: { age: 80, change: -0.02 } })
    expect([at(r, 79), at(r, 80), at(r, 84)].map(Math.round)).toEqual([40_000, 39_200, Math.round(40_000 * 0.98 ** 5)])
    expect(at(r, 87)).toBeCloseTo(40_000 * 0.98 ** 8)
    expect(run({ later: undefined, care: undefined })).toEqual(run({}))
  })
  it('adds care for the last years of the people chosen', () => {
    const items = [...hold(3_000_000, { holder: 'Alex' }), ...hold(10_000, { holder: 'Sam' })]
    const run = (care?: object) => runPlan(items, quiet, facts, { ...flat, inflation: 0.02, spend: 40_000, lives: { Alex: 85, Sam: 90 }, ...(care && { care }) } as never, DAY)!
    const years = (r: ReturnType<typeof run>) => r.years.filter((y) => y.care > 0)
    const both = run({ who: ['Alex', 'Sam'], years: 2, yearly: 60_000 })
    expect(years(both).map((y) => [y.ages.Alex <= 86 ? 'Alex' : 'Sam', Math.round(y.care)])).toEqual([['Alex', 60_000], ['Alex', 60_000], ['Sam', 60_000], ['Sam', 60_000]])
    expect(years(both).at(-1)).toBe(both.years.at(-1))
    expect(both.spent - run().spent).toBeCloseTo(240_000, 0)
    expect(years(run({ who: ['Sam'], years: 3, yearly: 50_000 }))).toHaveLength(3)
    expect(startingCare(['Sam'])).toEqual({ who: ['Sam'], years: 2, yearly: 69_000 })
  })
  it('suggests extra State Pension years only below the full rate', () => {
    const state = (yearly: number) => ({ ...quiet, pensions: [{ name: 'State Pension', holder: 'Sam', yearly, from: '67', note: '' }] })
    const own = state((220 * 365.25) / 7)
    const [t] = topUps(own, facts, DAY)
    // £21.30 short: three years add £20.68, and a fourth only 62p, which is under a tenth of a year.
    expect([t.who, t.years, t.most]).toEqual(['Sam', 3, 4])
    expect(gainOf(t, 3).weekly).toBeCloseTo((3 * 241.3) / 35)
    expect(gainOf(t, 4).weekly).toBeCloseTo(21.3)
    expect(gainOf(t, 3).cost).toBeCloseTo(2_870.4)
    expect(topUps(state(12_590.69), facts, DAY)).toEqual([])
    expect(topUps(own, { ...facts, born: { ...facts.born, Sam: '1955-01' } }, DAY)).toEqual([])
    const items = hold(100_000, { holder: 'Sam' }), w = withYears(own, items, facts, t, 3)
    expect(items[0].value - w.items[0].value).toBeCloseTo(2_870.4)
    expect(w.sheet.pensions[0].yearly! - own.pensions[0].yearly!).toBeCloseTo(gainOf(t, 3).yearly)
    const typed = { ...facts, statePension: { Sam: 11_000 } }
    expect(withYears(quiet, items, typed, topUps(quiet, typed, DAY)[0], 1).facts.statePension.Sam).toBeGreaterThan(11_300)
    expect(entries(own, [], [], DAY, DAY + 200).filter((e) => e.id.startsWith('gaps')).map((e) => e.title)).toEqual(['Last day to fill a 2020/21 gap in National Insurance, if there is one'])
  })
  it('uses up plain savings exactly when they should run out', () => {
    const r = runPlan(hold(100_000, { holder: 'Alex' }), quiet, facts, { ...flat, spend: 10_000 }, DAY)!
    expect(r.years.filter((y) => y.short < 1)).toHaveLength(10)
    expect(r.spent).toBeCloseTo(100_000, 0)
    expect(r.taxPaid).toBe(0)
  })
  it('takes enough pension to cover its own tax', () => {
    const r = runPlan(hold(1_000_000, { holder: 'Alex', type: 'Pension', assetClass: 'Pension' }), quiet, facts, { ...flat, spend: 40_000 }, DAY)!
    const y = r.years[0]
    // 0.75 x gross less the allowance, taxed at 20%, leaves 40,000.
    expect(y.from['Pension savings']).toBeCloseTo((40_000 - 2_514) / 0.85, 0)
    expect(y.from['Pension savings'] - y.tax).toBeCloseTo(40_000, 0)
    expect(y.spent).toBeCloseTo(40_000, 0)
  })
  it('keeps the money balanced every year in every order', () => {
    for (const order of ['savings', 'pension', 'bands'] as const) {
      const r = runPlan(valueHoldings(s, {}), s, facts, { ...flat, order, retire: 60, spend: 45_000, growth: 0.03, inflation: 0.02 }, DAY)!
      for (const y of r.years) {
        const got = Object.values(y.from).reduce((a, v) => a + v, 0)
        expect(got - y.tax - y.spent).toBeGreaterThan(-1)
        if (y.from['Savings'] + y.from['ISAs'] + y.from['Investments'] + y.from['Pension savings'] + y.from.VCT > 1) expect(got - y.tax - y.spent).toBeLessThan(1)
      }
      expect(r.end.family).toBeCloseTo(r.end.left + r.end.home - r.end.estate.tax - r.end.estate.giftTax - r.end.heirsTax, 0)
    }
  })
  it('drops a State Pension at the first death and stops at the second', () => {
    const r = runPlan(valueHoldings(s, {}), s, facts, { ...flat, spend: 20_000, lives: { Alex: 80, Sam: 85 } }, DAY)!
    expect(r.end).toMatchObject({ who: 'Sam', age: 85 })
    expect(r.years.find((y) => y.ages.Alex === 78)!.from['State Pension']).toBeCloseTo(12_000)
    expect(r.years.find((y) => y.ages.Alex === 82)!.from['State Pension']).toBe(0)
  })
  it('counts a plan gift for seven years', () => {
    const run = (giftAge: number) => runPlan(valueHoldings(s, {}), s, facts, { ...flat, spend: 5_000, gift: 100_000, giftAge, lives: { Alex: 88, Sam: 86 } }, DAY)!
    expect(run(62).end.estate.giftsCounted).toBe(0)
    expect(run(84).end.estate.giftsCounted).toBeCloseTo(100_000)
    expect(run(62).end.given).toBeCloseTo(100_000)
  })
})

it('the app never loads preact/compat, which would save every digit as it is typed', () => {
  const files = import.meta.glob<string>('../src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })
  expect(Object.keys(files).length).toBeGreaterThan(10)
  for (const [name, code] of Object.entries(files)) expect(code, name).not.toMatch(/from 'preact\/compat'/)
})

it('what is inside a fund comes from the sheet, unless it is typed in the app', () => {
  const raw = demoSheet(DAY)
  const s = parseSheet({ ...raw, Assumptions: [...raw.Assumptions, [], ['What is inside each fund'], ['Fund account', 'Holder', 'In shares', 'In bonds', 'In US dollars', 'As at', 'Source'], ['Workplace pension', 'Alex', 0.6, 0.4, 0.3, '', 'Factsheet'], ['Funds ISA', 'Sam', 0.9, '', 0.5]] })
  const of = (account: string, holder: string) => valueHoldings(s, {}).find((h) => h.account === account && h.holder === holder)!
  const pension = of('Workplace pension', 'Alex')
  expect(mixOf(pension, { mix: {} }, s)).toEqual({ shares: 0.6, bonds: 0.4, dollars: 0.3 })
  expect(mixOf(pension, { mix: { [pension.key]: { dollars: 0.2 } } }, s)).toEqual({ shares: 0.6, bonds: 0.4, dollars: 0.2 })
  expect(mixOf(of('Funds ISA', 'Sam'), { mix: {} }, s)).toEqual({ shares: 0.9, bonds: undefined, dollars: 0.5 })
  expect(mixOf(of('Funds ISA', 'Alex'), { mix: {} }, s).shares).toBeUndefined()
})

describe('pension allowance', () => {
  // Made-up figures: £1,000 a month from pay and £500 from the employer, nine months into the year.
  const months = (year: string, n: number, pay: number, own: number, emp: number) => Array.from({ length: n }, (_, i) => ['', year, i + 1, pay * (i + 1), 0, own * (i + 1), emp * (i + 1)])
  const rows = [['Pay (Alex)'], ['Pension contributions against the yearly allowance'], ['Item', '2024/25', '2025/26'], ['Your pension allowance', 10_000, 12_000], ['Contributions over the allowance', 5_000, 'After March'], ['Tax charge if nothing is carried forward', 2_250, ''], [],
    ['Pay date', 'Tax year', 'Tax month', 'Taxable pay to date (£)', 'Tax to date (£)', 'Your pension to date (£)', 'Employer pension to date (£)'],
    ...months('2025/26', 12, 30_000, 900, 400), ...months('2026/27', 9, 28_000, 1_000, 500), ['', '', '', '']]
  const pay = parsePay(rows)!
  it('reads payslips and the finished years', () => {
    expect(pay.holder).toBe('Alex')
    expect(pay.slips).toHaveLength(21)
    expect(pay.past).toEqual([{ year: '2024/25', allowance: 10_000, over: 5_000, charge: 2_250 }])
    expect(parsePay([['Pay (Alex)'], ['Something else']])).toBeNull()
  })
  it('estimates the year from pay so far and last year’s remaining months', () => {
    expect(latest(pay)).toMatchObject({ year: '2026/27', month: 9, own: 1_000, employer: 500, taxable: 9 * 28_000 + 3 * 30_000, march: { own: 900, employer: 400 }, likeLastYear: true })
  })
  it('matches the GOV.UK reduction rule', () => {
    expect(allowanceFor(260_000, 250_000)).toBe(60_000)
    expect(allowanceFor(300_000, 250_000)).toBe(40_000)
    expect(allowanceFor(360_000, 250_000)).toBe(10_000)
    expect(allowanceFor(900_000, 250_000)).toBe(10_000)
    expect(allowanceFor(300_000, 200_000)).toBe(60_000)
  })
  it('counts March’s payment in the next tax year, and a smaller contribution wins back no allowance', () => {
    const a = allowanceYear(pay, 'this', 1_000, 352_000, 0), b = allowanceYear(pay, 'this', 0, 352_000, 0)
    expect(a.total).toBe(1_300 + 11 * 1_500)
    expect(a.months).toBe(2)
    expect(a.allowance).toBe(10_000)
    expect(a.charge).toBeCloseTo((a.total - 10_000) * 0.45)
    expect(b.total).toBe(a.total - 2_000)
    expect(b.adjusted).toBe(a.adjusted)
    const c = allowanceYear(pay, 'next', 1_000, 300_000, 0)
    expect(c).toMatchObject({ year: '2027/28', total: 18_000, months: 12, adjusted: 318_000, allowance: 31_000, over: 0, charge: 0 })
    expect(mostWithoutCharge(c, 1_000)).toBeCloseTo(1_000 + 13_000 / 12)
  })
  it('charges the excess at the rates it reaches', () => {
    expect(chargeOn(10_000, 300_000)).toBe(4_500)
    expect(chargeOn(10_000, 45_270)).toBeCloseTo(5_000 * 0.2 + 5_000 * 0.4)
    expect(chargeOn(0, 300_000)).toBe(0)
  })
  it('compares percentages using the company’s matching steps', () => {
    const c = { steps: [{ own: 0.03, match: 0.06 }, { own: 0.04, match: 0.08 }, { own: 0.2, match: 0.08 }], perOwn: 0.1, chosen: 0.2 }
    expect([0, 0.02, 0.03, 0.04, 0.2].map((p) => companyPays(c, p))).toEqual([0, 0, 0.063, 0.084, 0.1].map((x) => expect.closeTo(x, 9)))
    expect(fullMatch(c)).toBe(0.04)
    expect(salaryFrom(c, { own: 1_000, employer: 500 })).toBe(5_000)
    expect(salaryFrom(c, { own: 1_000, employer: 700 })).toBeNull()
    const list = compareChoices(pay, c, 5_000, 400_000, 0, { pay: 0.53, inside: 0.8 })
    expect(list.map((x) => Math.round(x.own * 100))).toEqual([0, 3, 4, 8, 12, 16, 20])
    expect(list[0].worth).toBeCloseTo(0)
    // 4% of £60,000 is £2,400 and brings £5,040, inside the £10,000 allowance.
    expect(list[2].worth).toBeCloseTo(7_440 * 0.8 - 2_400 * 0.53)
    // 20% is £12,000 and brings £6,000, so £8,000 is over and taxed at 45%.
    expect(list[6].worth).toBeCloseTo(18_000 * 0.8 - 8_000 * 0.45 - 12_000 * 0.53)
  })
  describe('cash instead of pension', () => {
    const c = { steps: [{ own: 0.05, match: 0.1 }, { own: 0.2, match: 0.1 }], perOwn: 0, chosen: 0.2, cash: { rate: 0.06, asked: false, since: null } }
    const dated = (y: number, m: number, d: number) => ({ ...c, cash: { rate: 0.06, asked: true, since: Date.UTC(y, m - 1, d) / 86_400_000 } })
    const value = { pay: 0.5, inside: 0.8 }
    it('knows when it was asked for, and when a payslip shows it', () => {
      expect(basisOf(pay, c)).toMatchObject({ own: 1_000, employer: 500, salary: 5_000, cash: 300, onCash: null, taxable: latest(pay).taxable })
      expect(basisOf(pay, dated(2026, 12, 28)).onCash).toBe('asked')
      // A choice made last tax year has ended, because April puts people back into the pension.
      expect(basisOf(pay, dated(2026, 4, 5)).onCash).toBeNull()
      expect(basisOf(pay, dated(2026, 4, 6)).onCash).toBe('asked')
      const january = parsePay([...rows.slice(0, -1), ['', '2026/27', 10, 9 * 28_000 + 29_300, 0, 9_000, 4_500]])!
      const b = basisOf(january, c)
      expect(b).toMatchObject({ own: 1_000, employer: 500, salary: 5_000, cash: 300, onCash: 'shown' })
      // One month so far had £1,000 not paid in and £300 of cash, so both come off to compare like with like.
      expect(b.taxable).toBeCloseTo(9 * 28_000 + 28_000 + 2 * 30_000)
      expect(allowanceYear(january, 'this', b.own, b.taxable, 0, b.employer, { stay: 0, cash: b.cash })).toMatchObject({ months: 1, total: 1_300 + 9 * 1_500, cash: 300 })
      // The next tax year opens with cash months in the year before, and no pension on the newest payslip.
      const april = parsePay([...rows.slice(0, -1), ...[10, 11, 12].map((m) => ['', '2026/27', m, 28_000 * m + 1_300 * (m - 9), 0, 9_000, 4_500]), ['', '2027/28', 1, 29_300, 0, 0, 0]])!
      expect(basisOf(april, c).onCash).toBe('shown')
      expect(basisOf(april, c).taxable).toBeCloseTo(12 * 28_000)
      expect(allowanceYear(april, 'this', 1_000, 336_000, 0, 500, { stay: 0, cash: 300 }).total).toBe(0)
      const back = parsePay([...rows.slice(0, -1), ...[10, 11, 12].map((m) => ['', '2026/27', m, 28_000 * m + 1_300 * (m - 9), 0, 9_000, 4_500]), ['', '2027/28', 1, 28_000, 0, 1_000, 500]])!
      expect(basisOf(back, dated(2026, 12, 28))).toMatchObject({ onCash: null, own: 1_000 })
      expect(basisOf(back, dated(2026, 12, 28)).taxable).toBeCloseTo(12 * 28_000)
    })
    it('values pension for some months, then cash', () => {
      const x = fullYear(pay, c, 5_000, 400_000, 0, value, 0.2, 4)
      // Four months of £1,000 and £500, then eight of £300.
      expect(x).toMatchObject({ mine: 4_000, company: 2_000, cash: 2_400, over: 0, charge: 0 })
      expect(x.worth).toBeCloseTo(6_000 * 0.8 - 4_000 * 0.5 + 2_400 * 0.5)
      expect(fullYear(pay, c, 5_000, 400_000, 0, value, 0.2, 0).worth).toBeCloseTo(12 * 300 * 0.5)
      expect(compareChoices(pay, c, 5_000, 400_000, 0, value)[0].worth).toBeCloseTo(1_800)
    })
    it('finds the best mix, and the best without a charge', () => {
      const { best, free } = bestMix(pay, c, 5_000, 400_000, 0, value)
      expect(free.over).toBe(0)
      expect(best.worth).toBeGreaterThanOrEqual(free.worth)
      for (const own of [0.05, 0.12, 0.2]) for (let m = 0; m <= 12; m++) expect(fullYear(pay, c, 5_000, 400_000, 0, value, own, m).worth).toBeLessThanOrEqual(best.worth + 1)
    })
    it('reads it from the sheet, and Retirement stops counting payments', () => {
      const raw = demoSheet(DAY), put = (said: string) => parseSheet({ ...raw, Assumptions: raw.Assumptions.map((r) => (r[0] === 'Cash instead of pension' ? [...r.slice(0, 5), said] : r)) })
      expect(put('No').choices.Alex.cash).toEqual({ rate: 0.05, asked: false, since: null })
      expect(put('Switched 28/12/2026').choices.Alex.cash).toEqual({ rate: 0.05, asked: true, since: Date.UTC(2026, 11, 28) / 86_400_000 })
      expect(put('Yes').choices.Alex).toMatchObject({ chosen: 0.08, cash: { asked: true, since: null } })
      const facts = startingPlans().facts
      expect(paidInOf(put('No'), facts, 'Alex')).toBeGreaterThan(0)
      expect(paidInOf(put('Yes'), facts, 'Alex')).toBe(0)
      expect(paidInOf(put('Yes'), { ...facts, paidIn: { Alex: 9_000 } }, 'Alex')).toBe(9_000)
    })
  })
  it('reads the matching steps from the sheet', () => {
    const s = parseSheet(demoSheet(DAY))
    expect(s.choices.Alex).toMatchObject({ chosen: 0.08, steps: [{ own: 0.03, match: 0.03 }, { own: 0.05, match: 0.0625 }, { own: 0.08, match: 0.0625 }] })
    expect(salaryFrom(s.choices.Alex, latest(s.pay!))).toBeCloseTo(8_000)
  })
  it('compares £1 as pay with £1 in the pension', () => {
    const w = worthOf(300_000, 0.45, 0.2, true)
    expect(w.pay).toBeCloseTo(0.53)
    expect(w.inside).toBeCloseTo(0.85)
    expect(w.over).toBeCloseTo(0.4)
    expect(worthOf(300_000, 0.45, 0.4, false).inside).toBeCloseTo(0.6)
    expect(lastPound(110_000)).toBeCloseTo(0.62)
    expect(lastPound(40_000)).toBeCloseTo(0.28)
  })
})

it('counts savings to move into an ISA whether the sheet calls them Savings or GIA', () => {
  const items = valueHoldings(parseSheet(demoSheet(DAY)), {})
  const list = movable(items, 'Sam', DAY + 460).map((h) => h.account)
  expect(list.length).toBeGreaterThan(0)
  expect(movable(items.map((h) => (h.type === 'Savings' ? { ...h, type: 'GIA' } : h)), 'Sam', DAY + 460).map((h) => h.account)).toEqual(list)
  expect(movable(items.map((h) => (h.type === 'Savings' ? { ...h, type: 'ISA' } : h)), 'Sam', DAY + 460)).toEqual([])
})

it('ways to pay less tax are worked out from who owns what', () => {
  const sheet = parseSheet(demoSheet(DAY)), items = valueHoldings(sheet, {})
  const ways = waysToSave(sheet, items, ['Alex', 'Sam'], DAY + 460)
  expect(ways.every((w) => w.saves > 0)).toBe(true)
  expect(ways.find((w) => w.id === 'small-Sam')?.saves).toBe(720)
  expect(ways.some((w) => w.id === 'small-Alex')).toBe(false)
  // Sam's £6,420 of interest is inside the allowances, so moving Sam's savings saves nothing.
  expect(ways.some((w) => w.id === 'isa-Sam')).toBe(false)
  expect(ways.find((w) => w.id === 'interest')!.saves).toBeCloseTo((720 - 500) * 0.44)
})

it('money boxes show pounds and commas, and read back to the same figure', () => {
  for (const [typed, shown, read] of [['950000', '£950,000', 950_000], ['£1,2345', '£12,345', 12_345], ['3140.399', '£3,140.39', 3_140.39], ['0050', '£50', 50], ['.5', '£0.5', 0.5], ['12.', '£12.', 12], ['abc', '', null], ['£', '', null]] as const) {
    expect(typedMoney(typed)).toBe(shown)
    expect(readMoney(shown)).toBe(read)
  }
  expect(moneyBox(317_459.7399)).toBe('£317,459.74')
  expect(moneyBox(null)).toBe('')
  expect(moneyBox(0)).toBe('£0')
})

describe('changing the sheet', () => {
  /** A small stand-in for Google Sheets: holds formulas and values, and applies the app's requests. */
  const start = () => {
    const raw = demoSheet(DAY)
    raw.Assumptions = [...raw.Assumptions, [], ['Property'], ['Property', 'Holder', 'Value', 'As at'], ['Home', '', 400_000, SERIAL - 50]]
    raw['Our Portfolio'][8][10] = 5_000 // a number a formula uses
    raw['Gifts: Robin'].splice(4, 0, [])
    const at = raw.Dividends.findIndex((r) => r[0] === 'Holding' && r[1] === 'Dividend')
    raw.Dividends = [...raw.Dividends.slice(0, at), ...raw.Dividends.slice(at).map((r, i) => [r[0], r[1], r[2], i ? '' : 'Amount paid, from voucher (£)', r[3], r[4], r[5]]), ['', '', '', '', '', '', '']]
    const grid: Record<string, unknown[][]> = structuredClone(raw)
    grid['Our Portfolio'][7][4] = '=1+1'
    grid.Dividends.slice(at + 1).forEach((r, i) => { r[4] = `=D${at + 2 + i}` })
    raw[FORMULAS] = ['Our Portfolio', 'Dividends'].map((t) => [t, formulaCells(grid[t] as never)])
    return { raw, grid, s: parseSheet(raw) }
  }
  type Box = ReturnType<typeof start>
  const lookIn = ({ raw, grid }: Box, tab: string): Look => (r, c) => { const f = grid[tab][r]?.[c]; const formula = typeof f === 'string' && f.startsWith('='); return { value: raw[tab][r]?.[c] ?? '', formula: formula ? f : '', isDate: false } }
  const apply = (box: Box, c: Change) => {
    const look = lookIn(box, c.tab)
    expect(differences(c, look)).toEqual([])
    const body = { requests: requests(c, { sheet: 1, log: 2 }, look, logRows(c, c.tab, 'Tester', SERIAL)) }
    expect(onlyEdits(JSON.parse(JSON.stringify(body)))).toBe(true)
    for (const q of body.requests as any[]) {
      if (q.insertDimension) for (const g of [box.raw, box.grid]) g[c.tab].splice(q.insertDimension.range.startIndex, 0, [])
      if (q.updateCells) {
        const { rowIndex: r, columnIndex: col } = q.updateCells.start, v = q.updateCells.rows[0].values[0].userEnteredValue ?? {}
        const val = v.numberValue ?? v.stringValue ?? v.formulaValue ?? ''
        for (const g of [box.raw, box.grid]) { g[c.tab][r] ??= []; g[c.tab][r][col] = val }
      }
    }
    expect(landed(c, look)).toBe(true)
    return parseSheet(box.raw)
  }
  const applyAll = (box: Box, c: Change) => partsOf(c).map((p) => apply(box, p)).at(-1)!
  const pick = (s: ReturnType<typeof parseSheet>, account: string, holder: string) => s.holdings.find((h) => h.account === account && h.holder === holder)!

  it('updates one holding, stamps the date, logs it and undoes it', () => {
    const box = start(), h = pick(box.s, 'Easy access', 'Alex')
    const c = holdingForm(box.raw, h, DAY).review({ Amount: 25_000.5, 'Fixed Interest': 0.035 })
    expect(c.cells.map((x) => [a1(x.row, x.col), x.after])).toEqual([['E2', 25_000.5], ['G2', 0.035], ['L2', SERIAL]])
    expect(logRows(c, 'Our Portfolio', 'Tester', 1).map((r) => r.slice(2, 6))).toEqual([['E2', 'Bank A, Easy access: Value', 24_000, 25_000.5], ['G2', 'Bank A, Easy access: Interest rate (%)', '3%', '3.5%']])
    const before = structuredClone(box.raw)
    expect(pick(apply(box, c), 'Easy access', 'Alex')).toMatchObject({ amount: 25_000.5, rate: 0.035, updated: DAY })
    apply(box, undo(c))
    expect(box.raw).toEqual(before)
  })
  it('records a check when nothing changed', () => {
    const box = start(), form = holdingForm(box.raw, pick(box.s, 'Easy access', 'Alex'), DAY)
    expect(form.review({}).cells.map((x) => [x.label, x.silent])).toEqual([['Last updated', false]])
  })
  it('stops when the cell, the row or a heading is not what was read', () => {
    const box = start(), c = holdingForm(box.raw, pick(box.s, 'Easy access', 'Alex'), DAY).review({ Amount: 1 })
    const spoil = (r: number, col: number, v: string | number) => { const b = start(); b.raw['Our Portfolio'][r][col] = v; return differences(c, lookIn(b, 'Our Portfolio')).length }
    expect([spoil(1, 4, 24_001), spoil(1, 0, 'Other'), spoil(0, 4, 'Paid in')]).toEqual([1, 1, 1])
    const f = start(); f.grid['Our Portfolio'][1][4] = '=2*3'
    expect(differences(c, lookIn(f, 'Our Portfolio'))).toHaveLength(1)
  })
  it('locks formulas and numbers that formulas use', () => {
    const { raw, s } = start()
    const locked = (account: string) => holdingForm(raw, pick(s, account, 'Alex'), DAY).fields.filter((f) => f.locked).map((f) => f.id)
    expect([locked('Company shares'), locked('Growth VCT')]).toEqual([['Amount'], ['Notes']])
    expect(() => holdingForm(raw, pick(s, 'Company shares', 'Alex'), SERIAL).review({ Amount: 5 }).cells.map((c) => c.label)).not.toThrow()
    expect(holdingForm(raw, pick(s, 'Company shares', 'Alex'), DAY).review({ Amount: 5 }).cells.map((c) => c.label)).toEqual(['Last updated'])
    expect(canClose(raw, pick(s, 'Company shares', 'Alex'))).toBe(false)
  })
  it('moves the money when an account closes, so the total only gains the interest', () => {
    const box = start(), h = box.s.holdings.find((x) => x.institute === 'Bank B')!, to = pick(box.s, 'Easy access', 'Alex')
    const form = maturityForm(box.raw, box.s, h, DAY)
    expect(form.next!({ action: 'move' }).find((f) => f.id === 'to')!.options!.some(([, l]) => l.includes('Company shares'))).toBe(false)
    const total = (s: typeof box.s) => s.holdings.reduce((a, x) => a + (x.amount ?? 0), 0)
    const was = total(box.s), c = form.review({ action: 'move', total: 83_600, to: to.key })
    const after = apply(box, c)
    expect(total(after) - was).toBe(3_600)
    expect(after.holdings.find((x) => x.institute === 'Bank B')).toMatchObject({ amount: 0, matures: null })
    expect(form.review({ action: 'close' }).warn).toContain('lowers your total')
  })
  const matured = (box: Box) => box.s.holdings.find((x) => x.institute === 'Bank B')!
  const sum = (s: ReturnType<typeof parseSheet>) => s.holdings.reduce((a, x) => a + (x.amount ?? 0), 0)
  it('extends an account with its interest, a new rate and a date worked out from the term', () => {
    const box = start(), h = matured(box), form = maturityForm(box.raw, box.s, h, DAY)
    const shown = (t: Record<string, string | number>) => Object.fromEntries(form.next!(t).map((f) => [f.id, f.value]))
    expect(shown({})).toMatchObject({ action: 'extend', ran: '12', total: 83_600, stays: 83_600, rate: '', until: '' })
    expect(shown({ ran: '' })).toMatchObject({ total: 80_000 })
    expect(shown({ term: '6' }).until).toBe(SERIAL + addMonths(h.matures!, 6) - DAY)
    expect(shown({ total: 83_500 }).stays).toBe(83_500)
    expect(() => form.review({ term: '12' })).toThrow('New interest rate')
    expect(() => form.review({ rate: 0.04 })).toThrow('new term')
    expect(() => form.review({ rate: 0.04, until: SERIAL + 5 })).toThrow('after the old one')
    expect(() => form.review({ rate: 0.04, term: '12', stays: 90_000 })).toThrow('more than the total')
    const before = structuredClone(box.raw), c = form.review({ rate: 0.041, term: '12' })
    expect(c.warn).toContain('does not mature until')
    const after = apply(box, c), now = matured({ ...box, s: after })
    expect(now).toMatchObject({ amount: 83_600, rate: 0.041, matures: addMonths(h.matures!, 12), updated: DAY })
    expect(box.raw['Our Portfolio'][h.row][10]).toContain('with £3,600.00 interest')
    apply(box, undo(c))
    expect(box.raw).toEqual(before)
  })
  it('keeps the interest apart when only the original amount is extended', () => {
    const box = start(), to = pick(box.s, 'Easy access', 'Alex'), was = sum(box.s)
    const typed = { rate: 0.04, term: 'none', stays: 80_000 }
    expect(maturityForm(box.raw, box.s, matured(box), DAY).review(typed).warn).toContain('£3,600.00 is not added')
    const after = apply(box, maturityForm(box.raw, box.s, matured(box), DAY).review({ ...typed, rest: to.key }))
    expect(sum(after) - was).toBe(3_600)
    expect(matured({ ...box, s: after })).toMatchObject({ amount: 80_000, matures: null })
    expect(pick(after, 'Easy access', 'Alex').amount).toBe(27_600)
  })
  it('moves money to a new account in one change, and undoes it', () => {
    for (const from of ['Bank B', 'Bank G']) { // the second is the last account, whose own row moves down
      const box = start()
      const g = box.raw['Our Portfolio'].find((r) => r[0] === 'Bank G')!
      box.grid['Our Portfolio'].find((r) => r[0] === 'Bank G')![4] = g[4] = 1_000
      box.s = parseSheet(box.raw)
      const h = box.s.holdings.find((x) => x.institute === from)!, was = sum(box.s), held = structuredClone(box.s.holdings)
      const typed = { action: 'move', to: '+new', Institute: 'Bank Z', Account: '1yr fixed', total: h.amount! + 50, rate: 0.05, term: '12' }
      const c = maturityForm(box.raw, box.s, h, DAY).review(typed)
      const wrong = start(); wrong.raw['Our Portfolio'][h.row][4] = 7
      expect(differences(c, lookIn(wrong, 'Our Portfolio')).length).toBeGreaterThan(0)
      const after = apply(box, c)
      expect(sum(after) - was).toBe(50)
      expect(after.holdings.find((x) => x.institute === from)).toMatchObject({ amount: 0, matures: null })
      expect(after.holdings.find((x) => x.institute === 'Bank Z')).toMatchObject({ amount: h.amount! + 50, rate: 0.05, holder: 'Sam', type: 'Savings', assetClass: 'Cash savings', matures: addMonths(h.matures ?? DAY, 12) })
      expect(after.holdings.at(-1)!.institute).toBe('Bank G')
      expect(apply(box, undo(c)).holdings.map(({ row: _, ...x }) => x)).toEqual(held.map(({ row: _, ...x }) => x))
    }
  })
  it('counts money moved into an investment as paid in, and warns about protection and ISAs', () => {
    const box = start(), to = pick(box.s, 'Funds ISA', 'Alex'), form = maturityForm(box.raw, box.s, matured(box), DAY)
    expect(form.next!({ action: 'move', to: to.key }).some((f) => f.id === 'term')).toBe(false)
    expect(pick(apply(box, form.review({ action: 'move', to: to.key })), 'Funds ISA', 'Alex')).toMatchObject({ amount: 233_600, paidIn: 203_600 })
    const b = start(), f = maturityForm(b.raw, b.s, matured(b), DAY)
    expect(f.review({ total: 120_001, rate: 0.04, term: '12' }).warn).toContain('£120,000, the most that is protected')
    const isa = pick(b.s, 'Funds ISA', 'Alex'), g = maturityForm(b.raw, b.s, isa, DAY)
    expect(g.fields[0].options!.map(([v]) => v)).toEqual(['move', 'close'])
    expect(g.review({ action: 'close' }).warn).toContain('ISA transfer')
    expect(g.review({ to: pick(b.s, 'Funds ISA', 'Sam').key }).warn).toBeUndefined()
  })
  it('puts the interest in the Tax Return tab as part of the year, adds a second one, and undoes it', () => {
    const box = start(), h = matured(box), year = taxYearOf(h.matures!), before = structuredClone(box.raw)
    const c = maturityForm(box.raw, box.s, h, DAY).review({ rate: 0.04, term: '12' })
    expect(c.also!.tab).toBe('Tax Return')
    const row = (s: ReturnType<typeof parseSheet>) => s.taxReturns!.interest.rows.find((x) => x.provider === 'Bank B')!
    const at = box.s.taxReturns!.interest.years.indexOf(year)
    const one = applyAll(box, c)
    expect(row(one).values[at]).toBe(3_600)
    expect(interestToEnter(one.taxReturns!, 'Sam', year).map((x) => x.provider)).toContain('Bank B')
    const mid = structuredClone(box.raw)
    const again = maturityForm(box.raw, one, matured({ ...box, s: one }), DAY).review({ rate: 0.04, term: '12', total: 83_700, taxed: 100 })
    // It now matures a year later, which has no column yet, so nothing is written and the person is told.
    expect(again.also).toBeUndefined()
    expect(again.warn).toContain('column yet')
    const later = { ...matured({ ...box, s: one }), matures: h.matures }
    const two = applyAll(box, { ...maturityForm(box.raw, one, later, DAY).review({ rate: 0.04, term: '24', total: 83_700 }) })
    expect(row(two).values[at]).toBe(3_700)
    // The yearly statement replaces the parts, even when the total is the same.
    const done = apply(box, interestForm(box.raw, 'Bank B', 'Sam', year)!.review({}))
    expect(row(done)).toMatchObject({ note: 'Annual interest statement' })
    expect(interestToEnter(done.taxReturns!, 'Sam', year).map((x) => x.provider)).not.toContain('Bank B')
    expect(maturityForm(box.raw, done, later, DAY).review({ rate: 0.04, term: '24', total: 90_000 }).warn).toContain('already there')
    Object.assign(box.raw, mid)
    for (const p of partsOf(c)) box.grid[p.tab] = structuredClone(box.raw[p.tab]) as unknown[][]
    applyAll(box, undo(c))
    expect(box.raw).toEqual(before)
  })
  it('works out what matured from how the interest is paid', () => {
    const box = start(), h = matured(box)
    const first = (pays: string, account = 'Two-year fixed') => Object.fromEntries(maturityForm(box.raw, box.s, { ...h, pays, account }, DAY).fields.map((f) => [f.id, f.value]))
    expect(first('Monthly')).toMatchObject({ total: 80_000 })
    expect(first('Monthly').ran).toBeUndefined()
    expect(first('Yearly')).toMatchObject({ ran: '24', total: 83_600, taxed: 3_600 })
    expect(first('At maturity')).toMatchObject({ total: 87_362 })
    const names = (n: number) => payOptions(n).slice(1).map(([v]) => v)
    expect([names(12), names(24), names(0)]).toEqual([['Monthly', 'At maturity'], ['Monthly', 'Yearly', 'At maturity'], ['Monthly', 'Yearly']])
    const form = accountForm(box.raw, box.s, DAY), asked = (t: Record<string, string | number>) => form.next!(t).find((f) => f.id === 'Interest paid')?.options!.length
    expect([asked({}), asked({ 'Asset class': 'Cash savings', Maturing: SERIAL + 365 }), asked({ 'Asset class': 'Cash savings', Maturing: SERIAL + 700 })]).toEqual([undefined, 3, 4])
    const c = maturityForm(box.raw, box.s, h, DAY).review({ action: 'move', to: '+new', Institute: 'Bank Z', Account: 'Saver', rate: 0.04, term: '24', pays: 'Yearly' })
    expect(applyAll(box, c).holdings.length).toBeGreaterThan(0)
    expect(parseSheet(box.raw).holdings.find((x) => x.institute === 'Bank Z')!.pays).toBe('Yearly')
  })
  it('reads a term from a name, and adds months without skipping short ones', () => {
    expect(['Bank - 1yr fixed', 'Bank - 6m fixed', 'One-year fixed', '18 month bond', '32d Notice', 'Saver Issue 3'].map(termIn)).toEqual(['12', '6', '12', '18', '', ''])
    const d = (y: number, m: number, n: number) => Date.UTC(y, m - 1, n) / 86_400_000
    expect([addMonths(d(2027, 1, 7), 12), addMonths(d(2027, 8, 31), 6), addMonths(d(2028, 2, 29), 12)]).toEqual([d(2028, 1, 7), d(2028, 2, 29), d(2029, 2, 28)])
    expect(interestOver(120_000, 0.0422, 12)).toBe(5_064)
  })
  it('adds an account inside the list, refuses a second one, and reuses the row after an undo', () => {
    const box = start(), form = accountForm(box.raw, box.s, DAY)
    const typed = { Institute: 'Bank Z', Account: 'New saver', Holder: 'Sam', Type: 'GIA', 'Asset class': 'Cash savings', Amount: 500, Maturing: SERIAL + 365 }
    const c = form.review(typed), last = Math.max(...box.s.holdings.map((h) => h.row))
    expect(c.insertAt).toBe(last)
    expect(c.cells.filter((x) => x.kind === 'formula').map((x) => x.after)).toEqual(['=E10*G10', '=E10*I10', '=IF(N10="",,E10-N10)'])
    expect(c.cells.filter((x) => x.after === '').map((x) => x.label)).toEqual(['Fixed Interest', 'Potential Interest', 'Notes', 'Paid in', 'Interest paid'])
    const after = apply(box, c)
    expect(after.holdings.map((h) => h.account).slice(-2)).toEqual(['New saver', 'Old saver'])
    expect(logRows(c, 'x', 'y', 1)).toHaveLength(1)
    expect(() => accountForm(box.raw, after, DAY).review(typed)).toThrow(FormProblem)
    const gone = apply(box, undo(c))
    expect(gone.holdings).toHaveLength(box.s.holdings.length)
    box.raw[FORMULAS] = []
    expect(accountForm(box.raw, gone, DAY).review(typed).insertAt).toBeUndefined()
  })
  it('adds a gift above the total and a dividend in a prepared row', () => {
    const box = start()
    const g = giftForm(box.raw, DAY)!.review({ date: SERIAL - 3, item: 'Wedding', amount: 5_000, regular: 'yes' })
    expect(apply(box, g).gifts.find((x) => x.item === 'Wedding')).toMatchObject({ amount: 5_000, exempt: true, day: DAY - 3 })
    expect(() => giftForm(box.raw, DAY)!.review({ date: SERIAL - 3, item: 'x', amount: 1 })).toThrow('no empty row')
    const d = dividendForm(box.raw, box.s, DAY)!
    expect(() => d.review({ holding: 'Growth VCT', date: SERIAL + 2, amount: 1 })).toThrow('future')
    expect(() => d.review({ holding: 'Growth VCT', date: SERIAL - 200, amount: 1 })).toThrow('already')
    const c = d.review({ holding: 'Growth VCT', date: SERIAL - 1, amount: 1_700 })
    expect(c.cells[0].row).toBe(box.raw.Dividends.length - 1)
    apply(box, c)
    expect(() => dividendForm(box.raw, box.s, DAY)!.review({ holding: 'Growth VCT', date: SERIAL, amount: 1 })).toThrow('no prepared empty row')
  })
  it('changes estimates, home, pensions, interest and papers', () => {
    const box = start()
    const guess = box.s.dividends.find((x) => x.estimated)!
    expect(confirmForm(box.raw, guess)!.review({ paid: 119.5 }).cells).toMatchObject([{ row: guess.row, col: 3, after: 119.5 }])
    expect(apply(box, homeForm(box.raw, DAY)!.review({ Value: 420_000 })).home).toBe(420_000)
    expect(apply(box, pensionForm(box.raw, box.s.pensions[0])!.review({ 'Paid from age': '60' })).pensions[0].from).toBe('60')
    expect(apply(box, interestForm(box.raw, 'Bank B', 'Sam', '2025/26')!.review({ interest: 3_600 })).taxReturns!.interest.rows[1].values).toEqual([2_100, 2_800, 3_600, null])
    const papers = apply(box, paperForm(box.raw, 'Interest statements', 'Sam')!.review({ status: 'Have it' })).taxReturns!.papers.list
    expect(papers.filter((p) => p.name === 'Interest statements').map((p) => [p.who, p.have])).toEqual([['Alex', true], ['Sam', true]])
    const other = apply(box, paperForm(box.raw, 'Interest statements', 'Alex')!.review({ status: 'To get' })).taxReturns!.papers.list
    expect(other.filter((p) => p.name === 'Interest statements').map((p) => p.have)).toEqual([false, other.find((p) => p.name === 'Interest statements' && p.who === 'Sam')!.have])
    expect(paperForm(box.raw, 'P60', 'Sam')).toBeNull()
    expect(billForm(box.raw, 'Tax return due')).toBeNull()
    box.raw.Dashboard.find((r) => r.includes('Event'))![8] = 'Amount'
    expect(apply(box, billForm(box.raw, 'Tax return due')!.review({ amount: 1_234.56 })).keyDates[0]).toMatchObject({ event: 'Tax return due', amount: 1_234.56 })
  })
  it('refuses private numbers, future gifts and slips of the decimal point', () => {
    const f = { id: 'x', label: 'Notes', kind: 'text' as const, value: '' }
    for (const bad of ['Account 12345678', 'QQ 12 34 56 C', 'sort 12-34-56']) expect(() => clean(f, bad)).toThrow('Leave it out')
    expect(clean(f, 'Closed 28/12/2026, £120,000')).toBe('Closed 28/12/2026, £120,000')
    expect(() => clean({ ...f, kind: 'percent' }, 4.5)).toThrow('decimal')
    const box = start()
    expect(holdingForm(box.raw, pick(box.s, 'Easy access', 'Alex'), DAY).review({ Amount: 240_000 }).warn).toContain('10.0 times')
  })
})

describe('market test', () => {
  const s = sheet(), items = valueHoldings(s, {})
  const facts = { ...startingFacts(), born: { Alex: '1967-06', Sam: '1970-06' } }, plan = startingPlans().list[0]
  it('uses the plan’s own steady growth when a path never moves', () => {
    const flat = pathOf(0, plan.growth, 0)
    expect(flat[0]).toBeCloseTo(0.03, 10)
    expect(runPlan(items, s, facts, plan, DAY, flat)!.end.family).toBeCloseTo(runPlan(items, s, facts, plan, DAY)!.end.family, 4)
  })
  it('moves by the spread asked for, with the middle at the plan’s growth', () => {
    const all = Array.from({ length: PATHS }, (_, n) => pathOf(n, 0.03, 0.174)).flat(), mean = all.reduce((a, v) => a + v, 0) / all.length
    const spread = Math.sqrt(all.reduce((a, v) => a + (v - mean) ** 2, 0) / all.length)
    expect(spread).toBeGreaterThan(0.168); expect(spread).toBeLessThan(0.18)
    expect([...all].sort((a, b) => a - b)[all.length / 2]).toBeCloseTo(0.03, 3)
    expect(Math.min(...all)).toBeGreaterThan(-1)
  })
  it('gives the same markets every time, in mirrored pairs', () => {
    expect(pathOf(7, 0.03, 0.15)).toEqual(pathOf(7, 0.03, 0.15))
    expect((1 + pathOf(0, 0.03, 0.15)[4]) * (1 + pathOf(1, 0.03, 0.15)[4])).toBeCloseTo(1.03 ** 2, 8)
  })
  it('sets the ups and downs from what is held, and counts unknown funds as shares', () => {
    const one = (change: object) => [{ ...items[0], value: 100, ...change }]
    const inside = { ...s, inside: [{ account: 'Mixed', holder: 'Alex', shares: 0.5, bonds: 0.5 }] } as unknown as typeof s
    expect(swingOf(one({ assetClass: 'Funds', type: 'ISA', account: 'Mixed', holder: 'Alex' }), { mix: {} }, inside).swing).toBeCloseTo((PAST.shares + PAST.bonds) / 2)
    expect(swingOf(one({ assetClass: 'Funds', type: 'ISA', account: 'Other', holder: 'Alex' }), { mix: {} }, inside)).toEqual({ swing: PAST.shares, unknown: 1 })
    expect(swingOf(one({ assetClass: 'Cash savings' }), { mix: {} }, s)).toEqual({ swing: 0, unknown: 0 })
  })
  it('adds up the paths', () => {
    const m = summarise(Array.from({ length: 100 }, (_, i) => ({ totals: [i], shortAt: i < 12 ? 70 + i : null })))
    expect(m.lasts).toBe(0.88)
    expect(m.badAge).toBe(79)
    expect(m.bands[0].low).toBe(10); expect(m.bands[0].high).toBe(89)
    expect([inHundred(0.999), inHundred(1), inHundred(0.001), inHundred(0)]).toEqual([99, 100, 1, 0])
  })
  it('a fall in investments leaves savings alone, even when both grow at the same rate', () => {
    const run = (crash: number) => runPlan(items.filter((h) => h.assetClass === 'Cash savings'), s, { ...facts, paidIn: { Alex: 0 } }, { ...plan, growth: 0.01, cash: 0.01, crash }, DAY)!
    expect(run(0.5).years[0].total).toBeCloseTo(run(0).years[0].total, 6)
  })
})

describe('learning from use', () => {
  const s = sheet(), items = valueHoldings(s, {})
  const titles = { plan: 'Retirement plan', isa: 'ISA allowance', dates: 'Coming up', interest: 'Passive income' }
  const about = (change: object = {}) => ({ sheet: s, items, day: DAY, now: DAY * 86_400_000, order: ['total', 'assets', 'dates', 'interest', 'plan', 'isa'], hidden: [] as string[], titles, ...change })
  const opened = (view: string, days: number, day = DAY) => { let l = startLearning(); for (let i = 0; i < days; i++) l = sawView(l, view, day - i); return l }
  it('counts days, not taps, and stops when switched off', () => {
    const l = opened('planning', 3)
    expect(sawView(l, 'planning', DAY)).toBe(l)
    expect(sawView({ ...l, on: false }, 'tax', DAY).seen.tax).toBeUndefined()
    expect(sawView(l, 'settings', DAY)).toBe(l)
  })
  it('suggests moving a view that is opened often, once', () => {
    expect(suggestions(opened('planning', 4), about())).toEqual([])
    const l = opened('planning', 5), [found] = suggestions(l, about())
    expect(found).toMatchObject({ id: 'first:plan', rule: { id: 'first:plan' } })
    expect(suggestions({ ...l, no: { 'first:plan': DAY * 86_400_000 - 1 } }, about())).toEqual([])
    expect(suggestions({ ...l, rules: [{ ...found.rule!, on: false, at: 1 }] }, about())).toEqual([])
    expect(suggestions({ ...l, on: false }, about())).toEqual([])
    expect(suggestions(opened('calendar', 9), about())).toEqual([]) // already near the top
    expect(suggestions(opened('calendar', 9), about({ hidden: ['dates'] }))[0].id).toBe('first:dates')
  })
  it('moves the ISA widget only until 5 April', () => {
    const feb = Date.UTC(2027, 1, 10) / 86_400_000, may = Date.UTC(2027, 4, 10) / 86_400_000, end = Date.UTC(2027, 3, 5) / 86_400_000
    const [found] = suggestions(opened('tax/save', 6, feb), about({ day: feb }))
    expect(found.rule!.until).toBe(end)
    const l: Learning = { ...startLearning(), rules: [{ ...found.rule!, on: true, at: 1 }] }
    expect(inForce(l, 'first', end)).toEqual(['isa'])
    expect(inForce(l, 'first', end + 1)).toEqual([])
    expect(suggestions(opened('tax/save', 6, may), about({ day: may }))).toEqual([])
  })
  it('finds a monthly habit and puts it in the calendar', () => {
    const d = (m: number, n: number) => Date.UTC(2026, m, n) / 86_400_000
    expect(monthlyDay([d(8, 14), d(9, 15), d(9, 28), d(10, 16)])).toBe(15)
    expect(monthlyDay([d(8, 2), d(9, 15), d(10, 16)])).toBeNull()
    expect(monthlyDay([d(7, 15), d(8, 15), d(10, 15)])).toBeNull()
    let l = startLearning(); for (const x of [d(8, 14), d(9, 15), d(10, 16)]) l = savedSheet(l, x)
    expect(suggestions(l, about())[0].id).toBe('remind:15')
    const list = entries(s, [], [], d(10, 16), d(10, 16) + 730, [15]).filter((e) => e.source === 'Learned from use')
    expect(list.map((e) => new Date(e.day * 86_400_000).toISOString().slice(0, 10))).toEqual(['2026-12-15', '2027-01-15', '2027-02-15'])
  })
  it('suggests opening on the tool that is always opened first', () => {
    let l = startLearning(); for (let i = 1; i <= 6; i++) l = startedWith(l, i === 2 ? 'tax' : 'portfolio', i)
    expect(suggestions(l, about()).map((x) => x.id)).toEqual(['start:portfolio'])
  })
  it('points out a plan that differs from the sheet, and changes nothing itself', () => {
    const plans = startingPlans(), before = structuredClone(plans)
    const found = suggestions(startLearning(), about({ plans })).map((x) => x.id)
    expect(found).toContain('review:cash')
    expect(plans).toEqual(before)
    expect(actualGrowth(s, items, DAY)).toBeNull() // under a year of records
    const year = { ...s, history: items.filter((h) => h.type === 'ISA').map((h) => ({ key: h.key, day: DAY - 366, value: h.value / 1.1, flow: 0 })) }
    expect(actualGrowth(year, items, DAY)!.yearly).toBeCloseTo(0.1, 2)
  })
  it('offers a corrected bank name to matching accounts only', () => {
    const cash = items.find((h) => h.assetClass === 'Cash savings')!, twin = { ...cash, key: 'twin', holder: 'Sam', value: 10 }
    const risk = { ...startingChoices(), banks: { [cash.key]: 'Real Bank' } }
    const [found] = suggestions(startLearning(), about({ items: [...items, twin], risk }))
    expect(found.bank).toEqual({ keys: ['twin'], name: 'Real Bank' })
  })
  it('joins two devices, and keeps cleared notes cleared', () => {
    const rule = (on: boolean, at: number) => ({ id: 'first:plan', what: '', why: '', on, at })
    const a: Learning = { ...opened('planning', 3), rules: [rule(true, 5)], at: 5 }, b: Learning = { ...opened('planning', 2, DAY - 10), rules: [rule(false, 9)], at: 9 }
    const m = mergeLearning(a, b)
    expect(m.seen.planning).toHaveLength(5)
    expect(m.rules).toEqual([rule(false, 9)])
    const cleared = mergeLearning(a, { ...startLearning(), cleared: DAY * 86_400_000 + 1, at: DAY * 86_400_000 + 1 })
    expect(cleared.seen).toEqual({})
    expect(cleared.rules).toHaveLength(1)
  })
})

describe('sharing plans', () => {
  const plans = { ...startingPlans(), at: 4 }, risk = { ...startingChoices(), at: 5 }
  it('shares plans and choices, and nothing about the sheet, layout or use', () => {
    const file = toShare({ ...emptyAppData(), plans, risk, sheet: { id: 'SECRET', name: 'x', at: 1 }, layouts: { phone: { order: [], hidden: [], at: 1 } }, learn: startLearning(), sharing: { id: 'f', at: 1 } }, 'Alex')
    expect(Object.keys(file).sort()).toEqual(['by', 'kind', 'plans', 'risk', 'schema'])
    expect(fromShared(JSON.parse(JSON.stringify(file)))).toEqual({ by: 'Alex', parts: { plans, risk } })
  })
  it('refuses other files and newer ones', () => {
    expect(fromShared({ schema: SCHEMA, layouts: {}, plans })).toBeNull()
    expect(fromShared(null)).toBeNull()
    expect(() => fromShared({ kind: 'wealth-plans', schema: 99 })).toThrow(NewerData)
  })
  it('can only add one named viewer, and only to the shared copy', () => {
    const at = (id: string) => `https://www.googleapis.com/drive/v3/files/${id}/permissions`, good = { type: 'user', role: 'reader', emailAddress: 'a@b.c' }
    const send = (body: object, id = 'shared', method = 'POST', rest = '') => () => assertAllowed(at(id) + rest, method, { sharedFileId: 'shared', sheetId: 'sheet', ownFileId: 'own' }, JSON.stringify(body))
    expect(send(good)).not.toThrow()
    expect(send({}, 'shared', 'DELETE', '/12')).not.toThrow()
    for (const id of ['sheet', 'own']) { expect(send(good, id)).toThrow(); expect(send({}, id, 'DELETE', '/12')).toThrow() }
    for (const bad of [{ ...good, role: 'writer' }, { ...good, role: 'owner' }, { type: 'anyone', role: 'reader' }, { ...good, type: 'domain' }, { ...good, transfer: true }]) expect(send(bad)).toThrow()
    expect(send({}, 'shared', 'DELETE')).toThrow()
  })
})

it('sorts holdings by maturity date, with undated ones last and largest first', () => {
  const [one] = valueHoldings(parseSheet(demoSheet(DAY)), {})
  const h = (account: string, matures: number | null, value: number) => ({ ...one, account, matures, value })
  const list = [h('Undated small', null, 5), h('Later', DAY + 90, 50), h('Undated large', null, 70), h('Soon small', DAY + 9, 1), h('Soon large', DAY + 9, 2), h('Past', DAY - 1, 3)]
  expect(list.sort(byMaturity).map((x) => x.account)).toEqual(['Past', 'Soon large', 'Soon small', 'Later', 'Undated large', 'Undated small'])
})

it('keeps new widgets in the library until they are added', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'x', extra: true as const }, { id: 'y', extra: true as const }]
  expect(arrange(list)).toEqual({ order: ['a', 'b', 'x', 'y'], hidden: ['x', 'y'] })
  // A layout saved before the library existed.
  expect(arrange(list, { order: ['b', 'a', 'gone'], hidden: ['a'] })).toEqual({ order: ['b', 'a', 'x', 'y'], hidden: ['a', 'x', 'y'] })
  // x was added, so every id is in the saved order, and only y is put away.
  expect(arrange(list, { order: ['b', 'a', 'y', 'x'], hidden: ['y'] })).toEqual({ order: ['b', 'a', 'y', 'x'], hidden: ['y'] })
})

it('adds up what matures month by month', () => {
  const [one] = valueHoldings(parseSheet(demoSheet(DAY)), {}), day = Date.UTC(2026, 11, 28) / 86_400_000
  const h = (account: string, y: number, m: number, d: number, value: number) => ({ ...one, account, value, matures: Date.UTC(y, m - 1, d) / 86_400_000 })
  const months = maturingByMonth([h('Past', 2026, 12, 20, 9), h('B', 2027, 1, 31, 20), h('A', 2027, 1, 7, 10), h('Last', 2027, 11, 30, 5), h('Too late', 2027, 12, 1, 7), h('Empty', 2027, 2, 1, 0)], day)
  expect(months.map((x) => x.value)).toEqual([0, 30, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5])
  expect(months[1].parts.map((x) => x.name)).toEqual(['A', 'B'])
})

it('keeps widget sizes inside what suits the content', () => {
  expect([nextWidth(2, -1, [2, 4], false), nextWidth(2, 1, [2, 4], false), nextWidth(4, 1, [2, 4], false)]).toEqual([null, 3, null])
  // A tablet shows halves and full rows, so a step goes straight to the next size that looks different.
  expect([nextWidth(2, 1, [2, 4], true), nextWidth(6, -1, [3, 6], true), nextWidth(3, 1, [2, 3], true)]).toEqual([4, 3, null])
  expect([nearestWidth(3, 9, [2, 4], false), nearestWidth(3, -9, [2, 4], false), nearestWidth(3, 0.3, [2, 4], false), nearestWidth(2, 0, [2, 4], true)]).toEqual([4, 2, 3, 2])
  const rows = { by: 'rows' as const, min: 2, max: 3, start: 3 }
  expect([heightNow(undefined, rows), heightNow(9, rows), heightNow(1, rows)]).toEqual([3, 3, 2])
})

it('has help that can be found, and that every screen uses', () => {
  const source = Object.values(import.meta.glob('../src/tools/*.tsx', { query: '?raw', import: 'default', eager: true })).join('\n')
  for (const id of Object.keys(HELP) as HelpId[]) {
    expect(placeOf(topicOf(id))).toBeTruthy()
    expect(source.includes(`help="${id}"`) || source.includes(`Ask id="${id}"`) || source.includes(`, '${id}', `) || source.includes(`{ id: '${id}', title`), id).toBe(true)
  }
  const used = Object.keys(HELP).flatMap((id) => topicOf(id as HelpId).words ?? [])
  expect(used.every((w) => w in WORDS)).toBe(true)
  expect(findHelp('taper').words[0]).toBe('taper')
  expect(findHelp('seven gifts').topics).toEqual(expect.arrayContaining(['gifts', 'h-gifts']))
  expect(findHelp('BACKUPS').topics[0]).toBe('x-copies')
  expect(findHelp('crash').topics[0]).toBe('k-crash')
  expect(findHelp('  ')).toEqual({ topics: [], words: [], rules: [] })
  expect(findHelp('zebra')).toEqual({ topics: [], words: [], rules: [] })
})

it('joins asset class and account type into one name', () => {
  const kind = (type: string, assetClass: string) => kindOf({ type, assetClass })
  expect([kind('ISA', 'Cash savings'), kind('ISA', 'Funds'), kind('GIA', 'Funds'), kind('Savings', 'Cash savings'), kind('Pension', 'Pension'), kind('VCT', 'VCT'), kind('Shares', 'Company shares')])
    .toEqual(['Cash ISAs', 'Investment ISAs', 'Funds outside ISAs', 'Cash savings', 'Pension', 'VCT', 'Company shares'])
  expect([kind('ISA', 'Not set'), kind('', 'Not set')]).toEqual(['ISA', 'Not set'])
})
it('keeps a place on Overview for someone who showed only the account types', () => {
  const only = { order: ['total', 'types', 'assets', 'tax'], hidden: ['assets'] }
  expect(joined(only)).toEqual({ order: ['total', 'assets', 'tax'], hidden: [] })
  for (const same of [{ order: ['assets', 'types'], hidden: [] }, { order: ['assets', 'types'], hidden: ['assets', 'types'] }, { order: ['assets'], hidden: ['assets'] }]) expect(joined(same)).toBe(same)
  expect(joined(undefined)).toBeUndefined()
})

it('keeps the £10,000 limit after pension money is taken flexibly', () => {
  expect(allowanceFor(150_000, 140_000, true)).toBe(10_000)
  expect(allowanceFor(900_000, 250_000, true)).toBe(10_000)
  expect(allowanceFor(150_000, 140_000)).toBe(60_000)
})
it('lists every rule with an official page, and says when they are due a check', () => {
  const all = Object.values(RULEBOOK)
  expect(all.length).toBeGreaterThan(30)
  for (const r of all) { expect(r.link, r.rule).toMatch(/^https:\/\/(www\.gov\.uk|www\.fscs\.org\.uk)\//); expect(r.rule, r.rule).not.toMatch(/NaN|undefined|XXX/) }
  const cited = Object.keys(HELP).flatMap((id) => topicOf(id as HelpId).rules ?? [])
  expect(Object.keys(RULEBOOK).filter((r) => !cited.includes(r as never))).toEqual([])
  const d = (y: number, m: number, n: number) => Date.UTC(y, m - 1, n) / 86_400_000
  expect([rulesDue(d(2027, 4, 5)), rulesDue(d(2027, 4, 6))]).toEqual([false, true])
})
it('puts the last day to ask the scheme to pay a pension charge in the calendar', () => {
  const s = { ...sheet(), pay: { holder: 'Alex', slips: [], past: [{ year: '2025/26', allowance: 10_000, over: 5_000, charge: 2_250 }, { year: '2024/25', allowance: 60_000, over: 0, charge: 0 }] } }
  const found = entries(s, [], [], Date.UTC(2026, 11, 1) / 86_400_000, Date.UTC(2028, 11, 1) / 86_400_000).filter((e) => e.id.startsWith('scheme-'))
  expect(found.map((e) => new Date(e.day * 86_400_000).toISOString().slice(0, 10))).toEqual(['2027-01-31'])
  // Only a charge over £2,000, on more than the full £60,000, gives the later date.
  const more = { ...s, pay: { ...s.pay, past: [{ year: '2025/26', allowance: 10_000, over: 55_000, charge: 24_750 }] } }
  expect(entries(more, [], [], Date.UTC(2026, 11, 1) / 86_400_000, Date.UTC(2028, 11, 1) / 86_400_000).filter((e) => e.id.startsWith('scheme-')).map((e) => new Date(e.day * 86_400_000).toISOString().slice(0, 10))).toEqual(['2027-07-31'])
})

describe('gifts from spare income', () => {
  const s = sheet(), items = valueHoldings(s, {}), gift = s.gifts.find((g) => g.exempt)!, year = taxYearOf(gift.day), now = taxYearOf(DAY)
  it('takes tax and National Insurance off income, and counts tax-free income', () => {
    const n = netIncome(s, items, 'Alex', now, DAY)
    expect(n.estimate).toBe(true)
    expect(n.parts.map((p) => p.name)).toEqual(['Pay', 'Interest', 'Dividends', 'Tax-free interest and dividends'])
    expect(n.net).toBeCloseTo(n.parts.reduce((a, p) => a + p.value, 0) - n.tax - n.ni, 6)
    // Pay of 91,000: 8% from 12,570 to 50,270, then 2%. The tax taken is the sheet's own figure.
    const past = netIncome(s, items, 'Alex', '2024/25', DAY)
    expect(past.ni).toBeCloseTo(37_700 * 0.08 + 40_730 * 0.02, 6)
    expect(past.tax).toBeGreaterThanOrEqual(23_900)
    expect(past.missing).toEqual([])
    expect(netIncome(s, items, 'Alex', '2025/26', DAY).missing).toEqual(['Bank A'])
    expect(netIncome(s, items, 'Alex', '2019/20', DAY).missing).toEqual(['the whole year'])
  })
  it('gives no answer until living costs are typed, and counts gifts only for their giver', () => {
    const empty = spareOf(s, items, {}, 'Alex', year, DAY)
    expect([empty.costs, empty.left, empty.room, empty.given]).toEqual([null, null, null, 0])
    const facts = (by: string, bills: number) => ({ givers: { [giftKey(gift)]: by }, spare: { [spareKey(year, 'Alex')]: { net: 50_000, costs: { bills, other: 10_000 } } } })
    expect(spareOf(s, items, facts('Alex', 30_000), 'Alex', year, DAY)).toMatchObject({ net: 50_000, typed: true, costs: 40_000, left: 10_000, given: 4_000, room: 6_000 })
    expect(spareOf(s, items, facts('Both', 38_000), 'Alex', year, DAY)).toMatchObject({ given: 2_000, room: 0 })
    expect(spareOf(s, items, facts('Sam', 45_000), 'Alex', year, DAY)).toMatchObject({ given: 0, room: -5_000 })
    // Nothing spent is an answer. An empty box is not.
    expect(spareOf(s, items, { spare: { [spareKey(year, 'Alex')]: { costs: { other: 0 } } } }, 'Alex', year, DAY).costs).toBe(0)
  })
  it('lists this year and the years with regular gifts, newest first', () => {
    expect(spareYears(s, DAY)).toEqual([...new Set([now, year])].sort().reverse())
    expect(regularGifts(s, year)).toEqual([gift])
  })
  it('writes a record that says what is missing', () => {
    const text = spareRecord({ ...s, gifts: [{ ...gift, item: 'Rent, "x"' }] }, items, {}, ['Alex', 'Sam'], DAY)
    expect(text).toContain('Living costs,Total,Not entered')
    expect(text).toContain('Nobody is set as the giver')
    expect(text).toContain('"Robin: Rent, ""x"""')
    expect(text).not.toMatch(/NaN|undefined/)
  })
})

describe('planning a sale of company shares', () => {
  const on = (t: string) => Date.parse(`${t}T00:00:00Z`) / 86_400_000
  const pool = { shares: 1_000, cost: 100_000, price: 150 }, now = on('2027-01-04') // a Monday
  const none = { other: 0, interest: 0, dividends: 0 }, high = { other: 200_000, interest: 0, dividends: 0 }
  const run = (change: Partial<SalePlan>, p = pool, earns = high) => planSales(p, { ...startingSale(), ...change }, earns, now)
  it('takes the average cost from the pool and taxes the gain', () => {
    const r = run({ part: 0.5 })
    expect(r).toMatchObject({ sold: 500, proceeds: 75_000, gain: 25_000, held: 500, losses: 0 })
    expect(r.tax).toBeCloseTo((25_000 - 3_000) * 0.24, 6)
    expect(run({ part: 0.5 }, pool, none).tax).toBeCloseTo(22_000 * 0.18, 6)
  })
  it('matches shares that vest within 30 days before using the pool, and no later ones', () => {
    const r = run({ part: 0.5, vests: [{ day: now + 30, shares: 100 }, { day: now + 31, shares: 100 }] }).sales[0]
    expect(r).toMatchObject({ matched: 100, cost: 100 * 150 + 400 * 100, gain: 20_000 })
    expect(run({ part: 0.5, vests: [{ day: now, shares: 100 }] }).sales[0].matched).toBe(100)
    // One batch of new shares can be matched only once, and the rest joins the pool.
    const two = run({ part: 0.2, sales: 2, every: 'month', vests: [{ day: now + 20, shares: 150 }] })
    expect(two.sales.map((s) => s.matched)).toEqual([100, 0])
    expect(two.sales[1].cost).toBeCloseTo((100 * (100_000 + 50 * 150)) / 1_050, 6)
    expect(two.held).toBe(950)
  })
  it('keeps a loss for later, and uses earlier losses only down to the tax-free amount', () => {
    const loss = run({ part: 0.5 }, { ...pool, cost: 200_000 })
    expect(loss).toMatchObject({ gain: -25_000, tax: 0, losses: 25_000 })
    expect(run({ part: 0.5, losses: 40_000 })).toMatchObject({ tax: 0, losses: 18_000 })
    expect(run({ part: 0.02, losses: 5_000 })).toMatchObject({ gain: 1_000, tax: 0, losses: 5_000 })
  })
  it('gives each tax year its own tax-free amount, and sells every share once', () => {
    const r = run({ part: 0.33, sales: 4, every: 'quarter' })
    expect(r.years.map((y) => y.taxYear)).toEqual(['2026/27', '2027/28'])
    expect(r.sales.reduce((a, s) => a + s.shares, 0)).toBe(330)
    expect(r.tax).toBeCloseTo((330 * 50 - 6_000) * 0.24, 6)
  })
  it('moves the price in even steps, and a single sale is at today’s price', () => {
    const r = run({ part: 1, sales: 3, every: 'year', drift: -0.4 })
    expect(r.sales[0].price).toBe(150)
    expect(r.sales[2].price).toBeCloseTo(90, 6)
    expect(run({ part: 1, drift: -0.4 }).sales[0].price).toBe(150)
  })
  it('skips weekends and dates when sales are not allowed', () => {
    expect(openDay(on('2027-01-09'), [])).toBe(on('2027-01-11'))
    expect(openDay(on('2027-01-08'), [{ from: on('2027-01-07'), to: on('2027-01-08') }])).toBe(on('2027-01-11'))
    expect(openDay(on('2027-01-08'), [{ from: on('2027-01-11'), to: on('2027-01-12') }, { from: on('2027-01-07'), to: on('2027-01-10') }])).toBe(on('2027-01-13'))
    expect(run({ closed: [{ from: now, to: now + 1 }] }).sales[0]).toMatchObject({ day: now + 2, moved: now })
    // The end of a long month stays in the next one.
    expect(run({ sales: 2, every: 'month', start: on('2027-03-31') }).sales[1].day).toBe(on('2027-04-30'))
  })
  it('shows the share of everything, and how much brings it within a limit', () => {
    const half = run({ part: 0.5 }, { ...pool, cost: 150_000 })
    expect(shareOf(pool, half, 150_000, 600_000)).toEqual({ now: 0.25, after: 0.125 })
    expect([partFor(0.1, 150_000, 600_000), partFor(0.25, 150_000, 600_000)]).toEqual([0.6, null])
  })
  it('reads shares still to vest from the sheet, and does without the tab', () => {
    const s = sheet()
    expect(s.vesting.map((v) => v.shares)).toEqual([21, 25])
    expect(s.vesting[1].day - s.vesting[0].day).toBe(90)
    const { Vesting: _, ...rest } = demoSheet()
    expect(parseSheet(rest as any).vesting).toEqual([])
  })
  it('reads prices, results and the trading window, and does without the tab', () => {
    const m = sheet().market!
    expect(m).toMatchObject({ now: 180, high: 240, low: 150, yearAgo: 200, index: 'Market index M', indexYear: 0.08 })
    expect(m.quarters).toHaveLength(21)
    expect(m.quarters[0].day).toBeLessThan(m.quarters[20].day)
    expect(m.results.at(-1)).toMatchObject({ sure: false, move: null })
    const { Prices: _, ...rest } = demoSheet()
    expect(parseSheet(rest as any).market).toBeNull()
    // Google may return errors in place of prices. The rest still shows.
    const broken = demoSheet(); broken.Prices = broken.Prices.map((r) => r.map((c, i) => (i === 1 && typeof c === 'number' ? '#N/A' : c)))
    expect(parseSheet(broken).market).toMatchObject({ now: null, high: null, windowCloses: null, quarters: [] })
  })
  it('measures past changes over whole quarters only', () => {
    const q = (prices: number[]) => prices.map((price, i) => ({ day: now + Math.round(i * 91.3), price }))
    const list = q([100, 110, 99, 99, 198, 99, 99, 99, 99])
    expect(swings(list, 1)).toMatchObject({ count: 8, falls: 2, worst: -0.5, best: 1 })
    expect(swings(list, 1)!.typical).toBeCloseTo(0.05, 6)
    expect(swings(list.slice(0, 8), 1)).toBeNull()
    // A missing quarter must not turn a six-month change into a three-month one.
    expect(swings(list.filter((_, i) => i !== 4), 1)).toBeNull()
  })
  it('reads weekly prices, puts them on one footing after a split, and measures changes over weeks', () => {
    const on = (d: number) => new Date(d * 86_400_000).toISOString().slice(0, 10)
    const reply = (rows: [number, number, number][]) => ({ 'Weekly Adjusted Time Series': Object.fromEntries(rows.map(([d, close, adjusted]) => [on(d), { '4. close': String(close), '5. adjusted close': String(adjusted) }])) })
    // A two for one split between the first two weeks, and a small dividend later that must not count as one.
    expect(readWeekly(reply([[now, 60, 60], [now - 7, 55, 54.5], [now - 14, 100, 49.5], [now - 3000, 10, 5]])).map((p) => [p.day - now, Math.round(p.price)])).toEqual([[-14, 50], [-7, 55], [0, 60]])
    const weeks = Array.from({ length: 40 }, (_, i) => ({ day: now + i * 7, price: 100 * 1.01 ** i }))
    expect(swings(weeks, 13, 7)).toMatchObject({ count: 27, falls: 0, typical: expect.closeTo(1.01 ** 13 - 1, 6) })
    expect(swings(weeks.filter((_, i) => i !== 20), 13, 7)!.count).toBeLessThan(27)
  })
  it('carries the price key between devices, lets a removal win, and never shares it', () => {
    const d = (key: string, at: number): AppData => ({ ...emptyAppData(), priceKey: { key, at } })
    expect(merge(emptyAppData(), d('SECRET', 1)).priceKey?.key).toBe('SECRET')
    expect(merge(d('SECRET', 1), d('', 2)).priceKey?.key).toBe('')
    expect(JSON.stringify(toShare(d('SECRET', 1), 'Alex'))).not.toContain('SECRET')
    expect(migrate({ schema: 9, layouts: {} })).toEqual(emptyAppData())
  })
  it('explains a refusal without repeating the key, and asks for prices only when they are due', () => {
    for (const reply of [{ Information: 'We have detected your API key as SECRET' }, { Note: 'SECRET' }, { 'Error Message': 'SECRET' }, null, { 'Weekly Adjusted Time Series': {} }]) {
      let said = ''
      try { readWeekly(reply) } catch (e) { said = (e as Error).message }
      expect(said).toMatch(/^Alpha Vantage/)
      expect(said).not.toContain('SECRET')
    }
    const w = { symbol: 'DEMO', points: [{ day: now - 7, price: 1 }], readAt: 0 }, DAY = 86_400_000
    expect(weeklyDue(undefined, 'DEMO', now)).toBe(true)
    expect(weeklyDue(w, 'OTHER', now, DAY / 2)).toBe(true)
    expect(weeklyDue(w, 'DEMO', now, 2 * DAY)).toBe(true)
    expect(weeklyDue(w, 'DEMO', now, DAY / 2)).toBe(false)
    expect(weeklyDue(w, 'DEMO', now - 1, 2 * DAY)).toBe(false)
  })
  it('finds sales close to results or after the window closes', () => {
    const m = { ...sheet().market!, windowCloses: now + 10, results: [{ day: now - 90, name: 'a', sure: true, move: -0.2 }, { day: now + 35, name: 'b', sure: false, move: null }] }
    const { sales } = run({ sales: 3, every: 'month' })
    expect(nearResults(sales, m, now).map((s) => s.day)).toEqual([sales[1].day])
    expect(afterWindow(sales, m)).toHaveLength(2)
    expect(nextResults(m, now)?.name).toBe('b')
    expect(nextResults(m, now + 36)).toBeNull()
    expect(afterResults(m.results)).toBeNull()
    expect(afterResults([0.1, -0.2, 0.05, -0.01].map((move, day) => ({ day, name: '', sure: true, move })))).toEqual({ typical: expect.closeTo(0.075, 6), largest: -0.2, count: 4 })
  })
  it('needs the count, cost and price from the sheet, and is not in the shared copy', () => {
    expect(poolOf(sheet())).toEqual({ shares: 500, cost: 81_000, price: 140 })
    expect(poolOf({ ...sheet(), sharePrice: null })).toBeNull()
    const sale = { ...startingSale(), at: 5 }, data = merge({ ...emptyAppData(), sale }, emptyAppData())
    expect(data.sale).toEqual(sale)
    expect(toShare(data, 'A')).not.toHaveProperty('sale')
  })
})

describe('limit bars', () => {
  it('leave room to see the limit, in pounds as well as shares', () => {
    expect(24_000 / meterEnd(24_000, 120_000)).toBeCloseTo(0.16)
    expect(120_000 / meterEnd(24_000, 120_000)).toBeCloseTo(0.8)
    expect(120_000 / meterEnd(150_000, 120_000)).toBeCloseTo(0.64)
    expect(meterEnd(0.1, 0.9)).toBe(1)
    expect(meterEnd(0, 0)).toBe(1)
  })
})
