import { useId, useMemo, useState } from 'preact/hooks'
import { money, pct, today, type Day } from '../core/format'
import type { HelpId } from '../core/help'
import { DEFAULT_LIFE, homeOf, incomesOf, paidInOf, payOf, peopleIn, runPlan, startingPlans, takesCash, type Facts, type Plan, type Plans, type PlanResult } from '../core/plan'
import type { Sheet } from '../core/sheet'
import { actions, choicesOf, useStore } from '../core/store'
import { RULES } from '../core/tax'
import { valueHoldings, type Valued } from '../core/wealth'
import { Inheritance } from './inheritance'
import { MoneyBox, Pills, Typed } from './parts'
import { Retirement } from './retirement'
import { Scenarios } from './scenarios'
import { Ask, Title } from './help'
import { Checked, RuleList } from './rules'

export interface PlanView {
  plans: Plans
  plan: Plan
  result: PlanResult
  items: Valued[]
  sheet: Sheet
  day: Day
  show: boolean
  people: string[]
  /** The person who still has pay, whose retirement age the plan sets. */
  worker: string
  run: (change: Partial<Plan>, facts?: Partial<Facts>, path?: readonly number[]) => PlanResult
  /** Tries a change while a slider moves, and keeps it once it is let go. */
  setPlan: (change: Partial<Plan>, keep?: boolean) => void
  setFacts: (change: Partial<Facts>) => void
  save: (p: Plans) => void
}

/** The help button is beside the label, not inside it, so tapping one never moves the other. */
export function Slide({ help, label, value, min, max, step, say, set, back }: { help: HelpId; label: string; value: number; min: number; max: number; step: number; say: string; set: (v: number, keep: boolean) => void; back?: () => void }) {
  const id = useId()
  return <div class="slide"><div class="split"><span class="titled"><label for={id}>{label}</label><Ask id={help} /></span><span class="value">{back && <button class="undo" aria-label={`Put back ${label}`} onClick={back}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h10a5 5 0 0 1 0 10H9M4 9l4-4M4 9l4 4" /></svg></button>}<strong>{say}</strong></span></div>
    <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={say} onInput={(e) => set(e.currentTarget.valueAsNumber, false)} onChange={(e) => set(e.currentTarget.valueAsNumber, true)} /></div>
}

/** An amount to type. It cannot be seen or changed while values are hidden. */
export function Amount({ label, value, set, show, hint }: { label: string; value: number | null; set: (v: number | null) => void; show: boolean; hint?: string }) {
  return <label><span>{label}{hint && <span class="mu sm"> {hint}</span>}</span>
    {show ? <MoneyBox value={value} placeholder="Not entered" done={set} />
      : <span class="mu">{value == null ? 'Not entered' : money(value, false)}. Turn on Show values to change it.</span>}</label>
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export function BirthMonths({ people, facts, set }: { people: string[]; facts: Facts; set: (f: Partial<Facts>) => void }) {
  const [draft, setDraft] = useState<Record<string, [string, string]>>(() => Object.fromEntries(people.map((p) => { const [y = '', m = ''] = (facts.born[p] ?? '').split('-'); return [p, [m, y]] })))
  const now = new Date().getFullYear()
  const change = (p: string, k: 0 | 1, v: string) => {
    const pair = [...draft[p]] as [string, string]
    pair[k] = v
    setDraft({ ...draft, [p]: pair })
    if (pair[0] && +pair[1] > now - 105 && +pair[1] < now - 17) set({ born: { ...facts.born, [p]: `${pair[1]}-${pair[0]}` } })
  }
  return <div class="fields">{people.map((p) => <div role="group" aria-label={`${p}, month of birth`}><strong>{p}, born</strong><div class="row born">
    <select aria-label={`${p}, month`} value={draft[p][0]} onChange={(e) => change(p, 0, e.currentTarget.value)}><option value="">Month</option>{MONTHS.map((m, i) => <option value={String(i + 1).padStart(2, '0')}>{m}</option>)}</select>
    <input aria-label={`${p}, year`} type="number" inputMode="numeric" placeholder="Year" value={draft[p][1]} onInput={(e) => change(p, 1, e.currentTarget.value)} /></div></div>)}</div>
}

function Details({ v }: { v: PlanView }) {
  const { plans: { facts }, people, setFacts, show, sheet, day, worker } = v
  const incomes = incomesOf(sheet, facts), onCash = takesCash(sheet, worker)
  const put = (key: 'pay' | 'paidIn' | 'statePension', p: string, n: number | null) => { const next = { ...facts[key] }; if (n == null) delete next[p]; else next[p] = n; setFacts({ [key]: next }) }
  return (
    <section class="card stack"><Title help="n-about">What these plans know about you</Title>
      <p class="mu">Balances, pensions and gifts come from your sheet. These extra details are kept in the app’s own file in your Drive.</p>
      <BirthMonths people={people} facts={facts} set={setFacts} />
      <div class="fields">
        <Amount label={`${worker}’s yearly pay`} hint={facts.pay[worker] == null ? '(from the Tax Return tab)' : ''} value={payOf(sheet, facts, worker, day)} show={show} set={(n) => put('pay', worker, n)} />
        <Amount label={`Paid into ${worker}’s pension each year until retiring`} hint={facts.paidIn[worker] == null && paidInOf(sheet, facts, worker) > 0 ? '(from the Pay tab)' : facts.paidIn[worker] == null && onCash ? '(none, on cash instead)' : '(from everyone)'} value={paidInOf(sheet, facts, worker) || null} show={show} set={(n) => put('paidIn', worker, n)} />
        {people.filter((p) => !sheet.pensions.some((x) => /^state pension$/i.test(x.name) && x.holder === p)).map((p) => <Amount label={`${p}’s State Pension a year`} hint="(from the GOV.UK forecast)" value={facts.statePension[p] ?? null} show={show} set={(n) => put('statePension', p, n)} />)}
        {incomes.filter((i) => !i.state).map((i) => <label key={`${i.holder}|${i.name}`}>{i.name}, paid from age (50 to 80)<Typed type="number" inputMode="numeric" min="50" max="80" step="1" placeholder="Not known" value={i.from ?? ''}
          done={(t) => { const startAge = { ...facts.startAge }, k = `${i.holder}|${i.name}`; if (t) startAge[k] = Math.min(80, Math.max(50, Math.round(Number(t)))); else delete startAge[k]; setFacts({ startAge }) }} /></label>)}
      </div>
    </section>
  )
}

/** Says what is missing or assumed, so a result is never read as firmer than it is. */
function Gaps({ v }: { v: PlanView }) {
  const { plans: { facts }, sheet, people, worker } = v
  const incomes = incomesOf(sheet, facts)
  const list = [
    ...people.filter((p) => !incomes.some((i) => i.state && i.holder === p)).map((p) => `${p} has no State Pension entered, so none is counted.`),
    ...incomes.filter((i) => i.from == null).map((i) => `${i.name} has no start age, so it is not counted.`),
    ...(homeOf(sheet, facts) == null ? ['No home value is entered, so the home is left out of Inheritance Tax.'] : []),
    ...(payOf(sheet, facts, worker, v.day) > 0 && !paidInOf(sheet, facts, worker) ? [`Nothing is added to ${worker}’s pension or savings before retiring.${takesCash(sheet, worker) ? ` The sheet shows ${worker} on cash instead of pension, and that cash is not counted as saved. To plan for paying in again, see Tax, Save tax.` : ''}`] : [`Any tax charge for paying more than the pension allowance is not taken off. See Tax, Save tax.`]),
  ]
  return list.length ? <section class="card note stack"><Title help="n-gaps">Not counted yet</Title><ul>{list.map((t) => <li>{t}</li>)}</ul></section> : null
}

export function Planning() {
  const s = useStore()
  const sheet = s.sheet!
  const day = today()
  const [view, setView] = useState<'retirement' | 'inheritance' | 'scenarios'>(s.part === 'inheritance' || s.part === 'scenarios' ? s.part : 'retirement')
  const [draft, setDraft] = useState<Plans | null>(null)
  const items = useMemo(() => valueHoldings(sheet, s.vault.lastGood), [sheet, s.vault.lastGood])
  const plans: Plans = draft ?? choicesOf(s).plans ?? startingPlans()
  const people = peopleIn(items)
  const save = ({ facts, list, pick }: Plans) => { setDraft(null); actions.setPlans({ facts, list, pick }) }
  const setFacts = (change: Partial<Facts>) => save({ ...plans, facts: { ...plans.facts, ...change } })
  const plan = plans.list[plans.pick] ?? plans.list[0]
  const result = useMemo(() => runPlan(items, sheet, plans.facts, plan, day), [items, sheet, plans, day])
  if (!result) return (
    <section class="card stack" style={{ maxWidth: '640px' }}><h2>When were you born?</h2>
      <p>Planning needs your ages. The app asks for the month and year only, and keeps them in its own file in your Google Drive.</p>
      <BirthMonths people={people} facts={plans.facts} set={setFacts} /></section>
  )
  const worker = [...people].sort((a, b) => payOf(sheet, plans.facts, b, day) - payOf(sheet, plans.facts, a, day))[0]
  const v: PlanView = {
    plans, plan, result, items, sheet, day, show: s.show, people, worker, save, setFacts,
    run: (change, facts, path) => runPlan(items, sheet, { ...plans.facts, ...facts }, { ...plan, ...change }, day, path)!,
    setPlan: (change, keep = true) => { const next = { ...plans, list: plans.list.map((p) => (p === plan ? { ...p, ...change } : p)) }; if (keep) save(next); else setDraft(next) },
  }
  return (
    <>
      <div class="head"><Pills label="View" value={view} pick={(x) => { setView(x); actions.saw('planning', x === 'retirement' ? '' : x) }} options={[['retirement', 'Retirement'], ['inheritance', 'Inheritance'], ['scenarios', 'Compare plans']]} />
        {view !== 'scenarios' && <label class="inline">Plan<select value={plans.list.indexOf(plan)} onChange={(e) => save({ ...plans, pick: Number(e.currentTarget.value) })}>{plans.list.map((p, i) => <option value={i}>{p.name}</option>)}</select></label>}</div>
      {view === 'retirement' ? <Retirement v={v} /> : view === 'inheritance' ? <Inheritance v={v} /> : <Scenarios v={v} open={() => setView('retirement')} />}
      <Gaps v={v} />
      {view !== 'inheritance' && <Details v={v} />}
      <section class="card stack"><h2>How this is worked out</h2>
        <p class="mu">These are estimates, not advice or a forecast. Check pension withdrawals, gifts and wills with a regulated adviser before you act.</p>
        <details><summary>Show the assumptions</summary><ul class="mu">
          <li>All amounts are in today’s money. The plan starts at the nearest 6 April, with today’s balances.</li>
          <li>Apart from the market test, growth is the same every year: {pct(plan.growth)} above inflation for investments, {pct(plan.cash)} above for savings, with inflation at {pct(plan.inflation)}. Real markets move up and down.</li>
          <li>Tax follows the 2027/28 rules for England. Thresholds stay fixed until April {RULES.frozenUntil}, then the main ones rise with inflation.</li>
          <li>Until {worker} retires, pay covers your spending. Pay, future share awards and National Insurance are not modelled.</li>
          <li>Outside ISAs, 2% of the value of funds and shares is taxed as dividends each year. Gains are taxed when sold, using the “Paid in” cost on your sheet where there is one.</li>
          <li>A quarter of each pension withdrawal is tax-free unless you take that cash first, up to {money(RULES.pensionTaxFreeMost, true)} in total. Fixed savings and the VCT are treated as available when needed.</li>
          <li>An income for life uses example rates for average health, without a guarantee period in the sums. It is taxed as income and ends at death, or goes on at half for a joint one. The firm that pays it is taken to stay in business.</li>
          <li>Spending stays level in today’s money until the first death, unless you set a change later in life. Care costs are left out unless you add them, and no help from the council or the NHS is counted.</li>
          <li>State and work pensions keep pace with inflation, though the State Pension can rise faster. They stop at that person’s death. No survivor’s pension is counted.</li>
          <li>Each of you is taken to live to {DEFAULT_LIFE} unless you change it, and to leave everything to the other, as spouses or civil partners who are both long-term UK residents.</li>
        </ul>
        <Checked /><RuleList groups={['Income Tax', 'Taking a pension', 'Care costs', 'Inheritance Tax']} /></details></section>
    </>
  )
}
