import { useId, useMemo, useState } from 'preact/hooks'
import { money, today, type Day } from '../core/format'
import type { HelpId } from '../core/help'
import { payOf, peopleIn, runPlan, startingPlans, type Facts, type Plan, type Plans, type PlanResult } from '../core/plan'
import type { Sheet } from '../core/sheet'
import { actions, choicesOf, useStore } from '../core/store'
import { valueHoldings, type Valued } from '../core/wealth'
import { Inheritance } from './inheritance'
import { Details, Foot } from './details'
import { MoneyBox, Pills } from './parts'
import { Retirement } from './retirement'
import { Scenarios } from './scenarios'
import { Ask } from './help'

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

type View = 'retirement' | 'inheritance' | 'scenarios' | 'details'

export function Planning() {
  const s = useStore()
  const sheet = s.sheet!
  const day = today()
  const [view, setView] = useState<View>(s.part === 'inheritance' || s.part === 'scenarios' || s.part === 'details' ? s.part : 'retirement')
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
  const go = (x: View) => { setView(x); actions.saw('planning', x === 'retirement' ? '' : x); scrollTo(0, 0) }
  return (
    <>
      <div class="head"><Pills label="View" value={view} pick={go} options={[['retirement', 'Retirement'], ['inheritance', 'Inheritance'], ['scenarios', 'Compare'], ['details', 'Details']]} /></div>
      {view === 'retirement' ? <Retirement v={v} /> : view === 'inheritance' ? <Inheritance v={v} details={() => go('details')} /> : view === 'scenarios' ? <Scenarios v={v} open={() => go('retirement')} /> : <Details v={v} />}
      {view !== 'details' && <Foot v={v} details={() => go('details')} />}
    </>
  )
}
