import type { Day } from './format'
import { passiveIncome } from './income'
import { latest, taxYearOf } from './pay'
import type { GiftMade, Sheet } from './sheet'
import { personalTax, RULES } from './tax'
import { interestToEnter } from './taxreturn'
import { sum, type Valued } from './wealth'

/** The kinds of spending HMRC's form IHT403 asks about, so the record can be copied straight onto it. */
export const COSTS = [
  ['mortgage', 'Mortgage or rent'], ['insurance', 'Insurance'], ['bills', 'Household bills'], ['council', 'Council Tax'], ['travel', 'Travel'],
  ['fun', 'Entertainment'], ['holidays', 'Holidays'], ['care', 'Nursing home fees'], ['other', 'Other, or everything together'],
] as const
export type Cost = (typeof COSTS)[number][0]
/** What someone types for one person and tax year. "net" replaces the app's own figure for income after tax. */
export interface SpareYear { net?: number; costs?: Partial<Record<Cost, number>> }
export const BOTH = 'Both'
export interface SpareFacts {
  /** By "tax year|person". */
  spare?: Record<string, SpareYear>
  /** Who made each regular gift, by giftKey: a name, or BOTH for half each. */
  givers?: Record<string, string>
}
export const spareKey = (year: string, who: string) => `${year}|${who}`
export const giftKey = (g: GiftMade) => `${g.to}|${g.item}|${g.day}|${g.amount}`

export interface NetIncome {
  parts: { name: string; value: number }[]
  tax: number
  ni: number
  net: number
  /** A full year at today's pay, balances and rates, not a finished year. */
  estimate: boolean
  /** Providers whose interest for the year is not on the sheet, so income is too low. */
  missing: string[]
}

const insurance = (pay: number) => Math.max(0, Math.min(pay, RULES.ni.upper) - RULES.allowance) * RULES.ni.rates[0] + Math.max(0, pay - RULES.ni.upper) * RULES.ni.rates[1]

/** Income for one person in one tax year, after Income Tax and National Insurance. HMRC tests gifts against income after tax, tax-free income included. */
export function netIncome(sheet: Sheet, items: Valued[], who: string, year: string, day: Day): NetIncome {
  const t = sheet.taxReturns, person = t?.people.find((p) => p.name === who), at = person?.years.indexOf(year) ?? -1
  const line = (is: RegExp) => { const v = person?.lines.find((l) => is.test(l.label))?.values[at]; return typeof v === 'number' ? v : 0 }
  const estimate = year === taxYearOf(day)
  let pay: number, interest: number, dividends: number, free: number, taken: number | null = null, missing: string[] = []
  if (estimate) {
    const streams = passiveIncome(sheet, items, day, who), of = (taxFree: boolean, dividend: boolean) => sum(streams.filter((s) => s.taxFree === taxFree && s.key.startsWith('div-') === dividend), (s) => s.yearly)
    pay = sheet.pay?.holder === who ? latest(sheet.pay).taxable : 0
    interest = of(false, false); dividends = of(false, true); free = of(true, false) + of(true, true)
  } else {
    pay = line(/^pay\b/i)
    taken = line(/^tax taken from pay/i) || null
    interest = line(/^uk interest$/i) + line(/^foreign interest/i)
    dividends = line(/^total taxable dividends$/i)
    const mine = new Set(sheet.payers.filter((p) => p.holder === who && /^tax-free/i.test(p.tax)).map((p) => p.name))
    free = sum(sheet.dividends.filter((d) => mine.has(d.holding) && taxYearOf(d.day) === year), (d) => d.amount)
    missing = at < 0 ? ['the whole year'] : t ? interestToEnter(t, who, year).map((r) => r.provider) : []
  }
  const all = personalTax({ other: pay, interest, dividends }).income
  // The tax really taken from pay is used when the sheet has it, plus the app's estimate for the rest.
  const tax = taken == null ? all : taken + Math.max(0, all - personalTax({ other: pay, interest: 0, dividends: 0 }).income)
  const ni = insurance(pay)
  const parts = [{ name: 'Pay', value: pay }, { name: 'Interest', value: interest }, { name: 'Dividends', value: dividends }, { name: 'Tax-free interest and dividends', value: free }].filter((p) => p.value > 0)
  return { parts, tax, ni, net: sum(parts, (p) => p.value) - tax - ni, estimate, missing }
}

export interface Spare {
  income: NetIncome
  /** Income after tax: the typed figure where there is one. */
  net: number
  typed: boolean
  /** Living costs, or null when nothing has been typed. */
  costs: number | null
  /** Income left after living costs, or null without them. */
  left: number | null
  gifts: { gift: GiftMade; share: number }[]
  given: number
  /** What more could be given, or a minus figure for gifts that income did not cover. */
  room: number | null
}

export const regularGifts = (sheet: Sheet, year: string) => sheet.gifts.filter((g) => g.exempt && taxYearOf(g.day) === year)

export function spareOf(sheet: Sheet, items: Valued[], facts: SpareFacts, who: string, year: string, day: Day): Spare {
  const own = facts.spare?.[spareKey(year, who)], income = netIncome(sheet, items, who, year, day)
  const values = Object.values(own?.costs ?? {}), costs = values.length ? sum(values, (n) => n) : null
  const net = own?.net ?? income.net, left = costs == null ? null : net - costs
  const gifts = regularGifts(sheet, year).flatMap((gift) => { const by = facts.givers?.[giftKey(gift)]; return by === who ? [{ gift, share: gift.amount }] : by === BOTH ? [{ gift, share: gift.amount / 2 }] : [] })
  const given = sum(gifts, (g) => g.share)
  return { income, net, typed: own?.net != null, costs, left, gifts, given, room: left == null ? null : left - given }
}

/** This tax year, then earlier ones with a regular gift, newest first. HMRC looks back seven years. */
export function spareYears(sheet: Sheet, day: Day) {
  const now = taxYearOf(day), first = +now.slice(0, 4) - 7
  return [...new Set([now, ...sheet.gifts.filter((g) => g.exempt && g.day <= day).map((g) => taxYearOf(g.day))])].filter((y) => +y.slice(0, 4) >= first).sort().reverse()
}

/** Quotes what needs it. Words that a spreadsheet would run as a formula get an apostrophe in front. */
const cell = (v: string | number) => {
  if (typeof v === 'number') return v.toFixed(2)
  const t = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
}

/** The record the family would need, as a file any spreadsheet opens. */
export function spareRecord(sheet: Sheet, items: Valued[], facts: SpareFacts, people: string[], day: Day) {
  const rows: (string | number)[][] = [['Tax year', 'Person', 'Kind', 'Line', 'Amount', 'Note']]
  for (const year of spareYears(sheet, day)) for (const who of people) {
    const s = spareOf(sheet, items, facts, who, year, day), add = (kind: string, name: string, amount: number | string, note = '') => rows.push([year, who, kind, name, amount, note])
    for (const p of s.income.parts) add('Income', p.name, p.value, s.income.estimate ? 'Estimate for a full year' : 'From the sheet')
    add('Income', 'Income Tax', -s.income.tax, 'Partly estimated')
    if (s.income.ni) add('Income', 'National Insurance', -s.income.ni, 'Estimate')
    add('Income', 'Income after tax', s.net, s.typed ? 'Typed in, used instead of the lines above' : s.income.missing.length ? `Not complete. Missing: ${s.income.missing.join(', ')}` : '')
    const costs = facts.spare?.[spareKey(year, who)]?.costs
    for (const [id, name] of COSTS) if (costs?.[id] != null) add('Living costs', name, costs[id]!)
    add('Living costs', 'Total', s.costs ?? 'Not entered')
    for (const { gift, share } of s.gifts) add('Regular gift', `${gift.to}: ${gift.item}`, share, `${new Date(gift.day * 86_400_000).toISOString().slice(0, 10)}${gift.dateUnsure ? ' at the latest' : ''}${share < gift.amount ? ', half of a gift from both' : ''}`)
    add('Result', 'Left after living costs and regular gifts', s.room ?? 'Not known')
  }
  for (const g of sheet.gifts.filter((x) => x.exempt && !facts.givers?.[giftKey(x)])) rows.push([taxYearOf(g.day), 'Not set', 'Regular gift', `${g.to}: ${g.item}`, g.amount, 'Nobody is set as the giver'])
  return rows.map((r) => r.map(cell).join(',')).join('\r\n')
}
