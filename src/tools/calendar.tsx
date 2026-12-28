import { useState } from 'preact/hooks'
import type { DateKind } from '../core/appdata'
import { entries, toIcs, type Entry } from '../core/calendar'
import { daysAway, money, showDay, today } from '../core/format'
import { actions, useStore } from '../core/store'
import { valueHoldings } from '../core/wealth'
import { Pills } from './parts'

const KINDS: DateKind[] = ['Savings', 'Tax', 'Investments', 'Gifts', 'Other']
const MS = 86_400_000
const monthName = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })
const monthOf = (day: number) => new Date(day * MS).toISOString().slice(0, 7)

export function Calendar() {
  const s = useStore()
  const [kind, setKind] = useState<'' | DateKind>('')
  const [month, setMonth] = useState('')
  const [adding, setAdding] = useState(false)
  const day = today()
  const sheet = s.sheet!
  const own = s.vault.app.dates?.items ?? []
  const start = new Date(day * MS)
  const months = Array.from({ length: 12 }, (_, i) => Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1) / MS)
  const nextYear = Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 12, 1) / MS
  const all = entries(sheet, valueHoldings(sheet, s.vault.lastGood), own, day, day + 366 * 10)
    .filter((e) => e.day < nextYear || e.source !== 'GOV.UK' && e.source !== 'End of the tax year')
  const list = all.filter((e) => !kind || e.kind === kind)
  const shown = month === 'later' ? list.filter((e) => e.day >= nextYear) : month ? list.filter((e) => monthOf(e.day) === month) : list
  const later = list.filter((e) => e.day >= nextYear).length

  const download = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([toIcs(shown, new Date())], { type: 'text/calendar' }))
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
  const tile = (id: string, label: string, sub: string, n: number) => (
    <button class={month === id ? 'on' : ''} aria-pressed={month === id} onClick={() => setMonth(month === id ? '' : id)}><span>{label}</span><span class="sm">{sub}</span><strong>{n || '–'}</strong></button>
  )
  const row = (e: Entry) => (
    <div key={e.id} class="line event"><strong class="when">{showDay(e.day)}</strong>
      <div><strong>{e.title}</strong><p class="mu sm">{[e.holder, e.value != null && money(e.value, s.show), daysAway(e.day, day)].filter(Boolean).join(', ')}</p></div>
      <span class="mu sm">{e.kind}<br />{e.link ? <a href={e.link} target="_blank" rel="noreferrer">{e.source}</a> : e.source}</span>
      {e.own && <button aria-label={`Remove ${e.title}`} onClick={() => actions.setDates(own.filter((o) => o.id !== e.id))}>Remove</button>}</div>
  )
  return (
    <>
      <div class="head"><Pills label="Type of date" value={kind} pick={setKind} options={[['', 'All'], ...KINDS.map((k) => [k, k] as const)]} />
        <div class="row"><button onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Add a date'}</button><button disabled={!shown.length} onClick={download}>Save to my calendar</button></div></div>
      {adding && <form class="card fields" onSubmit={add}><label>What is due<input name="title" type="text" required maxLength={120} /></label><label>Date<input name="day" type="date" required min={new Date(day * MS).toISOString().slice(0, 10)} /></label>
        <label>Type<select name="kind">{KINDS.map((k) => <option selected={k === 'Other'}>{k}</option>)}</select></label><button class="main">Add</button></form>}
      <div class="months">{months.map((m) => tile(monthOf(m), monthName.format(m * MS), monthOf(m).slice(0, 4), list.filter((e) => monthOf(e.day) === monthOf(m)).length))}
        {later > 0 && tile('later', 'Later', 'after a year', later)}</div>
      <section class="card">{shown.length ? shown.map(row) : <p class="mu">Nothing due. Pick another month or type.</p>}</section>
      <p class="mu sm">“Save to my calendar” downloads the dates shown as a file for Google or Apple Calendar, with a reminder a week before. It has account names but no amounts. Dates that change later need saving again.</p>
    </>
  )
}
