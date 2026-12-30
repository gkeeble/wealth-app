import { exampleRate, riseOf, survivorShare, type Annuity } from './annuity'
import type { Day } from './format'
import { basisOf } from './pay'
import type { Sheet } from './sheet'
import type { SpareFacts } from './spare'
import { bandsFor, estateTax, homeBandPassed, personalTax, RULES, type Gift } from './tax'
import type { Valued } from './wealth'

export type Order = 'savings' | 'pension' | 'bands'
/** One "what if". Money is in today's pounds. */
export interface Plan {
  name: string
  /** Age at which the person still in work stops. */
  retire: number
  spend: number
  /** Share of the spending that goes on after the first death. */
  alone: number
  lives: Record<string, number>
  growth: number
  cash: number
  inflation: number
  order: Order
  gift: number
  giftAge: number
  isa: boolean
  /** A fall in investments in the first year of retirement. */
  crash: number
  /** Yearly ups and downs for the market test. Left out, it follows what the holdings are made of. */
  swing?: number
  /** Takes all the tax-free cash at retirement, instead of a quarter of each withdrawal. */
  cashFirst?: boolean
  /** Spends part of the pension on an income for life. */
  annuity?: Annuity
  /** Spending rises or falls by a share each year, from the tax year the person who retires reaches an age. */
  later?: { age: number; change: number }
  /** Yearly care costs on top of other spending, for the last years of each person named. */
  care?: { who: string[]; years: number; yearly: number }
}
/** Things the sheet does not hold. Birth is the month only, because the app needs no more. */
export interface Facts extends SpareFacts {
  born: Record<string, string>
  pay: Record<string, number>
  paidIn: Record<string, number>
  statePension: Record<string, number>
  startAge: Record<string, number>
  home: number | null
  debts: number
  toChildren: boolean
  heirRate: number
}
export interface Plans { facts: Facts; list: Plan[]; pick: number }

export const startingFacts = (): Facts => ({ born: {}, pay: {}, paidIn: {}, statePension: {}, startAge: {}, home: null, debts: 0, toChildren: true, heirRate: 0.4 })
/** The figures the app starts with. The options show what a plan has changed from these. */
export const BASE_PLAN: Plan = { name: 'First plan', retire: 60, spend: 60_000, alone: 0.7, lives: {}, growth: 0.03, cash: 0.01, inflation: 0.02, order: 'savings', gift: 0, giftAge: 65, isa: false, crash: 0 }
export const DEFAULT_LIFE = 90
export const startingPlans = (): Plans => ({
  facts: startingFacts(), pick: 0,
  list: [BASE_PLAN, { ...BASE_PLAN, name: 'Spend more', spend: 80_000 }, { ...BASE_PLAN, name: 'Work longer', retire: 65 }],
})

type Kind = 'cash' | 'isaCash' | 'funds' | 'isa' | 'vct' | 'pension'
interface Pot { owner: string; kind: Kind; value: number; cost: number; tax?: 'quarter' | 'none' | 'all' }
export const GROUPS = ['Pension', 'ISAs', 'Investments', 'VCT', 'Savings'] as const
export type Group = (typeof GROUPS)[number]
const groupOf: Record<Kind, Group> = { pension: 'Pension', isa: 'ISAs', isaCash: 'ISAs', funds: 'Investments', vct: 'VCT', cash: 'Savings' }
export const SOURCES = ['State Pension', 'Other pensions', 'Annuity', 'Pension savings', 'ISAs', 'Investments', 'VCT', 'Savings'] as const
export type Source = (typeof SOURCES)[number]
/** Part of the growth on funds and shares outside an ISA that is paid as dividends and taxed each year. */
export const DIVIDEND_YIELD = 0.02

export interface PlanYear {
  taxYear: number
  ages: Record<string, number>
  alive: string[]
  /** Part of the year in retirement, from 0 to 1. */
  retired: number
  pots: Record<Group, number>
  total: number
  from: Record<Source, number>
  tax: number
  wanted: number
  /** The part of what is wanted that is care. */
  care: number
  spent: number
  short: number
}
export interface PlanResult {
  years: PlanYear[]
  /** Age of the person who retires when the money first falls short, or null when it lasts. */
  shortAt: number | null
  spent: number
  taxPaid: number
  /** Tax-free cash taken in one go, in today's money. */
  cash: number
  /** The income bought, in today's money, or null when none was. */
  bought: { taxYear: number; age: number; price: number; free: number; yearly: number } | null
  /** A tax year with both pension payments above the lower limit and taxable money taken out. */
  clash: number | null
  end: { taxYear: number; who: string; age: number; left: number; home: number; pension: number; given: number; estate: ReturnType<typeof estateTax>; heirsTax: number; family: number; homeBands: number }
}

const DAYS = 365.25
const at = (y: number, m: number, d: number): Day => Date.UTC(y, m - 1, d) / 86_400_000
export const birthDay = (month: string): Day | null => { const m = month.match(/^(\d{4})-(\d{2})$/); return m ? at(+m[1], +m[2], 1) : null }
export const ageOn = (month: string, day: Day) => {
  const m = month.match(/^(\d{4})-(\d{2})$/)
  if (!m) return null
  const d = new Date(day * 86_400_000)
  return d.getUTCFullYear() - +m[1] - (d.getUTCMonth() + 1 < +m[2] ? 1 : 0)
}
const birthdayAt = (month: string, age: number): Day => { const m = month.match(/^(\d{4})-(\d{2})$/)!; return at(+m[1] + age, +m[2], 1) }
/** The start of the tax year nearest to a day. The plan begins there with today's values. */
export function firstYear(day: Day) {
  const y = new Date(day * 86_400_000).getUTCFullYear()
  return [y - 1, y, y + 1].sort((a, b) => Math.abs(at(a, 4, 6) - day) - Math.abs(at(b, 4, 6) - day))[0]
}

export const peopleIn = (items: Valued[]) => [...new Set(items.filter((h) => h.value > 0).map((h) => h.holder))].filter(Boolean).slice(0, 2)

/** Yearly pay, from the facts or from the newest full year on the Tax Return tab. */
export function payOf(sheet: Sheet, facts: Facts, name: string, day: Day) {
  if (facts.pay[name] != null) return facts.pay[name]
  const p = sheet.taxReturns?.people.find((x) => x.name === name)
  const line = p?.lines.find((l) => /^pay\b/i.test(l.label))
  if (!p || !line) return 0
  for (let i = p.years.length - 1; i >= 0; i--) if (at(+p.years[i].slice(0, 4) + 1, 4, 5) < day && typeof line.values[i] === 'number') return line.values[i] as number
  return 0
}
/** The home's value, from the facts or from the sheet, or null when neither has it. */
export const homeOf = (sheet: Sheet, facts: Facts) => facts.home ?? sheet.home
/** Whether someone gets cash instead of pension payments, from the payslips or the sheet. */
export const takesCash = (sheet: Sheet, name: string) => sheet.pay?.holder === name && basisOf(sheet.pay, sheet.choices[name]).onCash != null
/** Paid into the pension in a year by everyone, from the facts or from the newest payslip. */
export function paidInOf(sheet: Sheet, facts: Facts, name: string) {
  if (facts.paidIn[name] != null) return facts.paidIn[name]
  if (sheet.pay?.holder !== name) return 0
  const b = basisOf(sheet.pay, sheet.choices[name])
  return b.onCash ? 0 : 12 * (b.own + b.employer)
}
export const isState = (name: string) => /^state pension$/i.test(name)
/** Pensions that pay an income, with the age each starts, or null when nobody has said. */
export function incomesOf(sheet: Sheet, facts: Facts) {
  const list = sheet.pensions.filter((p) => p.yearly != null).map((p) => {
    const set = facts.startAge[`${p.holder}|${p.name}`], n = Number(p.from)
    return { name: p.name, holder: p.holder, yearly: p.yearly!, from: set ?? (p.from && Number.isFinite(n) ? n : null), state: isState(p.name) }
  })
  for (const [holder, yearly] of Object.entries(facts.statePension)) if (yearly > 0 && !list.some((p) => p.state && p.holder === holder)) list.push({ name: 'State Pension', holder, yearly, from: RULES.statePensionAge, state: true })
  return list
}

export function potsOf(items: Valued[], sheet: Sheet): Pot[] {
  return items.filter((h) => h.value > 0).map((h) => {
    const cash = h.assetClass === 'Cash savings'
    const kind: Kind = h.type === 'Pension' ? 'pension' : h.type === 'VCT' ? 'vct' : h.type === 'ISA' ? (cash ? 'isaCash' : 'isa') : cash ? 'cash' : 'funds'
    // Without a cost, no gain or loss is assumed.
    return { owner: h.holder, kind, value: h.value, cost: h.paidIn ?? (h.type === 'Shares' ? sheet.shareCost : null) ?? h.value, tax: kind === 'pension' ? 'quarter' : undefined }
  })
}

const ORDER: Kind[] = ['cash', 'isaCash', 'funds', 'isa', 'vct']
const sumOf = <T,>(l: T[], f: (t: T) => number) => l.reduce((a, t) => a + f(t), 0)
function addCash(pots: Pot[], owner: string, amount: number, kind: Kind = 'cash') {
  const p = pots.find((q) => q.owner === owner && q.kind === kind)
  if (p) { p.value += amount; p.cost = p.value } else pots.push({ owner, kind, value: amount, cost: amount })
}
const none = <K extends string>(keys: readonly K[]) => Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>

/** With a path, investments grow by its figure for each year, above inflation, instead of the plan's own steady rate. */
export function runPlan(items: Valued[], sheet: Sheet, facts: Facts, plan: Plan, day: Day, path?: readonly number[]): PlanResult | null {
  const people = peopleIn(items)
  if (!people.length || people.some((p) => !birthDay(facts.born[p] ?? ''))) return null
  const born = (p: string) => facts.born[p]
  const pay = Object.fromEntries(people.map((p) => [p, payOf(sheet, facts, p, day)]))
  const worker = [...people].sort((a, b) => pay[b] - pay[a])[0], paidIn = paidInOf(sheet, facts, worker)
  const incomes = incomesOf(sheet, facts)
  let pots = potsOf(items, sheet).filter((p) => people.includes(p.owner))
  const start = firstYear(day)
  const inf = plan.inflation
  const save = (1 + plan.cash) * (1 + inf) - 1
  const isSaved = (k: Kind) => k === 'cash' || k === 'isaCash'
  const lossLeft = none(people), taxFreeUsed = none(people)
  const years: PlanYear[] = []
  const openTo = (p: string, y: number) => birthdayAt(born(p), y >= 2028 ? 57 : 55) <= at(y, 4, 6)
  let cash = 0, cashDone = !plan.cashFirst, bought: PlanResult['bought'] = null, annuity: { year: number; yearly: number; part: number } | null = null, clash: number | null = null
  let alive = [...people], homeBands = 1, crashed = plan.crash === 0, giftMade: { amount: number; day: Day; real: number } | null = null, shortAt: number | null = null
  // Someone already older than the age chosen for them is taken to live one more year.
  const lifeEnd = (p: string) => Math.max(plan.lives[p] ?? DEFAULT_LIFE, ageOn(born(p), at(start, 4, 6))! + 1)

  for (let y = start; ; y++) {
    const from = at(y, 4, 6), next = at(y + 1, 4, 6), i = y - start
    const invest = (1 + (path?.[i] ?? plan.growth)) * (1 + inf) - 1
    const k = (1 + inf) ** i, bands = bandsFor(y, inf)
    const part = (when: Day) => Math.min(1, Math.max(0, (next - when) / (next - from)))
    const retired = pay[worker] > 0 && alive.includes(worker) ? part(birthdayAt(born(worker), plan.retire)) : 1
    const working = 1 - retired
    if (working > 0 && paidIn > 0) {
      const own = pots.find((p) => p.kind === 'pension' && p.owner === worker && p.tax === 'quarter')
      if (own) own.value += paidIn * k * working
      else pots.push({ owner: worker, kind: 'pension', value: paidIn * k * working, cost: 0, tax: 'quarter' })
    }
    if (!crashed && retired > 0) { for (const p of pots) if (!isSaved(p.kind)) p.value *= 1 - plan.crash; crashed = true }
    if (!giftMade && plan.gift > 0 && next > birthdayAt(born(worker), plan.giftAge) && alive.length) {
      let left = plan.gift * k
      for (const kind of ORDER) for (const p of pots.filter((q) => q.kind === kind)) { const t = Math.min(left, p.value); p.cost *= p.value ? 1 - t / p.value : 0; p.value -= t; left -= t }
      giftMade = { amount: plan.gift * k - left, day: from, real: plan.gift - left / k }
    }

    const mine = pots.filter((p) => p.kind === 'pension' && p.owner === worker && p.tax === 'quarter')
    const freeOf = (x: number) => Math.min(x * RULES.pensionTaxFree, RULES.pensionTaxFreeMost - taxFreeUsed[worker])
    // Tax-free cash is kept in investments outside an ISA, so its growth is taxed like any other.
    const keep = (t: number) => { taxFreeUsed[worker] += t; if (t > 0) pots.push({ owner: worker, kind: 'funds', value: t, cost: t }) }
    if (alive.includes(worker) && openTo(worker, y)) {
      if (plan.annuity && !annuity && next > birthdayAt(born(worker), plan.annuity.age)) {
        const a = plan.annuity, price = sumOf(mine, (p) => p.value) * a.share, age = Math.max(a.age, ageOn(born(worker), from)!), free = freeOf(price)
        for (const p of mine) p.value *= 1 - a.share
        keep(free)
        const yearly = ((price - free) * (a.quote ?? exampleRate(a.kind, age))) / 100_000
        annuity = { year: y, yearly, part: part(birthdayAt(born(worker), a.age)) }
        if (price > 0) bought = { taxYear: y, age, price: price / k, free: free / k, yearly: yearly / k }
      }
      if (!cashDone && retired > 0) {
        for (const p of mine) { const t = freeOf(p.value); p.value -= t; p.tax = 'none'; keep(t); cash += t / k }
        cashDone = true
      }
    }

    const income: Record<string, { state: number; other: number; free: number }> = Object.fromEntries(alive.map((p) => [p, { state: 0, other: 0, free: 0 }]))
    let forLife = 0
    if (annuity && plan.annuity) {
      const a = annuity.yearly * (1 + riseOf(plan.annuity.kind, inf)) ** (y - annuity.year) * (y === annuity.year ? annuity.part : 1)
      // A husband, wife or partner pays no Income Tax on it if the holder died before 75.
      if (alive.includes(worker)) income[worker].other += forLife = a
      else income[alive[0]][lifeEnd(worker) < 75 ? 'free' : 'other'] += forLife = a * survivorShare(plan.annuity.kind)
    }
    for (const p of incomes) if (p.from != null && alive.includes(p.holder)) income[p.holder][p.state ? 'state' : 'other'] += p.yearly * k * part(birthdayAt(born(p.holder), p.from))
    const sure = sumOf(alive, (p) => income[p].state + income[p].other + income[p].free)
    // It counts from one person's age, even after they die, so a death never puts spending back up.
    const steps = plan.later ? Math.max(0, ageOn(born(worker), next - 1)! - plan.later.age + 1) : 0
    const care = plan.care ? plan.care.yearly * k * alive.filter((p) => plan.care!.who.includes(p) && birthdayAt(born(p), lifeEnd(p)) < at(y + plan.care!.years, 4, 6)).length : 0
    const wanted = plan.spend * k * retired * (people.length > 1 && alive.length === 1 ? plan.alone : 1) * (1 + (plan.later?.change ?? 0)) ** steps + care
    const canTake = (p: Pot) => p.kind !== 'pension' || p.tax !== 'quarter' || openTo(p.owner, y)

    const take = pots.map(() => 0)
    const taxOf = (person: string) => {
      const inc = { other: pay[person] * k * (person === worker ? working : 1) + income[person].state + income[person].other, interest: 0, dividends: 0, gains: 0 }
      let quarter = 0
      pots.forEach((p, n) => {
        if (p.owner !== person) return
        const rest = p.value - take[n]
        if (p.kind === 'cash') inc.interest += rest * save
        if (p.kind === 'funds') { inc.dividends += rest * DIVIDEND_YIELD; if (p.value) inc.gains += take[n] * (1 - p.cost / p.value) }
        if (p.kind === 'pension' && p.tax !== 'all') { inc.other += take[n]; if (p.tax === 'quarter') quarter += take[n] * RULES.pensionTaxFree }
      })
      quarter = Math.min(quarter, RULES.pensionTaxFreeMost - taxFreeUsed[person])
      inc.other -= quarter
      // Losses are kept for later years, and used only down to the tax-free amount.
      const loss = inc.gains < 0 ? -inc.gains : -Math.min(lossLeft[person], Math.max(0, inc.gains - RULES.gainsFree))
      const t = personalTax({ ...inc, gains: inc.gains < 0 ? 0 : inc.gains + loss }, bands)
      const paid = personalTax({ other: pay[person] * k * (person === worker ? working : 1), interest: 0, dividends: 0 }, bands)
      return { tax: t.income + t.gains - paid.income, quarter, loss, taxable: inc.other + inc.interest + inc.dividends }
    }
    const fill = (need: number) => {
      take.fill(0)
      let left = need
      const from1 = (list: number[], most = Infinity) => {
        const room = list.map((n) => Math.max(0, pots[n].value - take[n])), all = sumOf(room, (x) => x), t = Math.min(left, all, most)
        if (all > 0 && t > 0) list.forEach((n, j) => { take[n] += (t * room[j]) / all })
        left -= Math.max(0, t)
      }
      const of = (kind: Kind) => pots.map((p, n) => (p.kind === kind && canTake(p) ? n : -1)).filter((n) => n >= 0)
      if (retired > 0 && plan.order === 'pension') from1(of('pension'))
      if (retired > 0 && plan.order === 'bands') for (const n of of('pension')) {
        const room = Math.max(0, bands.allowance + bands.basicBand - taxOf(pots[n].owner).taxable)
        from1([n], pots[n].tax === 'quarter' && taxFreeUsed[pots[n].owner] < RULES.pensionTaxFreeMost ? room / (1 - RULES.pensionTaxFree) : room)
      }
      for (const kind of ORDER) from1(of(kind))
      from1(of('pension'))
      return left
    }
    // Taking money can cause tax, which has to be paid too, so this repeats until the two agree.
    let tax = 0, short = 0
    for (let n = 0; n < 200; n++) {
      short = fill(Math.max(0, wanted + tax - sure))
      const now = sumOf(alive, (p) => taxOf(p).tax)
      if (Math.abs(now - tax) < 0.5) { tax = now; break }
      tax = now
    }
    for (const p of alive) { const t = taxOf(p); taxFreeUsed[p] += t.quarter; lossLeft[p] += t.loss }

    const source = none(SOURCES)
    source['State Pension'] = sumOf(alive, (p) => income[p].state)
    source['Other pensions'] = sumOf(alive, (p) => income[p].other + income[p].free) - forLife
    source.Annuity = forLife
    pots.forEach((p, n) => { const g = groupOf[p.kind]; source[g === 'Pension' ? 'Pension savings' : g] += take[n] })
    if (working > 0 && paidIn * working > RULES.pension.flexible && clash == null && pots.some((p, n) => p.kind === 'pension' && p.owner === worker && take[n] > 1)) clash = y
    pots.forEach((p, n) => {
      p.cost *= p.value ? 1 - take[n] / p.value : 0
      p.value -= take[n]
      if (p.kind === 'funds') p.cost += p.value * DIVIDEND_YIELD
      p.value *= 1 + (isSaved(p.kind) ? save : invest)
    })
    const over = sure - wanted - tax
    if (over > 0 && retired > 0) addCash(pots, alive[0], over)
    if (plan.isa) for (const p of alive) {
      let room = RULES.isaYearly
      for (const c of pots.filter((q) => q.owner === p && q.kind === 'cash')) { const t = Math.min(room, c.value); c.value -= t; c.cost = c.value; room -= t; if (t > 0) addCash(pots, p, t, 'isaCash') }
    }
    pots = pots.filter((p) => p.value > 0.5)

    const now = none(GROUPS)
    for (const p of pots) now[groupOf[p.kind]] += p.value / (k * (1 + inf))
    if (short > 50 * k && shortAt == null) shortAt = ageOn(born(worker), next - 1)!
    years.push({
      taxYear: y, retired, alive: [...alive], ages: Object.fromEntries(people.map((p) => [p, ageOn(born(p), next - 1)!])),
      pots: now, total: sumOf(GROUPS as readonly Group[] as Group[], (g) => now[g]), from: Object.fromEntries(SOURCES.map((s) => [s, source[s] / k])) as Record<Source, number>,
      tax: tax / k, wanted: wanted / k, care: care / k, spent: Math.max(0, wanted - short) / k, short: short / k,
    })

    // Deaths are counted at the end of the tax year in which the chosen age is reached.
    const dying = alive.filter((p) => birthdayAt(born(p), lifeEnd(p)) < next)
    const home = Math.max(0, (homeOf(sheet, facts) ?? 0) - facts.debts) * k * (1 + inf), endBands = bandsFor(y + 1, inf)
    for (const p of dying.sort((a, b) => birthdayAt(born(a), lifeEnd(a)) - birthdayAt(born(b), lifeEnd(b)))) {
      const own = pots.filter((q) => q.owner === p)
      if (alive.length > 1) {
        const other = alive.find((x) => x !== p)!
        homeBands = 1 + homeBandPassed(sumOf(own, (q) => q.value) + home / 2, endBands)
        for (const q of own) { q.owner = other; if (q.kind !== 'pension') q.cost = q.value; else q.tax = lifeEnd(p) < 75 ? 'all' : 'none' }
        alive = [other]
        continue
      }
      const left = sumOf(own, (q) => q.value), pension = sumOf(own.filter((q) => q.kind === 'pension'), (q) => q.value)
      const gifts: Gift[] = [...sheet.gifts.filter((g) => !g.exempt).map((g) => ({ amount: g.amount, day: g.day })), ...(giftMade ? [giftMade] : [])].map((g) => ({ amount: g.amount, years: (next - g.day) / DAYS }))
      const homeOut = facts.toChildren ? home : 0
      const estate = estateTax({ assets: left - pension + home - homeOut, home: homeOut, pension, gifts, nilBands: people.length, homeBands: people.length > 1 ? homeBands : 1 }, endBands)
      const heirsTax = lifeEnd(p) < 75 ? 0 : Math.max(0, pension - estate.pensionTax) * facts.heirRate
      const d = k * (1 + inf)
      const real = Object.fromEntries(Object.entries(estate).map(([n, v]) => [n, v / d])) as typeof estate
      const given = giftMade?.real ?? 0
      return {
        years, shortAt, spent: sumOf(years, (r) => r.spent), taxPaid: sumOf(years, (r) => r.tax), cash, bought, clash,
        end: { taxYear: y, who: p, age: lifeEnd(p), left: left / d, home: home / d, pension: pension / d, given, estate: real, heirsTax: heirsTax / d, family: (left + home - estate.tax - estate.giftTax - heirsTax) / d + given, homeBands: people.length > 1 ? homeBands : 1 },
      }
    }
  }
}
