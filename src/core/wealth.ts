import type { Day } from './format'
import type { Dividend, Holding, Sheet } from './sheet'

/** The last figure that could be read for a holding, kept in case the sheet shows an error later. */
export type LastGood = Record<string, { value: number; day: Day }>

export interface Valued extends Holding {
  value: number
  /** Set when the sheet shows an error and an earlier figure stands in for it. */
  standInFrom?: Day
  /** True when there is no figure at all, so it counts as nothing. */
  missing?: boolean
}
export interface Point { day: Day; value: number }

export function valueHoldings(sheet: Sheet, lastGood: LastGood): Valued[] {
  return sheet.holdings.map((h) => {
    if (h.amount != null) return { ...h, value: h.amount }
    let best = lastGood[h.key]
    for (const row of sheet.history) if (row.key === h.key && (!best || row.day > best.day)) best = { value: row.value, day: row.day }
    return best ? { ...h, value: best.value, standInFrom: best.day } : { ...h, value: 0, missing: true }
  })
}

export function rememberGood(sheet: Sheet, lastGood: LastGood, day: Day): LastGood {
  const next = { ...lastGood }
  for (const h of sheet.holdings) if (h.amount != null) next[h.key] = { value: h.amount, day }
  return next
}

export const sum = <T,>(items: T[], pick: (t: T) => number) => items.reduce((a, t) => a + pick(t), 0)
export const totalOf = (items: Valued[]) => sum(items, (h) => h.value)

export function groupBy(items: Valued[], pick: (h: Valued) => string) {
  const totals = new Map<string, number>()
  for (const h of items) totals.set(pick(h), (totals.get(pick(h)) ?? 0) + h.value)
  const all = totalOf(items)
  return [...totals]
    .filter(([, value]) => value !== 0)
    .map(([name, value]) => ({ name, value, share: all ? value / all : 0 }))
    .sort((a, b) => b.value - a.value)
}

/**
 * One name for what the money is in and how it is taxed, from the sheet's Asset class and Type columns.
 * They only disagree for ISAs, which can hold cash or investments, and for funds, which can be inside an ISA or not.
 */
export function kindOf({ type, assetClass }: Pick<Holding, 'type' | 'assetClass'>) {
  if (assetClass === 'Not set') return type || assetClass
  if (type === 'ISA') return assetClass === 'Cash savings' ? 'Cash ISAs' : 'Investment ISAs'
  return assetClass === 'Funds' ? 'Funds outside ISAs' : assetClass
}

/** Groups for a chart. The smallest are joined as "Other", so there are never more than there are colours. */
export function chartGroups(items: Valued[], pick: (h: Valued) => string, most = 8) {
  const all = groupBy(items.filter((h) => h.value > 0), pick).map((g) => ({ ...g, names: [g.name] }))
  if (all.length <= most) return all
  const rest = all.slice(most - 1)
  return [...all.slice(0, most - 1), { name: 'Other', value: sum(rest, (g) => g.value), share: sum(rest, (g) => g.share), names: rest.map((g) => g.name) }]
}

/** Snapshots of just these holdings, then today's figure. */
export function trendOf(sheet: Sheet, items: Valued[], day: Day): Point[] {
  const keys = new Set(items.map((h) => h.key))
  return trend({ ...sheet, history: sheet.history.filter((r) => keys.has(r.key)) }, totalOf(items), day)
}

/** Total for each snapshot, then today's figure. Can be limited to one owner. */
export function trend(sheet: Sheet, total: number, day: Day, holder?: string): Point[] {
  const totals = new Map<Day, number>()
  const wanted = holder?.toLowerCase()
  for (const r of sheet.history) {
    if (wanted && r.key.replace(/\++$/, '').split('|')[3] !== wanted) continue
    totals.set(r.day, (totals.get(r.day) ?? 0) + r.value)
  }
  totals.set(day, total)
  return [...totals].map(([d, value]) => ({ day: d, value })).sort((a, b) => a.day - b.day)
}

/** Earliest maturity date first. Holdings with no date come last, largest first. */
export const byMaturity = (a: Valued, b: Valued) => (a.matures ?? Infinity) === (b.matures ?? Infinity) ? b.value - a.value : (a.matures ?? Infinity) - (b.matures ?? Infinity)
export const maturing = (items: Valued[]) =>
  items.filter((h) => h.matures != null && h.value > 0).sort((a, b) => a.matures! - b.matures!)

export const outOfDate = (items: Valued[], day: Day, limit: number) =>
  items
    .filter((h) => h.value !== 0 && (h.updated == null || day - h.updated > limit))
    .sort((a, b) => (a.updated ?? -1) - (b.updated ?? -1) || b.value - a.value)

/** A year of interest on savings that have a stated rate. Assumed investment returns are left out. */
export const yearlyInterest = (items: Valued[]) => sum(items, (h) => (h.rate ? h.value * h.rate : 0))

export const withCost = (items: Valued[]) =>
  items.filter((h) => h.paidIn != null && h.paidIn > 0).map((h) => ({ ...h, gain: h.value - h.paidIn!, gainShare: (h.value - h.paidIn!) / h.paidIn! }))

/** "By account type" is now part of "Where it is". A layout that showed only the first shows the second in its place. */
export function joined<L extends { order: string[]; hidden: string[] }>(saved?: L): L | undefined {
  if (!saved?.order.includes('types') || saved.hidden.includes('types') || !saved.hidden.includes('assets')) return saved
  return { ...saved, order: saved.order.filter((id) => id !== 'assets').map((id) => (id === 'types' ? 'assets' : id)), hidden: saved.hidden.filter((id) => id !== 'assets') }
}

/** The order of the widgets and which are put away. An extra that this device's layout has never held stays in the library. */
export function arrange(widgets: { id: string; extra?: true }[], saved?: { order: string[]; hidden: string[] }) {
  const known = widgets.map((w) => w.id), had = saved?.order ?? []
  // Widgets added by an upgrade are not in a saved layout yet, so they go at the end.
  const order = [...new Set([...had.filter((id) => known.includes(id)), ...known])]
  return { order, hidden: [...new Set([...(saved?.hidden ?? []), ...widgets.filter((w) => w.extra && !had.includes(w.id)).map((w) => w.id)])] }
}

export function holders(items: Holding[]) {
  return [...new Set(items.map((h) => h.holder).filter(Boolean))].sort()
}

/** Splits the change between snapshots into money moved in or out, and growth. */
export function growthSteps(sheet: Sheet, holder?: string) {
  const wanted = holder?.toLowerCase()
  const days = new Map<Day, { value: number; flow: number }>()
  for (const r of sheet.history) {
    if (wanted && r.key.replace(/\++$/, '').split('|')[3] !== wanted) continue
    const d = days.get(r.day) ?? { value: 0, flow: 0 }
    days.set(r.day, { value: d.value + r.value, flow: d.flow + r.flow })
  }
  const list = [...days].sort((a, b) => a[0] - b[0])
  return list.slice(1).map(([day, d], i) => ({ from: list[i][0], day, flow: d.flow, growth: d.value - list[i][1].value - d.flow })).reverse()
}

export function dividendTotals(list: Dividend[], day: Day) {
  const by = (items: Dividend[], pick: (d: Dividend) => string) => {
    const m = new Map<string, number>()
    for (const d of items) m.set(pick(d), (m.get(pick(d)) ?? 0) + d.amount)
    return [...m].map(([name, value]) => ({ name, value }))
  }
  const recent = list.filter((d) => d.day <= day && d.day > day - 365)
  return {
    lastYear: sum(recent, (d) => d.amount),
    byHolding: by(recent, (d) => d.holding).sort((a, b) => b.value - a.value),
    byTaxYear: by(list, (d) => d.taxYear || 'No tax year').sort((a, b) => b.name.localeCompare(a.name)),
  }
}
