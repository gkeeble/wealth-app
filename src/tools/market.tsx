import { useEffect, useMemo, useState } from 'preact/hooks'
import { money, pct } from '../core/format'
import { inHundred, outcomeOf, PAST, pathOf, PATHS, summarise, swingOf, type Market, type Outcome } from '../core/market'
import { DEFAULT_LIFE, type Plan } from '../core/plan'
import { startingChoices } from '../core/risk'
import type { Sheet } from '../core/sheet'
import { choicesOf, useStore } from '../core/store'
import { Fan } from './layers'
import { Slide, type PlanView } from './planning'
import { Reach } from './fold'
import { Title } from './help'

/** Finished tests, held with the sheet they came from, so they go when it does. */
const done = new WeakMap<Sheet, Map<string, Market>>()

/** The market test for each plan, worked out in short bursts so the screen stays smooth. Undefined until ready. */
export function useMarkets(v: PlanView, plans: Plan[]): { markets: (Market | undefined)[]; progress: number } {
  const risk = choicesOf(useStore()).risk ?? startingChoices()
  const usual = useMemo(() => swingOf(v.items, risk, v.sheet).swing, [v.items, risk, v.sheet])
  const kept = done.get(v.sheet) ?? new Map<string, Market>()
  done.set(v.sheet, kept)
  const about = JSON.stringify([v.plans.facts, v.day, v.items.map((h) => h.value)])
  const keys = plans.map((p) => { const { name: _, ...rest } = p; return JSON.stringify([rest, p.swing ?? usual]) + about })
  const [, redraw] = useState(0)
  const [progress, setProgress] = useState(0)
  useEffect(() => {
    let timer = 0
    const todo = keys.map((k, i) => ({ k, plan: plans[i] })).filter((x) => !kept.has(x.k))
    let at = 0, all: Outcome[] = []
    const work = () => {
      const until = performance.now() + 12
      while (at < todo.length && performance.now() < until) {
        const { k, plan } = todo[at]
        all.push(outcomeOf(v.run(plan, undefined, pathOf(all.length, plan.growth, plan.swing ?? usual))))
        if (all.length === PATHS) { kept.set(k, summarise(all)); all = []; at++; redraw((n) => n + 1) }
      }
      if (at < todo.length) { if (!at) setProgress(all.length / PATHS); timer = window.setTimeout(work, 0) }
    }
    // Waits for a slider to settle before starting.
    if (todo.length) { setProgress(0); timer = window.setTimeout(work, 300) }
    return () => clearTimeout(timer)
  }, [keys.join()])
  if (kept.size > 60) for (const k of [...kept.keys()].slice(0, 20)) if (!keys.includes(k)) kept.delete(k)
  return { markets: keys.map((k) => kept.get(k)), progress }
}

const Dots = ({ share }: { share: number }) => {
  const n = inHundred(share)
  return <div class="dots" role="img" aria-label={`The money lasts in ${n} of 100 market paths`}>{Array.from({ length: 100 }, (_, i) => <i class={i < n ? 'yes' : ''} />)}</div>
}

export function MarketTest({ v, marks }: { v: PlanView; marks: string[] }) {
  const { plan, show, worker, setPlan, items, sheet, result } = v
  const risk = choicesOf(useStore()).risk ?? startingChoices()
  const usual = useMemo(() => swingOf(items, risk, sheet), [items, risk, sheet])
  const working = result.years[0].retired < 1
  const changes: [string, Partial<Plan>][] = [
    ...(plan.spend >= 15_000 ? [[`Spend ${money(5_000, true)} less a year`, { spend: plan.spend - 5_000 }] as [string, Partial<Plan>]] : []),
    [`Spend ${money(5_000, true)} more a year`, { spend: plan.spend + 5_000 }],
    ...(working ? [['Retire a year later', { retire: plan.retire + 1 }] as [string, Partial<Plan>]] : []),
  ]
  const { markets: [m, ...others], progress } = useMarkets(v, [plan, ...changes.map(([, c]) => ({ ...plan, ...c }))])
  const [last, setLast] = useState<Market>()
  useEffect(() => { if (m) setLast(m) }, [m])
  const [picked, setPicked] = useState<number | null>(null)
  if (!(usual.swing > 0) && plan.swing == null) return null
  const seen = m ?? last
  const swing = plan.swing ?? usual.swing
  // While a new test runs, the one before it stays on screen, faded, unless it covers other years.
  const bands = seen && seen.bands.length === marks.length ? seen.bands : null
  const at = Math.min(picked ?? marks.length - 1, marks.length - 1)
  return (
    <section class="card stack"><div class="head"><Title help="n-market">If markets go up and down</Title><span class="row">{!m && <span class="mu sm" role="status">Testing {Math.round(progress * 100)}%</span>}<Reach to="plan" /></span></div>
      <div class="grid" style={{ opacity: m ? 1 : 0.55, transition: 'opacity .2s' }}>
        <div class="stack w2">
          {seen ? <><div><p class="big">{inHundred(seen.lasts)} in 100</p><p class="mu">market paths where the money lasts to the end of this plan, spending {money(plan.spend, show)} a year</p></div>
            <Dots share={seen.lasts} />
            <p>{seen.badAge == null ? 'It lasts in at least 9 in 10 paths.' : <>In the worst 1 in 10 paths, it runs short when {worker} is <strong>{seen.badAge}</strong> or younger.</>}</p></> : <p class="mu">Testing {PATHS} possible market paths.</p>}
        </div>
        <div class="stack w4">{bands && <Fan bands={bands} plan={result.years.map((y) => y.total)} marks={marks} at={at} pick={setPicked} show={show} />}</div>
      </div>
      <div class="grid">
        <div class="w3"><h3>If you change one thing</h3>{changes.map(([name, c], i) => { const o = others[i]; return (
          <button class="pick" disabled={!o} onClick={() => setPlan(c)}><span class="split"><span>{name}</span><strong>{o ? `${inHundred(o.lasts)} in 100` : 'Testing'}</strong></span>
            <i class="mini" style={{ width: `${(o?.lasts ?? 0) * 100}%`, background: 'var(--s3)' }} /></button>) })}
          <p class="mu sm">Tap one to use it in this plan.</p></div>
        <div class="w3 stack"><Slide help="k-swing" label="Usual yearly ups and downs" value={swing * 100} min={0} max={30} step={1} say={`${Math.round(swing * 100)}%`} set={(n, keep) => setPlan({ swing: n / 100 }, keep)} />
          <p class="mu sm">In about two years out of three, returns fall within this much of the average.{plan.swing == null ? ` Set from what your holdings are made of${usual.unknown > 0 ? `. ${pct(usual.unknown)} of them are not known and count as shares` : ''}.` : ''}</p>
          {plan.swing != null && <div><button onClick={() => setPlan({ swing: undefined })}>Use my holdings: {Math.round(usual.swing * 100)}%</button></div>}</div>
      </div>
      <details><summary>How this is tested, and what it leaves out</summary><ul class="mu">
        <li>The plan is run {PATHS} times. Each time, investments get a different random return every year. The middle path grows at your {pct(plan.growth)} above inflation, so a lower growth rate lowers every result.</li>
        <li>Shares are taken to move by {pct(PAST.shares)} a year and bonds by {pct(PAST.bonds)}, the average spread of world returns after inflation from 1900 to 2018 (<a href={PAST.link} target="_blank" rel="noreferrer">{PAST.source}</a>, checked {PAST.checked}).</li>
        <li>Company shares and the VCT count as ordinary shares. A single company can move far more, so the real range is wider while you hold them.</li>
        <li>Each year is separate from the last. Savings rates and inflation stay as you set them, and you both live to the ages in the plan ({v.people.map((p) => plan.lives[p] ?? DEFAULT_LIFE).join(' and ')}).</li>
        <li>Spending never changes, even after a bad year. Cutting back would make the money last longer.</li>
        {plan.crash > 0 && <li>The {Math.round(plan.crash * 100)}% fall you set in the first year of retirement is added on top.</li>}
        <li>This is a test of the plan, not a forecast. Results can be a few points out either way.</li>
      </ul></details></section>
  )
}
