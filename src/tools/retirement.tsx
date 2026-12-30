import { useState } from 'preact/hooks'
import { money } from '../core/format'
import { GROUPS, SOURCES, type PlanYear } from '../core/plan'
import { Layers } from './layers'
import { MarketTest } from './market'
import { Pills, useBeside } from './parts'
import { PlanOptions } from './options'
import { Steps } from './steps'
import type { PlanView } from './planning'
import { Ask, Title } from './help'

const COLORS: Record<string, string> = { Pension: 'var(--s1)', 'Pension savings': 'var(--s1)', ISAs: 'var(--s2)', Investments: 'var(--s3)', VCT: 'var(--s4)', Savings: 'var(--s5)', 'State Pension': 'var(--s6)', 'Other pensions': 'var(--s7)', Annuity: 'var(--s8)' }
export const yearName = (y: PlanYear, people: string[]) => people.filter((p) => y.alive.includes(p)).map((p) => `${p} ${y.ages[p]}`).join(', ')

export function Retirement({ v }: { v: PlanView }) {
  const { result: r, show, people, worker } = v
  const [chart, setChart] = useState<'have' | 'income'>('have')
  const retireAt = Math.max(0, r.years.findIndex((y) => y.retired > 0))
  const [picked, setPicked] = useState<number | null>(null)
  const at = Math.min(picked ?? retireAt, r.years.length - 1)
  const y = r.years[at]
  const marks = r.years.map((x) => yearName(x, people))
  const beside = useBeside()
  const headline = (
      <section id="plan-result" class="card head"><div><div class="titled"><p class="big">{r.shortAt == null ? 'Lasts at steady growth' : `Runs short at ${r.shortAt}`}</p><Ask id="n-lasts" /></div>
        <p class="mu">{r.shortAt == null ? `to the end of this plan, when ${r.end.who} is ${r.end.age}` : `when ${worker} is ${r.shortAt}, before the end of this plan`}</p></div>
        <div class="row facts"><span><strong>{money(r.spent, show)}</strong><span class="mu sm">spent in retirement</span></span><span><strong>{money(r.taxPaid, show)}</strong><span class="mu sm">tax on savings and pensions</span></span><span><strong>{money(r.end.left, show)}</strong><span class="mu sm">left at the end</span></span></div></section>
  )
  return (
    <>
      <div class="planner">
        {beside ? <PlanOptions v={v} /> : <>{headline}<PlanOptions v={v} folded /></>}
        <div class="stack results">{beside && headline}
        <section class="card stack"><div class="head"><Title help="n-years">{chart === 'have' ? 'What you have each year' : 'Where the money comes from'}</Title>
          <Pills label="Chart" value={chart} pick={setChart} options={[['have', 'What you have'], ['income', 'Income']]} /></div>
          <div class="split"><strong>{marks[at]}</strong><span class="mu">{y.taxYear}/{String((y.taxYear + 1) % 100).padStart(2, '0')}</span></div>
          {chart === 'have' ? <Layers layers={GROUPS.map((g) => ({ name: g, color: COLORS[g], values: r.years.map((x) => x.pots[g]) }))} marks={marks} at={at} pick={setPicked} show={show} ages="Year to look at" label="What you have, by type, each year of the plan" />
            : <Layers bars line={r.years.map((x) => x.wanted)} layers={SOURCES.map((g) => ({ name: g, color: COLORS[g], values: r.years.map((x) => x.from[g]) }))} marks={marks} at={at} pick={setPicked} show={show} ages="Year to look at" label="Income by source each year of the plan" />}
          <p class="split sum"><span>{chart === 'have' ? 'Total at the end of the year' : 'Tax that year'}</span><strong>{money(chart === 'have' ? y.total : y.tax, show)}</strong></p>
          {y.short > 50 && <p class="note warn">{money(y.short, show)} short of your spending this year.</p>}
          {y.care > 0 && <p class="mu sm">{money(y.care, show)} of the spending this year is care.</p>}
          {chart === 'income' && y.retired < 1 && <p class="mu sm">{y.retired === 0 ? `${worker} is still working, so only tax on savings is taken.` : `${worker} retires during this year, so this is part of a year.`}</p>}</section></div>
      </div>
      <MarketTest v={v} marks={marks} />
      <Steps v={v} />
    </>
  )
}
