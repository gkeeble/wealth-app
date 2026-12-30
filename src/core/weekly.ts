import type { Day } from './format'
import type { Point } from './prices'

/** Weekly prices from Alpha Vantage, read with the person's own free key. The key stays in this device's encrypted copy. */
export interface Weekly { symbol: string; points: Point[]; readAt: number }
export class PriceProblem extends Error {}

const HOST = 'https://www.alphavantage.co/query'
const YEARS = 5

/**
 * Closing prices for the last five years, oldest first. Their closing prices are as traded, so earlier ones are put on
 * today's footing when the shares were split. Their messages can repeat the key, so they are never passed on.
 */
export function readWeekly(got: any): Point[] {
  const series = got?.['Weekly Adjusted Time Series']
  if (!series || typeof series !== 'object') {
    if (got?.['Error Message']) throw new PriceProblem('Alpha Vantage did not accept the key or the share symbol. Check both and try again.')
    if (got?.Information || got?.Note) throw new PriceProblem('Alpha Vantage would not send prices just now. A free key allows 25 requests a day, so try again tomorrow.')
    throw new PriceProblem('Alpha Vantage sent something the app does not understand, so nothing was changed.')
  }
  const rows = Object.entries<any>(series).flatMap(([on, r]) => {
    const day = Date.parse(`${on}T00:00:00Z`) / 86_400_000, price = Number(r['4. close']), adjusted = Number(r['5. adjusted close'])
    return Number.isInteger(day) && price > 0 && adjusted > 0 ? [{ day, price, ratio: adjusted / price }] : []
  }).sort((a, b) => b.day - a.day)
  if (!rows.length) throw new PriceProblem('Alpha Vantage sent no prices, so nothing was changed.')
  let split = 1
  return rows.filter((r) => r.day >= rows[0].day - YEARS * 365.25 - 4).map((r, i) => {
    // A dividend moves the ratio by a few per cent at most. A larger step is a split.
    const step = i ? r.ratio / rows[i - 1].ratio : 1
    if (step < 0.8 || step > 1.25) split *= step
    return { day: r.day as Day, price: r.price * split }
  }).reverse()
}

export async function fetchWeekly(symbol: string, key: string): Promise<Weekly> {
  const q = new URLSearchParams({ function: 'TIME_SERIES_WEEKLY_ADJUSTED', symbol, apikey: key })
  // Nothing about the person goes with the request, and no copy of the address, which holds the key, is kept.
  const r = await fetch(`${HOST}?${q}`, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => null)
  if (!r?.ok) throw new PriceProblem('Alpha Vantage could not be reached. Check your connection and try again.')
  return { symbol, points: readWeekly(await r.json().catch(() => null)), readAt: Date.now() }
}

/** Prices change once a week, so a refresh asks for them only when the newest is a week old, and at most once a day. */
export const weeklyDue = (w: Weekly | undefined, symbol: string, today: Day, now = Date.now()) =>
  !w || w.symbol !== symbol || (today - w.points[w.points.length - 1].day >= 7 && now - w.readAt > 86_400_000)
