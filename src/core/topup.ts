import type { Day } from './format'
import { ageOn, incomesOf, type Facts } from './plan'
import type { Sheet } from './sheet'
import { RULES } from './tax'
import type { Valued } from './wealth'

const WEEKS = 365.25 / 7
export const FULL_WEEK = RULES.statePensionWeek[0]
/** What one more qualifying year adds to a weekly State Pension. */
export const YEAR_ADDS = FULL_WEEK / RULES.niYears
export const YEAR_COSTS = RULES.niClass3 * 52

/** Someone whose State Pension on the sheet is below the full rate, and who can still add years to it. */
export interface TopUp { who: string; weekly: number; /** Years that reach the full rate. */ most: number; /** Years worth adding: a last one that adds almost nothing is left out. */ years: number; from: number }
export function topUps(sheet: Sheet, facts: Facts, day: Day): TopUp[] {
  return incomesOf(sheet, facts).filter((p) => p.state && p.yearly > 0).flatMap((p) => {
    const weekly = p.yearly / WEEKS, gap = (FULL_WEEK - weekly) / YEAR_ADDS, from = p.from ?? RULES.statePensionAge, age = ageOn(facts.born[p.holder] ?? '', day)
    if (gap < 0.1 || (age != null && age >= from)) return []
    return [{ who: p.holder, weekly, most: Math.ceil(gap - 0.005), years: Math.max(1, Math.ceil(gap - 0.1)), from }]
  })
}
/** The gain and the most it can cost, for a number of extra years. */
export function gainOf(t: TopUp, years: number) {
  const weekly = Math.min(FULL_WEEK, t.weekly + years * YEAR_ADDS) - t.weekly
  return { weekly, yearly: weekly * WEEKS, cost: years * YEAR_COSTS }
}

/** The same sheet and holdings with the years bought: a higher State Pension, and the cost taken from savings. */
export function withYears(sheet: Sheet, items: Valued[], facts: Facts, t: TopUp, years: number) {
  const g = gainOf(t, years), onSheet = sheet.pensions.some((p) => /^state pension$/i.test(p.name) && p.holder === t.who && p.yearly != null)
  let left = g.cost
  const cash = [...items].filter((h) => h.assetClass === 'Cash savings').sort((a, b) => Number(b.holder === t.who) - Number(a.holder === t.who) || Number(a.type === 'ISA') - Number(b.type === 'ISA') || b.value - a.value)
  const taken = new Map(cash.map((h) => { const x = Math.min(left, h.value); left -= x; return [h.key, x] }))
  return {
    sheet: onSheet ? { ...sheet, pensions: sheet.pensions.map((p) => (/^state pension$/i.test(p.name) && p.holder === t.who && p.yearly != null ? { ...p, yearly: p.yearly + g.yearly } : p)) } : sheet,
    facts: onSheet ? facts : { ...facts, statePension: { ...facts.statePension, [t.who]: (facts.statePension[t.who] ?? 0) + g.yearly } },
    items: items.map((h) => (taken.get(h.key) ? { ...h, value: h.value - taken.get(h.key)! } : h)),
  }
}
