import { useState } from 'preact/hooks'
import { addsUp, FORMS, isDone, progress, sectionsOf, STATES, type About, type Box, type Entered, type Section } from '../core/boxes'
import { money, quiet, showDay, today } from '../core/format'
import { actions } from '../core/store'
import type { Entry } from '../core/taxreturn'
import { Pills } from './parts'
import { Title } from './help'

const exact = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })
const plain = new Intl.NumberFormat('en-GB')
const keyOf = (b: Box) => [b.form, b.section, b.box].join('|')

/** What goes on the form: whole pounds, a count, or a word such as Yes. */
function value(b: Box, show: boolean) {
  if (b.enter == null) return quiet(b.words, show)
  return b.round === 'count' ? (show ? plain.format(b.enter) : 'XXX') : money(b.enter, show)
}

function Copy({ what, label }: { what: string; label: string }) {
  const [said, setSaid] = useState('')
  const copy = () => navigator.clipboard.writeText(what).then(() => setSaid('Copied'), () => setSaid('Could not copy'))
  return <button onClick={copy} aria-live="polite">{said || label}</button>
}

function Detail({ b, show }: { b: Box; show: boolean }) {
  const pounds = (n: number) => (b.round === 'count' ? (show ? plain.format(n) : 'XXX') : show ? exact.format(n) : money(n, false))
  return (
    <div class="stack boxed">
      {b.parts.map((p) => <div><p class="split"><strong>{typeof p.amount === 'number' ? pounds(p.amount) : quiet(p.amount ?? 'No figure', show)}</strong>{b.parts.length > 1 && <span class={p.state === 'ready' ? 'tag good' : 'tag plain'}>{STATES[p.state]}</span>}</p><p class="mu sm">{quiet(p.source, show)}</p></div>)}
      {b.exact != null && b.round !== 'count' && b.state !== 'blank' && <p class="mu sm">{b.parts.length > 1 && `${pounds(b.exact)} in all${b.state === 'ready' ? '' : ' so far'}. `}The form takes whole pounds, so this is rounded {b.round} to {money(b.enter!, show)}, as HMRC advises.</p>}
      {b.state === 'ready' && b.enter != null && show && <div><Copy what={String(b.enter)} label={`Copy ${b.enter}`} /></div>}
    </div>
  )
}

/** Opens a section with what it relates to, so an entry can be recognised, and labelled on the return. */
function Relates({ a, list, show }: { a: About; list: Box[]; show: boolean }) {
  const right = addsUp(a, list), total = a.items.reduce((t, i) => t + (i.amount ?? 0), 0)
  return (
    <div class="stack boxed about"><p>{quiet(a.relates, show)}</p>
      {a.reference && <div class="head"><p><span class="mu sm">Your reference</span><br /><strong>{a.reference}</strong></p><Copy what={a.reference} label="Copy reference" /></div>}
      {a.items.length > 0 && <details><summary>{a.items.length === 1 ? 'See the payments' : `See all ${a.items.length} parts of this`}</summary>
        <ul class="plain">{a.items.map((i) => <li><p class="split"><span>{i.name}</span>{i.amount != null && <strong>{show ? exact.format(i.amount) : money(i.amount, false)}</strong>}</p><p class="mu sm">{show ? i.when : i.when.replace(/([£$])[\d,.]*\d/g, '$1XXX')}</p></li>)}</ul>
        {right != null && <p class={right ? 'mu sm' : 'note warn'}>{right ? `These add up to ${show ? exact.format(total) : money(total, false)}, the same as column B.` : 'These do not add up to column B. Check the sheet before you enter it.'}</p>}</details>}
    </div>
  )
}

/** Marks a section as typed into HMRC's site. */
function Tick({ s, on }: { s: Section; on: boolean }) {
  return <label class="inline tick"><input type="checkbox" checked={on} aria-label={`${s.section}: entered with HMRC`} onChange={(ev) => actions.setEntered(s.key, ev.currentTarget.checked, s.boxes)} />{on ? `Entered ${showDay(today(new Date(s.at!)))}` : 'Entered with HMRC'}</label>
}

/** What has moved since a section was ticked, so the return can be put right. */
function Since({ s, show }: { s: Section; show: boolean }) {
  const say = (b: Box, v: number | string) => (v === '' ? 'nothing' : typeof v === 'string' ? quiet(v, show) : b.round === 'count' ? (show ? plain.format(v) : 'XXX') : money(v, show))
  if (s.changed.length) return (
    <div class="note warn stack boxed"><p><strong>Changed since you entered it</strong></p>
      <ul class="plain">{s.changed.map(({ b, was }) => <li>Box {b.box}: it was {say(b, was)}, and is now {say(b, b.enter ?? (/^not entered$/i.test(b.words) ? '' : b.words))}.</li>)}</ul>
      <div><button onClick={() => actions.setEntered(s.key, true, s.boxes)}>I have corrected it with HMRC</button></div></div>
  )
  return s.early.length ? <p class="mu sm">{s.early.length === 1 ? `Box ${s.early[0].box} was` : `${s.early.length} boxes were`} not ready to enter. You will see a note here if the amount changes.</p> : null
}

/** The return as HMRC sets it out: each form, its sections in order, and the amount for every box. */
export function BoxList({ list, about, name, year, show, needed, entered }: { entered?: Record<string, Entered>; list: Box[]; about: About[]; name: string; year: string; show: boolean; needed: Entry }) {
  const forms = [...new Set(list.map((b) => b.form))]
  const [picked, setPicked] = useState(forms[0])
  const [only, setOnly] = useState(false)
  const [left, setLeft] = useState(false)
  const [open, setOpen] = useState('')
  const parts = sectionsOf(list, year, entered), finished = parts.filter(isDone), moved = parts.filter((s) => s.changed.length)
  const partOf = (section: string) => parts.find((s) => s.form === picked && s.section === section)
  const all = progress(list), form = FORMS[picked]
  const rows = list.filter((b) => b.form === picked && (!only || (b.state !== 'ready' && b.state !== 'blank')) && (!left || (partOf(b.section) && !isDone(partOf(b.section)!))))
  const sections = [...new Set(rows.map((b) => b.section))]
  return (
    <section class="card stack"><div class="head"><Title help="t-boxes">{name}’s {year} return, box by box</Title><div class="row"><button class={only ? 'on' : ''} aria-pressed={only} onClick={() => setOnly(!only)}>Only what is not ready</button><button class={left ? 'on' : ''} aria-pressed={left} onClick={() => setLeft(!left)}>Hide what is entered</button></div></div>
      {typeof needed === 'string' && <p class="note">Does {name} need to send a return? The sheet says: {needed}. HMRC can also ask for one.</p>}
      <div class="split"><span>Boxes ready to enter</span><strong>{all.ready} of {all.of}</strong></div>
      <div class="span" role="img" aria-label={`${all.ready} of ${all.of} boxes are ready`}><i style={{ width: `${all.of ? (all.ready / all.of) * 100 : 0}%` }} /></div>
      <div class="split"><span>Sections entered with HMRC</span><strong>{finished.length} of {parts.length}</strong></div>
      <div class="span" role="img" aria-label={`${finished.length} of ${parts.length} sections are entered`}><i class="okay" style={{ width: `${parts.length ? (finished.length / parts.length) * 100 : 0}%` }} /></div>
      {moved.length > 0 && <div class="note warn stack boxed"><p>{moved.length === 1 ? 'One section has' : `${moved.length} sections have`} changed since you entered {moved.length === 1 ? 'it' : 'them'}.</p>
        <div class="row">{[...new Set(moved.map((s) => s.form))].map((f) => <button onClick={() => { setPicked(f); setOnly(false) }}>See {FORMS[f]?.name ?? f}</button>)}</div></div>}
      <Pills label="Form" value={picked} pick={setPicked} options={forms.map((f) => { const p = progress(list.filter((b) => b.form === f)), mine = parts.filter((s) => s.form === f); return [f, <>{FORMS[f]?.name ?? f} <span class="sm">{mine.length && mine.every(isDone) ? '✓ entered' : p.of ? `${p.ready}/${p.of}` : 'none'}</span></>] as const })} />
      {form && <p class="mu sm">Form {picked}. <a href={form.file} target="_blank" rel="noreferrer">See the form on GOV.UK</a></p>}
      {!rows.length && <p class="mu">{left ? 'Nothing is left to enter on this form.' : 'Everything on this form is ready.'}</p>}
      <div>{sections.map((s) => { const part = partOf(s); return <div class="part"><div class="head topped"><h3>{s}</h3>{part && <Tick key={part.key} s={part} on={part.at != null} />}</div>{part?.at != null && <Since s={part} show={show} />}{about.filter((a) => a.form === picked && a.section === s).map((a) => <Relates a={a} list={list} show={show} />)}{rows.filter((b) => b.section === s).map((b) => { const key = keyOf(b), v = b.state === 'blank' ? '' : value(b, show); return (
        <div key={key}><button class={open === key ? 'pick on' : 'pick'} aria-expanded={open === key} onClick={() => setOpen(open === key ? '' : key)}>
          <span class="entry"><b class={/^\d/.test(b.box) || b.box.length < 3 ? 'num' : 'num wide'}><span class="sr">Box </span>{b.box}</b><span>{b.asks}</span><span class="end">{v && <strong>{v}</strong>}{(b.state !== 'ready' || !v) && <span class={b.state === 'part' || b.state === 'check' ? 'tag' : 'tag plain'}>{b.state === 'part' && b.enter != null ? 'So far' : STATES[b.state]}</span>}</span></span></button>
          {open === key && <Detail b={b} show={show} />}</div>) })}</div> })}</div>
    </section>
  )
}
