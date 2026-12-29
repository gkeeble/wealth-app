import { useState } from 'preact/hooks'
import { money, pct } from '../core/format'
import { DEFAULT_LIFE, type Plan } from '../core/plan'
import { inHundred } from '../core/market'
import { Lines } from './layers'
import { useMarkets } from './market'
import { Typed } from './parts'
import type { PlanView } from './planning'
import { ORDERS } from './options'
import { yearName } from './retirement'
import { Title } from './help'

const COLORS = ['var(--s1)', 'var(--s2)', 'var(--s3)']

export function Scenarios({ v, open }: { v: PlanView; open: () => void }) {
  const { plans, people, worker, show, save } = v
  const [at, setAt] = useState(0)
  const [asking, setAsking] = useState(-1)
  const runs = plans.list.map((plan) => ({ plan, r: v.run(plan) }))
  const { markets } = useMarkets(v, plans.list)
  const longest = [...runs].sort((a, b) => b.r.years.length - a.r.years.length)[0].r
  const marks = longest.years.map((y) => yearName(y, people))
  const edit = (i: number, change: Partial<Plan>) => save({ ...plans, list: plans.list.map((p, n) => (n === i ? { ...p, ...change } : p)) })
  const rows = [
    ['Spent in retirement', (x) => x.r.spent], ['Tax while alive', (x) => x.r.taxPaid], ['Left at the end', (x) => x.r.end.left],
    ['Inheritance Tax', (x) => x.r.end.estate.tax + x.r.end.estate.giftTax], ['Income Tax on the pension', (x) => x.r.end.heirsTax], ['Reaches your family', (x) => x.r.end.family],
  ] as [string, (x: (typeof runs)[number]) => number][]
  return (
    <>
      <section class="card stack"><Title help="s-lines">What you would have, plan by plan</Title>
        <Lines lines={runs.map((x, i) => ({ name: x.plan.name, color: COLORS[i], values: x.r.years.map((y) => y.total) }))} marks={marks} at={Math.min(at, marks.length - 1)} pick={setAt} show={show} label="Total each year for every plan" /></section>
      <div class="grid">{runs.map(({ plan, r }, i) => (
        <section key={i} class="card stack w2"><div class="split"><i class="dot" style={{ background: COLORS[i] }} /><Typed class="title" type="text" maxLength={40} aria-label={`Name of plan ${i + 1}`} value={plan.name} done={(t) => edit(i, { name: t || `Plan ${i + 1}` })} /></div>
          <div><p class="mid">{r.shortAt == null ? 'Lasts at steady growth' : `Short at ${r.shortAt}`}</p><p class="mu sm">{worker} retires at {plan.retire}, spending {money(plan.spend, show)}. {ORDERS[plan.order][0]}. {people.map((p) => `${p} to ${plan.lives[p] ?? DEFAULT_LIFE}`).join(', ')}. Growth {pct(plan.growth)}{plan.gift > 0 && `. Gives ${money(plan.gift, show)} at ${plan.giftAge}`}{plan.cashFirst && '. Takes all the tax-free cash first'}{r.bought && `. Buys an income for life at ${r.bought.age}`}{plan.later && plan.later.change !== 0 && `. Spending ${plan.later.change < 0 ? 'falls' : 'rises'} ${pct(Math.abs(plan.later.change))} a year from ${plan.later.age}`}{plan.care && plan.care.who.length > 0 && `. Includes ${plan.care.years} ${plan.care.years === 1 ? 'year' : 'years'} of care for ${plan.care.who.join(' and ')}`}{plan.crash > 0 && `. Starts with a ${Math.round(plan.crash * 100)}% fall`}.</p></div>
          <div><div class="split sm"><span>Lasts if markets go up and down</span><strong>{markets[i] ? `${inHundred(markets[i]!.lasts)} in 100` : 'Testing'}</strong></div><i class="mini" style={{ width: `${(markets[i]?.lasts ?? 0) * 100}%`, background: COLORS[i] }} /></div>
          {rows.map(([name, f]) => { const value = f({ plan, r }), most = Math.max(...runs.map((x) => Math.abs(f(x))), 1); return <div><div class="split sm"><span>{name}</span><strong>{money(value, show)}</strong></div><i class="mini" style={{ width: `${(Math.max(0, value) / most) * 100}%`, background: COLORS[i] }} /></div> })}
          <div class="row"><button class="main" onClick={() => { save({ ...plans, pick: i }); open() }}>Change this plan</button>
            {plans.list.length < 3 && <button onClick={() => save({ ...plans, list: [...plans.list, { ...plan, name: `${plan.name.slice(0, 33)} (copy)` }] })}>Copy</button>}
            {plans.list.length > 1 && (asking === i ? <><button onClick={() => { setAsking(-1); save({ ...plans, list: plans.list.filter((_, n) => n !== i), pick: 0 }) }}>Yes, delete</button><button onClick={() => setAsking(-1)}>Keep</button></> : <button onClick={() => setAsking(i)}>Delete</button>)}</div></section>))}</div>
    </>
  )
}
