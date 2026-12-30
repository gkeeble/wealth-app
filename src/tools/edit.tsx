import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { clean, FormProblem, partsOf, say, toSheetDay, type Change, type Field, type Form } from '../core/edit'
import { fromSheetDay, money, moneyChange, showDay } from '../core/format'
import type { Cell } from '../core/sheet'
import { actions, isViewer, useStore, whyNot } from '../core/store'
import { Few, MoneyBox } from './parts'
import { Title } from './help'

const iso = (c: Cell) => (typeof c === 'number' ? new Date(fromSheetDay(c) * 86_400_000).toISOString().slice(0, 10) : '')
const fromIso = (s: string): Cell => { const t = Date.parse(`${s}T00:00:00Z`); return Number.isFinite(t) ? toSheetDay(t / 86_400_000) : '' }
/** Rates are typed as they are spoken, so 4.5 means 4.5%. */
const shown = (f: Field) => (f.kind === 'percent' && typeof f.value === 'number' ? String(Number((f.value * 100).toFixed(4))) : f.value == null ? '' : String(f.value))
const typedAs = (f: Field, s: string): Cell => (f.kind === 'percent' && s.trim() && Number.isFinite(Number(s)) ? Number(s) / 100 : s)

function Box({ f, base, put }: { f: Field; base: Cell; put: (v: Cell) => void }) {
  const [draft, setDraft] = useState(() => shown(f))
  const [pounds, setPounds] = useState(typeof f.value === 'number' ? f.value : null)
  const [day, setDay] = useState(() => iso(f.value))
  // Another answer can change the suggestion, such as a date that follows from the term.
  const was = useRef(base)
  useLayoutEffect(() => {
    if (was.current === base) return
    was.current = base
    setDraft(shown(f)); setPounds(typeof f.value === 'number' ? f.value : null); setDay(iso(f.value))
  }, [base])
  const list = `list-${f.id.replace(/\W/g, '')}`
  const type = (v: string) => { setDraft(v); put(typedAs(f, v)) }
  if (f.locked) return <span class="mu">{say(f.kind, f.value)}. {f.locked}</span>
  if (f.kind === 'money') return <MoneyBox value={pounds} done={(n) => { setPounds(n); put(n) }} />
  if (f.kind === 'date') return <input type="date" value={day} onInput={(e) => { setDay(e.currentTarget.value); put(fromIso(e.currentTarget.value)) }} />
  if (f.pills) return <div class="row" role="group" aria-label={f.label}>{f.options!.map(([v, l]) => <button type="button" class={draft === v ? 'on' : ''} aria-pressed={draft === v} onClick={() => type(v)}>{l}</button>)}</div>
  if (f.kind === 'choice') return <select value={draft} onChange={(e) => type(e.currentTarget.value)}>{f.options!.map(([v, l]) => <option value={v}>{l}</option>)}</select>
  return <><input type="text" autocomplete="off" inputMode={f.kind === 'text' ? undefined : 'decimal'} value={draft} list={f.suggest && list} onInput={(e) => type(e.currentTarget.value)} />
    {f.suggest && <datalist id={list}>{f.suggest.map((s) => <option value={s} />)}</datalist>}</>
}

function Review({ change }: { change: Change }) {
  return (
    <>
      <div>{partsOf(change).flatMap((p) => p.cells).filter((c) => !c.silent).map((c) => (
        <p class="line"><span class="mu sm">{c.label}</span><span class="was">{!change.whole && <>{c.before == null || c.before === '' ? <span class="mu">Empty</span> : <s>{say(c.kind, c.before)}</s>}<span aria-label="becomes">→</span></>}<strong>{say(c.kind, c.after)}</strong>
          {c.kind === 'money' && typeof c.before === 'number' && typeof c.after === 'number' && <span class="mu sm">{moneyChange(c.after - c.before, true)}</span>}</span></p>))}</div>
      {change.warn && <p class="note warn">{change.warn}</p>}
      <p class="mu sm">The Change Log{change.cells.some((c) => c.silent && c.kind === 'date') && ' and the date beside it'} will be filled in too. You can undo this afterwards.</p>
    </>
  )
}

function Panel({ make, close, saved }: { make: () => Form | null; close: () => void; saved?: () => void }) {
  const s = useStore()
  /** Undefined until it is made, null when the sheet has no place for it. */
  const [form, setForm] = useState<Form | null | undefined>(undefined)
  const [round, setRound] = useState(0)
  const [change, setChange] = useState<Change | null>(null)
  const [problem, setProblem] = useState('')
  const typed = useRef<Record<string, Cell>>({})
  /** Raised when a field goes back to its suggestion, so its box starts afresh. */
  const fresh = useRef<Record<string, number>>({})
  const [, drawn] = useState(0)
  const put = (f: Field, v: Cell) => {
    typed.current[f.id] = v
    for (const id of f.resets ?? []) if (id in typed.current) { delete typed.current[id]; fresh.current[id] = (fresh.current[id] ?? 0) + 1 }
    setProblem('')
    if (form?.next) drawn((n) => n + 1)
  }
  const field = (f: Field) => <Box base={f.value} f={f.id in typed.current ? { ...f, value: held(f, typed.current[f.id]) } : f} put={(v) => put(f, v)} />
  const top = useRef<HTMLDivElement>(null)
  const latest = useRef(s.vault.readAt)
  latest.current = s.vault.readAt
  const why = whyNot(s)
  const ready = !why && s.show
  useEffect(() => { if (ready) { typed.current = {}; setChange(null); setForm(make()) } }, [ready, round])
  useEffect(() => { top.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [form, !!change])
  const words: Record<string, ComponentChildren> = {
    refresh: <><p>Refresh first, so the app can check that your Google account may change the sheet.</p><div class="row"><button class="main" disabled={!!s.busy} onClick={() => actions.refresh()}>Refresh</button><button onClick={close}>Cancel</button></div></>,
    viewer: <><p>This Google account can view the sheet but not change it.</p><div><button onClick={close}>Close</button></div></>,
    off: <><p>Changes to the sheet are off on this device. When they are on, you see every change before it is saved, it goes in the Change Log, and you can undo it.</p><div class="row"><button class="main" onClick={() => actions.setEditing(true)}>Turn on changes</button><button onClick={close}>Cancel</button></div></>,
  }
  const fields = form ? form.next?.(typed.current) ?? form.fields : []
  const review = () => {
    try { setChange(form!.review(typed.current)); setProblem('') } catch (e) { if (e instanceof FormProblem) setProblem(e.message); else throw e }
  }
  const save = async () => {
    const read = latest.current
    if (await actions.saveChange(change!)) { close(); saved?.() }
    else if (latest.current !== read) setRound((n) => n + 1) // the sheet was read again, so start from what it holds now
  }
  return (
    <div class="edit stack" ref={top}>
      {why ? words[why] : !s.show ? <><p>Amounts are hidden. Show them to make a change, so you can check it.</p><div class="row"><button class="main" onClick={actions.toggleShow}>Show values</button><button onClick={close}>Cancel</button></div></>
        : form === undefined ? null : !form ? <><p>The sheet no longer has the headings the app needs here. Make this change in the sheet.</p><div><button onClick={close}>Close</button></div></>
          : change ? <><h3>{change.title}</h3><Review change={change} /><div class="row"><button class="main" disabled={!!s.busy} onClick={save}>{s.busy || 'Save to sheet'}</button><button disabled={!!s.busy} onClick={() => setChange(null)}>Back</button></div></>
            : <form class="stack" onSubmit={(e) => { e.preventDefault(); review() }}><h3>{form.title}</h3>
              {fields.filter((f) => f.pills).map(field)}
              <div class="fields">{fields.filter((f) => !f.pills).map((f) => <label key={`${round}${f.id}${fresh.current[f.id] ?? ''}`}><span>{f.label}</span>{field(f)}{f.hint && !f.locked && <span class="mu sm">{f.hint}</span>}</label>)}</div>
              {form.hint && <p class="mu sm">{form.hint}</p>}
              {problem && <p role="alert" class="note bad">{problem}</p>}
              <div class="row"><button class="main" type="submit">Review</button><button type="button" onClick={close}>Cancel</button></div></form>}
    </div>
  )
}
/** What was typed, kept when coming back from the review. */
const held = (f: Field, v: Cell): Cell => { try { return clean({ ...f, required: false }, v) } catch { return v } }

/** A button that opens a form for one change to the sheet. */
export function Edit({ label, make, saved, plain }: { label: string; make: () => Form | null; saved?: () => void; plain?: boolean }) {
  const s = useStore()
  const [open, setOpen] = useState(false)
  if (s.demo || isViewer(s)) return null
  return open ? <Panel make={make} close={() => setOpen(false)} saved={saved} /> : <div><button type="button" class={plain ? 'link' : ''} onClick={() => setOpen(true)}>{label}</button></div>
}

export function Changes() {
  const s = useStore()
  const why = whyNot(s)
  const made = s.vault.changes ?? []
  const cell = (c: Cell) => (!s.show ? 'hidden' : typeof c === 'number' ? (Number.isInteger(c) && c < 1000 ? String(c) : money(c, true)) : c == null || c === '' ? '(blank)' : String(c))
  return (
    <>
      {why !== 'viewer' && <section class="card stack"><Title help="x-edit">Changing the sheet</Title>
        {why === 'demo' ? <p>Not available with made-up figures.</p>          : why === 'refresh' ? <p>Press Refresh above first, so the app can check that your Google account may change the sheet.</p>
            : <><div><button class="switch" role="switch" aria-checked={!!s.vault.editing} onClick={() => actions.setEditing(!s.vault.editing)}>Allow changes from this device<span class="track" aria-hidden="true"><i /></span></button></div>
              <p>{s.vault.editing ? 'You see every change before it is saved. The app checks that the sheet has not changed since it was read, never touches formulas, and adds a row to the Change Log. It makes a backup before the first change of the day.' : 'Off, so the app only reads the sheet.'}</p>
              <p class="mu sm">Share the sheet as Viewer to let someone look without changing it. Google and the app both enforce that.</p></>}</section>}
      {(made.length > 0 || (s.sheet?.log.length ?? 0) > 0) && <section class="card stack"><Title help="x-recent">Recent changes</Title>
        {made.length > 0 && <><h3>From this device</h3><Few rows={made} empty="" draw={(m) => <><span>{m.change.title}<br /><span class="mu sm">{showDay(Math.floor((m.at - new Date(m.at).getTimezoneOffset() * 60_000) / 86_400_000))}</span></span>{m.undone ? <span class="tag plain">Undone</span> : <button disabled={!!s.busy || !!why} onClick={() => void actions.undoChange(m.at)}>Undo</button>}</>} /></>}
        {!!s.sheet?.log.length && <details><summary>Everything in the Change Log</summary><Few rows={s.sheet.log} empty="" draw={(l) => <span>{l.item}<br /><span class="mu sm">{showDay(l.day)}, {l.tab} {l.cell}, {l.by}. {s.show ? `From ${cell(l.from)} to ${cell(l.to)}` : 'Show values to see the figures'}</span></span>} /></details>}</section>}
    </>
  )
}
