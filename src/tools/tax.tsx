import { useState } from 'preact/hooks'
import { daysAway, money, moneyExact, moneyShort, quiet, showDay, today } from '../core/format'
import { billForm, interestForm, paperForm } from '../core/edit'
import { actions, useStore } from '../core/store'
import { compare, currentReturn, deadline, interestToEnter, isCount, isGap, isInterestTotal, isOpen, isPart, lastChange, lineGap, PAGES, papersOf, yearEnd, yearStart, type Entry, type Paper, type TaxLine, type TaxReturns } from '../core/taxreturn'
import { doneKey, entries, isTicked, sentKey } from '../core/calendar'
import { aboutOf, boxesOf, progress } from '../core/boxes'
import { BoxList } from './boxes'
import { Columns } from './charts'
import { Edit } from './edit'
import { Pills } from './parts'
import { PensionPayments, WaysToSave } from './save'
import { Title } from './help'

const count = new Intl.NumberFormat('en-GB')
const words = (e: Entry, label: string, show: boolean) =>
  typeof e === 'number' ? (isCount(label) ? (show ? count.format(e) : 'XXX') : money(e, show)) : e == null ? 'Not entered' : quiet(e, show)
const inSheet = () => { const link = actions.sheetLink(); return link ? <a href={link} target="_blank" rel="noreferrer">Open the sheet</a> : null }

/** Shown in place of the countdown once the return is sent: what is left is the bill, and any figure that was not settled. */
function Sent({ name, year, at, day, open, show }: { name: string; year: string; at: number; day: number; open: number; show: boolean }) {
  const { sheet, vault: { app, raw } } = useStore()
  const due = deadline(year), last = lastChange(year), bill = entries(sheet!, [], [], due, due, [], app.done).find((e) => e.pays === name)
  const paid = !!bill && isTicked(app.done, doneKey(bill))
  return (
    <><div><p class="big">Sent</p><p class="mu">on {showDay(today(new Date(at)))}{last >= day && <>. You can <a href="https://www.gov.uk/self-assessment-tax-returns/corrections" target="_blank" rel="noreferrer">correct it</a> until {showDay(last)}</>}</p></div>
      {bill && <div class="line"><div class="split"><span>Tax to pay by {showDay(due)}</span><strong>{bill.value != null ? moneyExact(bill.value, show) : paid ? 'Paid' : daysAway(due, day)}</strong></div>
        {bill.value != null && !paid && <p class="mu sm">{daysAway(due, day)}</p>}
        <div class="head"><label class="inline tick"><input type="checkbox" checked={paid} onChange={(ev) => actions.setDone(doneKey(bill), ev.currentTarget.checked)} />Paid</label>{!paid && <a href="https://www.gov.uk/pay-self-assessment-tax-bill" target="_blank" rel="noreferrer">How to pay</a>}</div>
        {raw && !paid && billForm(raw, bill.title) && <Edit plain label={bill.value == null ? 'Add the amount' : 'Change the amount'} make={() => billForm(raw, bill.title)} />}</div>}
      {open > 0 && last >= day && <p class="note">{open === 1 ? 'One box is' : `${open} boxes are`} still not settled below. If a figure turns out different from what you sent, correct the return.</p>}</>
  )
}

function Return({ data, name, year, setYear, day, show }: { data: TaxReturns; name: string; year: string; setYear: (y: string) => void; day: number; show: boolean }) {
  const person = data.people.find((p) => p.name === name)!
  const [line, setLine] = useState('')
  const { sheet, vault: { raw, app } } = useStore()
  const boxes = boxesOf(sheet!.boxes, name, year), done = progress(boxes)
  const [only, setOnly] = useState(false)
  const [open, setOpen] = useState('')
  const at = person.years.indexOf(year)
  const due = deadline(year)
  const chosen = person.lines.find((l) => l.label === line) ?? person.lines.find((l) => l.values.some((v) => typeof v === 'number' && v !== 0)) ?? person.lines[0]
  const waiting = interestToEnter(data, name, year).length
  const partial = (l: TaxLine) => waiting > 0 && isInterestTotal(l)
  const missing = (l: TaxLine) => lineGap(l, at) || partial(l)
  const gaps = person.lines.filter(missing)
  const shown = only ? gaps : person.lines
  const { list: papers, needed, have: got } = papersOf(data, name, year)
  const rank = (p: Paper) => (needed.includes(p) ? +p.have : 2)
  const cell = data.interest.years.indexOf(year)
  const interest = data.interest.rows.filter((r) => r.holder === name)
  const finished = yearEnd(year) < day
  const key = sentKey(year, name), sent = isTicked(app.done, key)
  // The sheet lists what was sent for earlier years, so those need no tick.
  const filed = (y: string) => data.past.name === name && data.past.years.includes(y)
  // A year can have a filed return without a column of its own in the person's table.
  const years = [...new Set([...(data.past.name === name ? data.past.years : []), ...person.years])].sort()
  const past = filed(year) && <Past data={data} year={year} setYear={setYear} day={day} show={show} />
  const status = (y: string) => (filed(y) || isTicked(app.done, sentKey(y, name)) ? 'Sent' : yearEnd(y) >= day ? 'Still running' : deadline(y) < day ? 'None recorded' : 'To send')
  const boxed = sheet!.boxes?.year
  const share = Math.min(1, Math.max(0, (day - (finished ? yearEnd(year) : yearStart(year))) / ((finished ? due : yearEnd(year)) - (finished ? yearEnd(year) : yearStart(year)))))
  const detail = (
    <>
          <Columns items={person.years.map((y, i) => { const short = isInterestTotal(chosen) && interestToEnter(data, name, y).length > 0; const v = short ? null : chosen.values[i]; return { id: y, name: y, value: typeof v === 'number' ? v : null, label: typeof v === 'number' ? (isCount(chosen.label) || Math.abs(v) < 10_000 ? words(v, chosen.label, show) : moneyShort(v, show)).replace('£XXX,XXX', '') : v == null || isGap(v) ? 'None yet' : 'See below', say: short ? 'Not complete' : words(v, chosen.label, show) } })} picked={year} pick={setYear} />
          <p><strong>{year}: {partial(chosen) ? `${words(chosen.values[at], chosen.label, show)} so far` : words(chosen.values[at], chosen.label, show)}</strong></p>
          {partial(chosen) && <p class="note warn">Not complete: {waiting} {waiting === 1 ? 'provider has' : 'providers have'} no interest, or only part of it, entered for {year}, so this total is too low.</p>}
          <p class="mu">{quiet(chosen.where, show)}</p>
    </>
  )
  return (
    <>
      <div class="years" role="group" aria-label="Tax year">{years.map((y) => <button key={y} class={y === year ? 'on' : ''} aria-pressed={y === year} onClick={() => setYear(y)}><strong>{y}</strong><span class="sm">{status(y)}</span></button>)}</div>
      <div class="grid">
        <section class="card stack w3"><Title help="t-due">{sent || filed(year) ? `${name}’s ${year} return` : due >= day ? (finished ? `Send the ${year} return` : `${year} is still running`) : `The ${year} deadline has passed`}</Title>
          {sent ? <Sent name={name} year={year} at={app.done![key].at} day={day} open={boxes.filter((b) => b.state === 'part' || b.state === 'check').length} show={show} /> : filed(year) ? <div><p class="big">Sent</p><p class="mu">The sheet has what was filed. {lastChange(year) >= day ? <>You can <a href="https://www.gov.uk/self-assessment-tax-returns/corrections" target="_blank" rel="noreferrer">correct it</a> until {showDay(lastChange(year))}.</> : 'The usual time to change it has ended.'}</p></div> : <><div><p class="big">{due >= day ? daysAway(finished ? due : yearEnd(year), day) : showDay(due)}</p>
            <p class="mu">{due < day ? (lastChange(year) >= day ? `If you sent it, you can change it until ${showDay(lastChange(year))}` : 'The usual time to change it has ended') : finished ? `until ${showDay(due)}, to send it online and pay` : `until the tax year ends on ${showDay(yearEnd(year))}. The return is due by ${showDay(due)}`}</p></div>
          {due >= day && <div class="span" role="img" aria-label={`${Math.round(share * 100)}% of the time has gone`}><i style={{ width: `${share * 100}%` }} /></div>}</>}
          {finished && !filed(year) && <label class="inline tick"><input type="checkbox" checked={sent} onChange={(ev) => actions.setDone(key, ev.currentTarget.checked)} />{name}’s return is sent to HMRC</label>}</section>
        <section class="card stack w3"><Title help="t-needed">What is still needed</Title>
          {needed.length > 0 && <><div class="split"><span>{name}’s papers collected</span><strong>{got} of {needed.length}</strong></div><div class="chips" aria-hidden="true">{needed.map((p) => <i class={p.have ? 'done' : ''} />)}</div></>}
          {done.of > 0 ? <><div class="split"><span>Boxes ready to enter</span><strong>{done.ready} of {done.of}</strong></div><div class="span" aria-hidden="true"><i style={{ width: `${(done.ready / done.of) * 100}%` }} /></div></> : <><div class="split"><span>Lines not complete</span><strong>{gaps.length} of {person.lines.length}</strong></div><div class="chips" aria-hidden="true">{person.lines.map((l) => <i class={missing(l) ? '' : 'done'} />)}</div></>}
          {typeof person.missing[at] === 'number' && <p class="mu sm">The sheet counts {person.missing[at]} missing items, because it also counts each blank interest and dividend cell.</p>}</section>
      </div>
      {past}
      {at >= 0 && <>
      {!boxes.length && boxed && person.years.includes(boxed) && <p class="mu">The box by box list covers {boxed} only. For {year}, these are the sheet’s figures for each line. <button class="link" onClick={() => setYear(boxed)}>Open {boxed}</button></p>}
      {boxes.length > 0 && <BoxList key={name + year} entered={app.entered} list={boxes} about={aboutOf(sheet!.boxes, name, year)} name={name} year={year} show={show} needed={person.lines.find((l) => /^return needed/i.test(l.label))?.values[at] ?? null} />}
      <div class="grid">
        <section class="card w3 stack"><div class="head"><Title help="t-figures">{boxes.length > 0 ? `Figures behind the ${year} return` : `Figures for ${year}`}</Title>{gaps.length > 0 && <button class={only ? 'on' : ''} aria-pressed={only} onClick={() => setOnly(!only)}>Only what is missing</button>}</div>
          <div>{PAGES.map((page) => { const rows = shown.filter((l) => l.page === page); return rows.length > 0 && <div class="part"><h3>{page}</h3>{rows.map((l) => (<div key={l.label}>
            <button class={l === chosen ? 'pick on' : 'pick'} aria-pressed={l === chosen} onClick={() => setLine(l.label === line ? '' : l.label)}><span class="split"><span>{l.label}</span>{partial(l) ? <span class="tag">Not complete</span> : lineGap(l, at) ? <span class="tag">{words(l.values[at], l.label, show)}</span> : l.values[at] == null ? <span class="mu">None</span> : <strong>{words(l.values[at], l.label, show)}</strong>}</span></button>{l.label === line && <div class="inplace stack">{detail}</div>}</div>))}</div> })}</div></section>
        <section class="card w3 stack side"><h2>{chosen.label}</h2>{detail}</section>
      </div>
      {interest.length > 0 && cell >= 0 && <section class="card stack"><div class="head"><Title help="t-interest">Interest received outside ISAs</Title>{inSheet()}</div>
        <p class="mu">Take these from each provider’s yearly statement. The estimate uses today’s balances and rates, so it is a guide, not a figure for the return.</p>
        <table class="holdings"><thead><tr><th scope="col">Provider</th><th scope="col">{year}</th><th scope="col" class="n">Estimate for a year now</th></tr></thead><tbody>{interest.map((r) => <tr><th scope="row">{r.provider}<span class="mu sm">{quiet(r.note, show)}</span>{raw && <Edit plain label={`Enter ${year}`} make={() => interestForm(raw, r.provider, r.holder, year)} />}</th>
          <td data-l={year}>{isGap(r.values[cell]) ? <span class="tag">Not entered</span> : <>{words(r.values[cell], '', show)}{isPart(r.note, year) && <> <span class="tag">Part only</span></>}</>}</td><td data-l="Estimate now" class="n">{r.estimate == null ? <span class="mu">None</span> : money(r.estimate, show)}</td></tr>)}</tbody></table></section>}
      {papers.length > 0 && <section class="card stack"><div class="head"><Title help="t-papers">{name}’s papers for {year}</Title>{inSheet()}</div>
        <div>{[...papers].sort((a, b) => rank(a) - rank(b)).map((p) => <div key={`${p.name}|${p.who}`}><button class={open === p.name ? 'pick on' : 'pick'} aria-expanded={open === p.name} onClick={() => setOpen(open === p.name ? '' : p.name)}><span class="split"><span>{p.name}</span><span class={p.have ? 'tag good' : needed.includes(p) ? 'tag' : 'tag plain'}>{p.status || 'To get'}</span></span>{open === p.name && <span class="mu sm">{quiet(p.where, show)}{p.who === 'Both' && '. The sheet has one status for both of you, so it shows for each.'}</span>}</button>{open === p.name && raw && <Edit label="Change the status" make={() => paperForm(raw, p.name, p.who)} />}</div>)}</div></section>}
      </>}
    </>
  )
}

/** An earlier year: what was filed beside the records, and what a correction might cost. */
function Past({ data, year, setYear, day, show }: { data: TaxReturns; year: string; setYear: (y: string) => void; day: number; show: boolean }) {
  const { past, extra } = data
  const [open, setOpen] = useState('')
  const at = past.years.indexOf(year), ex = extra.years.indexOf(year)
  const rows = past.rows.map((r) => ({ ...r, match: compare(r.filed[at], r.records[at]) }))
  const order = { different: 0, unknown: 1, same: 2 }
  const tags = { different: 'Different', unknown: 'Cannot compare', same: 'Agrees' }
  const extras = ex < 0 ? [] : extra.rows.map((r) => ({ ...r, value: r.values[ex] }))
  const unsettled = extras.reduce((a, r) => a + (isOpen(r.note) && typeof r.value === 'number' ? r.value : 0), 0)
  const most = Math.max(...extras.map((r) => (typeof r.value === 'number' ? r.value : 0)), 1)
  return (
    <>
      <section class="card stack"><Title help="t-extra">Possible extra tax if a return is corrected</Title>
        <Columns items={past.years.map((y) => { const v = extra.total[extra.years.indexOf(y)]; const n = typeof v === 'number' ? v : null; return { id: y, name: y, value: n, label: n == null ? 'Not known' : moneyShort(n, show).replace('£XXX,XXX', ''), say: n == null ? 'Not known' : money(n, show) } })} picked={year} pick={setYear} />
        <p class="mu sm">An estimate to take to an accountant, not a tax bill. It leaves out interest and penalties.{unsettled > 0 && ` It includes ${money(unsettled, show)} that is still an open question.`} {lastChange(year) >= day ? `You can still change the ${year} return yourself until ${showDay(lastChange(year))} (${daysAway(lastChange(year), day).toLowerCase()}).` : `The usual time to change the ${year} return yourself has ended.`}</p>
        <div>{extras.map((r) => <button key={r.item} class={open === r.item ? 'pick on' : 'pick'} aria-expanded={open === r.item} onClick={() => setOpen(open === r.item ? '' : r.item)}><span class="split"><span>{r.item}{isOpen(r.note) && <> <span class="tag plain">Open question</span></>}</span>{typeof r.value === 'number' ? <strong>{money(r.value, show)}</strong> : <span class="tag">{words(r.value, r.item, show)}</span>}</span>
          {typeof r.value === 'number' && r.value > 0 && <i class="mini" style={{ width: `${(r.value / most) * 100}%`, background: 'var(--s1)' }} />}{open === r.item && <span class="mu sm">{quiet(r.note, show)}</span>}</button>)}</div></section>
      <section class="card stack"><Title help="t-filed">{year}: filed compared with your records</Title>
        <div>{rows.sort((a, b) => order[a.match] - order[b.match]).map((r) => { const f = r.filed[at], k = r.records[at]; const top = Math.max(...[f, k].map((v) => (typeof v === 'number' ? Math.abs(v) : 0)), 1); return (
          <button key={r.item} class={open === `f${r.item}` ? 'pick on' : 'pick'} aria-expanded={open === `f${r.item}`} onClick={() => setOpen(open === `f${r.item}` ? '' : `f${r.item}`)}><span class="split"><span>{r.item}</span><span class={isOpen(r.note) ? 'tag plain' : r.match === 'same' ? 'tag good' : r.match === 'different' ? 'tag' : 'tag plain'}>{isOpen(r.note) ? 'Open question' : tags[r.match]}</span></span>
            {r.match !== 'same' && <span class="pair sm"><span class="mu">Filed</span><span>{typeof f === 'number' && f !== 0 && <i style={{ width: `${(Math.abs(f) / top) * 70}%` }} />}{words(f, r.item, show)}</span><span class="mu">Records</span><span>{typeof k === 'number' && k !== 0 && <i class="two" style={{ width: `${(Math.abs(k) / top) * 70}%` }} />}{words(k, r.item, show)}</span></span>}
            {open === `f${r.item}` && <span class="mu sm">{quiet(r.note, show)}</span>}</button>) })}</div></section>
    </>
  )
}

export function TaxReturn() {
  const s = useStore()
  const data = s.sheet!.taxReturns
  const day = today()
  const [name, setName] = useState(data?.people.find((p) => p.name === s.aim.owner)?.name ?? data?.people[0].name ?? '')
  const [view, setView] = useState<'now' | 'pension' | 'save'>(s.part === 'save' || s.part === 'pension' ? s.part : data ? 'now' : 'pension')
  const [year, setYear] = useState(data ? currentReturn(data.people[0].years, day) : '')
  const none = <section class="card stack"><h2>No tax return figures yet</h2><p class="mu">The app reads these from the sheet’s Tax Return tab. If the sheet has that tab, press Refresh on Overview.</p><div><button onClick={() => actions.open('overview')}>Open Overview</button></div></section>
  return (
    <>
      <div class="head"><Pills label="View" value={view} pick={(x) => { setView(x); actions.saw('tax', x === 'now' ? '' : x) }} options={[['now', 'Return'], ['pension', 'Pension payments'], ['save', 'Ways to save']]} />
        {data && view === 'now' && <Pills label="Whose return" value={name} pick={setName} options={data.people.map((p) => [p.name, p.name] as const)} />}</div>
      {view === 'pension' ? <PensionPayments show={s.show} /> : view === 'save' ? <WaysToSave day={day} show={s.show} /> : !data ? none : <Return key={name} data={data} name={name} year={year} setYear={(y) => { setYear(y); if (data.past.name === name && data.past.years.includes(y)) actions.saw('tax', 'past') }} day={day} show={s.show} />}
      {view === 'now' && <p class="mu sm">Figures come from the sheet’s Tax Return tab. Check them against your own papers before you send a return. The app does not send anything to HMRC.</p>}
    </>
  )
}
