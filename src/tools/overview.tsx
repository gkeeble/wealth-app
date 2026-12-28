import type { ComponentChildren } from 'preact'
import { flushSync } from 'preact/compat'
import { useState } from 'preact/hooks'
import { daysAway, money, moneyChange, pct, showDay, showTime, today, type Day } from '../core/format'
import type { Sheet } from '../core/sheet'
import { actions, device, useStore } from '../core/store'
import { groupBy, holders, maturing, outOfDate, sum, totalOf, trend, valueHoldings, withCost, yearlyInterest, type Valued } from '../core/wealth'
import { Trend } from './trend'

interface Data { items: Valued[]; sheet: Sheet; day: Day; show: boolean; owner: string }
interface Widget { id: string; title: string; size: 'w2' | 'w3' | 'w4' | 'w6'; body: (d: Data) => ComponentChildren }

const RANGES = [{ label: '3 months', days: 92 }, { label: '1 year', days: 366 }, { label: 'All', days: Infinity }]

function Total({ items, sheet, day, show, owner }: Data) {
  const [range, setRange] = useState(RANGES[2])
  const total = totalOf(items)
  const all = trend(sheet, total, day, owner || undefined)
  const last = all.filter((p) => p.day < day).at(-1)
  return (
    <>
      <div class="head">
        <div><p class="big">{money(total, show)}</p>
          {last && <p class="mu">{moneyChange(total - last.value, show)} since {showDay(last.day)}, including any money paid in or taken out</p>}</div>
        <div class="row">{RANGES.map((r) => <button class={r === range ? 'on' : ''} aria-pressed={r === range} onClick={() => setRange(r)}>{r.label}</button>)}</div>
      </div>
      <Trend key={range.label + owner} points={all.filter((p) => day - p.day <= range.days)} show={show} />
      <p class="mu sm">Home, other property and debts are not included.</p>
    </>
  )
}

const Bars = ({ rows, show }: { rows: ReturnType<typeof groupBy>; show: boolean }) => (
  <>{rows.map((r) => (
    <div><div class="split"><span>{r.name}</span><span><strong>{money(r.value, show)}</strong> <span class="mu">{pct(r.share)}</span></span></div>
      <div class="bar" style={{ width: `${(Math.abs(r.value) / Math.abs(rows[0].value)) * 100}%` }} /></div>
  ))}</>
)

function Few<T>({ rows, draw, empty }: { rows: T[]; draw: (t: T) => ComponentChildren; empty: string }) {
  const [all, setAll] = useState(false)
  if (!rows.length) return <p class="mu">{empty}</p>
  return (
    <div>{(all ? rows : rows.slice(0, 4)).map((r) => <div class="line split">{draw(r)}</div>)}
      {rows.length > 4 && <button onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}</div>
  )
}

const Name = ({ title, sub }: { title: string; sub: string }) => <span><strong>{title}</strong><br /><span class="mu sm">{sub}</span></span>

const widgets: Widget[] = [
  { id: 'total', title: 'Total wealth', size: 'w4', body: (d) => <Total {...d} /> },
  { id: 'assets', title: 'Where it is', size: 'w2', body: ({ items, show }) => <Bars rows={groupBy(items, (h) => h.assetClass)} show={show} /> },
  { id: 'maturing', title: 'Savings maturing', size: 'w3', body: ({ items, sheet, day, show }) => (
    <Few rows={maturing(items)} empty="No fixed savings with a maturity date." draw={(h) => (
      <><Name title={h.account} sub={`${h.holder}, ${money(h.value, show)}, ${showDay(h.matures!)}`} />
        <span class={h.matures! - day <= sheet.maturingWithinDays ? 'tag' : 'mu sm'}>{daysAway(h.matures!, day)}</span></>)} />) },
  { id: 'dates', title: 'Key dates', size: 'w3', body: ({ sheet, day }) => (
    <Few rows={sheet.keyDates.filter((k) => k.day >= day)} empty="No key dates found on the sheet’s Dashboard tab." draw={(k) => (
      <><Name title={k.event} sub={showDay(k.day)} /><span class="mu sm" style={{ whiteSpace: 'nowrap' }}>{daysAway(k.day, day)}</span></>)} />) },
  { id: 'owners', title: 'By owner', size: 'w2', body: ({ items, show }) => <Bars rows={groupBy(items, (h) => h.holder)} show={show} /> },
  { id: 'types', title: 'By account type', size: 'w2', body: ({ items, show }) => <Bars rows={groupBy(items, (h) => h.type)} show={show} /> },
  { id: 'interest', title: 'Savings interest', size: 'w2', body: ({ items, show }) => {
    const saved = items.filter((h) => h.rate && h.value > 0)
    return (<><div><p class="mid">{money(yearlyInterest(items), show)}</p><p class="mu">a year before tax, at today’s balances and rates</p></div>
      {saved.length > 0 && <p class="mu sm">Average rate {pct(yearlyInterest(items) / sum(saved, (h) => h.value))} across {saved.length} accounts. Fund growth and dividends are not included.</p>}</>)
  } },
  { id: 'gain', title: 'Growth on what you paid in', size: 'w3', body: ({ items, show }) => (
    <><Few rows={withCost(items)} empty="No holdings have a “Paid in” figure on the sheet." draw={(h) => (
      <><Name title={h.account} sub={`${money(h.paidIn!, show)} paid in`} /><span style={{ textAlign: 'right' }}><strong>{moneyChange(h.gain, show)}</strong><br /><span class="mu sm">{pct(h.gainShare)}</span></span></>)} />
      <p class="mu sm">Only holdings with a “Paid in” figure. Dividends paid out are not counted.</p></>) },
  { id: 'stale', title: 'Values to update', size: 'w3', body: ({ items, sheet, day, show }) => (
    <Few rows={outOfDate(items, day, sheet.staleAfterDays)} empty="Every value is recent." draw={(h) => (
      <><Name title={h.account} sub={`${h.holder}, ${money(h.value, show)}`} /><span class="tag">{h.updated == null ? 'No date' : showDay(h.updated)}</span></>)} />) },
]

/** Slides widgets to their new places where the browser supports it. */
function smoothly(change: () => void) {
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(() => flushSync(change))
  else change()
}

export function Overview() {
  const s = useStore()
  const [owner, setOwner] = useState('')
  const [editing, setEditing] = useState(false)
  const [held, setHeld] = useState('')
  const sheet = s.sheet!
  const day = today()
  const everyone = valueHoldings(sheet, s.vault.lastGood)
  const items = owner ? everyone.filter((h) => h.holder === owner) : everyone
  const names = holders(everyone)

  const saved = s.vault.app.layouts[device()]
  const known = widgets.map((w) => w.id)
  // Widgets added by an upgrade are not in a saved layout yet, so they go at the end.
  const order = [...new Set([...(saved?.order ?? []).filter((id) => known.includes(id)), ...known])]
  const hidden = saved?.hidden ?? []
  const save = (o: string[], h: string[]) => smoothly(() => actions.setLayout({ order: o, hidden: h }))
  const shown = order.filter((id) => !hidden.includes(id))
  const place = (id: string, target: string) => {
    if (id === target || !id) return
    const forward = order.indexOf(id) < order.indexOf(target)
    const rest = order.filter((x) => x !== id)
    rest.splice(rest.indexOf(target) + (forward ? 1 : 0), 0, id)
    save(rest, hidden)
  }

  const standIns = items.filter((h) => h.standInFrom != null)
  const missing = items.filter((h) => h.missing)
  const gap = !owner && sheet.sheetTotal != null && !standIns.length ? Math.abs(sheet.sheetTotal - totalOf(items)) : 0

  return (
    <>
      <div class="head">
        <div class="row" role="group" aria-label="Whose wealth">
          {[...names, 'Both'].map((n) => { const v = n === 'Both' ? '' : n; return <button class={owner === v ? 'on' : ''} aria-pressed={owner === v} onClick={() => setOwner(v)}>{n}</button> })}
        </div>
        <div class="row">
          <span class="mu sm">Sheet read {showTime(s.vault.readAt!)}</span>
          <button disabled={!!s.busy || s.demo} onClick={() => actions.refresh()}>Refresh</button>
          <button class={editing ? 'on' : ''} onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit widgets'}</button>
        </div>
      </div>
      {standIns.length > 0 && <section class="card note warn"><strong>{standIns.map((h) => h.account).join(', ')}:</strong> the sheet shows an error for this value, so the app uses the last good figure, from {showDay(standIns[0].standInFrom!)}.</section>}
      {missing.length > 0 && <section class="card note bad"><strong>{missing.map((h) => h.account).join(', ')}:</strong> the sheet shows an error and there is no earlier figure, so the total is too low.</section>}
      {gap >= 1 && <section class="card note warn">The app’s total and the sheet’s own total differ by {money(gap, s.show)}. Check the Our Portfolio and Dashboard tabs.</section>}
      {editing && <section class="card row"><span class="mu">Drag widgets, or use their buttons. Hidden widgets:</span>
        {order.filter((id) => hidden.includes(id)).map((id) => <button onClick={() => save(order, hidden.filter((x) => x !== id))}>Add {widgets.find((w) => w.id === id)!.title}</button>)}
        {!hidden.length && <span>None</span>}</section>}
      <div class="grid">
        {shown.map((id, i) => {
          const w = widgets.find((x) => x.id === id)!
          return (
            <section key={id} class={`card stack ${w.size} ${editing ? 'moving' : ''}`} style={{ viewTransitionName: `w-${id}` }} draggable={editing}
              onDragStart={() => setHeld(id)} onDragOver={(e) => { if (editing) e.preventDefault() }} onDrop={(e) => { e.preventDefault(); place(held, id); setHeld('') }}>
              <div class="head"><h2>{w.title}</h2>
                {editing && <div class="row"><button aria-label={`Move ${w.title} earlier`} disabled={!i} onClick={() => place(id, shown[i - 1])}>←</button>
                  <button aria-label={`Move ${w.title} later`} disabled={i === shown.length - 1} onClick={() => place(id, shown[i + 1])}>→</button>
                  <button aria-label={`Hide ${w.title}`} onClick={() => save(order, [...hidden, id])}>Hide</button></div>}</div>
              {w.body({ items, sheet, day, show: s.show, owner })}
            </section>
          )
        })}
      </div>
    </>
  )
}
