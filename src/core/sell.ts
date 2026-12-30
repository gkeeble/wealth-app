import type { Day } from './format'
import { taxYearOf } from './pay'
import type { Sheet } from './sheet'
import { personalTax, RULES } from './tax'
import { sum } from './wealth'
import type { Earns } from './ways'

/** Shares the person will keep from an award, after any sold to pay its tax. */
export interface Vest { day: Day; shares: number }
/** Days when the company does not allow sales, both ends included. */
export interface Closed { from: Day; to: Day }
export type Every = 'month' | 'quarter' | 'year'
export interface SalePlan {
  /** Part of today's shares to sell, from 0 to 1. */
  part: number
  sales: number
  every: Every
  /** The first sale, or null for today. */
  start: Day | null
  /** How far the price has moved by the last sale, in even steps. */
  drift: number
  vests: Vest[]
  closed: Closed[]
  /** Losses from earlier years, already claimed and not yet used. */
  losses: number
}
export const startingSale = (): SalePlan => ({ part: 0.25, sales: 1, every: 'quarter', start: null, drift: 0, vests: [], closed: [], losses: 0 })

export interface Pool { shares: number; cost: number; price: number }
/** The pooled holding on the sheet, or null when a figure is missing. */
export const poolOf = (sheet: Sheet): Pool | null => {
  const { shareCost: cost, shareCount: shares, sharePrice: price } = sheet
  return cost != null && shares && price ? { shares, cost, price } : null
}

const STEP: Record<Every, number> = { month: 1, quarter: 3, year: 12 }
/** The same day some months on, or the last day of a shorter month. */
function monthsOn(day: Day, months: number): Day {
  const d = new Date(day * 86_400_000), y = d.getUTCFullYear(), m = d.getUTCMonth() + months
  return Date.UTC(y, m, Math.min(d.getUTCDate(), new Date(Date.UTC(y, m + 1, 0)).getUTCDate())) / 86_400_000
}
/** Moves a sale past weekends and days when sales are not allowed. */
export function openDay(day: Day, closed: Closed[]): Day {
  for (let d = day; ;) {
    const week = new Date(d * 86_400_000).getUTCDay(), shut = closed.find((c) => c.from <= d && d <= c.to)
    const next = shut ? shut.to + 1 : week === 6 ? d + 2 : week === 0 ? d + 1 : d
    if (next === d) return d
    d = next
  }
}

export interface Sale {
  day: Day
  /** The day it was meant for, when it had to move. */
  moved: Day | null
  taxYear: string
  shares: number
  price: number
  proceeds: number
  /** Shares matched to ones that vest the same day or in the next 30 days, and the rest from the pool. */
  matched: number
  cost: number
  gain: number
  /** What is still held after it, with shares that have vested by then. */
  held: number
}
export interface SaleYear { taxYear: string; gain: number; used: number; tax: number }
export interface SaleResult { sales: Sale[]; years: SaleYear[]; sold: number; proceeds: number; gain: number; tax: number; /** Losses left to use later. */ losses: number; held: number; lastPrice: number }

/**
 * Works out each sale on HMRC's matching rules: shares acquired the same day, then in the next 30 days, then the pool at average cost (HS284).
 * New shares cost what they are worth on the day they vest, taken from the plan's own price path.
 */
export function planSales(pool: Pool, plan: SalePlan, earns: Earns, today: Day): SaleResult {
  const total = Math.min(pool.shares, Math.round(pool.shares * plan.part)), n = Math.max(1, Math.min(plan.sales, total || 1))
  const first = Math.max(today, plan.start ?? today)
  const days = Array.from({ length: n }, (_, i) => monthsOn(first, i * STEP[plan.every])).map((want) => ({ want, day: openDay(want, plan.closed) }))
  const last = days[n - 1].day
  // The price is today's now and has moved by the full amount at the last sale. A single sale is made at today's price.
  const priceOn = (day: Day) => pool.price * (1 + (n > 1 && last > today ? plan.drift * Math.min(1, Math.max(0, day - today) / (last - today)) : 0))
  const vests = plan.vests.filter((v) => v.day >= today && v.shares > 0).sort((a, b) => a.day - b.day).map((v) => ({ ...v, left: v.shares, pooled: false }))
  let shares = pool.shares, cost = pool.cost, sold = 0
  const sales = days.map(({ want, day }, i): Sale => {
    const count = Math.floor((total * (i + 1)) / n) - Math.floor((total * i) / n), price = priceOn(day)
    for (const v of vests) if (v.day < day && !v.pooled) { v.pooled = true; shares += v.left; cost += v.left * priceOn(v.day) }
    let left = count, matchedCost = 0
    for (const v of vests) if (v.day >= day && v.day <= day + 30 && left) { const take = Math.min(left, v.left); v.left -= take; left -= take; matchedCost += take * priceOn(v.day) }
    const fromPool = shares ? (cost * left) / shares : 0
    shares -= left; cost -= fromPool; sold += count
    const proceeds = count * price, spent = matchedCost + fromPool
    return { day, moved: day === want ? null : want, taxYear: taxYearOf(day), shares: count, price, proceeds, matched: count - left, cost: spent, gain: proceeds - spent, held: pool.shares - sold + sum(vests.filter((v) => v.day <= day), (v) => v.shares) }
  })
  let losses = plan.losses
  const years = [...new Set(sales.map((s) => s.taxYear))].map((taxYear): SaleYear => {
    const gain = sum(sales.filter((s) => s.taxYear === taxYear), (s) => s.gain)
    // A year's own losses come first. Earlier ones only bring a gain down to the tax-free amount.
    const used = Math.min(losses, Math.max(0, gain - RULES.gainsFree))
    losses += Math.max(0, -gain) - used
    return { taxYear, gain, used, tax: personalTax({ ...earns, gains: Math.max(0, gain - used) }).gains }
  })
  return { sales, years, sold: total, proceeds: sum(sales, (s) => s.proceeds), gain: sum(sales, (s) => s.gain), tax: sum(years, (y) => y.tax), losses, held: sales[n - 1].held, lastPrice: priceOn(last) }
}

/** Company shares as a part of everything, before and after the plan. New shares are added to both sides, and the tax is taken off. */
export function shareOf(pool: Pool, r: SaleResult, holding: number, total: number) {
  const vested = r.held - (pool.shares - r.sold), after = r.held * r.lastPrice
  const kept = (pool.shares - r.sold) * (r.lastPrice - pool.price)
  const whole = total - holding + pool.shares * pool.price + kept + vested * r.lastPrice + (r.proceeds - r.sold * pool.price) - r.tax
  return { now: total ? holding / total : 0, after: whole > 0 ? after / whole : 0 }
}

/** The part to sell now to bring the shares down to a limit, before tax. Null when they are already within it. */
export const partFor = (limit: number, holding: number, total: number) => (total > 0 && holding / total > limit ? Math.min(1, Math.ceil((1 - (limit * total) / holding) * 100) / 100) : null)
