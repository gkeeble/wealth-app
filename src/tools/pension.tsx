import { useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { money, pct, showDay } from '../core/format'
import { EXAMPLES, exampleRate, riseOf, survivorShare, type Annuity, type AnnuityKind } from '../core/annuity'
import { ageOn, type Order, type Plan, type PlanResult } from '../core/plan'
import { RULES } from '../core/tax'
import { Ask } from './help'
import { MoneyBox, Pills } from './parts'
import { Slide, type PlanView } from './planning'

/** How to take the pension, and which money to use first. */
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

const KINDS: [AnnuityKind, string, string][] = [
  ['level', 'Stays the same', 'The same amount every year, so rising prices eat into it. Stops when the holder dies.'],
  ['prices', 'Rises with prices', 'Starts lower and rises with the Retail Prices Index. The plan uses your inflation figure. Stops when the holder dies.'],
  ['joint', 'Joint, stays the same', 'The same amount every year. Half goes on to a husband, wife or partner for life.'],
  ['jointRising', 'Joint, rises 3%', 'Starts lower and rises 3% every year. Half goes on to a husband, wife or partner for life.'],
]

/** Every choice side by side, with what each would do to this plan. Worked out only while it is open. */
function Choices<K extends string>({ v, list, value, change, pick }: { v: PlanView; list: Record<K, [string, string]>; value: K; change: (k: K) => Partial<Plan>; pick: (k: K) => void }) {
  const { show, result } = v
  const rows = (Object.keys(list) as K[]).map((k) => ({ k, r: k === value ? result : v.run(change(k)) })), best = Math.max(1, ...rows.map((x) => x.r.end.family))
  const after = ({ end }: PlanResult) => end.estate.tax + end.estate.giftTax + end.heirsTax
  return <div>{rows.map(({ k, r }) => <button key={k} class={k === value ? 'pick on' : 'pick'} aria-pressed={k === value} onClick={() => pick(k)}>
    <span class="split"><strong>{list[k][0]}</strong><span>{r.shortAt == null ? <span class="tag good">Lasts</span> : <span class="tag">Short at {r.shortAt}</span>}</span></span>
    <span class="trio sm"><span>Tax while alive<strong>{money(r.taxPaid, show)}</strong></span><span>Tax after death<strong>{money(after(r), show)}</strong></span><span>Reaches family<strong>{money(r.end.family, show)}</strong></span></span>
    <i class="mini" style={{ width: `${Math.max(0, r.end.family / best) * 100}%`, background: 'var(--s1)' }} /></button>)}
    <p class="mu sm">The bar shows what reaches your family. Tax after death includes Income Tax they may pay on an inherited pension.</p></div>
}

function Choose<K extends string>({ title, ask, label, list, value, pick, ...rest }: { title: string; ask: ComponentChildren; label: string; v: PlanView; list: Record<K, [string, string]>; value: K; change: (k: K) => Partial<Plan>; pick: (k: K) => void }) {
  const [open, setOpen] = useState(false), choose = (k: K) => { if (k !== value) pick(k) }
  return <div class="pickone"><span class="titled"><strong>{title}</strong>{ask}</span>
    {!open && <Pills label={label} value={value} pick={choose} options={(Object.keys(list) as K[]).map((k) => [k, list[k][0]] as const)} />}
    {open && <Choices {...rest} list={list} value={value} pick={choose} />}
    <p class="mu sm">{list[value][1]} <button class="link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close the comparison' : 'Compare them'}</button></p></div>
}

export const MoneyOrder = ({ v }: { v: PlanView }) => <Choose v={v} title="Which money to use first" ask={<Ask id="n-order" />} label="Money to use first" list={ORDERS} value={v.plan.order} change={(order) => ({ order })} pick={(order) => v.setPlan({ order })} />

export function TakePension({ v }: { v: PlanView }) {
  const { plan, result, show, people, worker, day, setPlan } = v, now = ageOn(v.plans.facts.born[worker], day)!, { a, changes, way } = waysOf(v)
  const put = (change: Partial<Annuity>, keep = true) => setPlan({ annuity: { ...a, ...change } }, keep)
  const age = Math.max(a.age, now), example = Math.round(exampleRate(a.kind, age)), b = result.bought
  const worth = (1 + riseOf(a.kind, plan.inflation)) ** 20 / (1 + plan.inflation) ** 20
  return (
    <div class="stack"><Choose v={v} title={`How to take ${worker}’s pension`} ask={<Ask id="n-take" />} label="Way to take the pension" list={WAYS} value={way} change={(w) => changes[w]} pick={(w) => setPlan(changes[w])} />
      {way === 'cash' && result.cash > 0 && <p class="split sum"><span>Tax-free cash taken</span><strong>{money(result.cash, show)}</strong></p>}
      {way === 'life' && <div class="stack nested">
        <Slide help="k-share" label="Share of the pension used" value={a.share * 100} min={10} max={100} step={10} say={`${Math.round(a.share * 100)}%`} set={(n, keep) => put({ share: n / 100 }, keep)} />
        <Slide help="k-bought" label="Age when it is bought" value={age} min={Math.max(55, now)} max={Math.max(75, now + 1)} step={1} say={String(age)} set={(n, keep) => put({ age: n, quote: undefined }, keep)} />
        <Pills label="Kind of income" value={a.kind} pick={(kind) => put({ kind, quote: undefined })} options={KINDS.map(([k, n]) => [k, n] as const)} />
        <p class="mu sm">{KINDS.find(([k]) => k === a.kind)![2]}</p>
        <label class="quote">Yearly income for each £100,000, before tax<MoneyBox value={a.quote ?? example} done={(n) => put({ quote: n && n > 0 && n <= 50_000 ? n : undefined })} /></label>
        <p class="mu sm">{a.quote ? <>This is the quote you typed. The example is {money(example, true)}. <button class="link" onClick={() => put({ quote: undefined })}>Use the example</button></> : <>This is an example from {showDay(EXAMPLES.checked)}, not a quote. Type a real one when you have it. Poor health can raise it. <a href={EXAMPLES.source} target="_blank" rel="noreferrer">Source of the examples</a></>}</p>
        {b ? <><div class="row facts"><span><strong>{money(b.yearly, show)}</strong><span class="mu sm">a year before tax, from age {b.age}</span></span><span><strong>{money(b.price, show)}</strong><span class="mu sm">pension used</span></span><span><strong>{money(b.free, show)}</strong><span class="mu sm">of that taken tax-free first</span></span></div>
          <p class="mu sm">{Math.abs(worth - 1) < 0.005 ? 'It keeps pace with prices.' : `After 20 years it buys ${worth < 1 ? `about ${Math.round(worth * 100)}% of what it bought at first` : 'more than it bought at first'}, with inflation at ${pct(plan.inflation)}.`}{people.length > 1 && survivorShare(a.kind) === 0 && ` Nothing goes on to ${people.find((p) => p !== worker)} when ${worker} dies.`}</p></>
          : <p class="note warn">Nothing is bought in this plan, because the pension is used up or not yet open at that age.</p>}</div>}
      {result.clash != null && <p class="note warn">In {result.clash}/{String((result.clash + 1) % 100).padStart(2, '0')} this plan pays into the pension and also takes taxable money out. After taxable money comes out, only {money(RULES.pension.flexible, true)} more can go in that tax year without a tax charge. Taking money only after the last payment has gone in avoids this.</p>}
      <p class="mu sm">Buying an income for life cannot normally be undone. Speak to a regulated adviser first. <a href="https://www.moneyhelper.org.uk/en/pensions-and-retirement/pension-wise" target="_blank" rel="noreferrer">Pension Wise</a> gives free guidance from age 50.</p>
    </div>
  )
}
