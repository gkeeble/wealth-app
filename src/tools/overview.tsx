import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import type { OwnDate, RiskChoices, TaxChoices } from '../core/appdata'
import { entries } from '../core/calendar'
import { daysAway, money, moneyChange, pct, showDay, showTime, today, type Day } from '../core/format'
import type { Sheet } from '../core/sheet'
import { actions, choicesOf, device, isViewer, useStore } from '../core/store'
import { groupBy, holders, maturing, outOfDate, totalOf, trend, valueHoldings, withCost, type Valued } from '../core/wealth'
import { inForce, startLearning, suggestions } from '../core/learn'
import { RULES } from '../core/tax'
import { measures, startingChoices } from '../core/risk'
import { runPlan, startingPlans, type Plans } from '../core/plan'
import { passiveIncome, yearlyTotal } from '../core/income'
import { currentReturn, deadline, yearEnd } from '../core/taxreturn'
import { Meter } from './charts'
import { Suggest } from './learning'
import { Bars, Few, Name, Owners } from './parts'
import { Trend } from './trend'

interface Data { items: Valued[]; sheet: Sheet; day: Day; show: boolean; owner: string; own: OwnDate[]; all: Valued[]; plans: Plans; monthly: number[]; risk: Omit<RiskChoices, 'at'>; taxed?: TaxChoices }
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
          {last && <p class="mu">{moneyChange(total - last.value, show)} since {showDay(last.day)}, including any money paid in or taken out</p>}
          <p><button class="link" onClick={() => actions.open('portfolio', 'income')}>{money(yearlyTotal(passiveIncome(sheet, items, day, owner)), show)} a year in passive income</button></p></div>
        <div class="row">{RANGES.map((r) => <button class={r === range ? 'on' : ''} aria-pressed={r === range} onClick={() => setRange(r)}>{r.label}</button>)}</div>
      </div>
      <Trend key={range.label + owner} points={all.filter((p) => day - p.day <= range.days)} show={show} />
      <p class="mu sm">Home, other property and debts are not included.</p>
    </>
  )
}

const widgets: Widget[] = [
  { id: 'total', title: 'Total wealth', size: 'w4', body: (d) => <Total {...d} /> },
  { id: 'assets', title: 'Where it is', size: 'w2', body: ({ items, show }) => <Bars rows={groupBy(items, (h) => h.assetClass)} show={show} /> },
  { id: 'maturing', title: 'Savings maturing', size: 'w3', body: ({ items, sheet, day, show }) => (
    <Few rows={maturing(items)} empty="No fixed savings with a maturity date." draw={(h) => (
      <><Name title={h.account} sub={`${h.holder}, ${money(h.value, show)}, ${showDay(h.matures!)}`} />
        <span class={h.matures! - day <= sheet.maturingWithinDays ? 'tag' : 'mu sm'}>{daysAway(h.matures!, day)}</span></>)} />) },
  { id: 'dates', title: 'Coming up', size: 'w3', body: ({ sheet, items, day, own, monthly }) => (
    <><Few rows={entries(sheet, items, own, day, day + 730, monthly).filter((e) => e.kind !== 'Savings')} empty="Nothing due in the next two years." draw={(e) => (
      <><Name title={e.title} sub={showDay(e.day)} /><span class="mu sm" style={{ whiteSpace: 'nowrap' }}>{daysAway(e.day, day)}</span></>)} />
      <div><button onClick={() => actions.open('calendar')}>Open calendar</button></div></>) },
  { id: 'owners', title: 'By owner', size: 'w2', body: ({ items, show }) => <Bars rows={groupBy(items, (h) => h.holder)} show={show} /> },
  { id: 'types', title: 'By account type', size: 'w2', body: ({ items, show }) => <Bars rows={groupBy(items, (h) => h.type)} show={show} /> },
  { id: 'interest', title: 'Passive income', size: 'w2', body: ({ items, sheet, day, show, owner }) => {
    const streams = passiveIncome(sheet, items, day, owner)
    const kinds = new Map<string, number>()
    for (const x of streams) kinds.set(x.kind, (kinds.get(x.kind) ?? 0) + x.yearly)
    return (<><div><p class="mid">{money(yearlyTotal(streams), show)}</p><p class="mu">a year before tax, from interest and dividends</p></div>
      {streams.length > 0 && <Bars rows={[...kinds].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)} show={show} />}
      <div><button onClick={() => actions.open('portfolio', 'income')}>See where it comes from</button></div></>)
  } },
  { id: 'gain', title: 'Growth on what you paid in', size: 'w3', body: ({ items, show }) => (
    <><Few rows={withCost(items)} empty="No holdings have a “Paid in” figure on the sheet." draw={(h) => (
      <><Name title={h.account} sub={`${money(h.paidIn!, show)} paid in`} /><span style={{ textAlign: 'right' }}><strong>{moneyChange(h.gain, show)}</strong><br /><span class="mu sm">{pct(h.gainShare)}</span></span></>)} />
      <p class="mu sm">Only holdings with a “Paid in” figure. Dividends paid out are not counted.</p></>) },
  { id: 'stale', title: 'Values to update', size: 'w3', body: ({ items, sheet, day, show }) => (
    <Few rows={outOfDate(items, day, sheet.staleAfterDays)} empty="Every value is recent." draw={(h) => (
      <><Name title={h.account} sub={`${h.holder}, ${money(h.value, show)}`} /><span class="tag">{h.updated == null ? 'No date' : showDay(h.updated)}</span></>)} />) },
  { id: 'plan', title: 'Retirement plan', size: 'w3', body: ({ sheet, all, day, show, plans }) => {
    const p = plans.list[plans.pick] ?? plans.list[0]
    const r = runPlan(all, sheet, plans.facts, p, day)
    return (<>{r ? <><div><p class="mid">{r.shortAt == null ? 'Money lasts' : `Runs short at ${r.shortAt}`}</p><p class="mu">{p.name}. An estimate from the growth and spending you chose.</p></div>
      <p class="split"><span>Inheritance Tax at the end</span><strong>{money(r.end.estate.tax + r.end.estate.giftTax, show)}</strong></p></> : <p class="mu">Add the month each of you was born to see how long the money lasts.</p>}
      <div><button onClick={() => actions.open('planning')}>{r ? 'Open planning' : 'Set up planning'}</button></div></>)
  } },
  { id: 'tax', title: 'Tax return', size: 'w3', body: ({ sheet, day, owner }) => {
    const t = sheet.taxReturns
    if (!t) return <p class="mu">The sheet has no Tax Return tab.</p>
    const year = currentReturn(t.people[0].years, day)
    const papers = t.papers.year === year ? t.papers.list.filter((p) => !owner || p.who === owner || p.who === 'Both') : []
    return (<><div><p class="mid">{daysAway(deadline(year), day)}</p><p class="mu">to send the {year} return and pay, by {showDay(deadline(year))}</p></div>
      {papers.length > 0 && <p>{papers.filter((p) => p.have).length} of {papers.length} papers collected</p>}
      <div><button onClick={() => actions.open('tax')}>Open tax return</button></div></>)
  } },
  { id: 'limits', title: 'Risk against your limits', size: 'w3', body: ({ items, sheet, day, risk }) => {
    const m = measures(items, risk, sheet, day), top = m.banks[0]
    const rows = [
      ...(m.company.share > 0 ? [['One company', m.company.share, 0, risk.limits.company] as const] : []),
      ['US dollars', m.dollars.share, m.dollars.unknown, risk.limits.dollars] as const, ['Locked for over a year', m.locked.share, m.locked.unknown, risk.limits.locked] as const,
      ...(top ? [['Largest total with one bank', top.value / risk.limits.bank, 0, 1] as const] : []),
    ]
    return (<>{rows.map(([name, now, unknown, limit]) => <div><div class="split"><span>{name}</span><span class={now > limit ? 'tag' : 'mu sm'}>{unknown > 0 ? 'At least ' : ''}{pct(now)}{now > limit ? ', over' : ''} {name.startsWith('Largest') ? 'of the limit' : `against ${pct(limit)}`}</span></div><Meter now={now} limit={limit} over={now > limit} /></div>)}
      <div><button onClick={() => actions.open('portfolio', 'risk')}>Open risk</button></div></>)
  } },
  { id: 'isa', title: 'ISA allowance', size: 'w3', body: ({ all, day, show, owner, taxed }) => {
    const d = new Date(day * 86_400_000), start = d.getUTCFullYear() - (day < Date.UTC(d.getUTCFullYear(), 3, 6) / 86_400_000 ? 1 : 0)
    const year = `${start}/${String((start + 1) % 100).padStart(2, '0')}`, paid = taxed?.isa.year === year ? taxed.isa.paid : {}
    return (<><div><p class="mid">{daysAway(yearEnd(year), day)}</p><p class="mu">to use the {year} allowance of {money(RULES.isaYearly, true)} each</p></div>
      {holders(all).filter((p) => !owner || p === owner).map((p) => <div class="stack tight"><div class="split"><span>{p}</span><span class="mu sm">{paid[p] == null ? 'Not entered' : `${money(Math.max(0, RULES.isaYearly - paid[p]), show)} still to use`}</span></div>
        {paid[p] != null && <div class="span" role="img" aria-label={`${pct(Math.min(1, paid[p] / RULES.isaYearly))} used`}><i style={{ width: `${Math.min(1, paid[p] / RULES.isaYearly) * 100}%` }} /></div>}</div>)}
      <div><button onClick={() => actions.open('tax', 'save')}>Open Save tax</button></div></>)
  } },
]

/** Slides widgets to their new places where the browser supports it. */
function smoothly(change: () => void) {
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(() => { change(); return new Promise<void>((done) => setTimeout(done, 50)) })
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
  const learn = s.vault.app.learn ?? startLearning()
  // Widgets moved up by a suggestion come first without changing the saved layout, so switching that off puts them back.
  const first = inForce(learn, 'first', day).filter((id) => known.includes(id))
  order.sort((a, b) => Number(first.includes(b)) - Number(first.includes(a)))
  const hidden = (saved?.hidden ?? []).filter((id) => !first.includes(id))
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
              {w.body({ items, sheet, day, show: s.show, owner, own: app.dates?.items ?? [], all: everyone, plans: app.plans ?? startingPlans(), monthly: inForce(learn, 'remind', day).map(Number), risk, taxed: app.tax })}
            </section>
          )
        })}
      </div>
    </>
  )
}
