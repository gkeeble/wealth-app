import type { Cell } from './sheet'
import { RULES } from './tax'

/** Running totals from one payslip. "own" and "employer" are pension contributions. */
export interface Slip { year: string; month: number; taxable: number; own: number; employer: number }
/** The sheet's own allowance test for a finished tax year. */
export interface PastTest { year: string; allowance: number; over: number; charge: number }
export interface Pay { holder: string; slips: Slip[]; past: PastTest[] }

/** What the company pays for each percentage of salary the person pays. All are shares of 1. */
export interface Choices { steps: { own: number; match: number }[]; perOwn: number; chosen: number }

/** The company's payment for a chosen percentage. Below the lowest step it is counted as nothing. */
export function companyPays(c: Choices, own: number) {
  const step = c.steps.filter((s) => s.own <= own + 1e-9).pop()
  return step ? step.match + c.perOwn * own : 0
}
/** The smallest percentage that gets the largest match. */
export const fullMatch = (c: Choices) => { const most = Math.max(...c.steps.map((s) => s.match)); return c.steps.find((s) => s.match === most)!.own }

/** Monthly salary worked out from the newest payslip, or null when the payslip does not fit the recorded choice. */
export function salaryFrom(c: Choices, n: { own: number; employer: number }) {
  const salary = n.own / c.chosen
  return n.own > 0 && Math.abs(salary * companyPays(c, c.chosen) - n.employer) <= n.employer * 0.02 ? salary : null
}

const text = (c: Cell) => (c == null ? '' : String(c).trim())
const YEAR = /^\d{4}\/\d{2}$/
const COLUMNS = ['Tax year', 'Tax month', 'Taxable pay to date (£)', 'Your pension to date (£)', 'Employer pension to date (£)']

/** Reads the Pay tab, or gives null when it is missing or laid out differently. */
export function parsePay(rows: Cell[][] | undefined): Pay | null {
  if (!rows?.length) return null
  const holder = /\(([^)]+)\)\s*$/.exec(text(rows[0]?.[0]))?.[1] ?? ''
  const head = rows.findIndex((r) => COLUMNS.every((c) => r.some((x) => text(x) === c)))
  if (!holder || head < 0) return null
  const at = COLUMNS.map((c) => rows[head].findIndex((x) => text(x) === c))
  const slips: Slip[] = []
  for (const r of rows.slice(head + 1)) {
    const [month, taxable, own, employer] = at.slice(1).map((i) => r[i])
    if (!YEAR.test(text(r[at[0]])) || typeof month !== 'number' || typeof taxable !== 'number') continue
    slips.push({ year: text(r[at[0]]), month, taxable, own: Number(own) || 0, employer: Number(employer) || 0 })
  }
  if (!slips.length) return null
  slips.sort((a, b) => a.year.localeCompare(b.year) || a.month - b.month)
  const past: PastTest[] = []
  const test = rows.findIndex((r) => text(r[0]) === 'Pension contributions against the yearly allowance')
  if (test >= 0) {
    const part = rows.slice(test + 1, head), years = part[0] ?? []
    const line = (label: string) => part.find((r) => text(r[0]) === label) ?? []
    const [allowance, over, charge] = ['Your pension allowance', 'Contributions over the allowance', 'Tax charge if nothing is carried forward'].map(line)
    years.forEach((y, i) => { const [a, o, c] = [allowance[i], over[i], charge[i]]; if (YEAR.test(text(y)) && typeof a === 'number' && typeof o === 'number') past.push({ year: text(y), allowance: a, over: Math.max(0, o), charge: typeof c === 'number' ? c : 0 }) })
  }
  return { holder, slips, past }
}

export const nextYear = (year: string) => { const y = +year.slice(0, 4) + 1; return `${y}/${String((y + 1) % 100).padStart(2, '0')}` }
const lastYear = (year: string) => { const y = +year.slice(0, 4) - 1; return `${y}/${String((y + 1) % 100).padStart(2, '0')}` }

/** What the newest payslip says, and the pay still to come if the rest of the year matches last year. */
export function latest(pay: Pay) {
  const now = pay.slips[pay.slips.length - 1]
  const of = (year: string, month: number) => pay.slips.find((s) => s.year === year && s.month === month)
  const before = of(now.year, now.month - 1)
  const part = (k: 'own' | 'employer') => (now.month === 1 ? now[k] : before ? now[k] - before[k] : now[k] / now.month)
  const old = lastYear(now.year), full = of(old, 12), same = of(old, now.month)
  const later = now.month >= 12 ? 0 : full && same ? full.taxable - same.taxable : (now.taxable / now.month) * (12 - now.month)
  // A payment taken from pay reaches the provider the month after, so a tax year holds last March's pay to this February's.
  const march = full && of(old, 11) ? { own: full.own - of(old, 11)!.own, employer: full.employer - of(old, 11)!.employer } : { own: part('own'), employer: part('employer') }
  const upTo = now.month < 12 ? now : of(now.year, 11) ?? now
  return { year: now.year, month: now.month, own: part('own'), employer: part('employer'), taxable: now.taxable + later, likeLastYear: !!(full && same), march, upTo }
}

/** The yearly allowance after the high-income reduction. */
export function allowanceFor(adjusted: number, threshold: number) {
  const { most, least, falls, threshold: limit } = RULES.pension
  return threshold <= limit ? most : Math.max(least, most - Math.max(0, adjusted - falls) / 2)
}

/** The charge adds what is over the allowance on top of taxable income, and taxes it at the rates it reaches. */
export function chargeOn(over: number, income: number) {
  const allowance = Math.max(0, RULES.allowance - Math.max(0, income - RULES.allowanceFalls) / 2)
  const from = Math.max(0, income - allowance)
  const upTo = (edge: number) => Math.max(0, Math.min(from + over, edge) - from)
  const basic = upTo(RULES.basicBand), higher = upTo(RULES.additional) - basic
  return basic * RULES.main[0] + higher * RULES.main[1] + (over - basic - higher) * RULES.main[2]
}

/** Income Tax and employee National Insurance on the last £100 of pay, as a share. */
export function lastPound(income: number) {
  const tax = (x: number) => { const a = Math.max(0, RULES.allowance - Math.max(0, x - RULES.allowanceFalls) / 2), t = Math.max(0, x - a); return Math.min(t, RULES.basicBand) * RULES.main[0] + Math.max(0, Math.min(t, RULES.additional) - RULES.basicBand) * RULES.main[1] + Math.max(0, t - RULES.additional) * RULES.main[2] }
  const ni = income > RULES.ni.upper ? RULES.ni.rates[1] : income > RULES.allowance ? RULES.ni.rates[0] : 0
  return (tax(income) - tax(income - 100)) / 100 + ni
}

export interface AllowanceYear {
  year: string
  own: number; employer: number; total: number
  taxable: number; adjusted: number; threshold: number
  allowance: number; over: number; charge: number
  /** Payslips in this tax year's count that a change can still reach. */
  months: number
}

/** One tax year with a chosen monthly contribution. "taxable" is the year's taxable pay with contributions as they are today. */
export function allowanceYear(pay: Pay, which: 'this' | 'next', own: number, taxable: number, other: number, company?: number): AllowanceYear {
  const n = latest(pay), monthly = company ?? n.employer
  const months = which === 'next' ? 12 : Math.max(0, 11 - n.month)
  const paid = which === 'next' ? { own: 0, employer: 0 } : { own: n.march.own + n.upTo.own, employer: n.march.employer + n.upTo.employer }
  const ownYear = paid.own + months * own, employer = paid.employer + months * monthly
  const less = months * (n.own - own)
  const pay2 = taxable + less
  // Pay given up for pension still counts in both income tests, so a smaller contribution does not win back any allowance.
  const adjusted = pay2 + other + ownYear + employer, threshold = pay2 + other + ownYear
  const allowance = allowanceFor(adjusted, threshold), total = ownYear + employer
  const over = Math.max(0, total - allowance)
  return { year: which === 'next' ? nextYear(n.year) : n.year, own: ownYear, employer, total, taxable: pay2, adjusted, threshold, allowance, over, charge: chargeOn(over, pay2 + other), months }
}

/** The largest monthly contribution that stays inside the allowance, or 0 when the employer's payments alone fill it. */
export function mostWithoutCharge(y: AllowanceYear, own: number) {
  if (!y.months) return null
  return Math.max(0, own + (y.allowance - y.total) / y.months)
}

/** What £1 of pay is worth in the hand and in the pension, after every tax. */
export function worthOf(income: number, chargeRate: number, drawRate: number, taxFreeLeft: boolean) {
  const kept = 1 - drawRate * (taxFreeLeft ? 1 - RULES.pensionTaxFree : 1)
  return { pay: 1 - lastPound(income), inside: kept, over: kept - chargeRate, employerOver: kept - chargeRate }
}

export interface Choice { own: number; mine: number; company: number; over: number; charge: number; worth: number }

/** What a full year of each percentage leaves after every tax, compared with paying nothing in. */
export function compareChoices(pay: Pay, c: Choices, salary: number, taxable: number, other: number, value: { pay: number; inside: number }): Choice[] {
  const most = Math.round(c.chosen * 100)
  const list = [...new Set([0, ...c.steps.map((s) => Math.round(s.own * 100)), ...[4, 8, 12, 16, 20].map((d) => most - d).filter((p) => p > 6), most])].sort((a, b) => a - b)
  return list.filter((p) => p <= most).map((p) => {
    const own = p / 100, y = allowanceYear(pay, 'next', salary * own, taxable, other, salary * companyPays(c, own))
    return { own, mine: y.own, company: y.employer, over: y.over, charge: y.charge, worth: y.total * value.inside - y.charge - y.own * value.pay }
  })
}
