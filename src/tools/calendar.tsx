import { useState } from 'preact/hooks'
import type { DateKind } from '../core/appdata'
import { doneKey, entries, isTicked, monthDays, toIcs, type Entry } from '../core/calendar'
import { daysAway, money, moneyExact, moneyShort, showDay, today } from '../core/format'
import { inForce } from '../core/learn'
import { actions, choicesOf, useStore } from '../core/store'
import { sum, valueHoldings } from '../core/wealth'
import { Mark } from './charts'
import { Pills, useArrive } from './parts'
import { Title } from './help'

const KINDS: DateKind[] = ['Savings', 'Tax', 'Investments', 'Gifts', 'Other']
const MS = 86_400_000
/** How long a date stays on the list after it passes, unless it is marked complete. */
export const LOOK_BACK = 31
const monthName = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })
const longMonth = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const monthOf = (day: number) => new Date(day * MS).toISOString().slice(0, 7)

export function Calendar() {
  const s = useStore()
  const [kind, setKind] = useState<'' | DateKind>('')
  const [asked] = useState(s.aim.day), here = useArrive<HTMLElement>()
  const [old, setOld] = useState(false)
  const [adding, setAdding] = useState(false)
  const day = today()
  const sheet = s.sheet!
  const own = choicesOf(s).dates?.items ?? []
  const start = new Date(day * MS)
  const months = Array.from({ length: 12 }, (_, i) => Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1) / MS)
  const nextYear = Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 12, 1) / MS
  const [month, setMonth] = useState(asked == null ? '' : asked >= nextYear ? 'later' : monthOf(asked))
  const [picked, setPicked] = useState<number | null>(asked ?? null)
  const found = entries(sheet, valueHoldings(sheet, s.vault.lastGood), own, day, day + 366 * 10, inForce(s.vault.app.learn, 'remind', day).map(Number), s.vault.app.done, LOOK_BACK)
    .filter((e) => e.day < nextYear || e.day === asked || e.source !== 'GOV.UK' && e.source !== 'End of the tax year')
  const ticked = (e: Entry) => isTicked(s.vault.app.done, doneKey(e))
  const ofKind = found.filter((e) => !kind || e.kind === kind)
  const complete = ofKind.filter(ticked)
  const list = ofKind.filter((e) => !ticked(e))
  const shown = picked != null ? list.filter((e) => e.day === picked) : month === 'later' ? list.filter((e) => e.day >= nextYear) : month ? list.filter((e) => monthOf(e.day) === month) : list
  const later = list.filter((e) => e.day >= nextYear).length

  const download = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([toIcs(shown.filter((e) => e.day >= day), new Date())], { type: 'text/calendar' }))
    link.download = 'wealth-dates.ics'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  }
  const add = (e: SubmitEvent) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget as HTMLFormElement)
    const title = String(f.get('title')).trim()
    const when = Date.parse(`${f.get('day')}T00:00:00Z`) / MS
    if (!title || !Number.isFinite(when)) return
    actions.setDates([...own, { id: crypto.randomUUID(), title, day: when, kind: f.get('kind') as DateKind }])
    setAdding(false)
  }
  const go = (id: string) => { setMonth(month === id && picked == null ? '' : id); setPicked(null) }
  const inMonth = (m: number) => list.filter((e) => monthOf(e.day) === monthOf(m))
  const cash = (m: number) => sum(inMonth(m).filter((e) => e.kind === 'Savings'), (e) => e.value ?? 0)
  const most = Math.max(...months.map(cash), 1)
  // With no month picked, the calendar opens on the first month that has something in it.
  const open = months.find((m) => monthOf(m) === month) ?? months.find((m) => inMonth(m).length) ?? months[0]
  const place = months.indexOf(open)
  const step = (by: number) => { setMonth(monthOf(months[place + by])); setPicked(null) }
  const kinds = (items: Entry[]) => KINDS.filter((k) => items.some((e) => e.kind === k))
  const row = (e: Entry) => (
    <div key={doneKey(e)} class={ticked(e) ? 'line event ticked' : 'line event'}><label class="tick"><input type="checkbox" checked={ticked(e)} aria-label={`${e.title}, ${showDay(e.day)}: complete`} onChange={(ev) => actions.setDone(doneKey(e), ev.currentTarget.checked)} /></label><strong class="when">{showDay(e.day)}</strong>
      <div><strong>{e.account ? <button class="link" onClick={() => actions.openAccount(e.account!)}>{e.title}</button> : e.title}</strong><p class="mu sm">{[e.holder, e.value != null && (e.pays ? moneyExact : money)(e.value, s.show), ticked(e) ? `completed ${showDay(today(new Date(s.vault.app.done![doneKey(e)].at)))}` : daysAway(e.day, day)].filter(Boolean).join(', ')}</p>{!ticked(e) && e.day < day && <span class="tag">Not marked complete</span>}</div>
      <span class="mu sm"><Mark kind={e.kind} />{e.kind}<br />{e.link ? <a href={e.link} target="_blank" rel="noreferrer">{e.source}</a> : e.source}</span>
      {e.own && <button aria-label={`Remove ${e.title}`} onClick={() => actions.setDates(own.filter((o) => o.id !== e.id))}>Remove</button>}</div>
  )
  return (
    <>
      <div class="head"><Pills label="Type of date" value={kind} pick={setKind} options={[['', 'All'], ...KINDS.map((k) => [k, <><Mark kind={k} />{k}</>] as const)]} />
        <div class="row"><button onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Add a date'}</button><button disabled={!shown.some((e) => e.day >= day)} onClick={download}>Save to my calendar</button></div></div>
      {adding && <form class="card fields" onSubmit={add}><label>What is due<input name="title" type="text" required maxLength={120} /></label><label>Date<input name="day" type="date" required min={new Date(day * MS).toISOString().slice(0, 10)} /></label>
        <label>Type<select name="kind">{KINDS.map((k) => <option selected={k === 'Other'}>{k}</option>)}</select></label><button class="main">Add</button></form>}
      <section class="card stack"><div class="head"><Title help="c-year">Next 12 months</Title><span class="mu sm">Bars show savings maturing. Marks show each type of date.</span></div>
        <div class="year">{months.map((m) => { const found = inMonth(m); const value = cash(m); const id = monthOf(m); return (
          <button key={id} class={month === id ? 'on' : ''} aria-pressed={month === id} aria-label={`${longMonth.format(m * MS)}, ${found.length} ${found.length === 1 ? 'date' : 'dates'}${value ? `, ${money(value, s.show)} maturing` : ''}`} onClick={() => go(id)}>
            <span class="tall">{value > 0 && <><span class="sm">{moneyShort(value, s.show)}</span><i style={{ height: `calc((100% - 22px) * ${value / most})` }} /></>}</span>
            <span class="marks">{kinds(found).map((k) => <Mark kind={k} />)}</span><strong>{monthName.format(m * MS)}</strong></button>) })}</div>
        {later > 0 && <div><button class={month === 'later' ? 'on' : ''} aria-pressed={month === 'later'} onClick={() => go('later')}>{later} after the next 12 months</button></div>}</section>
      <div class="grid">
        <section class="card stack w3"><div class="split middle-row"><button aria-label="Month before" disabled={place === 0} onClick={() => step(-1)}>←</button><Title help="c-month">{longMonth.format(open * MS)}</Title><button aria-label="Month after" disabled={place === 11} onClick={() => step(1)}>→</button></div>
          <div class="days">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span class="mu sm">{d}</span>)}
            {monthDays(open).map((d) => { if (d == null) return <span />; const found = list.filter((e) => e.day === d); const n = new Date(d * MS).getUTCDate(); return found.length
              ? <button key={d} class={picked === d ? 'has on' : 'has'} aria-pressed={picked === d} aria-label={`${showDay(d)}: ${found.map((e) => e.title).join(', ')}`} title={found.map((e) => e.title).join(', ')} onClick={() => { setPicked(picked === d ? null : d); setMonth(monthOf(open)) }}>{n}<span class="marks">{kinds(found).map((k) => <Mark kind={k} />)}</span></button>
              : <span key={d} class={d === day ? 'now' : d < day ? 'mu' : ''}>{n}</span> })}</div></section>
        <section class="card stack w3" ref={asked == null ? undefined : here}><div class="head"><Title help="c-list">{picked != null ? showDay(picked) : month === 'later' ? 'After the next 12 months' : month ? longMonth.format(open * MS) : 'Everything coming up'}</Title>
          {month && <button onClick={() => { setMonth(''); setPicked(null) }}>Show everything</button>}</div>
          <div class="scroll">{shown.length ? shown.map(row) : <p class="mu">Nothing due. Pick another month or type.</p>}</div>
          {complete.length > 0 && <div class="stack tight"><div><button aria-expanded={old} onClick={() => setOld(!old)}>{old ? 'Hide' : 'Show'} {complete.length} completed</button></div>{old && <div>{complete.map(row)}</div>}</div>}</section>
      </div>
      <p class="mu sm">“Save to my calendar” downloads the dates shown as a file for Google or Apple Calendar, with a reminder a week before. It has account names but no amounts. Dates that change later need saving again.</p>
    </>
  )
}
