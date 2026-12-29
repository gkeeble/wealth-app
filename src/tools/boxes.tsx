import { useState } from 'preact/hooks'
import { addsUp, FORMS, progress, STATES, type About, type Box } from '../core/boxes'
import { money, quiet } from '../core/format'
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

/** The return as HMRC sets it out: each form, its sections in order, and the amount for every box. */
export function BoxList({ list, about, name, year, show, needed }: { list: Box[]; about: About[]; name: string; year: string; show: boolean; needed: Entry }) {
  const forms = [...new Set(list.map((b) => b.form))]
  const [picked, setPicked] = useState(forms[0])
  const [only, setOnly] = useState(false)
  const [open, setOpen] = useState('')
  const all = progress(list), form = FORMS[picked]
  const rows = list.filter((b) => b.form === picked && (!only || (b.state !== 'ready' && b.state !== 'blank')))
  const sections = [...new Set(rows.map((b) => b.section))]
  return (
    <section class="card stack"><div class="head"><Title help="t-boxes">{name}’s {year} return, box by box</Title><button class={only ? 'on' : ''} aria-pressed={only} onClick={() => setOnly(!only)}>Only what is not ready</button></div>
      {typeof needed === 'string' && <p class="note">Does {name} need to send a return? The sheet says: {needed}. HMRC can also ask for one.</p>}
      <div class="split"><span>Boxes ready to enter</span><strong>{all.ready} of {all.of}</strong></div>
      <div class="span" role="img" aria-label={`${all.ready} of ${all.of} boxes are ready`}><i style={{ width: `${all.of ? (all.ready / all.of) * 100 : 0}%` }} /></div>
      <Pills label="Form" value={picked} pick={setPicked} options={forms.map((f) => { const p = progress(list.filter((b) => b.form === f)); return [f, <>{FORMS[f]?.name ?? f} <span class="sm">{p.of ? `${p.ready}/${p.of}` : 'none'}</span></>] as const })} />
      {form && <p class="mu sm">Form {picked}. <a href={form.file} target="_blank" rel="noreferrer">See the form on GOV.UK</a></p>}
      {!rows.length && <p class="mu">Everything on this form is ready.</p>}
      <div>{sections.map((s) => <div class="part"><h3>{s}</h3>{about.filter((a) => a.form === picked && a.section === s).map((a) => <Relates a={a} list={list} show={show} />)}{rows.filter((b) => b.section === s).map((b) => { const key = keyOf(b), v = b.state === 'blank' ? '' : value(b, show); return (
        <div key={key}><button class={open === key ? 'pick on' : 'pick'} aria-expanded={open === key} onClick={() => setOpen(open === key ? '' : key)}>
          <span class="entry"><b class={/^\d/.test(b.box) || b.box.length < 3 ? 'num' : 'num wide'}><span class="sr">Box </span>{b.box}</b><span>{b.asks}</span><span class="end">{v && <strong>{v}</strong>}{(b.state !== 'ready' || !v) && <span class={b.state === 'part' || b.state === 'check' ? 'tag' : 'tag plain'}>{b.state === 'part' && b.enter != null ? 'So far' : STATES[b.state]}</span>}</span></span></button>
          {open === key && <Detail b={b} show={show} />}</div>) })}</div>)}</div>
    </section>
  )
}
