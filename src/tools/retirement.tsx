import { useState } from 'preact/hooks'
import { money, pct } from '../core/format'
import { ageOn, DEFAULT_LIFE, GROUPS, SOURCES, type Order, type PlanYear } from '../core/plan'
import { Layers } from './layers'
import { MarketTest } from './market'
import { Pills } from './parts'
import { Slide, type PlanView } from './planning'
import { Ask, Title } from './help'

const COLORS: Record<string, string> = { Pension: 'var(--s1)', 'Pension savings': 'var(--s1)', ISAs: 'var(--s2)', Investments: 'var(--s3)', VCT: 'var(--s4)', Savings: 'var(--s5)', 'State Pension': 'var(--s6)', 'Other pensions': 'var(--s7)' }
export const ORDERS: Record<Order, [string, string]> = {
  savings: ['Savings first', 'Savings, then ISAs and investments. The pension is used last.'],
  pension: ['Pension first', 'The pension pays for everything until it is used up.'],
  bands: ['A bit of both', 'Enough pension to use the 0% and 20% tax bands each year, then savings.'],
}
export const yearName = (y: PlanYear, people: string[]) => people.filter((p) => y.alive.includes(p)).map((p) => `${p} ${y.ages[p]}`).join(', ')

export function Retirement({ v }: { v: PlanView }) {
  const { plan, result: r, show, people, worker, setPlan } = v
  const [chart, setChart] = useState<'have' | 'income'>('have')
  const retireAt = Math.max(0, r.years.findIndex((y) => y.retired > 0))
  const [picked, setPicked] = useState<number | null>(null)
  const at = Math.min(picked ?? retireAt, r.years.length - 1)
  const y = r.years[at]
  const working = r.years[0].retired < 1 || plan.retire > r.years[0].ages[worker]
  const now = ageOn(v.plans.facts.born[worker], v.day)!
  const marks = r.years.map((x) => yearName(x, people))
  const orders = (Object.keys(ORDERS) as Order[]).map((o) => ({ o, r: o === plan.order ? r : v.run({ order: o }) }))
  const bestFamily = Math.max(...orders.map((x) => x.r.end.family), 1)
  return (
    <>
      <section class="card head"><div><div class="titled"><p class="big">{r.shortAt == null ? 'Lasts at steady growth' : `Runs short at ${r.shortAt}`}</p><Ask id="n-lasts" /></div>
        <p class="mu">{r.shortAt == null ? `to the end of this plan, when ${r.end.who} is ${r.end.age}` : `when ${worker} is ${r.shortAt}, before the end of this plan`}</p></div>
        <div class="row facts"><span><strong>{money(r.spent, show)}</strong><span class="mu sm">spent in retirement</span></span><span><strong>{money(r.taxPaid, show)}</strong><span class="mu sm">tax on savings and pensions</span></span><span><strong>{money(r.end.left, show)}</strong><span class="mu sm">left at the end</span></span></div></section>
      <div class="grid">
        <section class="card stack w2"><Title help="n-change">Try a change</Title>
          {working || now < 75 ? <Slide help="k-retire" label={`${worker} retires at`} value={Math.max(plan.retire, now)} min={now} max={75} step={1} say={plan.retire <= now ? 'Now' : String(plan.retire)} set={(n, keep) => setPlan({ retire: n }, keep)} /> : null}
          <Slide help="k-spend" label="Spending a year, after tax" value={plan.spend} min={20_000} max={200_000} step={5_000} say={money(plan.spend, show)} set={(n, keep) => setPlan({ spend: n }, keep)} />
          <Slide help="k-growth" label="Investments grow, above inflation" value={plan.growth * 100} min={-1} max={6} step={0.5} say={pct(plan.growth)} set={(n, keep) => setPlan({ growth: n / 100 }, keep)} />
          <Slide help="k-crash" label="Fall in the first year of retirement" value={plan.crash * 100} min={0} max={50} step={5} say={plan.crash ? `-${Math.round(plan.crash * 100)}%` : 'No fall'} set={(n, keep) => setPlan({ crash: n / 100 }, keep)} />
          <details><summary>More to change</summary><div class="stack">
            {people.map((p) => { const a = ageOn(v.plans.facts.born[p], v.day)!; return <Slide help="k-lives" label={`${p} lives to`} value={plan.lives[p] ?? DEFAULT_LIFE} min={Math.max(70, a + 2)} max={105} step={1} say={String(plan.lives[p] ?? DEFAULT_LIFE)} set={(n, keep) => setPlan({ lives: { ...plan.lives, [p]: n } }, keep)} /> })}
            {people.length > 1 && <Slide help="k-alone" label="Spending after the first death" value={plan.alone * 100} min={40} max={100} step={5} say={pct(plan.alone)} set={(n, keep) => setPlan({ alone: n / 100 }, keep)} />}
            <Slide help="k-cash" label="Savings grow, above inflation" value={plan.cash * 100} min={-2} max={4} step={0.5} say={pct(plan.cash)} set={(n, keep) => setPlan({ cash: n / 100 }, keep)} />
            <Slide help="k-inflation" label="Inflation" value={plan.inflation * 100} min={0} max={6} step={0.5} say={pct(plan.inflation)} set={(n, keep) => setPlan({ inflation: n / 100 }, keep)} />
            <label class="inline"><input type="checkbox" checked={plan.isa} onChange={(e) => setPlan({ isa: e.currentTarget.checked })} />Move £20,000 of savings each into ISAs every year</label>
          </div></details></section>
        <section class="card stack w4"><div class="head"><Title help="n-years">{chart === 'have' ? 'What you have each year' : 'Where the money comes from'}</Title>
          <Pills label="Chart" value={chart} pick={setChart} options={[['have', 'What you have'], ['income', 'Income']]} /></div>
          <div class="split"><strong>{marks[at]}</strong><span class="mu">{y.taxYear}/{String((y.taxYear + 1) % 100).padStart(2, '0')}</span></div>
          {chart === 'have' ? <Layers layers={GROUPS.map((g) => ({ name: g, color: COLORS[g], values: r.years.map((x) => x.pots[g]) }))} marks={marks} at={at} pick={setPicked} show={show} ages="Year to look at" label="What you have, by type, each year of the plan" />
            : <Layers bars line={r.years.map((x) => x.wanted)} layers={SOURCES.map((g) => ({ name: g, color: COLORS[g], values: r.years.map((x) => x.from[g]) }))} marks={marks} at={at} pick={setPicked} show={show} ages="Year to look at" label="Income by source each year of the plan" />}
          <p class="split sum"><span>{chart === 'have' ? 'Total at the end of the year' : 'Tax that year'}</span><strong>{money(chart === 'have' ? y.total : y.tax, show)}</strong></p>
          {y.short > 50 && <p class="note warn">{money(y.short, show)} short of your spending this year.</p>}
          {chart === 'income' && y.retired < 1 && <p class="mu sm">{y.retired === 0 ? `${worker} is still working, so only tax on savings is taken.` : `${worker} retires during this year, so this is part of a year.`}</p>}</section>
      </div>
      <MarketTest v={v} marks={marks} />
      <section class="card stack"><Title help="n-order">Which money to use first</Title><p class="mu">The same spending, taken in a different order. Tap one to use it in this plan.</p>
        <div>{orders.map(({ o, r: x }) => <button class={o === plan.order ? 'pick on' : 'pick'} aria-pressed={o === plan.order} onClick={() => setPlan({ order: o })}>
          <span class="split"><strong>{ORDERS[o][0]}</strong><span>{x.shortAt == null ? <span class="tag good">Lasts</span> : <span class="tag">Short at {x.shortAt}</span>}</span></span>
          <span class="mu sm">{ORDERS[o][1]}</span>
          <span class="trio sm"><span>Tax while alive<strong>{money(x.taxPaid, show)}</strong></span><span>Tax after death<strong>{money(x.end.estate.tax + x.end.estate.giftTax + x.end.heirsTax, show)}</strong></span><span>Reaches family<strong>{money(x.end.family, show)}</strong></span></span>
          <i class="mini" style={{ width: `${Math.max(0, x.end.family / bestFamily) * 100}%`, background: 'var(--s1)' }} /></button>)}</div>
        <p class="mu sm">The bar shows what reaches your family. Tax after death includes Income Tax they may pay on an inherited pension, which you can change under Inheritance.</p></section>
    </>
  )
}
