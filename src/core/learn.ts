import type { RiskChoices } from './appdata'
import { pct, type Day } from './format'
import { latest } from './pay'
import { peopleIn, payOf, type Plans } from './plan'
import { bankOf } from './risk'
import type { Sheet } from './sheet'
import { sum, type Valued } from './wealth'

/** Plain rules, not a trained model. Holds which views were opened on which days, and never an amount. */
export interface Rule { id: string; what: string; why: string; until?: Day; on: boolean; at: number }
export interface Learning {
  on: boolean
  /** Days each view was opened, newest last. */
  seen: Record<string, Day[]>
  /** Days the sheet was changed from the app. */
  saves: Day[]
  /** The first tool opened after each start, by time. */
  starts: Record<string, string>
  rules: Rule[]
  /** When a suggestion was turned down, by its id. */
  no: Record<string, number>
  /** Everything noticed before this was cleared. */
  cleared: number
  at: number
}
export const startLearning = (): Learning => ({ on: true, seen: {}, saves: [], starts: {}, rules: [], no: {}, cleared: 0, at: 0 })

const KEEP = 60, RECENT = 30, OFTEN = 5, TOP = 3, ASK_AGAIN = 90 * 86_400_000
export const VIEWS: Record<string, string> = {
  portfolio: 'Portfolio, Holdings', 'portfolio/income': 'Portfolio, Income', 'portfolio/risk': 'Portfolio, Risk', calendar: 'Calendar', planning: 'Planning, Retirement',
  'planning/inheritance': 'Planning, Inheritance', 'planning/scenarios': 'Planning, Compare', 'planning/details': 'Planning, Details', tax: 'Tax, Return', 'tax/pension': 'Tax, Pension payments', 'tax/save': 'Tax, Ways to save', 'tax/past': 'Tax, Return for an earlier year',
}
export const TOOLS: Record<string, string> = { portfolio: 'Portfolio', calendar: 'Calendar', planning: 'Planning', tax: 'Tax' }

const put = (list: Day[], day: Day) => (list.includes(day) ? list : [...list.filter((d) => d > day - KEEP), day])
/** Returns the same object when there is nothing new, so nothing is saved. */
export function sawView(l: Learning, view: string, day: Day): Learning {
  if (!l.on || !VIEWS[view] || l.seen[view]?.includes(day)) return l
  return { ...l, seen: { ...l.seen, [view]: put(l.seen[view] ?? [], day) } }
}
/** Kept for longer than the views, because a monthly habit takes months to show. */
export const savedSheet = (l: Learning, day: Day): Learning => (!l.on || l.saves.includes(day) ? l : { ...l, saves: [...l.saves, day].slice(-60) })
export const startedWith = (l: Learning, tool: string, at: number): Learning =>
  !l.on || !TOOLS[tool] ? l : { ...l, starts: Object.fromEntries([...Object.entries(l.starts), [String(at), tool]].slice(-8)) }

export const daysSeen = (l: Learning, view: string, day: Day) => (l.seen[view] ?? []).filter((d) => d > day - RECENT && d <= day).length
export const inForce = (l: Learning | undefined, kind: string, day: Day) =>
  (l?.on ? l.rules : []).filter((r) => r.on && r.id.startsWith(`${kind}:`) && (r.until == null || day <= r.until)).map((r) => r.id.slice(kind.length + 1))

/** Both devices' records are joined. For each rule and answer the newest wins. */
export function mergeLearning(a: Learning, b: Learning): Learning {
  const newest = b.at > a.at ? b : a, cleared = Math.max(a.cleared, b.cleared), clearedDay = Math.floor(cleared / 86_400_000)
  // What a device noticed before the other one cleared everything stays cleared.
  const days = (l: Learning, d: Day[]) => (l.cleared === cleared ? d : d.filter((x) => x > clearedDay))
  const join = (x: Day[], y: Day[]) => [...new Set([...x, ...y])].sort((p, q) => p - q)
  const seen: Learning['seen'] = {}
  for (const k of new Set([...Object.keys(a.seen), ...Object.keys(b.seen)])) { const d = join(days(a, a.seen[k] ?? []), days(b, b.seen[k] ?? [])).slice(-KEEP); if (d.length) seen[k] = d }
  const rules = new Map<string, Rule>()
  for (const r of [...a.rules, ...b.rules]) if (r.at >= (rules.get(r.id)?.at ?? 0)) rules.set(r.id, r)
  const no: Learning['no'] = {}
  for (const [k, t] of [...Object.entries(a.no), ...Object.entries(b.no)]) if (t > cleared) no[k] = Math.max(t, no[k] ?? 0)
  const starts = Object.fromEntries(Object.entries({ ...a.starts, ...b.starts }).filter(([t]) => +t > cleared).sort((x, y) => +x[0] - +y[0]).slice(-8))
  return { on: newest.on, seen, saves: join(days(a, a.saves), days(b, b.saves)).slice(-60), starts, rules: [...rules.values()], no, cleared, at: newest.at }
}

export interface Suggestion {
  id: string
  title: string
  why: string
  yes: string
  /** The rule to keep when the answer is yes. Without one, yes opens a tool instead. */
  rule?: Omit<Rule, 'on' | 'at'>
  open?: [string, string]
  /** Accounts to give the same bank name as the one just corrected. */
  bank?: { keys: string[]; name: string }
}
interface Facts { sheet: Sheet; items: Valued[]; day: Day; now: number; plans?: Plans; risk?: Omit<RiskChoices, 'at'>; order: string[]; hidden: string[]; titles: Record<string, string> }

/** Views that have a widget of their own on Overview. */
const WIDGETS: [string, string[]][] = [
  ['interest', ['portfolio/income']], ['limits', ['portfolio/risk']], ['dates', ['calendar']], ['plan', ['planning', 'planning/scenarios', 'planning/inheritance']], ['tax', ['tax']], ['isa', ['tax/save']],
]
const dateOf = (day: Day) => new Date(day * 86_400_000)
const ordinal = (n: number) => `${n}${n > 3 && n < 21 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`

/** The same day each month, or null. Needs three months in a row with a first save within three days of each other. */
export function monthlyDay(saves: Day[]) {
  const first = new Map<number, number>()
  for (const s of [...saves].sort((a, b) => a - b)) { const d = dateOf(s), m = d.getUTCFullYear() * 12 + d.getUTCMonth(); if (!first.has(m)) first.set(m, d.getUTCDate()) }
  const last = [...first].slice(-3)
  if (last.length < 3 || last[2][0] - last[0][0] !== 2) return null
  const d = last.map((x) => x[1]).sort((a, b) => a - b)
  return d[2] - d[0] <= 3 ? Math.min(28, d[1]) : null
}

/** Growth a year on investments since the first snapshot, leaving out money moved in or out. Null with under a year of records. */
export function actualGrowth(sheet: Sheet, items: Valued[], day: Day) {
  const own = items.filter((h) => h.assetClass !== 'Cash savings' && h.type !== 'Pension' && h.value > 0)
  const keys = new Set(own.map((h) => h.key)), rows = sheet.history.filter((r) => keys.has(r.key))
  const from = Math.min(...rows.map((r) => r.day))
  if (!rows.length || day - from < 365) return null
  const then = rows.filter((r) => r.day === from), had = new Set(then.map((r) => r.key))
  const start = sum(then, (r) => r.value), flow = sum(rows.filter((r) => r.day > from && had.has(r.key)), (r) => r.flow), end = sum(own.filter((h) => had.has(h.key)), (h) => h.value)
  const base = start + flow / 2
  if (base <= 0) return null
  return { from, yearly: (1 + (end - start - flow) / base) ** (365.25 / (day - from)) - 1 }
}

export function suggestions(l: Learning, f: Facts): Suggestion[] {
  if (!l.on) return []
  const { sheet, items, day, plans, risk } = f, out: Suggestion[] = []

  // An assumption that no longer matches what is on the sheet.
  if (plans) {
    const plan = plans.list[plans.pick] ?? plans.list[0]
    const cash = items.filter((h) => h.assetClass === 'Cash savings' && h.value > 0 && h.rate), rated = sum(cash, (h) => h.value)
    const now = rated ? sum(cash, (h) => h.value * h.rate!) / rated : 0, planned = (1 + plan.cash) * (1 + plan.inflation) - 1
    if (rated && Math.abs(now - planned) >= 0.01) out.push({ id: 'review:cash', title: 'Check the savings rate in your plan', yes: 'Open Retirement', open: ['planning', ''],
      why: `Your savings earn about ${pct(now)} today. The plan assumes ${pct(planned)} every year, which is ${pct(plan.cash)} above inflation. Today’s rates may not last, so leave it if you chose it on purpose.` })
    const grown = actualGrowth(sheet, items, day), expected = (1 + plan.growth) * (1 + plan.inflation) - 1
    if (grown && Math.abs(grown.yearly - expected) >= 0.03) out.push({ id: 'review:growth', title: 'Check the growth rate in your plan', yes: 'Open Retirement', open: ['planning', ''],
      why: `On your sheet’s records, investments outside the pension have changed by about ${pct(grown.yearly)} a year. The plan assumes ${pct(expected)}. A short record says little about the future.` })
    const worker = [...peopleIn(items)].sort((a, b) => payOf(sheet, plans.facts, b, day) - payOf(sheet, plans.facts, a, day))[0]
    const typed = plans.facts.paidIn[worker]
    if (typed != null && sheet.pay?.holder === worker) {
      const n = latest(sheet.pay), actual = 12 * (n.own + n.employer)
      if (actual > 0 && Math.abs(typed / actual - 1) > 0.05) out.push({ id: 'review:paidIn', title: 'Check the pension payments in your plans', yes: 'Open Details', open: ['planning', 'details'],
        why: `The amount typed for ${worker}’s pension differs from the latest payslip on the sheet by more than 5%. Clear the box to use the payslip.` })
    }
  }

  // A corrected bank name that fits another account.
  if (risk) for (const h of items) {
    const name = risk.banks[h.key]
    if (!name) continue
    const usual = bankOf(h, { banks: {} }), same = items.filter((x) => x.key !== h.key && x.value > 0 && x.assetClass === 'Cash savings' && !risk.banks[x.key] && bankOf(x, { banks: {} }) === usual)
    if (usual !== name && same.length) out.push({ id: `bank:${usual}`, title: `Name matching accounts ${name}`, yes: 'Name them the same', bank: { keys: same.map((x) => x.key), name },
      why: `You changed ${usual} to ${name} for ${h.account}. ${same.map((x) => `${x.account} (${x.holder})`).join(', ')} still ${same.length === 1 ? 'has' : 'have'} the old name in the bank limit check.` })
  }

  // The day of the month the sheet is usually updated.
  const d = monthlyDay(l.saves)
  if (d && !l.rules.some((r) => r.id.startsWith('remind:') && r.on)) out.push({ id: `remind:${d}`, title: `Add a reminder on the ${ordinal(d)} of each month`, yes: 'Add the reminder',
    why: `You updated your sheet around the ${ordinal(d)} in each of the last three months.`, rule: { id: `remind:${d}`, what: `Calendar reminder to update your values on the ${ordinal(d)} of each month`, why: `You updated your sheet around the ${ordinal(d)} three months in a row.` } })

  // A view opened often whose widget is hidden or low down.
  const shown = f.order.filter((id) => !f.hidden.includes(id)), date = dateOf(day)
  const april = Date.UTC(date.getUTCFullYear(), 3, 5) / 86_400_000
  for (const [id, n, view] of WIDGETS.map(([id, views]) => { const [n, v] = views.map((v) => [daysSeen(l, v, day), v] as const).sort((a, b) => b[0] - a[0])[0]; return [id, n, v] as const }).sort((a, b) => b[1] - a[1])) {
    const place = shown.indexOf(id)
    if (n < OFTEN || (place >= 0 && place < TOP) || !f.titles[id]) continue
    const why = `You opened ${VIEWS[view]} on ${n} of the last ${RECENT} days.`
    const until = id === 'isa' ? (day <= april ? april : undefined) : undefined
    if (id === 'isa' && until == null) continue
    const what = `“${f.titles[id]}” comes first on Overview${until ? ' until 5 April' : ''}`
    out.push({ id: `first:${id}`, title: `Move “${f.titles[id]}” to the top${until ? ' until 5 April' : ''}?`, why, yes: 'Move it to the top', rule: { id: `first:${id}`, what, why, ...(until ? { until } : {}) } })
  }

  // The tool opened first nearly every time.
  const starts = Object.values(l.starts).slice(-6)
  for (const [tool, name] of Object.entries(TOOLS)) {
    const n = starts.filter((t) => t === tool).length
    if (n >= OFTEN && !l.rules.some((r) => r.id.startsWith('start:') && r.on)) out.push({ id: `start:${tool}`, title: `Open the app on ${name}?`, yes: `Start on ${name}`,
      why: `When you moved on from Overview, you went to ${name} first in ${n} of the last ${starts.length} visits.`, rule: { id: `start:${tool}`, what: `The app opens on ${name}`, why: `You went there first in ${n} of ${starts.length} visits.` } })
  }
  // A rule already kept is not suggested again, even when it is switched off.
  return out.filter((s) => !(f.now - (l.no[s.id] ?? 0) < ASK_AGAIN) && !l.rules.some((r) => r.id === s.id && (r.until == null || day <= r.until)))
}
