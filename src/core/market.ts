import type { PlanResult } from './plan'
import { bondsIn, mixOf } from './risk'
import type { RiskChoices } from './appdata'
import type { Sheet } from './sheet'
import type { Valued } from './wealth'

/** How much yearly returns after inflation have varied around the world since 1900 (standard deviation). Data, with its source. */
export const PAST = {
  shares: 0.174, bonds: 0.11, checked: '28 December 2026',
  source: 'Global Investment Returns Yearbook 2019, Dimson, Marsh and Staunton, world indexes 1900 to 2018',
  link: 'https://cdn.e-fundresearch.com/files/csri-summary-edition-credit-suisse-global-investment-returns-yearbook-2019__1_.pdf',
}
export const PATHS = 400
const YEARS = 90

/** The yearly ups and downs of these investments as a whole. Shares and bonds are added up as if they always fell
 * together, which errs on the side of more movement. Anything not known counts as shares. */
export function swingOf(items: Valued[], choices: Pick<RiskChoices, 'mix'>, sheet: Pick<Sheet, 'shareCost' | 'inside'>) {
  let total = 0, moves = 0, unknown = 0
  for (const h of items) {
    if (h.value <= 0 || h.assetClass === 'Cash savings') continue
    const m = mixOf(h, choices, sheet)
    total += h.value
    if (m.shares == null) unknown += h.value
    moves += h.value * (m.shares == null ? PAST.shares : m.shares * PAST.shares + bondsIn(m)! * PAST.bonds)
  }
  return { swing: total ? moves / total : 0, unknown: total ? unknown / total : 0 }
}

/** The same numbers every time, so two plans are always tested against the same markets. */
function randomFrom(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
let table: Float64Array[] | null = null
/** Each path is followed by its mirror image, so good and bad years balance exactly. */
function shocks() {
  if (table) return table
  const next = randomFrom(20261228)
  table = []
  for (let p = 0; p < PATHS; p += 2) {
    const a = Float64Array.from({ length: YEARS }, () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()))
    table.push(a, a.map((z) => -z))
  }
  return table
}

/** Growth above inflation for each year of one path. The middle path grows at the plan's own rate. */
export function pathOf(n: number, growth: number, swing: number): number[] {
  // Turns the spread of yearly returns into the spread of their logarithms.
  const spread = Math.sqrt(Math.log((1 + Math.sqrt(1 + 4 * (swing / (1 + growth)) ** 2)) / 2))
  return Array.from(shocks()[n], (z) => (1 + growth) * Math.exp(spread * z) - 1)
}

export interface Band { low: number; lowMid: number; mid: number; highMid: number; high: number }
export interface Market {
  /** Share of the paths on which the money lasts to the end. */
  lasts: number
  bands: Band[]
  /** In the worst 1 in 10 paths the money runs short at this age or earlier. Null when it lasts in 9 of 10. */
  badAge: number | null
}
export interface Outcome { totals: number[]; shortAt: number | null }
export const outcomeOf = (r: PlanResult): Outcome => ({ totals: r.years.map((y) => y.total), shortAt: r.shortAt })

export function summarise(all: Outcome[]): Market {
  const at = (sorted: number[], f: number) => sorted[Math.round(f * (sorted.length - 1))]
  const ages = all.map((o) => o.shortAt ?? Infinity).sort((a, b) => a - b)
  const bad = ages[Math.max(0, Math.ceil(ages.length / 10) - 1)]
  return {
    lasts: all.filter((o) => o.shortAt == null).length / all.length,
    badAge: bad === Infinity ? null : bad,
    bands: all[0].totals.map((_, i) => {
      const v = all.map((o) => o.totals[i]).sort((a, b) => a - b)
      return { low: at(v, 0.1), lowMid: at(v, 0.25), mid: at(v, 0.5), highMid: at(v, 0.75), high: at(v, 0.9) }
    }),
  }
}
/** Never says all or none unless every path agrees. */
export const inHundred = (share: number) => (share === 1 ? 100 : share === 0 ? 0 : Math.min(99, Math.max(1, Math.round(share * 100))))
