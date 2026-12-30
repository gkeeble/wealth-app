import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import type { OwnDate, RiskChoices, TaxChoices } from '../core/appdata'
import { doneKey, entries, isTicked, sentKey, type Done } from '../core/calendar'
import { daysAway, money, moneyChange, moneyShort, pct, quiet, showDay, today, type Day } from '../core/format'
import { dividendsByMonth, ifNotRenewed, maturingByMonth, passiveIncome, yearlyTotal, type MonthOf } from '../core/income'
import { allowanceYear, basisOf, nextYear } from '../core/pay'
import { incomesOf, peopleIn, runPlan, type Plans } from '../core/plan'
import { byBank, measures } from '../core/risk'
import type { Sheet } from '../core/sheet'
import { actions } from '../core/store'
import { RULES, sevenOn } from '../core/tax'
import type { HELP, HelpId } from '../core/help'
import { currentReturn, deadline, papersOf, yearEnd } from '../core/taxreturn'
import { earnings, waysToSave } from '../core/ways'
import { chartGroups, groupBy, holders, kindOf, maturing, outOfDate, sum, totalOf, trend, withCost, type Valued } from '../core/wealth'
import { Columns, Donut, Meter } from './charts'
import { Bars, Few, Name, Pills } from './parts'
import { Trend } from './trend'

export interface Data { items: Valued[]; sheet: Sheet; day: Day; show: boolean; owner: string; own: OwnDate[]; all: Valued[]; plans: Plans; monthly: number[]; risk: Omit<RiskChoices, 'at'>; taxed?: TaxChoices; done?: Done }
/** An extra stays in the library until it is added. `size` is the usual width in columns out of six, and `wide` the narrowest and widest its content suits. */
export interface Widget { id: WidgetId; title: string; group: Group; about: string; extra?: true; size: number; wide: readonly [number, number]; body: (d: Data) => ComponentChildren }

/** Every widget needs help under the same name in help.ts. */
type WidgetId = { [K in HelpId]: (typeof HELP)[K]['at'] extends readonly ['overview'] ? K : never }[HelpId]

export const GROUPS = ['Wealth', 'Savings and income', 'Looking ahead', 'Tax and risk'] as const
export type Group = (typeof GROUPS)[number]

const rate = (v: number) => `${(v * 100).toFixed(2)}%`
const month = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }), longMonth = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const taxYear = (day: Day) => { const d = new Date(day * 86_400_000), y = d.getUTCFullYear() - (day < Date.UTC(d.getUTCFullYear(), 3, 6) / 86_400_000 ? 1 : 0); return `${y}/${String((y + 1) % 100).padStart(2, '0')}` }

/** One column a month. Tap one to see what makes it up. */
function Months({ months, show, first, line, none, part, minus }: { months: MonthOf[]; show: boolean; first?: Day; line: string; none: string; part: (p: MonthOf['parts'][number]) => string; minus?: boolean }) {
  const [picked, setPicked] = useState('')
  const here = months.find((m) => String(m.month) === picked) ?? months.find((m) => m.month === first) ?? months[0]
  return (<><Columns items={months.map((m) => ({ id: String(m.month), name: month.format(m.month * 86_400_000), value: m.value, label: m.value && show ? moneyShort(m.value, true) : '', say: money(m.value, show) }))} picked={String(here.month)} pick={setPicked} />
    <div aria-live="polite"><p><strong>{longMonth.format(here.month * 86_400_000)}: {money(here.value, show)}</strong> {line}</p>
      {here.parts.map((p) => <p class="split sm">{p.account ? <button class="link" onClick={() => actions.openAccount(p.account!)}>{part(p)}</button> : <span>{part(p)}</span>}<strong>{minus ? '-' : ''}{money(p.value, show)}</strong></p>)}{!here.parts.length && <p class="mu sm">{none}</p>}</div></>)
}

function Spread({ items, all, show, owner }: Data) {
  const [by, setBy] = useState<'kind' | 'institute'>('kind')
  const [picked, setPicked] = useState('')
  const name = (h: Valued) => (by === 'kind' ? kindOf(h) : h.institute) || 'Not set'
  const total = totalOf(items) || 1
  // Colours come from everyone's holdings, so a group keeps its colour when one person is shown.
  const slices = chartGroups(all, name).map((g, i) => { const value = totalOf(items.filter((h) => g.names.includes(name(h)))); return { name: g.name, value, share: value / total, color: `var(--s${i + 1})` } }).filter((g) => g.value > 0)
  return (<><Pills label="Group by" value={by} pick={(b) => { setBy(b); setPicked('') }} options={[['kind', 'Type'], ['institute', 'Provider']]} />
    <Donut slices={slices} total={totalOf(items)} show={show} picked={picked} pick={setPicked} whole={owner || 'Everything'} /></>)
}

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

export const widgets: Widget[] = [
  { id: 'total', title: 'Total wealth', group: 'Wealth', about: 'Your total, how it has changed, and a line over time.', size: 4, wide: [3, 6], body: (d) => <Total {...d} /> },
  { id: 'assets', title: 'Where it is', group: 'Wealth', about: 'Totals for savings, ISAs, funds, pensions, shares and VCTs.', size: 2, wide: [2, 4], body: ({ items, show, owner }) => <Bars rows={groupBy(items, kindOf)} show={show} open={(group) => actions.openAt('portfolio', '', { group, owner })} /> },
  { id: 'maturing', title: 'Savings maturing', group: 'Savings and income', about: 'Fixed accounts in the order they end.', size: 3, wide: [2, 4], body: ({ items, sheet, day, show }) => (
    <Few rows={maturing(items)} empty="No fixed savings with a maturity date." open={(h) => actions.openAccount(h.key)} draw={(h) => (
      <><Name title={h.account} sub={`${h.holder}, ${money(h.value, show)}, ${showDay(h.matures!)}`} />
        <span class={h.matures! - day <= sheet.maturingWithinDays ? 'tag' : 'mu sm'}>{daysAway(h.matures!, day)}</span></>)} />) },
  { id: 'dates', title: 'Coming up', group: 'Looking ahead', about: 'Tax deadlines, your own dates and other key dates.', size: 3, wide: [2, 4], body: ({ sheet, items, day, own, monthly, done }) => (
    <><Few rows={entries(sheet, items, own, day, day + 730, monthly, done, 31).filter((e) => e.kind !== 'Savings' && !isTicked(done, doneKey(e)))} empty="Nothing due in the next two years." open={(e) => actions.openAt('calendar', '', { day: e.day })} draw={(e) => (
      <><Name title={e.title} sub={e.holder ? `${e.holder}, ${showDay(e.day)}` : showDay(e.day)} /><span class="mu sm" style={{ whiteSpace: 'nowrap' }}>{daysAway(e.day, day)}</span></>)} />
      <div><button onClick={() => actions.open('calendar')}>Open calendar</button></div></>) },
  { id: 'owners', title: 'By owner', group: 'Wealth', about: 'How the total is split between you.', size: 2, wide: [2, 4], body: ({ items, show }) => <Bars rows={groupBy(items, (h) => h.holder)} show={show} open={(owner) => actions.openAt('portfolio', '', { owner })} /> },
  { id: 'interest', title: 'Passive income', group: 'Savings and income', about: 'Interest and dividends for a year, by kind.', size: 2, wide: [2, 3], body: ({ items, sheet, day, show, owner }) => {
    const streams = passiveIncome(sheet, items, day, owner)
    const kinds = new Map<string, number>()
    for (const x of streams) kinds.set(x.kind, (kinds.get(x.kind) ?? 0) + x.yearly)
    return (<><div><p class="mid">{money(yearlyTotal(streams), show)}</p><p class="mu">a year before tax, from interest and dividends</p></div>
      {streams.length > 0 && <Bars rows={[...kinds].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)} show={show} open={(source) => actions.openAt('portfolio', 'income', { source, owner })} />}
      <div><button onClick={() => actions.open('portfolio', 'income')}>See where it comes from</button></div></>)
  } },
  { id: 'gain', title: 'Growth on what you paid in', group: 'Wealth', about: 'What investments have made or lost.', size: 3, wide: [2, 4], body: ({ items, show }) => (
    <><Few rows={withCost(items)} empty="No holdings have a “Paid in” figure on the sheet." open={(h) => actions.openAccount(h.key)} draw={(h) => (
      <><Name title={h.account} sub={`${money(h.paidIn!, show)} paid in`} /><span style={{ textAlign: 'right' }}><strong>{moneyChange(h.gain, show)}</strong><br /><span class="mu sm">{pct(h.gainShare)}</span></span></>)} />
      <p class="mu sm">Only holdings with a “Paid in” figure. Dividends paid out are not counted.</p></>) },
  { id: 'stale', title: 'Values to update', group: 'Wealth', about: 'Accounts whose value has not been checked lately.', size: 3, wide: [2, 4], body: ({ items, sheet, day, show }) => (
    <Few rows={outOfDate(items, day, sheet.staleAfterDays)} empty="Every value is recent." open={(h) => actions.openAccount(h.key)} draw={(h) => (
      <><Name title={h.account} sub={`${h.holder}, ${money(h.value, show)}`} /><span class="tag">{h.updated == null ? 'No date' : showDay(h.updated)}</span></>)} />) },
  { id: 'plan', title: 'Retirement plan', group: 'Looking ahead', about: 'Whether the money lasts on your chosen plan.', size: 3, wide: [2, 4], body: ({ sheet, all, day, show, plans }) => {
    const p = plans.list[plans.pick] ?? plans.list[0]
    const r = runPlan(all, sheet, plans.facts, p, day)
    return (<>{r ? <><div><p class="mid">{r.shortAt == null ? 'Money lasts' : `Runs short at ${r.shortAt}`}</p><p class="mu">{p.name}. An estimate from the growth and spending you chose.</p></div>
      <p class="split"><span>Inheritance Tax at the end</span><strong>{money(r.end.estate.tax + r.end.estate.giftTax, show)}</strong></p></> : <p class="mu">Add the month each of you was born to see how long the money lasts.</p>}
      <div><button onClick={() => actions.open('planning')}>{r ? 'Open planning' : 'Set up planning'}</button></div></>)
  } },
  { id: 'tax', title: 'Tax return', group: 'Tax and risk', about: 'Days left for the return, and papers collected.', size: 3, wide: [2, 4], body: ({ sheet, day, owner, done }) => {
    const t = sheet.taxReturns
    if (!t) return <p class="mu">The sheet has no Tax Return tab.</p>
    const year = currentReturn(t.people[0].years, day)
    const people = t.people.filter((p) => !owner || p.name === owner), sent = people.filter((p) => isTicked(done, sentKey(year, p.name)))
    const papers = people.filter((p) => !sent.includes(p)).map((p) => ({ name: p.name, ...papersOf(t, p.name, year) })).filter((p) => p.needed.length > 0)
    return (<><div><p class="mid">{daysAway(deadline(year), day)}</p><p class="mu">{people.length > sent.length ? `to send the ${year} return and pay` : `to pay the tax for ${year}`}, by {showDay(deadline(year))}</p></div>
      {sent.map((p) => <p key={p.name}><button class="link" onClick={() => actions.openAt('tax', '', { owner: p.name })}>{p.name}: return sent {showDay(today(new Date(done![sentKey(year, p.name)].at)))}</button></p>)}
      {papers.map((p) => <p key={p.name}><button class="link" onClick={() => actions.openAt('tax', '', { owner: p.name })}>{p.name}: {p.have} of {p.needed.length} papers collected</button></p>)}
      <div><button onClick={() => actions.open('tax')}>Open tax return</button></div></>)
  } },
  { id: 'limits', title: 'Risk against your limits', group: 'Tax and risk', about: 'How close you are to the limits you set.', size: 3, wide: [2, 4], body: ({ items, sheet, day, risk }) => {
    const m = measures(items, risk, sheet, day), top = m.banks[0]
    const rows = [
      ...(m.company.share > 0 ? [['One company', m.company.share, 0, risk.limits.company] as const] : []),
      ['US dollars', m.dollars.share, m.dollars.unknown, risk.limits.dollars] as const, ['Locked for over a year', m.locked.share, m.locked.unknown, risk.limits.locked] as const,
      ...(top ? [['Largest total with one bank', top.value / risk.limits.bank, 0, 1] as const] : []),
    ]
    return (<>{rows.map(([name, now, unknown, limit]) => <div><div class="split"><span>{name}</span><span class={now > limit ? 'tag' : 'mu sm'}>{unknown > 0 ? 'At least ' : ''}{pct(now)}{now > limit ? ', over' : ''} {name.startsWith('Largest') ? 'of the limit' : `against ${pct(limit)}`}</span></div><Meter now={now} limit={limit} over={now > limit} /></div>)}
      <div><button onClick={() => actions.open('portfolio', 'risk')}>Open risk</button></div></>)
  } },
  { id: 'isa', title: 'ISA allowance', group: 'Tax and risk', about: 'What each of you can still pay in this tax year.', size: 3, wide: [2, 4], body: ({ all, day, show, owner, taxed }) => {
    const d = new Date(day * 86_400_000), start = d.getUTCFullYear() - (day < Date.UTC(d.getUTCFullYear(), 3, 6) / 86_400_000 ? 1 : 0)
    const year = `${start}/${String((start + 1) % 100).padStart(2, '0')}`, paid = taxed?.isa.year === year ? taxed.isa.paid : {}
    return (<><div><p class="mid">{daysAway(yearEnd(year), day)}</p><p class="mu">to use the {year} allowance of {money(RULES.isaYearly, true)} each</p></div>
      {holders(all).filter((p) => !owner || p === owner).map((p) => <div class="stack tight"><div class="split"><span>{p}</span><span class="mu sm">{paid[p] == null ? 'Not entered' : `${money(Math.max(0, RULES.isaYearly - paid[p]), show)} still to use`}</span></div>
        {paid[p] != null && <div class="span" role="img" aria-label={`${pct(Math.min(1, paid[p] / RULES.isaYearly))} used`}><i style={{ width: `${Math.min(1, paid[p] / RULES.isaYearly) * 100}%` }} /></div>}</div>)}
      <div><button onClick={() => actions.open('tax', 'save')}>Open Ways to save</button></div></>)
  } },
  { id: 'spread', title: 'Spread chart', group: 'Wealth', about: 'A ring chart to tap, by type or provider.', extra: true, size: 3, wide: [3, 6], body: (d) => <Spread {...d} /> },
  { id: 'largest', title: 'Largest holdings', group: 'Wealth', about: 'Your biggest accounts and their share of the total.', extra: true, size: 3, wide: [2, 4], body: ({ items, show }) => {
    const total = totalOf(items) || 1
    return <Few rows={items.filter((h) => h.value > 0).sort((a, b) => b.value - a.value)} empty="No holdings with a value." open={(h) => actions.openAccount(h.key)} draw={(h) => (
      <><Name title={h.account} sub={`${h.institute}, ${h.holder}`} /><span style={{ textAlign: 'right' }}><strong>{money(h.value, show)}</strong><br /><span class="mu sm">{pct(h.value / total)}</span></span></>)} />
  } },
  { id: 'changes', title: 'Latest changes to the sheet', group: 'Wealth', about: 'The newest entries in the Change Log.', extra: true, size: 3, wide: [2, 6], body: ({ sheet, show }) => (
    <Few rows={sheet.log} empty="The Change Log has no entries." draw={(x) => <><Name title={quiet(x.item, show) || x.cell} sub={`${x.tab}, by ${x.by || 'someone'}`} /><span class="mu sm" style={{ whiteSpace: 'nowrap' }}>{showDay(x.day)}</span></>} />) },
  { id: 'ladder', title: 'Money coming free', group: 'Savings and income', about: 'How much matures in each of the next 12 months.', extra: true, size: 3, wide: [3, 6], body: ({ items, day, show }) => {
    const months = maturingByMonth(items, day)
    return <Months months={months} show={show} first={months.find((m) => m.value > 0)?.month} line="maturing" none="Nothing matures this month." part={(p) => `${p.name}, ${showDay(p.day)}`} />
  } },
  { id: 'rates', title: 'Savings rates', group: 'Savings and income', about: 'Your average rate, and the accounts that pay least.', extra: true, size: 3, wide: [2, 4], body: ({ items, show }) => {
    const cash = items.filter((h) => h.assetClass === 'Cash savings' && h.value > 0 && h.rate).sort((a, b) => a.rate! - b.rate!), total = totalOf(cash)
    if (!total) return <p class="mu">No savings have an interest rate on the sheet.</p>
    const best = cash[cash.length - 1].rate!
    return (<><div><p class="mid">{rate(sum(cash, (h) => h.value * h.rate!) / total)}</p><p class="mu">average on {money(total, show)}, lowest rates first</p></div>
      <Few rows={cash} empty="" open={(h) => actions.openAccount(h.key)} draw={(h) => <div class="full"><div class="split"><Name title={h.account} sub={`${h.holder}, ${money(h.value, show)}`} /><strong>{rate(h.rate!)}</strong></div><i class="mini" style={{ width: `${(h.rate! / best) * 100}%`, background: 'var(--s1)' }} /></div>} /></>)
  } },
  { id: 'ahead', title: 'Income if nothing is renewed', group: 'Savings and income', about: 'How yearly income falls as fixed accounts end.', extra: true, size: 3, wide: [3, 6], body: ({ items, sheet, day, show, owner }) => (
    <Months months={ifNotRenewed(passiveIncome(sheet, items, day, owner), day)} show={show} line="a year still coming in" none="No fixed account ends this month." part={(p) => `${p.name} ends ${showDay(p.day)}`} minus />) },
  { id: 'dividends', title: 'Dividends by month', group: 'Savings and income', about: 'What arrived in each of the last 12 months.', extra: true, size: 3, wide: [3, 6], body: ({ items, sheet, day, show, owner }) => {
    const months = dividendsByMonth(sheet, passiveIncome(sheet, items, day, owner), day)
    return <Months months={months} show={show} first={[...months].reverse().find((m) => m.value > 0)?.month} line="received" none="No dividends this month." part={(p) => `${p.name}, ${showDay(p.day)}`} />
  } },
  { id: 'vct', title: 'VCT', group: 'Savings and income', about: 'Value, dividends and days left to hold it.', extra: true, size: 3, wide: [2, 4], body: ({ sheet, items, day, show }) => {
    const v = sheet.vct, held = items.find((h) => h.type === 'VCT' && h.value > 0)
    if (!v) return <p class="mu">The sheet has no VCT tab.</p>
    const gone = v.holdUntil == null ? 1 : Math.min(1, Math.max(0, 1 - (v.holdUntil - day) / 1826))
    return (<>{v.holdUntil != null && <div class="stack tight"><div><p class="mid">{v.holdUntil > day ? daysAway(v.holdUntil, day) : 'Free to sell'}</p><p class="mu">{v.holdUntil > day ? `until the five-year holding period ends on ${showDay(v.holdUntil)}` : `The holding period ended ${showDay(v.holdUntil)}`}</p></div>
        <div class="span" role="img" aria-label={`${pct(gone)} of five years held`}><i style={{ width: `${gone * 100}%` }} /></div></div>}
      <div>{([['Value now', v.value], ['Dividends received', v.dividends]] as const).map(([k, n]) => <p class="line split"><span>{k}</span><strong>{n == null ? 'Error in sheet' : money(n, show)}</strong></p>)}
        <p class="line split"><span>Return including tax relief</span><strong>{v.returnAfter == null ? 'Error in sheet' : moneyChange(v.returnAfter, show)}</strong></p></div>
      {held && <div><button onClick={() => actions.openAccount(held.key)}>Open the VCT</button></div>}</>)
  } },
  { id: 'compare', title: 'Your plans side by side', group: 'Looking ahead', about: 'How long the money lasts and what your family gets, plan by plan.', extra: true, size: 3, wide: [2, 6], body: ({ sheet, all, day, show, plans }) => {
    const runs = plans.list.map((p) => ({ p, r: runPlan(all, sheet, plans.facts, p, day) })), most = Math.max(1, ...runs.map((x) => x.r?.end.family ?? 0))
    if (runs.some((x) => !x.r)) return <><p class="mu">Add the month each of you was born to compare plans.</p><div><button onClick={() => actions.open('planning')}>Set up planning</button></div></>
    return (<><div>{runs.map(({ p, r }, i) => <div class="line stack tight"><div class="split"><Name title={p.name} sub={r!.shortAt == null ? 'Money lasts' : `Runs short at ${r!.shortAt}`} /><span style={{ textAlign: 'right' }}><strong>{money(r!.end.family, show)}</strong><br /><span class="mu sm">reaches your family</span></span></div><i class="mini" style={{ width: `${Math.max(0, r!.end.family / most) * 100}%`, background: `var(--s${i + 1})` }} /></div>)}</div>
      <p class="mu sm">In today’s money, at steady growth.</p><div><button onClick={() => actions.open('planning', 'scenarios')}>Compare plans</button></div></>)
  } },
  { id: 'gifts', title: 'Gifts and the seven-year rule', group: 'Looking ahead', about: 'How long until each gift stops counting for Inheritance Tax.', extra: true, size: 3, wide: [2, 4], body: ({ sheet, day, show }) => {
    const live = sheet.gifts.map((g, at) => ({ ...g, at })).filter((g) => !g.exempt).map((g) => ({ ...g, end: sevenOn(g.day) })).filter((g) => g.end > day).sort((a, b) => a.end - b.end)
    return (<>{live.length > 0 && <div><p class="mid">{money(sum(live, (g) => g.amount), show)}</p><p class="mu">of gifts in the last seven years, soonest to drop out first</p></div>}
      <Few rows={live} empty="No gifts in the last seven years." open={(g) => actions.openAt('planning', 'inheritance', { gift: g.at })} draw={(g) => { const done = 1 - (g.end - day) / (g.end - g.day); return <div class="full stack tight"><div class="split"><Name title={`${g.item || 'Gift'}, ${g.to}`} sub={`${money(g.amount, show)}, ${showDay(g.end)}${g.dateUnsure ? ' at the latest' : ''}`} /><span class="mu sm" style={{ whiteSpace: 'nowrap' }}>{daysAway(g.end, day)}</span></div><div class="span" role="img" aria-label={`${pct(done)} of seven years passed`}><i style={{ width: `${done * 100}%` }} /></div></div> }} />
      <p class="mu sm">Entries marked as normal expenditure or not a gift are left out.</p></>)
  } },
  { id: 'pensions', title: 'Pensions still to come', group: 'Looking ahead', about: 'Pensions that will pay an income, with the age each starts.', extra: true, size: 3, wide: [2, 4], body: ({ sheet, show, owner, plans }) => (
    <Few rows={incomesOf(sheet, plans.facts).filter((p) => !owner || p.holder === owner)} empty="No pensions that pay an income are on the sheet." open={() => actions.openAt('portfolio', '', { pensions: true, owner })} draw={(p) => <><Name title={p.name} sub={`${p.holder}, ${p.from == null ? 'start age not known' : `from age ${p.from}`}`} /><strong>{money(p.yearly, show)} a year</strong></>} />) },
  { id: 'allowance', title: 'Pension allowance', group: 'Tax and risk', about: 'This year’s pension payments against the allowance, and any charge.', extra: true, size: 3, wide: [2, 4], body: ({ sheet, show, taxed }) => {
    if (!sheet.pay) return <p class="mu">This reads the sheet’s Pay tab, which it could not find.</p>
    const pay = { ...sheet.pay, flexible: taxed?.flexible }, b = basisOf(pay, sheet.choices[pay.holder]), e = earnings(sheet, [pay.holder])[pay.holder]
    const y = allowanceYear(pay, 'this', b.own, b.taxable, e.interest + e.dividends, b.employer, { stay: b.onCash ? 0 : 12, cash: b.cash })
    return (<><div><p class="mid">{y.over > 0 ? `${money(y.over, show)} over` : 'Within the allowance'}</p><p class="mu">{pay.holder}, {y.year}, on an estimate of income{b.onCash ? ', with cash instead of pension from now' : ''}</p></div>
      {show && <Meter now={y.total} limit={y.allowance} over={y.over > 0} />}
      <div>{([['Going in', y.total], ['Allowance', y.allowance], ['Estimated charge', y.charge]] as const).map(([k, n]) => <p class="line split"><span>{k}</span><strong>{money(n, show)}</strong></p>)}</div>
      <div><button onClick={() => actions.open('tax', 'pension')}>Open Pension payments</button></div></>)
  } },
  { id: 'ways', title: 'Ways to pay less tax', group: 'Tax and risk', about: 'The ideas from Ways to save, largest first.', extra: true, size: 3, wide: [2, 6], body: ({ sheet, all, day, show }) => (
    <><Few rows={waysToSave(sheet, all, peopleIn(all), yearEnd(nextYear(taxYear(day))))} empty="Nothing to suggest from the figures on the sheet." open={(w) => actions.openAt('tax', 'save', { way: w.id })} draw={(w) => <><Name title={w.title} sub={w.kind === 'inheritance' ? 'Inheritance Tax, later' : 'a year'} /><strong>{money(w.saves, show)}</strong></>} />
      <p class="mu sm">Estimates. Do not add them up.</p><div><button onClick={() => actions.open('tax', 'save')}>See how each works</button></div></>) },
  { id: 'banks', title: 'Savings protection by bank', group: 'Tax and risk', about: 'Each person’s total with each bank, against the protection limit.', extra: true, size: 3, wide: [2, 4], body: ({ items, show, risk }) => (
    <><Few rows={byBank(items, risk)} empty="No savings to check." open={(b) => actions.openAt('portfolio', 'risk', { bank: b.holder + b.bank })} draw={(b) => { const over = b.value > risk.limits.bank; return <div class="full"><div class="split"><Name title={b.bank} sub={b.holder} /><span class={over ? 'tag' : ''}>{money(b.value, show)}{over ? ', over' : ''}</span></div>{show && <Meter now={b.value} limit={risk.limits.bank} over={over} />}</div> }} />
      <p class="mu sm">Against {money(risk.limits.bank, true)} for each person with each bank. Interest still to be added is not counted. NS&I is left out, because the Treasury backs it in full.</p></>) },
]
