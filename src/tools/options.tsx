import { useEffect, useRef, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { money, pct, showDay } from '../core/format'
import { CARE, startingCare } from '../core/care'
import { ageOn, BASE_PLAN, DEFAULT_LIFE, type Plan } from '../core/plan'
import { Reach, Turn } from './fold'
import { Title } from './help'
import { Pills } from './parts'
import { hasPension, MoneyOrder, ORDERS, TakePension, waysOf } from './pension'
import { Slide, type PlanView } from './planning'

type GroupId = 'spend' | 'life' | 'gift' | 'grow' | 'pension'
interface Option {
  id: string
  group: GroupId
  changed: boolean
  /** Puts it back to the starting figure. It is given the plan so several can be put back together. */
  back: (p: Plan) => Partial<Plan>
  view: ComponentChildren
}
const ICONS: Record<GroupId, [string, string]> = {
  spend: ['Spending', 'M4 7h16v11H4zM4 11h16M15 15h2'],
  life: ['Later life', 'M12 20s-7-4.4-7-9.5A3.8 3.8 0 0 1 12 8a3.8 3.8 0 0 1 7 2.5C19 15.6 12 20 12 20z'],
  gift: ['Gifts to family', 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0'],
  grow: ['Growth and markets', 'M4 17l5-5 4 3 7-8M15 7h5v5'],
  pension: ['Pension and ISAs', 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3'],
}
const whole = (n: number) => `${Math.round(n * 100)}%`
const perYear = (n: number) => (n === 0 ? 'No change' : `${pct(Math.abs(n))} ${n < 0 ? 'less' : 'more'} a year`)
const Switch = ({ on, flip, children }: { on: boolean; flip: () => void; children: ComponentChildren }) =>
  <button class="switch flip" role="switch" aria-checked={on} onClick={flip}><span>{children}</span><span class="track" aria-hidden="true"><i /></span></button>

function optionsOf(v: PlanView): Option[] {
  const { plan, show, people, worker, setPlan } = v
  const { later, care } = plan, base = BASE_PLAN
  const differs = (a: number, b: number) => Math.abs(a - b) > 1e-9
  type Key = 'spend' | 'alone' | 'growth' | 'cash' | 'inflation' | 'crash'
  const slide = (group: GroupId, key: Key, help: `k-${Key}`, label: string, min: number, max: number, step: number, say: string, unit = 100): Option => {
    const changed = differs(plan[key], base[key]), back = () => ({ [key]: base[key] })
    return { id: key, group, changed, back, view: <Slide help={help} label={label} value={plan[key] * unit} min={min} max={max} step={step} say={say} set={(n, keep) => setPlan({ [key]: n / unit }, keep)} back={changed ? () => setPlan(back()) : undefined} /> }
  }
  const start = startingCare(people), wayNow = waysOf(v)
  const laterStart = { age: 80, change: -0.01 }
  const list: Option[] = [
    slide('spend', 'spend', 'k-spend', 'Spending a year, after tax', 20_000, 200_000, 5_000, money(plan.spend, show), 1),
    ...(people.length > 1 ? [slide('spend', 'alone', 'k-alone', 'Spending after the first death', 40, 100, 5, whole(plan.alone))] : []),
    { id: 'later', group: 'spend', changed: !!later, back: () => ({ later: undefined }), view: <>
      <Switch on={!!later} flip={() => setPlan({ later: later ? undefined : laterStart })}>Spending changes later in life</Switch>
      {later && <div class="stack nested">
        <Slide help="k-later-age" label={`From when ${worker} is`} value={later.age} min={60} max={95} step={1} say={String(later.age)} set={(n, keep) => setPlan({ later: { ...later, age: n } }, keep)} back={later.age !== laterStart.age ? () => setPlan({ later: { ...later, age: laterStart.age } }) : undefined} />
        <Slide help="k-later" label="Change each year" value={later.change * 100} min={-5} max={3} step={0.5} say={perYear(later.change)} set={(n, keep) => setPlan({ later: { ...later, change: n / 100 } }, keep)} back={differs(later.change, laterStart.change) ? () => setPlan({ later: { ...later, change: laterStart.change } }) : undefined} /></div>}</> },
    ...people.map((p): Option => {
      const age = plan.lives[p] ?? DEFAULT_LIFE, changed = age !== DEFAULT_LIFE, back = (x: Plan) => ({ lives: { ...x.lives, [p]: DEFAULT_LIFE } })
      return { id: `lives-${p}`, group: 'life', changed, back, view: <Slide help="k-lives" label={`${p} lives to`} value={age} min={Math.max(70, ageOn(v.plans.facts.born[p], v.day)! + 2)} max={105} step={1} say={String(age)} set={(n, keep) => setPlan({ lives: { ...plan.lives, [p]: n } }, keep)} back={changed ? () => setPlan(back(plan)) : undefined} /> }
    }),
    { id: 'care', group: 'life', changed: !!care, back: () => ({ care: undefined }), view: <>
      <Switch on={!!care} flip={() => setPlan({ care: care ? undefined : start })}>Include care costs at the end of life</Switch>
      {care && <div class="stack nested">
        {people.length > 1 && <Pills label="Who needs care" value={care.who.length > 1 ? '' : care.who[0]} pick={(w) => setPlan({ care: { ...care, who: w ? [w] : people } })} options={[...people.map((p) => [p, p] as const), ['', 'Both'] as const]} />}
        <Slide help="k-care-years" label={care.who.length > 1 ? 'Years of care each' : 'Years of care'} value={care.years} min={1} max={10} step={1} say={String(care.years)} set={(n, keep) => setPlan({ care: { ...care, years: n } }, keep)} back={care.years !== start.years ? () => setPlan({ care: { ...care, years: start.years } }) : undefined} />
        <Slide help="k-care" label={care.who.length > 1 ? 'Care costs a year, each' : 'Care costs a year'} value={care.yearly} min={5_000} max={150_000} step={1_000} say={money(care.yearly, show)} set={(n, keep) => setPlan({ care: { ...care, yearly: n } }, keep)} back={care.yearly !== start.yearly ? () => setPlan({ care: { ...care, yearly: start.yearly } }) : undefined} />
        <p class="mu sm">UK averages for people who pay for themselves: {money(CARE.residential, true)} a week in a care home, or {money(CARE.nursing, true)} with nursing (<a href={CARE.source} target="_blank" rel="noreferrer">carehome.co.uk</a>, {showDay(CARE.checked)}). An average stay was about two years in <a href={CARE.staySource} target="_blank" rel="noreferrer">one study</a>.</p></div>}</> },
    { id: 'gift', group: 'gift', changed: plan.gift !== base.gift, back: () => ({ gift: base.gift, giftAge: base.giftAge }), view: <div class="stack">
      <Slide help="k-gift" label="Give to family" value={plan.gift} min={0} max={1_000_000} step={25_000} say={plan.gift ? money(plan.gift, show) : 'Nothing extra'} set={(n, keep) => setPlan({ gift: n }, keep)} back={plan.gift !== base.gift ? () => setPlan({ gift: base.gift, giftAge: base.giftAge }) : undefined} />
      <Slide help="k-gift-age" label={`When ${worker} is`} value={plan.giftAge} min={ageOn(v.plans.facts.born[worker], v.day)!} max={90} step={1} say={String(plan.giftAge)} set={(n, keep) => setPlan({ giftAge: n }, keep)} />
      <p class="mu sm">On top of gifts already on your sheet. A gift counts for Inheritance Tax for seven years.</p></div> },
    slide('grow', 'growth', 'k-growth', 'Investments grow, above inflation', -1, 6, 0.5, pct(plan.growth)),
    slide('grow', 'cash', 'k-cash', 'Savings grow, above inflation', -2, 4, 0.5, pct(plan.cash)),
    slide('grow', 'inflation', 'k-inflation', 'Inflation', 0, 6, 0.5, pct(plan.inflation)),
    slide('grow', 'crash', 'k-crash', 'Fall in the first year of retirement', 0, 50, 5, plan.crash ? `-${whole(plan.crash)}` : 'No fall'),
    { id: 'isa', group: 'pension', changed: plan.isa !== base.isa, back: () => ({ isa: base.isa }), view: <Switch on={plan.isa} flip={() => setPlan({ isa: !plan.isa })}>Move £20,000 of savings each into ISAs every year</Switch> },
    { id: 'order', group: 'pension', changed: plan.order !== base.order, back: () => ({ order: base.order }), view: <MoneyOrder v={v} /> },
  ]
  if (hasPension(v)) list.push({ id: 'way', group: 'pension', changed: wayNow.way !== 'bits', back: () => wayNow.changes.bits, view: <TakePension v={v} /> })
  return list
}

/** What each group is set to, so it can be read without opening it. */
function summaries(v: PlanView): Record<GroupId, string> {
  const { plan, show, people } = v, { later, care } = plan
  const ages = people.map((p) => plan.lives[p] ?? DEFAULT_LIFE)
  return {
    spend: `${money(plan.spend, show)} a year${people.length > 1 ? `, ${whole(plan.alone)} after the first death` : ''}${later ? `, ${perYear(later.change).toLowerCase()} from ${later.age}` : ''}`,
    life: `${ages.length > 1 ? (ages[0] === ages[1] ? `Both live to ${ages[0]}` : `Live to ${ages.join(' and ')}`) : `Lives to ${ages[0]}`}, ${care ? `${care.years} ${care.years === 1 ? 'year' : 'years'} of care${care.who.length > 1 ? ' each' : people.length > 1 ? ` for ${care.who[0]}` : ''}` : 'no care costs'}`,
    gift: plan.gift > 0 ? `${money(plan.gift, show)} when ${v.worker} is ${plan.giftAge}` : 'Nothing extra',
    grow: `${pct(plan.growth)} growth, ${pct(plan.inflation)} inflation${plan.crash ? `, ${whole(plan.crash)} fall at the start` : ''}`,
    pension: `${ORDERS[plan.order][0]}${hasPension(v) ? `, pension ${{ bits: 'a bit at a time', cash: 'cash taken first', life: 'partly swapped for an income' }[waysOf(v).way]}` : ''}${plan.isa ? ', savings into ISAs' : ''}`,
  }
}

/** The result, kept in sight while the options are on the screen and the main result is not. */
function Glance({ v, estate }: { v: PlanView; estate: boolean }) {
  const [on, setOn] = useState(false), here = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const seen = { panel: false, main: false }, main = document.getElementById('plan-result')
    const o = new IntersectionObserver((list) => { for (const e of list) seen[e.target === main ? 'main' : 'panel'] = e.isIntersecting; setOn(seen.panel && !seen.main) }, { rootMargin: '0px 0px -64px' })
    o.observe(here.current!.parentElement!)
    if (main) o.observe(main)
    return () => o.disconnect()
  })
  const { result: r, show } = v, most = Math.max(1, ...r.years.map((y) => y.total))
  return <div ref={here} class="glance" aria-hidden="true">{on && <div><div class="split"><strong>{r.shortAt == null ? 'Lasts at steady growth' : `Runs short at ${r.shortAt}`}</strong><span class="mu sm">{estate ? `${money(r.end.estate.tax + r.end.estate.giftTax, show)} tax at the end` : `${money(r.end.left, show)} left`}</span></div>
    <div class="glimpse">{r.years.map((y) => <i style={{ height: `${Math.max(3, (y.total / most) * 100)}%` }} />)}</div></div>}</div>
}

/** The one place a plan is picked and changed. Retirement and Inheritance both show it, because both are results of the same plan. */
export function PlanOptions({ v, estate = false, folded = false }: { v: PlanView; estate?: boolean; folded?: boolean }) {
  const { plan, plans, save, setPlan, worker, result } = v, now = ageOn(plans.facts.born[worker], v.day)!
  const [every, setAll] = useState(!estate), [shown, setShown] = useState(!folded)
  // Folded away, one press is enough to reach every option.
  const all = folded || every
  const [open, setOpen] = useState<GroupId | null>(estate ? 'gift' : null)
  const [only, setOnly] = useState(false)
  const [undo, setUndo] = useState<{ before: Plan; after: string } | null>(null)
  const options = optionsOf(v), changed = options.filter((o) => o.changed), says = summaries(v)
  const working = result.years[0].retired < 1 || plan.retire > result.years[0].ages[worker]
  const putAllBack = () => {
    const after = changed.reduce<Plan>((p, o) => ({ ...p, ...o.back(p) }), plan)
    setUndo({ before: plan, after: JSON.stringify(after) })
    setPlan(after)
  }
  const canUndo = undo && undo.after === JSON.stringify(plan)
  const groups = (Object.keys(ICONS) as GroupId[]).filter((g) => !only || changed.some((o) => o.group === g))
  return (
    <section class="card options" aria-label="Plan options">
      {folded && <button class="wide-row change" aria-expanded={shown} onClick={() => setShown(!shown)}><span class="says"><strong>Change this plan</strong><span class="mu sm">{plans.list.length > 1 && `${plan.name}. `}{working || now < 75 ? `${worker} retires ${plan.retire <= now ? 'now' : `at ${plan.retire}`}, spending` : 'Spending'} {money(plan.spend, v.show)} a year</span></span>{changed.length > 0 && <span class="tag">{changed.length} changed</span>}<Turn /></button>}
      {shown && <><Glance v={v} estate={estate} />
      <div class="head"><label class="inline">Plan<select value={plans.list.indexOf(plan)} onChange={(e) => save({ ...plans, pick: Number(e.currentTarget.value) })}>{plans.list.map((p, i) => <option value={i}>{p.name}</option>)}</select></label>{!folded && <Reach to="plan" />}</div>
      {(working || now < 75) && <Slide help="k-retire" label={`${worker} retires at`} value={Math.max(plan.retire, now)} min={now} max={75} step={1} say={plan.retire <= now ? 'Now' : String(plan.retire)} set={(n, keep) => setPlan({ retire: n }, keep)} />}
      {estate && !folded && <button class="wide-row" aria-expanded={all} onClick={() => setAll(!all)}><span class="says"><strong>All plan options</strong><span class="mu sm">The same ones as under Retirement, with gifts to family</span></span><Turn /></button>}
      {all && <>
      <div class="head">{!estate && <Title help="n-change">Plan options</Title>}<Pills label="Options to show" value={only ? 'changed' : 'all'} pick={(x) => setOnly(x === 'changed')} options={[['all', 'All'], ['changed', `Changed (${changed.length})`]]} /></div>
      {only && changed.length > 0 && <p class="mu sm">These differ from the figures the app starts with. <button class="link" onClick={putAllBack}>Put all back</button></p>}
      <p class="mu sm" role="status" hidden={!canUndo}>{canUndo && <>Put back to the starting figures. <button class="link" onClick={() => { /* Unset values are named, or they would not be cleared. */ setPlan({ later: undefined, care: undefined, cashFirst: undefined, annuity: undefined, ...undo.before }); setUndo(null) }}>Undo</button></>}</p>
      {only && !changed.length && <p class="mu">Nothing is changed from the starting figures.</p>}
      {groups.map((g) => {
        const n = changed.filter((o) => o.group === g).length, isOpen = only || open === g
        return <div key={g} class="group"><button aria-expanded={isOpen} aria-controls={`group-${g}`} onClick={() => { setOnly(false); setOpen(open === g ? null : g) }}>
          <span class="badge"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={ICONS[g][1]} /></svg></span>
          <span class="says"><span class="row"><strong>{ICONS[g][0]}</strong>{n > 0 && <span class="tag">{n} changed</span>}</span><span class="mu sm">{says[g]}</span></span>
          <Turn /></button>
          <div id={`group-${g}`} class="stack" hidden={!isOpen}>{isOpen && options.filter((o) => o.group === g && (!only || o.changed)).map((o) => <div key={o.id}>{o.view}</div>)}</div></div>
      })}</>}</>}
    </section>
  )
}
