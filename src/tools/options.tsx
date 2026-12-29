import { useEffect, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { money, pct, showDay } from '../core/format'
import { CARE, startingCare } from '../core/care'
import type { Annuity } from '../core/annuity'
import { ageOn, BASE_PLAN, DEFAULT_LIFE, type Order, type Plan } from '../core/plan'
import { Pills } from './parts'
import { Title } from './help'
import { Slide, type PlanView } from './planning'

/** Every choice about the pension and the order, in one place, for the options and for the comparisons further down. */
export type Way = 'bits' | 'cash' | 'life'
export const WAYS: Record<Way, [string, string]> = {
  bits: ['A bit at a time', 'A quarter of each withdrawal is tax-free, and the rest stays invested.'],
  cash: ['Tax-free cash first', 'All the tax-free cash is taken at retirement and kept in investments outside an ISA.'],
  life: ['Buy an income for life', 'Part of the pension is swapped for an annuity. The rest is taken a bit at a time.'],
}
export const ORDERS: Record<Order, [string, string]> = {
  savings: ['Savings first', 'Savings, then ISAs and investments. The pension is used last.'],
  pension: ['Pension first', 'The pension pays for everything until it is used up.'],
  bands: ['A bit of both', 'Enough pension to use the 0% and 20% tax bands each year, then savings.'],
}
export function waysOf({ plan, people, worker, day, plans }: PlanView) {
  const a: Annuity = plan.annuity ?? { share: 0.5, age: Math.min(75, Math.max(65, plan.retire, ageOn(plans.facts.born[worker], day)!)), kind: people.length > 1 ? 'joint' : 'level' }
  const changes: Record<Way, Partial<Plan>> = { bits: { cashFirst: undefined, annuity: undefined }, cash: { cashFirst: true, annuity: undefined }, life: { cashFirst: undefined, annuity: a } }
  return { a, changes, way: (plan.annuity ? 'life' : plan.cashFirst ? 'cash' : 'bits') as Way }
}
export const hasPension = (v: PlanView) => v.items.some((h) => h.type === 'Pension' && h.holder === v.worker && h.value > 0)

type GroupId = 'spend' | 'life' | 'grow' | 'pension'
interface Option {
  id: string
  group: GroupId
  /** How it reads in the list of changes. */
  name: string
  changed: boolean
  /** Puts it back to the starting figure. It is given the plan so several can be put back together. */
  back: (p: Plan) => Partial<Plan>
  view: ComponentChildren
}
const ICONS: Record<GroupId, [string, string]> = {
  spend: ['Spending', 'M4 7h16v11H4zM4 11h16M15 15h2'],
  life: ['Later life', 'M12 20s-7-4.4-7-9.5A3.8 3.8 0 0 1 12 8a3.8 3.8 0 0 1 7 2.5C19 15.6 12 20 12 20z'],
  grow: ['Growth and markets', 'M4 17l5-5 4 3 7-8M15 7h5v5'],
  pension: ['Pension and ISAs', 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3'],
}
const whole = (n: number) => `${Math.round(n * 100)}%`
const perYear = (n: number) => (n === 0 ? 'No change' : `${pct(Math.abs(n))} ${n < 0 ? 'less' : 'more'} a year`)
const Switch = ({ on, flip, children }: { on: boolean; flip: () => void; children: ComponentChildren }) =>
  <button class="switch flip" role="switch" aria-checked={on} onClick={flip}><span>{children}</span><span class="track" aria-hidden="true"><i /></span></button>
const jump = (id: string) => { const e = document.getElementById(id); e?.scrollIntoView(); e?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }) }

function optionsOf(v: PlanView): Option[] {
  const { plan, show, people, worker, setPlan } = v
  const { later, care } = plan, base = BASE_PLAN
  const differs = (a: number, b: number) => Math.abs(a - b) > 1e-9
  type Key = 'spend' | 'alone' | 'growth' | 'cash' | 'inflation' | 'crash'
  const slide = (group: GroupId, key: Key, help: `k-${Key}`, label: string, min: number, max: number, step: number, say: string, unit = 100): Option => {
    const changed = differs(plan[key], base[key]), back = () => ({ [key]: base[key] })
    return { id: key, group, name: `${label}: ${say}`, changed, back, view: <Slide help={help} label={label} value={plan[key] * unit} min={min} max={max} step={step} say={say} set={(n, keep) => setPlan({ [key]: n / unit }, keep)} back={changed ? () => setPlan(back()) : undefined} /> }
  }
  const start = startingCare(people), wayNow = waysOf(v)
  const laterStart = { age: 80, change: -0.01 }
  const list: Option[] = [
    slide('spend', 'spend', 'k-spend', 'Spending a year, after tax', 20_000, 200_000, 5_000, money(plan.spend, show), 1),
    ...(people.length > 1 ? [slide('spend', 'alone', 'k-alone', 'Spending after the first death', 40, 100, 5, whole(plan.alone))] : []),
    { id: 'later', group: 'spend', name: `Spending from ${later?.age}: ${perYear(later?.change ?? 0).toLowerCase()}`, changed: !!later, back: () => ({ later: undefined }), view: <>
      <Switch on={!!later} flip={() => setPlan({ later: later ? undefined : laterStart })}>Spending changes later in life</Switch>
      {later && <div class="stack nested">
        <Slide help="k-later-age" label={`From when ${worker} is`} value={later.age} min={60} max={95} step={1} say={String(later.age)} set={(n, keep) => setPlan({ later: { ...later, age: n } }, keep)} back={later.age !== laterStart.age ? () => setPlan({ later: { ...later, age: laterStart.age } }) : undefined} />
        <Slide help="k-later" label="Change each year" value={later.change * 100} min={-5} max={3} step={0.5} say={perYear(later.change)} set={(n, keep) => setPlan({ later: { ...later, change: n / 100 } }, keep)} back={differs(later.change, laterStart.change) ? () => setPlan({ later: { ...later, change: laterStart.change } }) : undefined} /></div>}</> },
    ...people.map((p): Option => {
      const age = plan.lives[p] ?? DEFAULT_LIFE, changed = age !== DEFAULT_LIFE, back = (x: Plan) => ({ lives: { ...x.lives, [p]: DEFAULT_LIFE } })
      return { id: `lives-${p}`, group: 'life', name: `${p} lives to: ${age}`, changed, back, view: <Slide help="k-lives" label={`${p} lives to`} value={age} min={Math.max(70, ageOn(v.plans.facts.born[p], v.day)! + 2)} max={105} step={1} say={String(age)} set={(n, keep) => setPlan({ lives: { ...plan.lives, [p]: n } }, keep)} back={changed ? () => setPlan(back(plan)) : undefined} /> }
    }),
    { id: 'care', group: 'life', name: `Care costs${care && care.who.length < people.length ? ` for ${care.who.join(' and ')}` : ''}`, changed: !!care, back: () => ({ care: undefined }), view: <>
      <Switch on={!!care} flip={() => setPlan({ care: care ? undefined : start })}>Include care costs at the end of life</Switch>
      {care && <div class="stack nested">
        {people.length > 1 && <Pills label="Who needs care" value={care.who.length > 1 ? '' : care.who[0]} pick={(w) => setPlan({ care: { ...care, who: w ? [w] : people } })} options={[...people.map((p) => [p, p] as const), ['', 'Both'] as const]} />}
        <Slide help="k-care-years" label={care.who.length > 1 ? 'Years of care each' : 'Years of care'} value={care.years} min={1} max={10} step={1} say={String(care.years)} set={(n, keep) => setPlan({ care: { ...care, years: n } }, keep)} back={care.years !== start.years ? () => setPlan({ care: { ...care, years: start.years } }) : undefined} />
        <Slide help="k-care" label={care.who.length > 1 ? 'Care costs a year, each' : 'Care costs a year'} value={care.yearly} min={5_000} max={150_000} step={1_000} say={money(care.yearly, show)} set={(n, keep) => setPlan({ care: { ...care, yearly: n } }, keep)} back={care.yearly !== start.yearly ? () => setPlan({ care: { ...care, yearly: start.yearly } }) : undefined} />
        <p class="mu sm">UK averages for people who pay for themselves: {money(CARE.residential, true)} a week in a care home, or {money(CARE.nursing, true)} with nursing (<a href={CARE.source} target="_blank" rel="noreferrer">carehome.co.uk</a>, {showDay(CARE.checked)}). An average stay was about two years in <a href={CARE.staySource} target="_blank" rel="noreferrer">one study</a>.</p></div>}</> },
    slide('grow', 'growth', 'k-growth', 'Investments grow, above inflation', -1, 6, 0.5, pct(plan.growth)),
    slide('grow', 'cash', 'k-cash', 'Savings grow, above inflation', -2, 4, 0.5, pct(plan.cash)),
    slide('grow', 'inflation', 'k-inflation', 'Inflation', 0, 6, 0.5, pct(plan.inflation)),
    slide('grow', 'crash', 'k-crash', 'Fall in the first year of retirement', 0, 50, 5, plan.crash ? `-${whole(plan.crash)}` : 'No fall'),
    { id: 'isa', group: 'pension', name: 'Savings moved into ISAs', changed: plan.isa !== base.isa, back: () => ({ isa: base.isa }), view: <Switch on={plan.isa} flip={() => setPlan({ isa: !plan.isa })}>Move £20,000 of savings each into ISAs every year</Switch> },
    { id: 'order', group: 'pension', name: `Money to use: ${ORDERS[plan.order][0].toLowerCase()}`, changed: plan.order !== base.order, back: () => ({ order: base.order }), view: <div class="pickone"><strong>Which money to use first</strong>
      <Pills label="Money to use first" value={plan.order} pick={(order) => setPlan({ order })} options={(Object.keys(ORDERS) as Order[]).map((o) => [o, ORDERS[o][0]] as const)} />
      <p class="mu sm">{ORDERS[plan.order][1]} <button class="link" onClick={() => jump('money-order')}>Compare them</button></p></div> },
  ]
  if (hasPension(v)) list.push({ id: 'way', group: 'pension', name: `Pension: ${WAYS[wayNow.way][0].toLowerCase()}`, changed: wayNow.way !== 'bits', back: () => wayNow.changes.bits, view: <div class="pickone"><strong>How to take {worker}’s pension</strong>
    <Pills label="Way to take the pension" value={wayNow.way} pick={(w) => { if (w !== wayNow.way) setPlan(wayNow.changes[w]) }} options={(Object.keys(WAYS) as Way[]).map((w) => [w, WAYS[w][0]] as const)} />
    <p class="mu sm">{WAYS[wayNow.way][1]} <button class="link" onClick={() => jump('take-pension')}>{wayNow.way === 'life' ? 'Compare them and set the details' : 'Compare them'}</button></p></div> })
  return list
}

/** What each group is set to, so it can be read without opening it. */
function summaries(v: PlanView): Record<GroupId, string> {
  const { plan, show, people } = v, { later, care } = plan
  const ages = people.map((p) => plan.lives[p] ?? DEFAULT_LIFE)
  return {
    spend: `${money(plan.spend, show)} a year${people.length > 1 ? `, ${whole(plan.alone)} after the first death` : ''}${later ? `, ${perYear(later.change).toLowerCase()} from ${later.age}` : ''}`,
    life: `${ages.length > 1 ? (ages[0] === ages[1] ? `Both live to ${ages[0]}` : `Live to ${ages.join(' and ')}`) : `Lives to ${ages[0]}`}, ${care ? `${care.years} ${care.years === 1 ? 'year' : 'years'} of care${care.who.length > 1 ? ' each' : people.length > 1 ? ` for ${care.who[0]}` : ''}` : 'no care costs'}`,
    grow: `${pct(plan.growth)} growth, ${pct(plan.inflation)} inflation${plan.crash ? `, ${whole(plan.crash)} fall at the start` : ''}`,
    pension: `${ORDERS[plan.order][0]}${hasPension(v) ? `, pension ${{ bits: 'a bit at a time', cash: 'cash taken first', life: 'partly swapped for an income' }[waysOf(v).way]}` : ''}${plan.isa ? ', savings into ISAs' : ''}`,
  }
}

/** The result, floating at the top while the options are on the screen and the main result is not. */
function Glance({ v }: { v: PlanView }) {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const main = document.getElementById('plan-result')
    if (!main) return
    const o = new IntersectionObserver(([e]) => setOn(!e.isIntersecting && e.boundingClientRect.top < 0))
    o.observe(main)
    return () => o.disconnect()
  }, [])
  const { result: r, show } = v, most = Math.max(1, ...r.years.map((y) => y.total))
  return <div class="glance" aria-hidden="true">{on && <div><div class="split"><strong>{r.shortAt == null ? 'Lasts at steady growth' : `Runs short at ${r.shortAt}`}</strong><span class="mu sm">{money(r.end.left, show)} left</span></div>
    <div class="glimpse">{r.years.map((y) => <i style={{ height: `${Math.max(3, (y.total / most) * 100)}%` }} />)}</div></div>}</div>
}

export function PlanOptions({ v, retire }: { v: PlanView; retire: ComponentChildren }) {
  const { plan, setPlan } = v
  const [open, setOpen] = useState<GroupId | null>('spend')
  const [only, setOnly] = useState(false)
  const [undo, setUndo] = useState<{ before: Plan; after: string } | null>(null)
  const options = optionsOf(v), changed = options.filter((o) => o.changed), says = summaries(v)
  const putBack = (list: Option[]) => {
    const after = list.reduce<Plan>((p, o) => ({ ...p, ...o.back(p) }), plan)
    setUndo({ before: plan, after: JSON.stringify(after) })
    setPlan(after)
  }
  const canUndo = undo && undo.after === JSON.stringify(plan)
  const groups = (Object.keys(ICONS) as GroupId[]).filter((g) => !only || changed.some((o) => o.group === g))
  return (
    <div class="options">
      <Glance v={v} />
      {retire && <section class="card">{retire}</section>}
      <div class="head"><Title help="n-change">Plan options</Title><Pills label="Options to show" value={only ? 'changed' : 'all'} pick={(x) => setOnly(x === 'changed')} options={[['all', 'All'], ['changed', `Changed (${changed.length})`]]} /></div>
      {changed.length > 0 && <div class="row changes">{changed.map((o) => <button key={o.id} aria-label={`Put back ${o.name}`} onClick={() => putBack([o])}><span>{o.name}</span><svg width="12" height="12" viewBox="0 0 12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" /></svg></button>)}
        {changed.length > 1 && <button class="link" onClick={() => putBack(changed)}>Put all back</button>}</div>}
      <p class="mu sm" role="status" hidden={!canUndo}>{canUndo && <>Put back to the starting figure. <button class="link" onClick={() => { /* Unset values are named, or they would not be cleared. */ setPlan({ later: undefined, care: undefined, cashFirst: undefined, annuity: undefined, ...undo.before }); setUndo(null) }}>Undo</button></>}</p>
      {only && !changed.length && <p class="mu">Nothing is changed from the starting figures.</p>}
      {groups.map((g) => {
        const n = changed.filter((o) => o.group === g).length, isOpen = only || open === g
        return <section key={g} class="card group"><button aria-expanded={isOpen} aria-controls={`group-${g}`} onClick={() => { setOnly(false); setOpen(open === g ? null : g) }}>
          <span class="badge"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={ICONS[g][1]} /></svg></span>
          <span class="says"><span class="row"><strong>{ICONS[g][0]}</strong>{n > 0 && <span class="tag">{n} changed</span>}</span><span class="mu sm">{says[g]}</span></span>
          <svg class="turn" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></button>
          <div id={`group-${g}`} class="stack" hidden={!isOpen}>{isOpen && options.filter((o) => o.group === g && (!only || o.changed)).map((o) => <div key={o.id}>{o.view}</div>)}</div></section>
      })}
    </div>
  )
}
