import { useMemo, useState } from 'preact/hooks'
import { money } from '../core/format'
import { runPlan } from '../core/plan'
import { FULL_WEEK, gainOf, topUps, withYears, YEAR_COSTS, type TopUp } from '../core/topup'
import { RULES } from '../core/tax'
import { actions } from '../core/store'
import { Reach } from './fold'
import { Title } from './help'
import { Slide, type PlanView } from './planning'

const pence = (n: number, show: boolean) => (show ? `£${n.toFixed(2)}` : money(n, false))
const Out = ({ to, children }: { to: string; children: string }) => <a href={`https://www.gov.uk/${to}`} target="_blank" rel="noreferrer">{children}</a>

/** Things worth looking into, worked out from the sheet. Each one goes away once the sheet no longer calls for it. */
export function Steps({ v }: { v: PlanView }) {
  const list = topUps(v.sheet, v.plans.facts, v.day)
  if (!list.length) return null
  return (
    <section class="card stack"><div class="head"><Title help="n-steps">Suggested actions</Title><Reach to="here" /></div><p class="mu">Worked out from your sheet. Tap one to see what it does and what to check first.</p>
      {list.map((t) => <Extra key={t.who} t={t} v={v} />)}
      <p class="mu sm">Ways to pay less tax are listed separately. <button class="link" onClick={() => actions.open('tax', 'save')}>Go to Tax, Ways to save</button></p></section>
  )
}

function Extra({ t, v }: { t: TopUp; v: PlanView }) {
  const { show, plan, day } = v
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<number | null>(null)
  const years = Math.min(picked ?? t.years, t.most), g = gainOf(t, years), best = gainOf(t, t.years), next = gainOf(t, t.most)
  const after = useMemo(() => {
    if (!open) return null
    const w = withYears(v.sheet, v.items, v.plans.facts, t, years)
    return runPlan(w.items, w.sheet, w.facts, plan, day)!.end.family - v.result.end.family
  }, [open, v.sheet, v.items, v.plans.facts, plan, day, v.result, t.who, t.weekly, years])
  const back = g.cost / g.yearly, taxed = back / (1 - RULES.main[0])
  return (
    <div>
      <button class={open ? 'pick on' : 'pick'} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span class="split"><span class="named-step">Add {t.years} National Insurance {t.years === 1 ? 'year' : 'years'} for {t.who}</span><strong>+{money(best.yearly, show)} a year</strong></span>
        <span class="mu sm">A higher State Pension from age {t.from}, for up to {money(best.cost, show)} in total.</span></button>
      {open && <div class="stack opened">
        <Slide help="k-years" label="Years to add" value={years} min={1} max={Math.max(2, t.most)} step={1} say={String(years)} set={(n) => setPicked(n)} />
        <div class="flow" role="img" aria-label={`${Math.round((t.weekly / FULL_WEEK) * 100)}% of the full State Pension now, ${Math.round(((t.weekly + g.weekly) / FULL_WEEK) * 100)}% with these years`}>
          <i style={{ width: `${(t.weekly / FULL_WEEK) * 100}%`, background: 'var(--s6)' }} /><i style={{ width: `${(g.weekly / FULL_WEEK) * 100}%`, background: 'var(--s4)' }} /></div>
        <div class="keys"><span><i style={{ background: 'var(--s6)' }} />Now, a week<strong>{pence(t.weekly, show)}</strong></span><span><i style={{ background: 'var(--s4)' }} />Added, a week<strong>{pence(g.weekly, show)}</strong></span></div>
        <div class="row facts"><span><strong>{money(g.yearly, show)}</strong><span class="mu sm">more a year, before tax</span></span><span><strong>{money(g.cost, show)}</strong><span class="mu sm">the most it should cost</span></span>
          <span><strong>{back.toFixed(1)} years</strong><span class="mu sm">of pension to get it back, or {taxed.toFixed(1)} if it is all taxed at 20%</span></span></div>
        {after != null && <p class="split sum"><span>{after >= 0 ? 'More' : 'Less'} reaching your family in “{plan.name}”, after the cost</span><strong>{money(Math.abs(after), show)}</strong></p>}
        {t.most > t.years && <p class="mu sm">Year {t.most} adds only {pence(next.weekly - best.weekly, show)} a week, because the pension stops at the full rate of £{FULL_WEEK.toFixed(2)}.</p>}
        <div><strong>Check before paying</strong><ol>
          <li>See {t.who}’s <Out to="check-state-pension">State Pension forecast</Out>. The amount shown at {t.from} can assume more years are still to be added. If work or free credits will add them anyway, there is nothing to buy.</li>
          <li>See if <Out to="national-insurance-credits/eligibility">free National Insurance credits</Out> could fill any of the years instead.</li>
          <li>Look at the record for gaps and what each costs. A full year is up to {money(YEAR_COSTS, true)}, and a part-filled one costs less. Only the past six years can be filled, and the oldest drops off each 5 April.</li>
          <li>Ask the <Out to="future-pension-centre">Future Pension Centre</Out> if those years would raise this pension. Not every past year does.</li></ol></div>
        <p class="mu sm">Tax years still to come before {t.from} can count too, so the years do not all have to come from past gaps. Your plan keeps using the amount on your sheet until you change it there.</p>
      </div>}
    </div>
  )
}
