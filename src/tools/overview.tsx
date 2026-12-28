import { useEffect, useState } from 'preact/hooks'
import { inForce, startLearning, suggestions } from '../core/learn'
import { money, showDay, showTime, today } from '../core/format'
import { startingPlans } from '../core/plan'
import { startingChoices } from '../core/risk'
import { actions, choicesOf, device, isViewer, useStore } from '../core/store'
import { arrange, holders, totalOf, valueHoldings } from '../core/wealth'
import { Suggest } from './learning'
import { Owners, Pills } from './parts'
import { GROUPS, widgets, type Data } from './widgets'

/** Slides widgets to their new places where the browser supports it. */
function smoothly(change: () => void) {
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(() => { change(); return new Promise<void>((done) => setTimeout(done, 50)) })
  else change()
}

/** Every widget, with a small picture of it made from today's figures. */
function Library({ shown, data, add, remove }: { shown: string[]; data: Data; add: (id: string) => void; remove: (id: string) => void }) {
  const [group, setGroup] = useState<string>('new')
  const [said, setSaid] = useState('')
  const list = widgets.filter((w) => (group === 'new' ? !shown.includes(w.id) : !group || w.group === group)), spare = widgets.length - shown.length
  return (
    <section class="card stack"><div class="head"><h2>Widget library</h2><span class="mu sm">{shown.length} on your Overview, {spare} more to add</span></div>
      <Pills label="Kind of widget" value={group} pick={setGroup} options={[['new', 'Not added yet'], ...GROUPS.map((g) => [g, g] as const), ['', 'All']]} />
      <div class="library">{list.map((w) => { const on = shown.includes(w.id); return (
        <article key={w.id} class={on ? 'has' : ''}>
          <div class="peek" inert aria-hidden="true"><div>{w.body(data)}</div></div>
          <h3>{on && '✓ '}{w.title}</h3><p class="mu sm">{w.about}</p>
          <button class={on ? '' : 'main'} aria-label={`${on ? 'Remove' : 'Add'} ${w.title}`} onClick={() => { if (on) remove(w.id); else add(w.id); setSaid(on ? `${w.title} removed.` : `${w.title} added at the end of your Overview.`) }}>{on ? 'Remove' : 'Add'}</button></article>) })}</div>
      {!list.length && <p>Every widget is on your Overview.</p>}
      <p class="mu sm" role="status">{said || 'This arrangement is for this kind of device only. Phones and computers each keep their own.'}</p></section>
  )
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

  // Making a window narrow or wide changes which layout is in use, so it is drawn again before anything can be saved.
  const [, redraw] = useState('')
  useEffect(() => { const m = matchMedia('(max-width: 760px)'), f = () => redraw(device()); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [])
  const saved = s.vault.app.layouts[device()]
  const known = widgets.map((w) => w.id)
  const { order, hidden: away } = arrange(widgets, saved)
  const learn = s.vault.app.learn ?? startLearning()
  // Widgets moved up by a suggestion come first without changing the saved layout, so switching that off puts them back.
  const first = inForce(learn, 'first', day).filter((id) => known.includes(id))
  order.sort((a, b) => Number(first.includes(b)) - Number(first.includes(a)))
  const hidden = away.filter((id) => !first.includes(id))
  const save = (o: string[], h: string[]) => smoothly(() => {
    actions.setLayout({ order: o, hidden: h })
    // Moving widgets by hand takes over from what was learned.
    if (first.length) actions.setLearning({ rules: learn.rules.map((r) => (r.on && r.id.startsWith('first:') ? { ...r, on: false, at: Date.now() } : r)) })
  })
  const app = choicesOf(s), own = isViewer(s) ? undefined : s.vault.app // only the owner is asked to review plans
  const risk = app.risk ?? startingChoices()
  const idea = suggestions(learn, { sheet, items: everyone, day, now: Date.now(), plans: own?.plans, risk: own?.risk, order, hidden, titles: Object.fromEntries(widgets.map((w) => [w.id, w.title])) })[0]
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

  const data: Data = { items, sheet, day, show: s.show, owner, own: app.dates?.items ?? [], all: everyone, plans: app.plans ?? startingPlans(), monthly: inForce(learn, 'remind', day).map(Number), risk, taxed: app.tax }

  return (
    <>
      <div class="head">
        <Owners names={names} value={owner} pick={setOwner} />
        <div class="row">
          <span class="mu sm">Sheet read {showTime(s.vault.readAt!)}</span>
          <button disabled={!!s.busy || s.demo} onClick={() => actions.refresh()}>Refresh</button>
          <button class={editing ? 'on' : ''} onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit widgets'}</button>
        </div>
      </div>
      {standIns.length > 0 && <section class="card note warn"><strong>{standIns.map((h) => h.account).join(', ')}:</strong> the sheet shows an error for this value, so the app uses the last good figure, from {showDay(standIns[0].standInFrom!)}.</section>}
      {missing.length > 0 && <section class="card note bad"><strong>{missing.map((h) => h.account).join(', ')}:</strong> the sheet shows an error and there is no earlier figure, so the total is too low.</section>}
      {gap >= 1 && <section class="card note warn">The app’s total and the sheet’s own total differ by {money(gap, s.show)}. Check the Our Portfolio and Dashboard tabs.</section>}
      {idea && !editing && <Suggest key={idea.id} s={idea} />}
      {editing && <Library shown={shown} data={data} add={(id) => save([...order.filter((x) => x !== id), id], hidden.filter((x) => x !== id))} remove={(id) => save(order, [...hidden, id])} />}
      {editing && <p class="mu">Your Overview. Drag widgets into order, or use their buttons.</p>}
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
              {w.body(data)}
            </section>
          )
        })}
      </div>
    </>
  )
}
