import { fromSheetDay, type Day } from './format'
import { parseBoxes, type Boxes } from './boxes'
import type { Market, Result } from './prices'
import { parsePay, type Choices, type Pay } from './pay'
import { parseTaxReturn, type TaxReturns } from './taxreturn'

/** Raw cells exactly as Google returns them (unformatted values, dates as serial numbers). */
export type Cell = string | number | boolean | null | undefined
export type RawSheet = Record<string, Cell[][]>

/** Which tabs to read. The share pool tab is found by its ending, because its name includes the company. */
export const TABS: Record<string, { find: (title: string) => boolean; cells: string }> = {
  'Our Portfolio': { find: (t) => t === 'Our Portfolio', cells: 'A1:P300' },
  History: { find: (t) => t === 'History', cells: 'A1:I5000' },
  Dashboard: { find: (t) => t === 'Dashboard', cells: 'A1:L80' },
  Assumptions: { find: (t) => t === 'Assumptions', cells: 'A1:G120' },
  VCT: { find: (t) => t === 'VCT', cells: 'A1:C80' },
  Dividends: { find: (t) => t === 'Dividends', cells: 'A1:P1000' },
  'Tax Return': { find: (t) => t === 'Tax Return', cells: 'A1:I200' },
  'Return Boxes': { find: (t) => t === 'Return Boxes', cells: 'A1:I200' },
  Pay: { find: (t) => t === 'Pay', cells: 'A1:M400' },
  'Change Log': { find: (t) => t === 'Change Log', cells: 'A1:I3000' },
  'Share pool': { find: (t) => / CGT$/.test(t), cells: 'A1:C40' },
  Vesting: { find: (t) => / vesting$/i.test(t), cells: 'A1:D60' },
  Prices: { find: (t) => / prices$/i.test(t), cells: 'A1:J60' },
}
/** Gift tabs are named after the person, so any one-word tab not listed above may be one. parseSheet keeps only those with the right headings. */
export const GIFTS = 'Gifts: '
export const giftTab = (title: string) => (/^[A-Z][a-z]+$/.test(title) && !Object.values(TABS).some((t) => t.find(title)) ? { name: GIFTS + title, cells: 'A1:J80' } : null)
const REQUIRED = ['Our Portfolio', 'History']

export interface Holding {
  key: string
  /** Its row on Our Portfolio, counted from 0, so an edit can find it again. */
  row: number
  institute: string
  account: string
  type: string
  holder: string
  assetClass: string
  /** null when the sheet shows an error or no number. */
  amount: number | null
  matures: Day | null
  rate: number | null
  updated: Day | null
  paidIn: number | null
  /** Monthly, Yearly or At maturity, or '' when the sheet does not say. */
  pays: string
}
export interface HistoryRow { key: string; day: Day; value: number; flow: number }
/** The amount is only there for a bill. */
export interface KeyDate { event: string; day: Day; amount?: number }
export interface Dividend { holding: string; day: Day; amount: number; taxYear: string; estimated: boolean; row: number }
/** A final salary or State Pension: an income for life, so it has no value to add to the total. */
export interface PensionIncome { name: string; holder: string; yearly: number | null; from: string; note: string }
/** One row of the Change Log. */
export interface Logged { day: Day; tab: string; cell: string; item: string; from: Cell; to: Cell; by: string }
/** Who owns each holding on the Dividends tab, and how it is taxed. */
export interface Payer { name: string; holder: string; tax: string }
export interface Vct {
  invested: number | null
  value: number | null
  dividends: number | null
  returnBefore: number | null
  returnAfter: number | null
  relief: number | null
  holdUntil: Day | null
}
/** A row on a gift tab marked "not a gift", such as a child's own trust fund. It is shown, and never counted. */
export interface Reference { to: string; item: string; day: Day; amount: number }
/** Money given to family. Exempt ones are marked as normal expenditure out of income on the sheet. */
export interface GiftMade { to: string; item: string; day: Day; amount: number; exempt: boolean; dateUnsure: boolean }
/** What a fund account is made of, from the Assumptions tab. Shares of 1, or undefined when not given. */
export interface Inside { account: string; holder: string; shares?: number; bonds?: number; dollars?: number; source: string }
export interface Sheet {
  holdings: Holding[]
  history: HistoryRow[]
  keyDates: KeyDate[]
  /** The total on the sheet's own Dashboard, or null when it shows an error. */
  sheetTotal: number | null
  dividends: Dividend[]
  payers: Payer[]
  gifts: GiftMade[]
  /** Kept apart from the gifts, so nothing that adds up gifts can include them. */
  notGifts: Reference[]
  pensions: PensionIncome[]
  /** The home's value from the Assumptions tab, or null. It is never part of total wealth. */
  home: number | null
  inside: Inside[]
  taxReturns: TaxReturns | null
  /** The return set out by form and box, or null when the sheet has no Return Boxes tab. */
  boxes: Boxes | null
  /** Payslip totals and pension contributions, or null when the sheet has no Pay tab. */
  pay: Pay | null
  /** Workplace pension percentages and what the company adds, by holder. */
  choices: Record<string, Choices>
  vct: Vct | null
  /** Pooled cost of the company shares, used for the gain or loss. */
  shareCost: number | null
  /** Company shares held, and today's price of one in pounds. */
  shareCount: number | null
  sharePrice: number | null
  /** Company shares still to vest, after an estimate of those sold to pay the tax. */
  vesting: { day: Day; shares: number }[]
  /** Price facts for the company shares, or null without a prices tab. */
  market: Market | null
  /** The newest changes first. */
  log: Logged[]
  staleAfterDays: number
  maturingWithinDays: number
}

export class SheetProblem extends Error {}

export const text = (c: Cell) => (c == null ? '' : String(c).trim())
const num = (c: Cell) => (typeof c === 'number' && Number.isFinite(c) ? c : null)
const day = (c: Cell) => (typeof c === 'number' && c > 0 ? fromSheetDay(c) : null)
const keyOf = (institute: string, account: string, type: string, holder: string) =>
  [institute, account, type, holder].map((s) => s.toLowerCase()).join('|')

/** Finds columns by their heading, so moving a column in the sheet does not mix up figures. */
export function table(rows: Cell[][], tab: string, needed: string[]) {
  const at = rows.findIndex((r) => needed.every((n) => r.some((c) => text(c) === n)))
  if (at < 0) throw new SheetProblem(`The ${tab} tab has changed. The app needs these column headings: ${needed.join(', ')}.`)
  const head = rows[at].map(text)
  const col = (r: Cell[], name: string) => {
    const i = head.indexOf(name)
    return i < 0 ? undefined : r[i]
  }
  return { body: rows.slice(at + 1), col, head, at }
}

export function findLabel(rows: Cell[][], label: string) {
  for (let r = 0; r < rows.length; r++) {
    const c = rows[r].findIndex((x) => text(x) === label)
    if (c >= 0) return { r, c }
  }
  return null
}

export function parseSheet(raw: RawSheet): Sheet {
  for (const tab of REQUIRED) if (!raw[tab]) throw new SheetProblem(`This sheet has no ${tab} tab. Check that you chose the right file.`)

  const p = table(raw['Our Portfolio'], 'Our Portfolio', ['Institute', 'Account', 'Type', 'Holder', 'Amount'])
  const holdings: Holding[] = []
  const seen = new Set<string>()
  for (const [i, r] of p.body.entries()) {
    const [institute, account, type, holder] = ['Institute', 'Account', 'Type', 'Holder'].map((h) => text(p.col(r, h)))
    if (!institute && !account) continue // totals and notes below the table
    let key = keyOf(institute, account, type, holder)
    while (seen.has(key)) key += '+'
    seen.add(key)
    const amount = p.col(r, 'Amount')
    holdings.push({
      key, row: p.at + 1 + i, institute, account, type, holder,
      assetClass: text(p.col(r, 'Asset class')) || 'Not set',
      amount: text(amount) === '' ? 0 : num(amount),
      matures: day(p.col(r, 'Maturing')),
      rate: num(p.col(r, 'Fixed Interest')),
      updated: day(p.col(r, 'Last updated')),
      paidIn: num(p.col(r, 'Paid in')),
      pays: text(p.col(r, 'Interest paid')),
    })
  }
  if (!holdings.length) throw new SheetProblem('The Our Portfolio tab has no holdings to show.')

  const h = table(raw.History, 'History', ['Date', 'Institute', 'Account', 'Type', 'Holder', 'Value'])
  const history: HistoryRow[] = []
  const perDay = new Set<string>()
  for (const r of h.body) {
    const d = day(h.col(r, 'Date'))
    const value = num(h.col(r, 'Value'))
    if (d == null || value == null) continue
    let key = keyOf(text(h.col(r, 'Institute')), text(h.col(r, 'Account')), text(h.col(r, 'Type')), text(h.col(r, 'Holder')))
    while (perDay.has(`${d}|${key}`)) key += '+'
    perDay.add(`${d}|${key}`)
    history.push({ key, day: d, value, flow: num(h.col(r, 'Money in or out since last snapshot')) ?? 0 })
  }

  const dash = raw.Dashboard ?? []
  const total = findLabel(dash, 'Total wealth')
  const dates = findLabel(dash, 'Key dates')
  const keyDates: KeyDate[] = []
  if (dates) {
    const dateCol = (dash[dates.r + 1] ?? []).findIndex((c, i) => i >= dates.c && text(c) === 'Date')
    if (dateCol >= 0) {
      for (const r of dash.slice(dates.r + 2)) {
        const event = text(r[dates.c])
        const d = day(r[dateCol])
        if (!event || d == null) break
        const amount = r.slice(dates.c + 1, dateCol).map(num).find((n) => n != null)
        keyDates.push(amount ? { event, day: d, amount } : { event, day: d })
      }
    }
  }

  const dividends: Dividend[] = []
  if (raw.Dividends?.length) {
    const d = table(raw.Dividends, 'Dividends', ['Holding', 'Payment date', 'Amount used (£)'])
    for (const [i, r] of d.body.entries()) {
      const when = day(d.col(r, 'Payment date'))
      const amount = num(d.col(r, 'Amount used (£)'))
      if (when == null || amount == null) continue
      dividends.push({ holding: text(d.col(r, 'Holding')), day: when, amount, taxYear: text(d.col(r, 'Tax year')), estimated: text(d.col(r, 'Status')) === 'Estimated', row: d.at + 1 + i })
    }
  }

  const payers: Payer[] = []
  const about = findLabel(raw.Dividends ?? [], 'Tax treatment')
  if (about) {
    const t = table(raw.Dividends.slice(about.r), 'Dividends', ['Holding', 'Holder', 'Tax treatment'])
    for (const r of t.body) {
      const name = text(t.col(r, 'Holding'))
      if (!name) break
      payers.push({ name, holder: text(t.col(r, 'Holder')), tax: text(t.col(r, 'Tax treatment')) })
    }
  }

  const beside = (rows: Cell[][] | undefined, label: string) => rows?.find((r) => text(r[0]) === label)?.[1]
  const v = raw.VCT
  const vct: Vct | null = v?.length ? {
    invested: num(beside(v, 'Amount invested')),
    value: num(beside(v, 'Current value')),
    dividends: num(beside(v, 'Dividends received')),
    returnBefore: num(beside(v, 'Total return before tax relief')),
    returnAfter: num(beside(v, 'Total return including tax relief')),
    relief: num(beside(v, 'Income tax relief claimed')),
    holdUntil: day(beside(v, 'Holding period ends')),
  } : null

  const pensions: PensionIncome[] = []
  const a = raw.Assumptions ?? []
  const section = findLabel(a, 'Pensions that pay an income')
  if (section) {
    const t = table(a.slice(section.r + 1), 'Assumptions', ['Pension', 'Holder', 'Yearly amount'])
    for (const r of t.body) {
      const name = text(t.col(r, 'Pension'))
      if (!name) break // the section ends at the first empty row
      pensions.push({ name, holder: text(t.col(r, 'Holder')), yearly: num(t.col(r, 'Yearly amount')), from: text(t.col(r, 'Paid from age')), note: text(t.col(r, 'Note')) })
    }
  }

  let home: number | null = null
  const property = findLabel(a, 'Property')
  if (property) {
    const t = table(a.slice(property.r + 1), 'Assumptions', ['Property', 'Value'])
    for (const r of t.body) {
      const name = text(t.col(r, 'Property'))
      if (!name) break
      if (/^home$/i.test(name)) home = num(t.col(r, 'Value'))
    }
  }

  const inside: Inside[] = []
  const funds = findLabel(a, 'What is inside each fund')
  if (funds) {
    const t = table(a.slice(funds.r + 1), 'Assumptions', ['Fund account', 'Holder', 'In shares', 'In US dollars'])
    const part = (c: Cell) => { const n = num(c); return n != null && n >= 0 && n <= 1 ? n : undefined }
    for (const r of t.body) {
      const account = text(t.col(r, 'Fund account'))
      if (!account) break
      inside.push({ account, holder: text(t.col(r, 'Holder')), shares: part(t.col(r, 'In shares')), bonds: part(t.col(r, 'In bonds')), dollars: part(t.col(r, 'In US dollars')), source: text(t.col(r, 'Source')) })
    }
  }

  const choices: Record<string, Choices> = {}
  const offer = findLabel(a, 'Workplace pension choices')
  if (offer) {
    const t = table(a.slice(offer.r + 1), 'Assumptions', ['Own payment', 'Holder', 'Company match', 'From National Insurance', 'Chosen now'])
    for (const r of t.body) {
      const [own, match, extra] = ['Own payment', 'Company match', 'From National Insurance'].map((c) => num(t.col(r, c)))
      if (own == null) {
        // A last row can give the cash paid in place of the pension. Its "Chosen now" is Yes, or Switched with a date.
        const c = choices[text(t.col(r, 'Holder'))], rate = num(t.col(r, 'Company total')), said = text(t.col(r, 'Chosen now'))
        if (!/^cash instead of pension$/i.test(text(t.col(r, 'Own payment')))) break
        const d = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(said)
        if (c && rate != null && rate > 0 && rate < 1) c.cash = { rate, asked: /^(yes|switched)\b/i.test(said), since: d ? Date.UTC(+d[3], +d[2] - 1, +d[1]) / 86_400_000 : null }
        continue
      }
      if (match == null || own <= 0) continue
      const c = (choices[text(t.col(r, 'Holder'))] ??= { steps: [], perOwn: 0, chosen: 0 })
      c.steps.push({ own, match })
      if (/^yes$/i.test(text(t.col(r, 'Chosen now')))) { c.chosen = own; c.perOwn = (extra ?? 0) / own }
    }
    for (const [k, c] of Object.entries(choices)) if (c.chosen) c.steps.sort((x, y) => x.own - y.own); else delete choices[k]
  }

  const vesting: Sheet['vesting'] = []
  if (raw.Vesting?.length) {
    const t = table(raw.Vesting, 'vesting', ['Vesting date', 'Shares kept (estimate)'])
    for (const r of t.body) {
      const when = day(t.col(r, 'Vesting date')), shares = num(t.col(r, 'Shares kept (estimate)'))
      if (when != null && shares != null && shares > 0) vesting.push({ day: when, shares: Math.round(shares) })
    }
    vesting.sort((x, y) => x.day - y.day)
  }

  let market: Market | null = null
  if (raw.Prices?.length) {
    const at = (label: string) => beside(raw.Prices, label), quarters: Market['quarters'] = [], results: Result[] = []
    const q = table(raw.Prices, 'prices', ['Quarter end', 'Share price ($)']), r = table(raw.Prices, 'prices', ['Results date', 'Results', 'Status', 'Change'])
    for (const row of q.body) {
      const when = day(q.col(row, 'Quarter end')), price = num(q.col(row, 'Share price ($)'))
      if (when != null && price != null && price > 0) quarters.push({ day: when, price })
    }
    for (const row of r.body) {
      const when = day(r.col(row, 'Results date'))
      if (when != null) results.push({ day: when, name: text(r.col(row, 'Results')), sure: !/^expected/i.test(text(r.col(row, 'Status'))), move: num(r.col(row, 'Change')) })
    }
    market = {
      now: num(at('Price now ($)')), high: num(at('Highest in the past year ($)')), low: num(at('Lowest in the past year ($)')), yearAgo: num(at('Price a year ago ($)')),
      index: text(at('Market index')), symbol: text(at('Share symbol')).toUpperCase(), indexYear: num(at('Index change over the year')), windowCloses: day(at('Trading window closes')),
      quarters: quarters.sort((x, y) => x.day - y.day), results: results.sort((x, y) => x.day - y.day),
    }
  }

  const gifts: GiftMade[] = [], notGifts: Reference[] = []
  for (const [tab, rows] of Object.entries(raw)) {
    if (!tab.startsWith(GIFTS) || !['Date', 'Item', 'Amount'].every((n, i) => text(rows[0]?.[i]) === n)) continue
    for (const r of rows.slice(1)) {
      const amount = num(r[2])
      if (!text(r[0]) || amount == null) continue
      // Some rows give only a year. The latest day it could mean is used, so a gift is never dropped too soon.
      const year = Number(r[0]) >= 1990 && Number(r[0]) <= 2100 ? Number(r[0]) : null
      const when = year ? Date.UTC(year + 1, 3, 5) / 86_400_000 : day(r[0])
      if (when == null) continue
      if (r.some((c) => /\bnot a gift\b/i.test(text(c)))) { notGifts.push({ to: tab.slice(GIFTS.length), item: text(r[1]), day: when, amount }); continue }
      gifts.push({ to: tab.slice(GIFTS.length), item: text(r[1]), day: when, amount, exempt: r.some((c) => /normal expenditure/i.test(text(c))), dateUnsure: year != null })
    }
  }
  gifts.sort((x, y) => x.day - y.day)

  const log: Logged[] = []
  for (const r of (raw['Change Log'] ?? []).slice(1).reverse()) {
    const when = day(r[0])
    if (when != null) log.push({ day: when, tab: text(r[1]), cell: text(r[2]), item: text(r[3]), from: r[4], to: r[5], by: text(r[8]) })
    if (log.length === 40) break
  }

  const setting = (name: string, otherwise: number) => {
    const row = (raw.Assumptions ?? []).find((r) => text(r[0]) === name)
    return (row && num(row[1])) ?? otherwise
  }
  return {
    holdings, history, keyDates, dividends, payers, gifts, notGifts, pensions, home, inside, vct, log,
    taxReturns: parseTaxReturn(raw['Tax Return']), boxes: parseBoxes(raw['Return Boxes']),
    pay: parsePay(raw.Pay), choices,
    shareCost: num(beside(raw['Share pool'], 'Cost of the pool')), shareCount: num(beside(raw['Share pool'], 'Shares in the pool')), sharePrice: num(beside(raw['Share pool'], 'Share price now')),
    vesting, market,
    sheetTotal: total ? num(dash[total.r + 1]?.[total.c]) : null,
    staleAfterDays: setting('Value is out of date after (days)', 30),
    maturingWithinDays: setting('Highlight maturities within (days)', 90),
  }
}
