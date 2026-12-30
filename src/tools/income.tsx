import { useState } from 'preact/hooks'
import { money, moneyShort, pct, showDay, type Day } from '../core/format'
import { dividendsByMonth, ifNotRenewed, passiveIncome, yearlyTotal, type Stream } from '../core/income'
import type { Sheet } from '../core/sheet'
import { actions, useStore } from '../core/store'
import { totalOf, type Valued } from '../core/wealth'
import { Columns, Donut, type Slice } from './charts'
import { Pills, useArrive } from './parts'
import { PensionCard } from './portfolio'
import { Ask, Title } from './help'

const GROUPS = [['kind', 'Source'], ['tax', 'Tax'], ['provider', 'Provider'], ['holder', 'Owner']] as const
type Group = (typeof GROUPS)[number][0]
const by = (s: Stream, g: Group) => (g === 'tax' ? (s.taxFree ? 'Tax-free' : 'Taxable') : s[g] || 'Not set')
const month = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })
const longMonth = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const MS = 86_400_000

/** Groups by size. Past eight, the smallest share one colour. */
function slicesOf(streams: Stream[], all: Stream[], g: Group): (Slice & { names: string[] })[] {
  const size = (list: Stream[], n: string) => yearlyTotal(list.filter((s) => by(s, g) === n))
  const names = [...new Set(all.map((s) => by(s, g)))].sort((a, b) => size(all, b) - size(all, a))
  const groups = names.length <= 8 ? names.map((n) => ({ name: n, names: [n] })) : [...names.slice(0, 7).map((n) => ({ name: n, names: [n] })), { name: 'Other', names: names.slice(7) }]
  const total = yearlyTotal(streams)
  return groups.map((x, i) => { const value = x.names.reduce((a, n) => a + size(streams, n), 0); return { ...x, value, share: total ? value / total : 0, color: `var(--s${i + 1})` } }).filter((x) => x.value > 0)
}

export function Income({ items, sheet, day, show, owner }: { items: Valued[]; sheet: Sheet; day: Day; show: boolean; owner: string }) {
  const [group, setGroup] = useState<Group>('kind')
  const { aim } = useStore()
  const [picked, setPicked] = useState(aim.source ?? ''), [asked] = useState(!!aim.source), listed = useArrive<HTMLElement>()
  const [chart, setChart] = useState<'ahead' | 'paid'>('ahead')
  const [column, setColumn] = useState('')
  const everyone = passiveIncome(sheet, items, day)
  const streams = everyone.filter((s) => !owner || s.holder === owner)
  const total = yearlyTotal(streams)
  const slices = slicesOf(streams, everyone, group)
  const chosen = slices.find((s) => s.name === picked)
  const list = streams.filter((s) => !chosen || chosen.names.includes(by(s, group)))
  const largest = Math.max(...list.map((s) => s.yearly), 1)
  const months = chart === 'ahead' ? ifNotRenewed(list, day) : dividendsByMonth(sheet, list, day)
  const here = months.find((m) => String(m.month) === column)
  const worth = totalOf(items.filter((h) => !owner || h.holder === owner))
  const unpaid = items.filter((h) => h.value > 0 && (!owner || h.holder === owner) && ['Funds', 'Pension'].includes(h.assetClass))
  if (!streams.length) return <><section class="card"><p class="mu">The sheet shows no interest or dividends{owner && ` for ${owner}`}.</p></section><PensionCard sheet={sheet} show={show} owner={owner} /></>
  return (
    <>
      <section class="card head"><div><div class="titled"><p class="big">{money(total, show)}</p><Ask id="i-total" /></div><p class="mu">passive income a year, before tax</p></div>
        <div class="row facts"><span><strong>{money(total / 12, show)}</strong><span class="mu sm">a month on average</span></span><span><strong>{pct(worth ? total / worth : 0)}</strong><span class="mu sm">of {owner ? `${owner}’s` : 'your'} wealth</span></span><span><strong>{pct(yearlyTotal(streams.filter((s) => s.taxFree)) / total)}</strong><span class="mu sm">tax-free</span></span></div></section>
      <div class="grid">
        <section class="card stack w3"><Title help="i-source">Where it comes from</Title>
          <Pills label="Group income by" value={group} pick={(g) => { setGroup(g as Group); setPicked('') }} options={GROUPS.filter(([g]) => g !== 'holder' || !owner)} />
          <Donut slices={slices} total={total} show={show} picked={chosen?.name ?? ''} pick={setPicked} whole="A year" /></section>
        <section class="card stack w3"><Title help="i-months">{chart === 'ahead' ? 'If nothing is renewed' : 'Dividends received'}</Title>
          <Pills label="Chart" value={chart} pick={(c) => { setChart(c); setColumn('') }} options={[['ahead', 'Next 12 months'], ['paid', 'Dividends paid']]} />
          <Columns items={months.map((m) => ({ id: String(m.month), name: month.format(m.month * MS), value: m.value, label: m.value ? moneyShort(m.value, show).replace('£XXX,XXX', '') : '', say: `${money(m.value, show)}${m.parts.length ? `, ${m.parts.length} ${chart === 'ahead' ? 'ending' : 'paid'}` : ''}` }))}
            picked={column} pick={(id) => setColumn(id === column ? '' : id)} />
          <div aria-live="polite">{here ? <><p><strong>{longMonth.format(here.month * MS)}: {money(here.value, show)}</strong>{chart === 'ahead' && ' a year still coming in'}</p>
            {here.parts.map((p) => <p class="split sm">{p.account ? <button class="link" onClick={() => actions.openAt('portfolio', '', { account: p.account })}>{p.name} ends {showDay(p.day)}</button> : <span>{p.name} paid {showDay(p.day)}</span>}<strong>{chart === 'ahead' ? '-' : ''}{money(p.value, show)}</strong></p>)}{!here.parts.length && <p class="mu sm">{chart === 'ahead' ? 'No fixed account ends this month.' : 'No dividends paid this month.'}</p>}</>
            : <p class="mu sm">{chart === 'ahead' ? 'The yearly amount left as each fixed account ends, if you did not renew it. Tap a month to see which.' : 'What arrived in each of the last 12 months. Tap a month to see it.'}</p>}</div></section>
      </div>
      <section class="card" ref={asked ? listed : undefined}><div class="head"><Title help="i-list">{chosen ? chosen.name : 'Every source'}</Title>{chosen && <button onClick={() => setPicked('')}>Show everything</button>}</div>
        <table class="holdings"><thead><tr><th scope="col">Source</th><th scope="col">Owner</th><th scope="col">How it is worked out</th><th scope="col">Tax</th><th scope="col" class="n">A year</th></tr></thead><tbody>
          {list.map((s) => <tr key={s.key}><th scope="row">{s.rate ? <button class="link" onClick={() => actions.openAccount(s.key)}>{s.name}</button> : s.name}<span class="mu sm">{s.kind}{s.ends != null && `, ends ${showDay(s.ends)}`}</span><i class="mini" style={{ width: `${(s.yearly / largest) * 100}%`, background: slices.find((x) => x.names.includes(by(s, group)))?.color }} /></th>
            <td data-l="Owner">{s.holder || 'Not set'}</td><td data-l="Basis">{s.rate ? `${(s.rate * 100).toFixed(2)}% on today’s balance` : 'Paid in the last 12 months'}</td><td data-l="Tax">{s.taxFree ? <span class="tag good">Tax-free</span> : 'Taxable'}</td><td data-l="A year" class="n"><strong>{money(s.yearly, show)}</strong></td></tr>)}
        </tbody></table></section>
      <PensionCard sheet={sheet} show={show} owner={owner} later />
      <p class="mu sm">Not counted: growth on funds and pensions{unpaid.length ? ` (${unpaid.length} ${unpaid.length === 1 ? 'holding' : 'holdings'})` : ''}, dividends that funds keep or reinvest, and Premium Bond prizes. None of these is a set income on the sheet. Dividends can change from year to year.</p>
    </>
  )
}
