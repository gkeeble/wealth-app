import { useState } from 'preact/hooks'
import { money, moneyChange, pct, showDay, type Day } from '../core/format'
import { partFor, planSales, poolOf, shareOf, startingSale, type Every, type SalePlan } from '../core/sell'
import { afterResults, afterWindow, nearResults, nextResults, swings, type Market } from '../core/prices'
import { startingChoices } from '../core/risk'
import { actions, choicesOf, useStore, weeklyOf } from '../core/store'
import type { Sheet } from '../core/sheet'
import type { Weekly } from '../core/weekly'
import { RULES } from '../core/tax'
import { totalOf, type Valued } from '../core/wealth'
import { earnings } from '../core/ways'
import { Columns, Meter } from './charts'
import { Lines } from './layers'
import { Title } from './help'
import { Pills, Typed } from './parts'
import { Amount, Slide } from './planning'

const MS = 86_400_000
const iso = (d: Day) => new Date(d * MS).toISOString().slice(0, 10)
const fromIso = (t: string): Day | null => { const n = Date.parse(`${t}T00:00:00Z`); return Number.isNaN(n) ? null : n / MS }
const shares = (n: number) => `${n.toLocaleString('en-GB')} ${n === 1 ? 'share' : 'shares'}`
const by = (n: number) => (n ? `${n > 0 ? '+' : '-'}${Math.abs(Math.round(n * 100))}%` : 'No change')
const tenth = (n: number) => `${Math.abs(n * 100).toFixed(1)}%`
const dollars = (n: number) => `$${n.toFixed(2)}`
const shortDay = new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' })
const Out = ({ to, children }: { to: string; children: string }) => <a href={`https://www.gov.uk/${to}`} target="_blank" rel="noreferrer">{children}</a>

/** The company holding the planner works on, or null when the sheet does not have what it needs. */
export const sellable = (items: Valued[], sheet: Sheet) => (poolOf(sheet) ? items.find((h) => h.type === 'Shares' && h.value > 0) ?? null : null)
export const openSale = () => actions.open('portfolio', 'sale', true)

export function Sell({ h, items, sheet, day }: { h: Valued; items: Valued[]; sheet: Sheet; day: Day }) {
  const s = useStore(), show = s.show, pool = poolOf(sheet)!, saved = choicesOf(s).sale ?? { ...startingSale(), at: 0 }
  const [draft, setDraft] = useState<Partial<SalePlan>>({}), [after, setAfter] = useState(-0.3), [picked, setPicked] = useState('')
  const { at: _, ...kept } = saved, plan: SalePlan = { ...kept, ...draft }
  const put = (change: Partial<SalePlan>, keep = true) => { if (keep) { setDraft({}); actions.setSale({ ...plan, ...change }) } else setDraft({ ...draft, ...change }) }
  const r = planSales(pool, { ...plan, vests: [...sheet.vesting, ...plan.vests] }, earnings(sheet, [h.holder])[h.holder], day)
  const total = totalOf(items), limit = (choicesOf(s).risk ?? startingChoices()).limits.company, share = shareOf(pool, r, h.value, total), enough = partFor(limit, h.value, total)
  const one = r.sales.length === 1 ? r.sales[0] : r.sales.find((x, i) => String(i) === picked), cash = r.proceeds - r.tax
  const coming = sheet.vesting.filter((v) => v.day >= day), late = sheet.vesting.length > coming.length
  const matched = r.sales.reduce((a, x) => a + x.matched, 0), moved = r.sales.filter((x) => x.moved != null), past = plan.vests.filter((v) => v.day < day)
  const swing = r.sold * r.lastPrice * after, m = sheet.market, weekly = weeklyOf(s)
  const near = m ? nearResults(r.sales, m, day) : [], shutSales = m ? afterWindow(r.sales, m).filter((x) => x.day >= day) : []
  return (
    <>
      <div class="split mid-row"><button onClick={() => actions.open('portfolio', '', true)}>Back to holdings</button><span class="mu">{h.account}, {h.holder}</span></div>
      <div class="grid">
        <section class="card stack w3"><Title help="z-plan">Plan a sale</Title>
          <Slide help="k-part" label="Sell" value={Math.round(plan.part * 100)} min={0} max={100} step={1} say={`${shares(r.sold)} (${Math.round(plan.part * 100)}%)`} set={(n, keep) => put({ part: n / 100 }, keep)} />
          {enough != null && Math.abs(enough - plan.part) > 0.001 && <div><button onClick={() => put({ part: enough })}>Sell enough to reach my {pct(limit)} limit</button></div>}
          <Slide help="k-sales" label="Spread over" value={plan.sales} min={1} max={12} step={1} say={plan.sales === 1 ? 'One sale' : `${plan.sales} sales`} set={(n, keep) => put({ sales: n }, keep)} />
          {plan.sales > 1 && <Pills label="How often" value={plan.every} pick={(every: Every) => put({ every })} options={[['month', 'Monthly'], ['quarter', 'Every 3 months'], ['year', 'Yearly']]} />}
          {plan.sales > 1 && <Slide help="k-drift" label="Share price by the last sale" value={Math.round(plan.drift * 100)} min={-60} max={60} step={5} say={by(plan.drift)} set={(n, keep) => put({ drift: n / 100 }, keep)} />}
          <label>First sale<input type="date" min={iso(day)} value={iso(Math.max(day, plan.start ?? day))} onChange={(e) => { const d = fromIso(e.currentTarget.value); if (d != null) put({ start: d <= day ? null : d }) }} /></label>
        </section>
        <section class="card stack w3"><Title help="z-result">What it does</Title>
          <div><p class="mid">{money(cash, show)}</p><p class="mu">cash after an estimated {money(r.tax, show)} of Capital Gains Tax</p></div>
          <p class="line split"><span>Sold for</span><strong>{money(r.proceeds, show)}</strong></p>
          <p class="line split"><span>{r.gain < 0 ? 'Loss' : 'Gain'} for tax</span><strong>{moneyChange(r.gain, show)}</strong></p>
          {r.losses > 0 && <p class="line split"><span>Losses to use later<br /><span class="mu sm">Only if you claim them on a tax return</span></span><strong>{money(r.losses, show)}</strong></p>}
          <div><div class="split"><span>Share of everything you both have</span><strong>{pct(share.now)} now, {pct(share.after)} after</strong></div><Meter now={share.after} limit={limit} over={share.after > limit} /><p class="mu sm" style="margin-top:8px">The mark is your {pct(limit)} limit for one company, set under Risk.</p></div>
        </section>
      </div>
      {r.sold > 0 && <section class="card stack"><Title help="z-sales">{r.sales.length === 1 ? 'The sale' : 'Sale by sale'}</Title>
        {r.sales.length > 1 && <><Columns items={r.sales.map((x, i) => ({ id: String(i), name: shortDay.format(x.day * MS), value: x.held, label: x.held.toLocaleString('en-GB'), say: `${shares(x.held)} left` }))} picked={picked} pick={(id) => setPicked(id === picked ? '' : id)} /><p class="mu sm">Shares you would still hold after each sale. Tap one for its details.</p></>}
        {one && <div><p class="line split"><span>{showDay(one.day)}<br /><span class="mu sm">{shares(one.shares)} at {show ? `£${one.price.toFixed(2)}` : money(0, false)}</span></span><strong>{money(one.proceeds, show)}</strong></p>
          <p class="line split"><span>Cost for tax<br /><span class="mu sm">{one.matched ? `${shares(one.matched)} matched to new ones, ${one.shares - one.matched} from the pool` : 'All from the pool, at its average cost'}</span></span><strong>{money(one.cost, show)}</strong></p>
          <p class="line split"><span>{one.gain < 0 ? 'Loss' : 'Gain'}</span><strong>{moneyChange(one.gain, show)}</strong></p></div>}
        {moved.length > 0 && <p class="note">{moved.length === 1 ? 'One sale moves' : `${moved.length} sales move`} to the next day you can sell: {moved.map((x) => showDay(x.day)).join(', ')}.</p>}
        {matched > 0 && <p class="note">{shares(matched)} {matched === 1 ? 'is' : 'are'} matched to shares that vest on the day of a sale or in the 30 days after it. Those use the new shares’ cost, so they add little gain or loss.</p>}
        {near.length > 0 && <p class="note">{near.length === 1 ? 'One sale is' : `${near.length} sales are`} within a week of company results: {near.map((x) => showDay(x.day)).join(', ')}. The price often moves sharply then, either way.</p>}
        {shutSales.length > 0 && <p class="note warn">{r.sales.length === 1 ? 'This sale is' : shutSales.length === 1 ? 'One sale is' : `${shutSales.length} sales are`} after the trading window on your sheet closes, on {showDay(m!.windowCloses!)}. Check it has opened again before you sell.</p>}
        {r.years.length > 1 && <details><summary>By tax year</summary>{r.years.map((y) => <p class="line split"><span>{y.taxYear}<br /><span class="mu sm">{moneyChange(y.gain, show)} {y.gain < 0 ? 'loss' : 'gain'}{y.used > 0 && `, with ${money(y.used, show)} of losses used`}</span></span><strong>{money(y.tax, show)} tax</strong></p>)}</details>}
      </section>}
      {m && <Price m={m} cost={pool.cost / pool.shares} price={pool.price} show={show} weekly={weekly} />}
      {r.sold > 0 && <section class="card stack"><Title help="z-after">If the price then changes</Title>
        <Slide help="k-after" label="Share price after your last sale" value={Math.round(after * 100)} min={-80} max={80} step={1} say={by(after)} set={(n) => setAfter(n / 100)} />
        {m && <Usual m={m} weekly={weekly} left={r.held * r.lastPrice} show={show} set={setAfter} />}
        <p>{after === 0 ? 'With no change, selling or keeping comes to the same before tax.' : <>Having sold would leave you <strong>{money(Math.abs(swing), show)} {after < 0 ? 'better' : 'worse'} off</strong> than keeping those shares.</>}</p>
        <p class="mu sm">Before tax, dividends and anything the cash earns. It is a test you set, not a forecast. Nobody can say which way the price will go.</p></section>}
      <section class="card stack"><Title help="z-dates">Vesting and dates you cannot sell</Title>
        {m && <Ahead m={m} day={day} />}
        {coming.length > 0 && <details><summary>{coming.length === 1 ? 'One vesting date' : `${coming.length} vesting dates`} from your sheet, {shares(coming.reduce((a, v) => a + v.shares, 0))} kept</summary>{coming.map((v) => <p class="line split"><span>{showDay(v.day)}</span><strong>{shares(v.shares)}</strong></p>)}<p class="mu sm">These are what the sheet expects you to keep after shares are sold to pay the tax.</p></details>}
        {late && <p class="note warn">Some vesting dates on your sheet have passed. Check those shares are in the sheet’s share count, because the planner no longer adds them.</p>}
        {plan.vests.length + coming.length === 0 && <p class="mu">No future vesting is entered, so the 30-day rule is not tested.</p>}
        <Rows list={plan.vests} say={(v) => `${showDay(v.day)}, ${shares(v.shares)}${v.day < day ? ' (passed)' : ''}`} drop={(i) => put({ vests: plan.vests.filter((_, k) => k !== i) })} />
        {past.length > 0 && <p class="note warn">Dates you typed that have passed are not counted. Check those shares are on your sheet, then remove them here.</p>}
        <AddVest day={day} add={(v) => put({ vests: [...plan.vests, v].sort((a, b) => a.day - b.day) })} />
        <Rows list={plan.closed} say={(c) => `No sales from ${showDay(c.from)} to ${showDay(c.to)}`} drop={(i) => put({ closed: plan.closed.filter((_, k) => k !== i) })} />
        <AddClosed day={day} add={(c) => put({ closed: [...plan.closed, c].sort((a, b) => a.from - b.from) })} />
        <div class="fields"><Amount label="Losses from earlier years" hint="(claimed, not yet used)" value={plan.losses || null} show={show} set={(n) => put({ losses: n ?? 0 })} /></div></section>
      <section class="card stack"><h2>Before you sell</h2>
        <ol><li>Check your share count. Your sheet has {shares(pool.shares)}, so add any that vested or were bought since.</li>
          <li>Check your employer’s rules on when you may sell. The app knows only the dates on your sheet and those you type here.</li>
          <li>To use a loss, <Out to="capital-gains-tax/losses">claim it</Out> within four years of the end of the tax year. A loss on shares sold or given to a husband, wife or civil partner cannot be claimed.</li></ol>
        <details><summary>How this is worked out</summary><ul class="mu">
          <li>Prices are in pounds at today’s share price and exchange rate, moved evenly to the change you set. Dealing fees are not taken off.</li>
          <li>Sales are matched to shares from the same day, then the next 30 days, then the pool, as in <Out to="government/publications/shares-and-capital-gains-tax-hs284-self-assessment-helpsheet/hs284-shares-and-capital-gains-tax-2026">HMRC’s helpsheet HS284</Out>. New shares cost their price on the day they vest.</li>
          <li>Shares bought through an employee share plan can be typed in as vesting, using the date you get them. Shares sold automatically to pay tax on vesting are not counted, and they can use up some of the 30-day matching.</li>
          <li>Tax uses {pct(RULES.gains[0])} and {pct(RULES.gains[1])} after the first {money(RULES.gainsFree, true)} each tax year, with {h.holder}’s income staying as it is now. Your other gains and losses are not counted, so the tax can be higher.</li>
          <li>Share of everything assumes the cash is kept and the rest stays at today’s value.</li></ul></details>
        <p class="mu sm">This is a planning tool, not advice to sell or keep. Nothing here places an order.</p></section>
    </>
  )
}

/** Where the price has been, in dollars as it is quoted. */
function Price({ m, cost, price, show, weekly }: { m: Market; cost: number; price: number; show: boolean; weekly: Weekly | null }) {
  const points = [...(weekly?.points ?? m.quarters).map((q) => ({ name: shortDay.format(q.day * MS), full: weekly ? showDay(q.day) : shortDay.format(q.day * MS), price: q.price })), ...(m.now ? [{ name: 'Now', full: 'Now', price: m.now }] : [])]
  const [picked, setAt] = useState<number | null>(null), at = Math.min(picked ?? Infinity, points.length - 1), year = m.now && m.yearAgo ? m.now / m.yearAgo - 1 : null, gap = price / cost - 1
  const moved = (n: number) => `${n < 0 ? 'Down' : 'Up'} ${tenth(n)}`
  if (!m.now && points.length < 2) return <section class="card stack"><Title help="z-price">The share price so far</Title><p class="mu">Your sheet has no prices to show just now. Refresh later, or check its prices tab.</p></section>
  return (
    <section class="card stack"><Title help="z-price">The share price so far</Title>
      {m.now && <p class="line split"><span>Now</span><strong>{dollars(m.now)}</strong></p>}
      {m.now && m.low && m.high && <p class="line split"><span>Past year’s range<br /><span class="mu sm">Now {tenth(1 - m.now / m.high)} below the highest and {tenth(m.now / m.low - 1)} above the lowest</span></span><strong>{dollars(m.low)} to {dollars(m.high)}</strong></p>}
      {year != null && <p class="line split"><span>Over the past year{m.indexYear != null && m.index && <><br /><span class="mu sm">{m.index}: {moved(m.indexYear).toLowerCase()}</span></>}</span><strong>{moved(year)}</strong></p>}
      <p class="line split"><span>Against your average cost<br /><span class="mu sm">{show ? `£${price.toFixed(2)} now, £${cost.toFixed(2)} on average` : 'In pounds'}</span></span><strong>{tenth(gap)} {gap < 0 ? 'below' : 'above'}</strong></p>
      {points.length > 2 && <Lines lines={[{ name: 'Share price', color: 'var(--s1)', values: points.map((p) => p.price) }]} marks={points.map((p) => p.name)} names={points.map((p) => p.full)} at={at} pick={setAt} show={show} say={dollars} asks={weekly ? 'Week to look at' : 'Quarter to look at'} label={weekly ? 'Share price each week' : 'Share price at each quarter end'} />}
      <p class="mu sm">Prices only, without dividends. Where the price has been does not tell you where it will go.</p>
      <WeeklyPrices m={m} weekly={weekly} /></section>
  )
}

/** Setting up, or stopping, the finer prices. The sheet's quarterly ones do without. */
function WeeklyPrices({ m, weekly }: { m: Market; weekly: Weekly | null }) {
  const s = useStore(), [typed, setTyped] = useState(''), off = !!s.busy || s.demo, key = typed.trim()
  if (weekly || s.vault.app.priceKey?.key) return (
    <details><summary>{weekly ? `Weekly prices up to ${showDay(weekly.points[weekly.points.length - 1].day)}` : 'Weekly prices are not on this device yet'}</summary><div class="stack">
      <p class="mu">They come from Alpha Vantage. Refresh gets new ones when the last is a week old. Removing the key removes it from all your devices.</p>
      <div class="row"><button disabled={off} onClick={() => actions.getWeekly()}>Get prices now</button><button disabled={off} onClick={actions.dropWeekly}>Remove the key and prices</button></div></div></details>
  )
  return (
    <details><summary>Show a price for every week</summary><div class="stack">
      <p>The chart and the typical changes can use weekly prices from Alpha Vantage instead of one a quarter. You need your own key, which is free.</p>
      {!m.symbol ? <p class="note">First add a row called “Share symbol” to the prices tab on your sheet, then press Refresh.</p>
        : <form class="fields" onSubmit={(e) => { e.preventDefault(); if (key && !off) void actions.getWeekly(key) }}><label>Alpha Vantage key<input type="text" autocomplete="off" autocapitalize="off" spellcheck={false} value={typed} onInput={(e) => setTyped(e.currentTarget.value)} /></label><button disabled={off || !key}>Save the key and get prices</button></form>}
      <p class="mu sm"><a href="https://www.alphavantage.co/support/#api-key" target="_blank" rel="noreferrer">Get a free key</a>. It is kept with your settings in your own Google Drive, so you type it once and your other devices get it when they refresh. It is never in the sheet or in plans you share. Alpha Vantage sees the key, the share symbol{m.symbol && ` (${m.symbol})`} and this app’s web address, and nothing about what you hold.</p></div></details>
  )
}

/** Past changes to try on the slider. */
function Usual({ m, weekly, left, show, set }: { m: Market; weekly: Weekly | null; left: number; show: boolean; set: (n: number) => void }) {
  const [over, setOver] = useState('1'), past = (n: number) => (weekly && swings(weekly.points, n * 13, 7)) || swings(m.quarters, n), s = past(Number(over)), to = (n: number) => () => set(Math.round(n * 100) / 100)
  if (!past(1)) return null
  return (
    <div class="stack tight"><Pills label="Past changes over" value={over} pick={setOver} options={[['1', '3 months'], ['4', '1 year']]} />
      {s && <><p>A typical change over {over === '1' ? 'three months' : 'a year'} was <strong>{tenth(s.typical)}</strong>, up or down. The largest fall was {tenth(s.worst)} and the largest rise {tenth(s.best)}. A typical change would move the shares you keep by {money(left * s.typical, show)}.</p>
        <div class="row"><button onClick={to(-s.typical)}>A typical fall</button><button onClick={to(s.typical)}>A typical rise</button>{s.worst < 0 && <button onClick={to(s.worst)}>The largest fall</button>}</div>
        <p class="mu sm">From {s.count} changes between {weekly ? 'weekly prices' : 'quarter ends'}. {weekly ? 'They overlap, so they are not separate examples. ' : over === '4' && 'The years overlap. '}Half were larger than the typical one. Future changes can be larger than any of these.</p></>}</div>
  )
}

/** Results and the trading window, which decide when a sale is wise or allowed. */
function Ahead({ m, day }: { m: Market; day: Day }) {
  const next = nextResults(m, day), past = afterResults(m.results), shut = m.windowCloses
  return (
    <>
      {shut != null && (shut >= day ? <p class="line split"><span>Trading window closes<br /><span class="mu sm">From your sheet. Add the closed dates below once you know when it opens again.</span></span><strong>{showDay(shut)}</strong></p>
        : <p class="note warn">The trading window on your sheet closed on {showDay(shut)}. Update the prices tab when you know the next one.</p>)}
      {next ? <p class="line split"><span>Next company results<br /><span class="mu sm">{next.name}{!next.sure && '. Expected, not announced yet'}</span></span><strong>{!next.sure && 'About '}{showDay(next.day)}</strong></p>
        : <p class="note">No future results date is on your sheet. Add the next one to its prices tab.</p>}
      {past && <p class="mu sm">After the last {past.count} results the price typically moved {tenth(past.typical)} by the next close, up or down. The largest move was {past.largest < 0 ? 'a fall' : 'a rise'} of {tenth(past.largest)}.</p>}
    </>
  )
}

const Rows = <T,>({ list, say, drop }: { list: T[]; say: (t: T) => string; drop: (i: number) => void }) => (
  <>{list.map((x, i) => <div class="line split"><span>{say(x)}</span><button aria-label={`Remove ${say(x)}`} onClick={() => drop(i)}>Remove</button></div>)}</>
)

function AddVest({ day, add }: { day: Day; add: (v: { day: Day; shares: number }) => void }) {
  const [on, setOn] = useState(''), [n, setN] = useState('')
  const d = fromIso(on), count = Math.floor(Number(n)), ready = d != null && d >= day && count > 0
  return <details><summary>Add other shares on their way</summary><div class="fields"><label>Date<input type="date" min={iso(day)} value={on} onInput={(e) => setOn(e.currentTarget.value)} /></label>
    <label>Shares you will keep<Typed type="number" inputMode="numeric" min="1" step="1" value={n} done={setN} /></label>
    <button disabled={!ready} onClick={() => { add({ day: d!, shares: count }); setOn(''); setN('') }}>Add</button></div><p class="mu sm">Enter the number left after shares are sold to pay the tax.</p></details>
}

function AddClosed({ day, add }: { day: Day; add: (c: { from: Day; to: Day }) => void }) {
  const [a, setA] = useState(''), [b, setB] = useState('')
  const from = fromIso(a), to = fromIso(b), ready = from != null && to != null && to >= from && to >= day
  return <details><summary>Add dates you cannot sell</summary><div class="fields"><label>From<input type="date" value={a} onInput={(e) => setA(e.currentTarget.value)} /></label><label>To<input type="date" min={a || iso(day)} value={b} onInput={(e) => setB(e.currentTarget.value)} /></label>
    <button disabled={!ready} onClick={() => { add({ from: from!, to: to! }); setA(''); setB('') }}>Add</button></div></details>
}
