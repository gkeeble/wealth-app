import type { Day } from './format'
import type { Sheet } from './sheet'
import { sum, type Valued } from './wealth'

/** One source of money that arrives without work: interest at today's rate, or dividends paid in the last year. */
export interface Stream {
  key: string
  name: string
  provider: string
  holder: string
  kind: 'Fixed savings' | 'Easy access savings' | 'VCT dividends' | 'Share dividends' | 'Cash fund'
  yearly: number
  taxFree: boolean
  /** The day a fixed rate ends. */
  ends: Day | null
  rate: number | null
}

/** Growth that is only assumed is never counted, and nor is income that has not started. */
export function passiveIncome(sheet: Sheet, items: Valued[], day: Day, holder = ''): Stream[] {
  const interest = items.filter((h) => h.rate && h.value > 0 && (!holder || h.holder === holder)).map((h): Stream => ({
    key: h.key, name: h.account, provider: h.institute, holder: h.holder, kind: h.matures != null ? 'Fixed savings' : 'Easy access savings',
    yearly: h.value * h.rate!, taxFree: h.type === 'ISA', ends: h.matures, rate: h.rate,
  }))
  const paid = new Map<string, number>()
  for (const d of sheet.dividends) if (d.day <= day && d.day > day - 365) paid.set(d.holding, (paid.get(d.holding) ?? 0) + d.amount)
  const dividends = [...paid].map(([name, yearly]): Stream => {
    const about = sheet.payers.find((p) => p.name === name)
    const taxFree = /^tax-free/i.test(about?.tax ?? '')
    return {
      key: `div-${name}`, name, provider: name, holder: about?.holder ?? '', yearly, taxFree, ends: null, rate: null,
      kind: /\bvct\b/i.test(name) ? 'VCT dividends' : /interest/i.test(about?.tax ?? '') ? 'Cash fund' : 'Share dividends',
    }
  }).filter((d) => !holder || d.holder === holder)
  return [...interest, ...dividends].sort((a, b) => b.yearly - a.yearly)
}

export const yearlyTotal = (streams: Stream[]) => sum(streams, (s) => s.yearly)

const monthStart = (day: Day, by: number) => { const d = new Date(day * 86_400_000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + by, 1) / 86_400_000 }

export interface MonthOf { month: Day; value: number; parts: { name: string; value: number; day: Day; /** The key of the account, where it is one. */ account?: string }[] }

/** What matures in each of the next 12 months, this one included. */
export function maturingByMonth(items: Valued[], day: Day): MonthOf[] {
  return Array.from({ length: 12 }, (_, i) => {
    const from = monthStart(day, i), next = monthStart(day, i + 1)
    const parts = items.filter((h) => h.value > 0 && h.matures != null && h.matures >= Math.max(from, day) && h.matures < next).sort((a, b) => a.matures! - b.matures!).map((h) => ({ name: h.account, value: h.value, day: h.matures!, account: h.key }))
    return { month: from, value: sum(parts, (p) => p.value), parts }
  })
}

/** The yearly amount still coming in at the end of each month if no fixed account is renewed. */
export function ifNotRenewed(streams: Stream[], day: Day): MonthOf[] {
  return Array.from({ length: 12 }, (_, i) => {
    const from = monthStart(day, i), next = monthStart(day, i + 1)
    return {
      month: from,
      value: yearlyTotal(streams.filter((s) => s.ends == null || s.ends >= next)),
      parts: streams.filter((s) => s.ends != null && s.ends >= from && s.ends < next).map((s) => ({ name: s.name, value: s.yearly, day: s.ends!, account: s.key })),
    }
  })
}

/** Dividends that arrived in each of the last 12 months, this one included. */
export function dividendsByMonth(sheet: Sheet, streams: Stream[], day: Day): MonthOf[] {
  const names = new Set(streams.map((s) => s.key))
  return Array.from({ length: 12 }, (_, i) => {
    const from = monthStart(day, i - 11), next = monthStart(day, i - 10)
    const found = sheet.dividends.filter((d) => names.has(`div-${d.holding}`) && d.day >= from && d.day < next && d.day <= day)
    return { month: from, value: sum(found, (d) => d.amount), parts: found.map((d) => ({ name: d.holding, value: d.amount, day: d.day })) }
  })
}
