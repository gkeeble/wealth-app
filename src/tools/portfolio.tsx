import { useState } from 'preact/hooks'
import { daysAway, money, moneyChange, pct, quiet, showDay, today, type Day } from '../core/format'
import type { Sheet } from '../core/sheet'
import { accountForm, canClose, confirmForm, dividendForm, holdingForm, maturityForm, pensionForm } from '../core/edit'
import { actions, useStore } from '../core/store'
import { kindOf, byMaturity, chartGroups, dividendTotals, growthSteps, holders, totalOf, trend, trendOf, valueHoldings, type Valued } from '../core/wealth'
import { Donut, PaidIn } from './charts'
import { Edit } from './edit'
import { Income } from './income'
import { Bars, Few, Owners, Pills, useArrive } from './parts'
import { Risk } from './risk'
import { Trend } from './trend'
import { openSale, Sell, sellable } from './sell'
import { Title } from './help'

const SORTS = [['value', 'Largest first'], ['name', 'By name'], ['updated', 'Oldest value first'], ['matures', 'Maturing soonest first']] as const
type Sort = (typeof SORTS)[number][0]

const GROUPS = [['kind', 'Type'], ['institute', 'Provider'], ['holder', 'Owner']] as const
type Group = (typeof GROUPS)[number][0]
const RANGES = [['92', '3 months'], ['366', '1 year'], ['', 'All']] as const

function Detail({ h, sheet, day, show }: { h: Valued; sheet: Sheet; day: Day; show: boolean }) {
  const past = sheet.history.filter((r) => r.key === h.key).sort((a, b) => b.day - a.day).slice(0, 6)
  const cost = h.type === 'Shares' ? sheet.shareCost : h.paidIn
  const facts: [string, string][] = [
    ['Type', kindOf(h)],
    ...(h.rate ? [['Interest rate', pct2(h.rate)], ['Interest a year, before tax', money(h.value * h.rate, show)]] as [string, string][] : []),
    ...(h.rate && h.pays ? [['Interest paid', h.pays]] as [string, string][] : []),
    ...(h.matures ? [['Matures', `${showDay(h.matures)} (${daysAway(h.matures, day).toLowerCase()})`]] as [string, string][] : []),
    ...past.map((p): [string, string] => [`Value on ${showDay(p.day)}`, money(p.value, show)]),
  ]
  const points = trendOf(sheet, [h], day)
  const { raw } = useStore().vault
  return (
    <div class="stack">
      {cost && h.value > 0 ? <PaidIn paid={cost} value={h.value} show={show} /> : null}
      {new Set(points.map((p) => Math.round(p.value))).size > 1 && <Trend points={points} show={show} />}
      <dl>{facts.map(([k, v]) => <div class="split line"><dt class="mu">{k}</dt><dd>{v}</dd></div>)}</dl>
      {sellable([h], sheet) && <div><button onClick={openSale}>Plan a sale</button></div>}
      {raw && <div class="acts"><Edit label="Update" make={() => holdingForm(raw, h, day)} />{canClose(raw, h) && <Edit label="It matured or closed" make={() => maturityForm(raw, sheet, h, day)} />}</div>}
    </div>
  )
}
/** Accounts that earn interest, where growth says nothing useful. */
const saves = (h: Valued) => !!h.rate || h.assetClass === 'Cash savings'
const pct2 = (v: number) => `${(v * 100).toFixed(2)}%`

function Holdings({ items, everyone, sheet, day, show, owner }: { items: Valued[]; everyone: Valued[]; sheet: Sheet; day: Day; show: boolean; owner: string }) {
  const [group, setGroup] = useState<Group>('kind')
  const { raw } = useStore().vault, { aim } = useStore()
  const [asked] = useState(aim.account ?? ''), wanted = useArrive<HTMLTableRowElement>(), [grouped] = useState(!!aim.group), bar = useArrive<HTMLDivElement>()
  const [picked, setPicked] = useState(() => (aim.group ? chartGroups(everyone, kindOf).find((g) => g.names.includes(aim.group!))?.name ?? '' : ''))
  const [range, setRange] = useState<string>('')
  const [order, setSort] = useState<Sort>('value')
  const [open, setOpen] = useState(asked)
  const [empty, setEmpty] = useState(false)
  const by = (h: Valued) => (group === 'kind' ? kindOf(h) : h[group]) || 'Not set'
  // Colours come from the whole portfolio, so a group keeps its colour when one person is shown.
  const groups = chartGroups(everyone, by)
  const colorOf = (h: Valued) => `var(--s${groups.findIndex((g) => g.names.includes(by(h))) + 1 || 1})`
  const worth = totalOf(items)
  const slices = groups.map((g, i) => { const value = totalOf(items.filter((h) => g.names.includes(by(h)))); return { ...g, value, share: worth ? value / worth : 0, color: `var(--s${i + 1})` } }).filter((g) => g.value > 0)
  const chosen = slices.find((g) => g.name === picked)
  const all = items.filter((h) => !chosen || chosen.names.includes(by(h)))
  const none = all.filter((h) => h.value === 0 && !h.missing)
  const listed = all.filter((h) => empty || !none.includes(h)), dated = listed.some((h) => h.matures != null)
  const sort = order === 'matures' && !dated ? 'value' : order
  const rows = listed.sort((a, b) =>
    sort === 'matures' ? byMaturity(a, b) : sort === 'name' ? a.account.localeCompare(b.account) : sort === 'updated' ? (a.updated ?? -1) - (b.updated ?? -1) || b.value - a.value : b.value - a.value)
  const total = totalOf(all)
  const largest = Math.max(...rows.map((h) => h.value), 1)
  const points = chosen ? trendOf(sheet, all, day) : trend(sheet, worth, day, owner || undefined)
  const cost = (h: Valued) => (h.type === 'Shares' ? sheet.shareCost : h.paidIn)
  return (
    <>
      <div class="grid">
        <section class="card stack w3"><Title help="p-spread">How it is spread</Title>
          <Pills label="Group by" value={group} pick={(g) => { setGroup(g as Group); setPicked('') }} options={GROUPS.filter(([g]) => g !== 'holder' || !owner)} />
          <Donut slices={slices} total={worth} show={show} picked={chosen?.name ?? ''} pick={setPicked} whole={owner || 'Everything'} /></section>
        <section class="card stack w3"><Title help="p-time">{chosen ? `${chosen.name} over time` : 'Value over time'}</Title>
          <Pills label="Time shown" value={range} pick={setRange} options={RANGES} />
          <Trend key={range + owner + group + picked} points={points.filter((p) => !range || day - p.day <= +range)} show={show} />
          <p class="mu sm">Includes money paid in or taken out. The line grows with each snapshot on the History tab.</p></section>
      </div>
      <div class="split mid-row" ref={grouped ? bar : undefined}>
        {chosen ? <button onClick={() => setPicked('')}>Showing {chosen.name}. Show everything</button> : <span class="mu">Tap a slice above to see only those holdings.</span>}
        <label class="inline">Sort<select value={sort} onChange={(e) => setSort(e.currentTarget.value as Sort)}>{SORTS.filter(([v]) => v !== 'matures' || dated).map(([v, l]) => <option value={v}>{l}</option>)}</select></label>
      </div>
      <section class="card">
        <div class="split"><Title help="p-list">{rows.length} holdings</Title><strong>{money(total, show)}</strong></div>
        <table class="holdings"><thead><tr><th scope="col">Holding</th><th scope="col">Owner</th><th scope="col" class="n">Value</th><th scope="col" class="n">{!rows.some(saves) ? 'Growth' : rows.every(saves) ? 'Interest a year' : 'Interest or growth'}</th><th scope="col">Value entered</th></tr></thead>
          <tbody>{rows.map((h) => {
            const paid = cost(h)
            const old = h.updated == null || day - h.updated > sheet.staleAfterDays
            return (<>
              <tr key={h.key} tabIndex={h.key === asked ? -1 : undefined} ref={h.key === asked ? wanted : undefined}><th scope="row"><button class="link" aria-expanded={open === h.key} onClick={() => setOpen(open === h.key ? '' : h.key)}>{h.account}</button><span class="mu sm">{h.institute}, {h.type}{h.matures ? `, matures ${showDay(h.matures)}${sort === 'matures' ? ` (${daysAway(h.matures, day).toLowerCase()})` : ''}` : ''}</span>{h.value > 0 && <i class="mini" style={{ width: `${(h.value / largest) * 100}%`, background: colorOf(h) }} />}</th>
                <td data-l="Owner">{h.holder}</td>
                <td data-l="Value" class="n"><strong>{h.missing ? 'Error in sheet' : money(h.value, show)}</strong>{h.standInFrom != null && <span class="mu sm">from {showDay(h.standInFrom)}</span>}</td>
                <td data-l={saves(h) ? 'Interest' : 'Growth'} class="n">{h.rate ? <>{money(h.value * h.rate, show)} a year<span class="mu sm">{pct2(h.rate)}</span></> : saves(h) ? <span class="mu">No set rate</span> : paid ? <>{moneyChange(h.value - paid, show)}<span class="mu sm">{pct((h.value - paid) / paid)}</span></> : <span class="mu">Not known</span>}</td>
                <td data-l="Value entered">{h.value === 0 ? <span class="mu">Empty</span> : <span class={old ? 'tag' : ''}>{h.updated == null ? 'No date' : showDay(h.updated)}</span>}</td></tr>
              {open === h.key && <tr class="detail"><td colSpan={5}><Detail h={h} sheet={sheet} day={day} show={show} /></td></tr>}
            </>)
          })}</tbody></table>
        {none.length > 0 && <button onClick={() => setEmpty(!empty)}>{empty ? 'Hide empty accounts' : `Show ${none.length} empty ${none.length === 1 ? 'account' : 'accounts'}`}</button>}
        {raw && <Edit label="Add an account" make={() => accountForm(raw, sheet, day)} />}
        <p class="mu sm">Interest is a year at today’s value and rate, before tax. Growth compares the value with what was paid in, before any dividends paid out. For company shares it uses the pooled cost for tax. “Not known” means the sheet has no paid-in figure.</p>
      </section>
      <PensionCard sheet={sheet} show={show} owner={owner} />
      <Growth sheet={sheet} show={show} owner={owner} />
      {(!owner || items.some((h) => h.type === 'VCT')) && <div class="grid"><VctCard sheet={sheet} show={show} day={day} /><DividendCard sheet={sheet} show={show} day={day} /></div>}
    </>
  )
}

function Growth({ sheet, show, owner }: { sheet: Sheet; show: boolean; owner: string }) {
  const steps = growthSteps(sheet, owner || undefined)
  return (
    <section class="card stack"><Title help="p-growth">Growth, apart from new money</Title>
      {steps.length ? <table><thead><tr><th scope="col">Between snapshots</th><th scope="col" class="n">Money in or out</th><th scope="col" class="n">Growth</th></tr></thead>
        <tbody>{steps.map((s) => <tr><td>{showDay(s.from)} to {showDay(s.day)}</td><td class="n">{moneyChange(s.flow, show)}</td><td class="n">{moneyChange(s.growth, show)}</td></tr>)}</tbody></table>
        : <p class="mu">This fills in once the History tab has a second snapshot. It then separates money you paid in from real growth.</p>}
    </section>
  )
}

export function PensionCard({ sheet, show, owner, later }: { sheet: Sheet; show: boolean; owner: string; later?: boolean }) {
  const list = sheet.pensions.filter((p) => !owner || p.holder === owner)
  const { vault: { raw }, aim } = useStore()
  const [asked] = useState(!!aim.pensions), here = useArrive<HTMLElement>()
  if (!list.length) return null
  return (
    <section class="card stack" ref={asked ? here : undefined}><Title help="p-pensions">{later ? 'Pensions still to come' : 'Pensions that pay an income'}</Title>
      <p class="mu">{later ? 'Not in the figure above. ' : ''}These are an income rather than a pot of money, so they are not part of your total wealth.</p>
      {list.map((p) => <div>
        <div class="split line"><span><strong>{p.name}</strong><span class="mu">, {p.holder}</span></span><strong>{p.yearly == null ? 'Error in sheet' : `${money(p.yearly, show)} a year`}</strong></div>
        <div class="split line"><span class="mu">Paid from age</span><span>{p.from || 'Not known'}</span></div>
        {p.note && <p class="mu sm">{quiet(p.note, show)}</p>}
        {raw && <Edit label="Update" make={() => pensionForm(raw, p)} />}
      </div>)}
    </section>
  )
}

function VctCard({ sheet, show, day }: { sheet: Sheet; show: boolean; day: Day }) {
  const v = sheet.vct
  if (!v) return null
  const rows: [string, number | null, boolean?][] = [['Invested', v.invested], ['Value now', v.value], ['Dividends received', v.dividends], ['Return before tax relief', v.returnBefore, true], ['Return including tax relief', v.returnAfter, true]]
  return (
    <section class="card stack w3"><Title help="p-vct">VCT</Title>
      <div>{rows.map(([k, n, change]) => <div class="split line"><span>{k}</span><strong>{n == null ? 'Error in sheet' : change ? moneyChange(n, show) : money(n, show)}</strong></div>)}</div>
      {v.holdUntil != null && <p class="mu sm">{v.holdUntil > day ? `Five-year holding period ends ${showDay(v.holdUntil)}. Selling sooner can mean losing the Income Tax relief.` : `The five-year holding period ended ${showDay(v.holdUntil)}.`}</p>}
    </section>
  )
}

function DividendCard({ sheet, show, day }: { sheet: Sheet; show: boolean; day: Day }) {
  const { raw } = useStore().vault
  if (!sheet.dividends.length) return null
  const guesses = sheet.dividends.filter((x) => x.estimated).sort((a, b) => b.day - a.day)
  const d = dividendTotals(sheet.dividends, day)
  return (
    <section class="card stack w3"><Title help="p-dividends">Dividends</Title>
      <div><p class="mid">{money(d.lastYear, show)}</p><p class="mu">paid in the last 12 months</p></div>
      {d.byHolding.length > 0 && <Bars rows={d.byHolding} show={show} />}
      <details><summary>By tax year</summary><table><tbody>{d.byTaxYear.map((y) => <tr><td>{y.name}</td><td>{money(y.value, show)}</td></tr>)}</tbody></table></details>
      {guesses.length > 0 && <details><summary>{guesses.length} {guesses.length === 1 ? 'payment is' : 'payments are'} an estimate</summary><Few rows={guesses} empty="" draw={(x) => <div class="full"><p class="split"><span>{x.holding}<br /><span class="mu sm">{showDay(x.day)}</span></span><strong>{money(x.amount, show)}</strong></p>{raw && <Edit plain label="Enter the real amount" make={() => confirmForm(raw, x)} />}</div>} /></details>}
      {raw && <Edit label="Add a dividend" make={() => dividendForm(raw, sheet, day)} />}
      <p class="mu sm">From the Dividends tab.</p>
    </section>
  )
}

export function Portfolio() {
  const s = useStore()
  const [view, setView] = useState<'holdings' | 'income' | 'risk'>(s.part === 'income' || s.part === 'risk' ? s.part : 'holdings')
  const [owner, setOwner] = useState(s.aim.owner ?? '')
  const sheet = s.sheet!
  const day = today()
  const everyone = valueHoldings(sheet, s.vault.lastGood)
  const items = owner ? everyone.filter((h) => h.holder === owner) : everyone
  const company = sellable(everyone, sheet)
  if (s.part === 'sale' && company) return <Sell h={company} items={everyone} sheet={sheet} day={day} />
  return (
    <>
      <div class="head"><Pills label="View" value={view} pick={(x) => { setView(x); actions.saw('portfolio', x === 'holdings' ? '' : x) }} options={[['holdings', 'Holdings'], ['income', 'Income'], ['risk', 'Risk']]} />
        <Owners names={holders(everyone)} value={owner} pick={setOwner} /></div>
      {view === 'income' ? <Income items={everyone} sheet={sheet} day={day} show={s.show} owner={owner} /> : view === 'holdings' ? <Holdings items={items} everyone={everyone} sheet={sheet} day={day} show={s.show} owner={owner} /> : <Risk items={items} sheet={sheet} day={day} />}
    </>
  )
}
