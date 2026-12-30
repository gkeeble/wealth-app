import type { Day } from './format'
import type { Sale } from './sell'

export interface Point { day: Day; price: number }
export interface Result { day: Day; name: string; /** False while the date is only expected. */ sure: boolean; /** How far the price moved by the next close, or null when that is not known. */ move: number | null }
/** What the prices tab says about the company shares. Prices are in dollars, as on the sheet. */
export interface Market {
  now: number | null; high: number | null; low: number | null; yearAgo: number | null
  /** The wider market the shares are compared with. */
  index: string; indexYear: number | null
  /** The share's symbol on its stock exchange, for looking up weekly prices. */
  symbol: string
  windowCloses: Day | null
  /** One price for each quarter end, oldest first. */
  quarters: Point[]
  /** Oldest first. */
  results: Result[]
}

const middle = (list: number[]) => { const s = [...list].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }

export interface Swings { /** Half of the changes, up or down, were larger than this. */ typical: number; worst: number; best: number; count: number; /** How many ended lower. */ falls: number }
/** Every change over a number of steps: quarters, or weeks when `days` is 7. Null when there are fewer than eight to go on. Gaps are skipped. */
export function swings(quarters: Point[], over: number, days = 91.3): Swings | null {
  const moves = quarters.slice(over).flatMap((q, i) => (Math.abs(q.day - quarters[i].day - over * days) < (days === 7 ? 5 : 10) ? [q.price / quarters[i].price - 1] : []))
  return moves.length < 8 ? null : { typical: middle(moves.map(Math.abs)), worst: Math.min(...moves), best: Math.max(...moves), count: moves.length, falls: moves.filter((m) => m < 0).length }
}

/** How the price has moved after past results: the middle move, whichever way it went, and the largest one. */
export function afterResults(results: Result[]) {
  const moves = results.flatMap((r) => (r.move == null ? [] : [r.move]))
  return moves.length < 4 ? null : { typical: middle(moves.map(Math.abs)), largest: moves.reduce((a, m) => (Math.abs(m) > Math.abs(a) ? m : a)), count: moves.length }
}

export const nextResults = (m: Market, today: Day) => m.results.find((r) => r.day >= today) ?? null
/** Sales within a week of results still to come. */
export const nearResults = (sales: Sale[], m: Market, today: Day) => sales.filter((s) => m.results.some((r) => r.day >= today && Math.abs(r.day - s.day) <= 7))
/** Sales after the trading window on the sheet has closed. */
export const afterWindow = (sales: Sale[], m: Market) => (m.windowCloses == null ? [] : sales.filter((s) => s.day > m.windowCloses!))
