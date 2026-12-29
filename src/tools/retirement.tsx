import { useState } from 'preact/hooks'
import { money, pct, showDay } from '../core/format'
import { EXAMPLES, exampleRate, riseOf, survivorShare, type Annuity, type AnnuityKind } from '../core/annuity'
import { ageOn, GROUPS, SOURCES, type Order, type PlanYear } from '../core/plan'
import { RULES } from '../core/tax'
import { Layers } from './layers'
import { MarketTest } from './market'
import { MoneyBox, Pills } from './parts'
import { hasPension, ORDERS, PlanOptions, WAYS, waysOf, type Way } from './options'
import { Steps } from './steps'
import { Slide, type PlanView } from './planning'
import { Ask, Title } from './help'

const COLORS: Record<string, string> = { Pension: 'var(--s1)', 'Pension savings': 'var(--s1)', ISAs: 'var(--s2)', Investments: 'var(--s3)', VCT: 'var(--s4)', Savings: 'var(--s5)', 'State Pension': 'var(--s6)', 'Other pensions': 'var(--s7)', Annuity: 'var(--s8)' }
export const yearName = (y: PlanYear, people: string[]) => people.filter((p) => y.alive.includes(p)).map((p) => `${p} ${y.ages[p]}`).join(', ')

const KINDS: [AnnuityKind, string, string][] = [
  ['level', 'Stays the same', 'The same amount every year, so rising prices eat into it. Stops when the holder dies.'],
  ['prices', 'Rises with prices', 'Starts lower and rises with the Retail Prices Index. The plan uses your inflation figure. Stops when the holder dies.'],
  ['joint', 'Joint, stays the same', 'The same amount every year. Half goes on to a husband, wife or partner for life.'],
  ['jointRising', 'Joint, rises 3%', 'Starts lower and rises 3% every year. Half goes on to a husband, wife or partner for life.'],
]
function TakePension({ v }: { v: PlanView }) {
  const { plan, result, show, people, worker, day, setPlan } = v
  const now = ageOn(v.plans.facts.born[worker], day)!
  const { a, changes, way } = waysOf(v)
  const ways = (Object.keys(WAYS) as Way[]).map((w) => ({ w, r: w === way ? result : v.run(changes[w]) }))
  const best = Math.max(...ways.map((x) => x.r.end.family), 1)
  const put = (change: Partial<Annuity>, keep = true) => setPlan({ annuity: { ...a, ...change } }, keep)
  const age = Math.max(a.age, now), example = Math.round(exampleRate(a.kind, age)), b = result.bought
  const worth = (1 + riseOf(a.kind, plan.inflation)) ** 20 / (1 + plan.inflation) ** 20
  return (
    <section id="take-pension" class="card stack"><Title help="n-take">How to take {worker}’s pension</Title><p class="mu">The same spending, with the pension taken in a different way. Tap one to use it in this plan.</p>
      <div>{ways.map(({ w, r: x }) => <button class={w === way ? 'pick on' : 'pick'} aria-pressed={w === way} onClick={() => { if (w !== way) setPlan(changes[w]) }}>
        <span class="split"><strong>{WAYS[w][0]}</strong><span>{x.shortAt == null ? <span class="tag good">Lasts</span> : <span class="tag">Short at {x.shortAt}</span>}</span></span>
        <span class="mu sm">{WAYS[w][1]}</span>
        <span class="trio sm"><span>Tax while alive<strong>{money(x.taxPaid, show)}</strong></span><span>Tax after death<strong>{money(x.end.estate.tax + x.end.estate.giftTax + x.end.heirsTax, show)}</strong></span><span>Reaches family<strong>{money(x.end.family, show)}</strong></span></span>
        <i class="mini" style={{ width: `${Math.max(0, x.end.family / best) * 100}%`, background: 'var(--s1)' }} /></button>)}</div>
      {way === 'cash' && result.cash > 0 && <p class="split sum"><span>Tax-free cash taken</span><strong>{money(result.cash, show)}</strong></p>}
      {way === 'life' && <>
        <div class="two"><Slide help="k-share" label="Share of the pension used" value={a.share * 100} min={10} max={100} step={10} say={`${Math.round(a.share * 100)}%`} set={(n, keep) => put({ share: n / 100 }, keep)} />
          <Slide help="k-bought" label="Age when it is bought" value={age} min={Math.max(55, now)} max={Math.max(75, now + 1)} step={1} say={String(age)} set={(n, keep) => put({ age: n, quote: undefined }, keep)} /></div>
        <Pills label="Kind of income" value={a.kind} pick={(kind) => put({ kind, quote: undefined })} options={KINDS.map(([k, n]) => [k, n] as const)} />
        <p class="mu sm">{KINDS.find(([k]) => k === a.kind)![2]}</p>
        <label class="quote">Yearly income for each £100,000, before tax<MoneyBox value={a.quote ?? example} done={(n) => put({ quote: n && n > 0 && n <= 50_000 ? n : undefined })} /></label>
        <p class="mu sm">{a.quote ? <>This is the quote you typed. The example is {money(example, true)}. <button class="link" onClick={() => put({ quote: undefined })}>Use the example</button></> : <>This is an example from {showDay(EXAMPLES.checked)}, not a quote. Type a real one when you have it. Poor health can raise it. <a href={EXAMPLES.source} target="_blank" rel="noreferrer">Source of the examples</a></>}</p>
        {b ? <><div class="row facts"><span><strong>{money(b.yearly, show)}</strong><span class="mu sm">a year before tax, from age {b.age}</span></span><span><strong>{money(b.price, show)}</strong><span class="mu sm">pension used</span></span><span><strong>{money(b.free, show)}</strong><span class="mu sm">of that taken tax-free first</span></span></div>
          <p class="mu sm">{Math.abs(worth - 1) < 0.005 ? 'It keeps pace with prices.' : `After 20 years it buys ${worth < 1 ? `about ${Math.round(worth * 100)}% of what it bought at first` : 'more than it bought at first'}, with inflation at ${pct(plan.inflation)}.`}{people.length > 1 && survivorShare(a.kind) === 0 && ` Nothing goes on to ${people.find((p) => p !== worker)} when ${worker} dies.`}</p></>
          : <p class="note warn">Nothing is bought in this plan, because the pension is used up or not yet open at that age.</p>}
      </>}
      {result.clash != null && <p class="note warn">In {result.clash}/{String((result.clash + 1) % 100).padStart(2, '0')} this plan pays into the pension and also takes taxable money out. After taxable money comes out, only {money(RULES.pension.flexible, true)} more can go in that tax year without a tax charge. Taking money only after the last payment has gone in avoids this.</p>}
      <p class="mu sm">Buying an income for life cannot normally be undone. Speak to a regulated adviser first. <a href="https://www.moneyhelper.org.uk/en/pensions-and-retirement/pension-wise" target="_blank" rel="noreferrer">Pension Wise</a> gives free guidance from age 50.</p>
    </section>
  )
}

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
      <section id="plan-result" class="card head"><div><div class="titled"><p class="big">{r.shortAt == null ? 'Lasts at steady growth' : `Runs short at ${r.shortAt}`}</p><Ask id="n-lasts" /></div>
        <p class="mu">{r.shortAt == null ? `to the end of this plan, when ${r.end.who} is ${r.end.age}` : `when ${worker} is ${r.shortAt}, before the end of this plan`}</p></div>
        <div class="row facts"><span><strong>{money(r.spent, show)}</strong><span class="mu sm">spent in retirement</span></span><span><strong>{money(r.taxPaid, show)}</strong><span class="mu sm">tax on savings and pensions</span></span><span><strong>{money(r.end.left, show)}</strong><span class="mu sm">left at the end</span></span></div></section>
      <div class="planner">
        <PlanOptions v={v} retire={working || now < 75 ? <Slide help="k-retire" label={`${worker} retires at`} value={Math.max(plan.retire, now)} min={now} max={75} step={1} say={plan.retire <= now ? 'Now' : String(plan.retire)} set={(n, keep) => setPlan({ retire: n }, keep)} /> : null} />
        <section class="card stack"><div class="head"><Title help="n-years">{chart === 'have' ? 'What you have each year' : 'Where the money comes from'}</Title>
          <Pills label="Chart" value={chart} pick={setChart} options={[['have', 'What you have'], ['income', 'Income']]} /></div>
          <div class="split"><strong>{marks[at]}</strong><span class="mu">{y.taxYear}/{String((y.taxYear + 1) % 100).padStart(2, '0')}</span></div>
          {chart === 'have' ? <Layers layers={GROUPS.map((g) => ({ name: g, color: COLORS[g], values: r.years.map((x) => x.pots[g]) }))} marks={marks} at={at} pick={setPicked} show={show} ages="Year to look at" label="What you have, by type, each year of the plan" />
            : <Layers bars line={r.years.map((x) => x.wanted)} layers={SOURCES.map((g) => ({ name: g, color: COLORS[g], values: r.years.map((x) => x.from[g]) }))} marks={marks} at={at} pick={setPicked} show={show} ages="Year to look at" label="Income by source each year of the plan" />}
          <p class="split sum"><span>{chart === 'have' ? 'Total at the end of the year' : 'Tax that year'}</span><strong>{money(chart === 'have' ? y.total : y.tax, show)}</strong></p>
          {y.short > 50 && <p class="note warn">{money(y.short, show)} short of your spending this year.</p>}
          {y.care > 0 && <p class="mu sm">{money(y.care, show)} of the spending this year is care.</p>}
          {chart === 'income' && y.retired < 1 && <p class="mu sm">{y.retired === 0 ? `${worker} is still working, so only tax on savings is taken.` : `${worker} retires during this year, so this is part of a year.`}</p>}</section>
      </div>
      <Steps v={v} />
      <MarketTest v={v} marks={marks} />
      {hasPension(v) && <TakePension v={v} />}
      <section id="money-order" class="card stack"><Title help="n-order">Which money to use first</Title><p class="mu">The same spending, taken in a different order. Tap one to use it in this plan.</p>
        <div>{orders.map(({ o, r: x }) => <button class={o === plan.order ? 'pick on' : 'pick'} aria-pressed={o === plan.order} onClick={() => setPlan({ order: o })}>
          <span class="split"><strong>{ORDERS[o][0]}</strong><span>{x.shortAt == null ? <span class="tag good">Lasts</span> : <span class="tag">Short at {x.shortAt}</span>}</span></span>
          <span class="mu sm">{ORDERS[o][1]}</span>
          <span class="trio sm"><span>Tax while alive<strong>{money(x.taxPaid, show)}</strong></span><span>Tax after death<strong>{money(x.end.estate.tax + x.end.estate.giftTax + x.end.heirsTax, show)}</strong></span><span>Reaches family<strong>{money(x.end.family, show)}</strong></span></span>
          <i class="mini" style={{ width: `${Math.max(0, x.end.family / bestFamily) * 100}%`, background: 'var(--s1)' }} /></button>)}</div>
        <p class="mu sm">The bar shows what reaches your family. Tax after death includes Income Tax they may pay on an inherited pension, which you can change under Inheritance.</p></section>
    </>
  )
}
