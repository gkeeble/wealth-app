import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { inForce, startLearning, suggestions } from '../core/learn'
import { money, showDay, showTime, today } from '../core/format'
import { startingPlans } from '../core/plan'
import { startingChoices } from '../core/risk'
import { heightNow, nearestWidth, nextWidth, seen, STEP, type Reach, type Size } from '../core/size'
import { actions, choicesOf, device, isViewer, useStore } from '../core/store'
import { arrange, joined, holders, totalOf, valueHoldings } from '../core/wealth'
import { Suggest } from './learning'
import { Fit, Owners, Pills } from './parts'
import { GROUPS, widgets, type Data, type Widget } from './widgets'
import { Title } from './help'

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
    <section class="card stack"><div class="head"><Title help="library">Widget library</Title><span class="mu sm">{shown.length} on your Overview, {spare} more to add</span></div>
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

const TABLET = '(min-width: 761px) and (max-width: 1100px)'
const same = (a: Reach | null, b: Reach) => !!a && a.by === b.by && a.min === b.min && a.max === b.max && a.start === b.start
interface Editing { first: boolean; last: boolean; earlier: () => void; later: () => void; hide: () => void; hold: () => void; drop: () => void; resize: (s: Size | undefined) => void }

/** One widget on the Overview. Its content decides how short and tall it can be, and its entry in the list how narrow and wide. */
function Card({ w, data, size, edit }: { w: Widget; data: Data; size: Size; edit?: Editing }) {
  const [reach, setReach] = useState<Reach | null>(null)
  const [pulled, setPulled] = useState<Size | null>(null)
  const from = useRef<{ x: number; y: number; w: number; h: number; column: number } | null>(null)
  const phone = device() === 'phone', tablet = matchMedia(TABLET).matches
  const at = pulled ?? size, width = Math.min(w.wide[1], Math.max(w.wide[0], at.w ?? w.size))
  const fit = useMemo(() => ({ h: at.h, tell: (r: Reach) => setReach((old) => (same(old, r) ? old : r)) }), [at.h])
  const height = reach && reach.max > reach.min ? heightNow(at.h, reach) : null
  const slimmer = phone ? null : nextWidth(width, -1, w.wide, tablet), wider = phone ? null : nextWidth(width, 1, w.wide, tablet)
  const canWide = slimmer != null || wider != null
  const pull = (e: PointerEvent) => {
    const f = from.current
    if (!f) return
    const next: Size = { ...size }
    if (canWide) { const n = nearestWidth(f.w, (e.clientX - f.x) / f.column, w.wide, tablet); if (n !== f.w) next.w = n }
    if (height != null) { const n = heightNow(f.h + Math.round((e.clientY - f.y) / (reach!.by === 'rows' ? 60 : STEP)), reach!); if (n !== f.h) next.h = n }
    if (next.w !== pulled?.w || next.h !== pulled?.h) setPulled(next)
  }
  const release = (keep: boolean) => {
    if (!from.current) return
    from.current = null
    if (keep && pulled && (pulled.w !== size.w || pulled.h !== size.h)) edit?.resize(pulled)
    setPulled(null)
  }
  return (
    <section class={`card stack w${width} ${edit ? 'moving' : ''} ${pulled ? 'sizing' : ''}`} style={{ viewTransitionName: `w-${w.id}` }} draggable={!!edit}
      onDragStart={(e) => { if (from.current) e.preventDefault(); else edit?.hold() }} onDragOver={(e) => { if (edit) e.preventDefault() }} onDrop={(e) => { e.preventDefault(); edit?.drop() }}>
      <div class="head">{edit ? <h2>{w.title}</h2> : <Title help={w.id}>{w.title}</Title>}
        {edit && <div class="row"><button aria-label={`Move ${w.title} earlier`} disabled={edit.first} onClick={edit.earlier}>←</button>
          <button aria-label={`Move ${w.title} later`} disabled={edit.last} onClick={edit.later}>→</button>
          <button aria-label={`Hide ${w.title}`} onClick={edit.hide}>Hide</button></div>}</div>
      {edit && (canWide || height != null) && <div class="row sizes">
        {canWide && <div class="row" role="group" aria-label={`Width of ${w.title}`}><span class="mu sm" aria-live="polite">Width {seen(width, tablet)}/6</span>
          <button aria-label={`Make ${w.title} narrower`} disabled={slimmer == null} onClick={() => edit.resize({ ...size, w: slimmer! })}>−</button>
          <button aria-label={`Make ${w.title} wider`} disabled={wider == null} onClick={() => edit.resize({ ...size, w: wider! })}>+</button></div>}
        {height != null && <div class="row" role="group" aria-label={`Height of ${w.title}`}><span class="mu sm" aria-live="polite">{reach!.by === 'rows' ? `Rows ${height}/${reach!.max}` : 'Height'}</span>
          <button aria-label={`Make ${w.title} shorter`} disabled={height <= reach!.min} onClick={() => edit.resize({ ...size, h: height - 1 })}>−</button>
          <button aria-label={`Make ${w.title} taller`} disabled={height >= reach!.max} onClick={() => edit.resize({ ...size, h: height + 1 })}>+</button></div>}
        {(size.w != null || size.h != null) && <button class="back" aria-label={`Put ${w.title} back to its usual size`} onClick={() => edit.resize(undefined)}>Usual size</button>}</div>}
      <Fit.Provider value={fit}>{w.body(data)}</Fit.Provider>
      {edit && (canWide || height != null) && <div class={`corner ${!canWide ? 'tallonly' : height == null ? 'wideonly' : ''}`} aria-hidden="true" onMouseDown={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (e.button) return
          e.currentTarget.setPointerCapture(e.pointerId)
          from.current = { x: e.clientX, y: e.clientY, w: width, h: height ?? 0, column: e.currentTarget.closest('.grid')!.clientWidth / 6 }
          setPulled(size)
        }} onPointerMove={pull} onPointerUp={() => release(true)} onPointerCancel={() => release(false)} />}
    </section>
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
  const [, redraw] = useState(0)
  useEffect(() => {
    const all = ['(max-width: 760px)', TABLET].map((q) => matchMedia(q)), f = () => redraw((n) => n + 1)
    for (const m of all) m.addEventListener('change', f)
    return () => { for (const m of all) m.removeEventListener('change', f) }
  }, [])
  const saved = joined(s.vault.app.layouts[device()])
  const known: string[] = widgets.map((w) => w.id)
  const { order, hidden: away } = arrange(widgets, saved)
  const learn = s.vault.app.learn ?? startLearning()
  // Widgets moved up by a suggestion come first without changing the saved layout, so switching that off puts them back.
  const first = inForce(learn, 'first', day).filter((id) => known.includes(id))
  order.sort((a, b) => Number(first.includes(b)) - Number(first.includes(a)))
  const hidden = away.filter((id) => !first.includes(id))
  const save = (o: string[], h: string[]) => smoothly(() => {
    actions.setLayout({ order: o, hidden: h, ...(saved?.sizes && { sizes: saved.sizes }) })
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

  const data: Data = { items, sheet, day, show: s.show, owner, own: app.dates?.items ?? [], all: everyone, plans: app.plans ?? startingPlans(), monthly: inForce(learn, 'remind', day).map(Number), risk, taxed: app.tax, done: s.vault.app.done }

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
      {editing && <p class="mu">Your Overview. Drag a widget to move it, or its bottom right corner to resize it. The buttons do the same. Each widget stops where its content would no longer fit or fill it.</p>}
      <div class="grid">
        {shown.map((id, i) => {
          const w = widgets.find((x) => x.id === id)!
          return <Card key={id} w={w} data={data} size={saved?.sizes?.[id] ?? {}} edit={editing ? {
            first: !i, last: i === shown.length - 1, earlier: () => place(id, shown[i - 1]), later: () => place(id, shown[i + 1]), hide: () => save(order, [...hidden, id]),
            hold: () => setHeld(id), drop: () => { place(held, id); setHeld('') }, resize: (size) => actions.setSize(id, size),
          } : undefined} />
        })}
      </div>
    </>
  )
}
