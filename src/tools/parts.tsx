import { createContext, type ComponentChildren } from 'preact'
import { useContext, useEffect, useRef, useState } from 'preact/hooks'
import { money, moneyBox, pct, readMoney, typedMoney } from '../core/format'
import { heightNow, type Reach } from '../core/size'

/**
 * A box to type in. What is typed stays as typed, even if the page redraws, and is saved only when the box is left.
 * Never import preact/compat in this app: it turns every onChange into onInput, which saves each digit on its own.
 */
export function Typed({ value, done, type, ...rest }: {
  value: string | number; done: (text: string) => void; type: 'text' | 'number'; inputMode?: 'numeric' | 'decimal'
  min?: string; max?: string; step?: string; maxLength?: number; placeholder?: string; class?: string; 'aria-label'?: string
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const box = {
    ...rest, value: draft ?? value, onBlur: () => setDraft(null),
    onInput: (e: { currentTarget: HTMLInputElement }) => setDraft(e.currentTarget.value),
    onChange: (e: { currentTarget: HTMLInputElement }) => { if (e.currentTarget.validity.badInput) return; done(e.currentTarget.value.trim()); setDraft(null) },
  }
  return type === 'number' ? <input {...box} type="number" /> : <input {...box} type="text" />
}

/** A box for pounds. It adds £ and commas while typing and keeps the cursor beside the same digit. Like Typed, it saves when the box is left.
 * It cannot use onChange, because browsers skip that event once a script has set the value. */
export function MoneyBox({ value, done, placeholder }: { value: number | null; done: (n: number | null) => void; placeholder?: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  return <input type="text" inputMode="decimal" autocomplete="off" placeholder={placeholder} value={draft ?? moneyBox(value)}
    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
    onBlur={(e) => { if (draft != null && draft !== moneyBox(value)) done(readMoney(e.currentTarget.value)); setDraft(null) }}
    onInput={(e) => {
      const box = e.currentTarget, digits = (s: string) => s.replace(/[^\d.]/g, '').length
      const after = digits(box.value.slice(box.selectionStart ?? box.value.length))
      const next = typedMoney(box.value)
      let at = next.length
      while (at > 1 && digits(next.slice(at)) < after) at--
      box.value = next
      box.setSelectionRange(at, at)
      setDraft(next)
    }} />
}

/** Brings what a link asked for into sight, once, when the view opens. Put the ref on it. */
export function useArrive<T extends HTMLElement>() {
  const here = useRef<T>(null)
  useEffect(() => { here.current?.focus({ preventScroll: true }); here.current?.scrollIntoView({ block: 'start' }) }, [])
  return here
}

/** Whether the plan options fit beside the results. Where they do not, the results come first and the options fold away. */
export function useBeside() {
  const [q] = useState(() => matchMedia('(min-width: 1101px)')), [beside, setBeside] = useState(q.matches)
  useEffect(() => { const f = () => setBeside(q.matches); f(); q.addEventListener('change', f); return () => q.removeEventListener('change', f) }, [q])
  return beside
}

export function Pills<T extends string>({ label, options, value, pick }: { label: string; options: readonly (readonly [T, ComponentChildren])[]; value: T; pick: (v: T) => void }) {
  return (
    <div class="row" role="group" aria-label={label}>
      {options.map(([v, name]) => <button class={value === v ? 'on' : ''} aria-pressed={value === v} onClick={() => pick(v)}>{name}</button>)}
    </div>
  )
}

export const Owners = ({ names, value, pick }: { names: string[]; value: string; pick: (v: string) => void }) => (
  <Pills label="Whose wealth" value={value} pick={pick} options={[...names.map((n) => [n, n] as const), ['', 'Both'] as const]} />
)

export const Bars = ({ rows, show, open }: { rows: { name: string; value: number; share?: number }[]; show: boolean; open?: (name: string) => void }) => (
  <>{rows.map((r) => {
    const body = <><div class="split"><span>{r.name}</span><span><strong>{money(r.value, show)}</strong> {r.share != null && <span class="mu">{pct(r.share)}</span>}</span></div>
      <div class="bar" style={{ width: `${(Math.abs(r.value) / Math.abs(rows[0].value)) * 100}%` }} /></>
    return open ? <button class="tap plain" onClick={() => open(r.name)}>{body}</button> : <div>{body}</div>
  })}</>
)

/** Lets a widget's list or chart say how short and how tall it can go, and take the height chosen for it. */
export const Fit = createContext<{ h?: number; tell: (r: Reach) => void } | null>(null)
export function useFit(by: Reach['by'], min: number, max: number, start: number) {
  const fit = useContext(Fit), tell = fit?.tell
  useEffect(() => tell?.({ by, min, max, start }), [tell, by, min, max, start])
  return { chosen: fit?.h != null, now: heightNow(fit?.h, { by, min, max, start }) }
}

/** A short list. With `open`, each whole line is a button. */
export function Few<T>({ rows, draw, empty, open }: { rows: T[]; draw: (t: T) => ComponentChildren; empty: string; open?: (t: T) => void }) {
  const [all, setAll] = useState(false)
  const most = Math.min(rows.length, 20), { now: few } = useFit('rows', Math.min(2, most), most, Math.min(4, most))
  useEffect(() => setAll(false), [few])
  if (!rows.length) return <p class="mu">{empty}</p>
  return (
    <div>{(all ? rows : rows.slice(0, few)).map((r) => open ? <button class="line split tap" onClick={() => open(r)}>{draw(r)}</button> : <div class="line split">{draw(r)}</div>)}
      {rows.length > few && <button onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}</div>
  )
}

export const Name = ({ title, sub }: { title: string; sub: string }) => <span><strong>{title}</strong><br /><span class="mu sm">{sub}</span></span>
