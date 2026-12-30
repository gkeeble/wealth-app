import type { ComponentChildren } from 'preact'
import { useMemo, useState } from 'preact/hooks'
import { daysAway, money, moneyShort, pct, showDay, type Day } from '../core/format'
import { allowanceYear, basisOf, bestMix, companyPays, compareChoices, fullMatch, fullYear, latest, mostOf, mostWithoutCharge, nextYear, worthOf, type Choice, type Choices, type Pay } from '../core/pay'
import { paidInOf, peopleIn, startingPlans } from '../core/plan'
import type { Sheet } from '../core/sheet'
import { actions, choicesOf, useStore } from '../core/store'
import { RULES } from '../core/tax'
import { yearEnd } from '../core/taxreturn'
import { earnings, waysToSave } from '../core/ways'
import { sum, valueHoldings, type Valued } from '../core/wealth'
import { Columns } from './charts'
import { Pills, useArrive } from './parts'
import { Amount, Slide } from './planning'
import { Fold, Reach } from './fold'
import { Title } from './help'
import { Checked, RuleList } from './rules'

const whole = (p: number) => `${Math.round(p * 100)}%`
const NOTHING = { match: null, drawRate: 0.2, flexible: false, isa: { year: '', paid: {} } }

const useItems = () => { const s = useStore(), sheet = s.sheet!; return { sheet, items: useMemo(() => valueHoldings(sheet, s.vault.lastGood), [sheet, s.vault.lastGood]) } }
const How = ({ groups, children }: { groups: Parameters<typeof RuleList>[0]['groups']; children: ComponentChildren }) => (
  <section class="card stack"><h2>How this is worked out</h2>
    <p class="mu">These are estimates, not advice. Check a change to your pension or who owns what with a regulated adviser or an accountant first.</p>
    <details><summary>Show the rules and where they come from</summary><ul class="mu">{children}</ul><Checked /><RuleList groups={groups} /></details></section>
)

export function PensionPayments({ show }: { show: boolean }) {
  const { sheet, items } = useItems()
  return (
    <>
      {sheet.pay ? <Pension key={sheet.pay.holder} pay={sheet.pay} sheet={sheet} items={items} show={show} /> : <section class="card"><p class="mu">The pension allowance check reads the sheet’s Pay tab. If the sheet has that tab, press Refresh on Overview.</p></section>}
      <How groups={['Paying into a pension', 'Income Tax']}>
        <li>Pay given up for pension counts in both income tests, so paying in less does not win back any allowance.</li>
        <li>Each payment is counted when the provider receives it, the month after it leaves pay. So a tax year holds March’s payslip from the year before, up to February’s.</li></How>
    </>
  )
}

export function WaysToSave({ day, show }: { day: Day; show: boolean }) {
  const { sheet, items } = useItems(), people = peopleIn(items)
  const from = new Date(day * 86_400_000), april = Date.UTC(from.getUTCFullYear(), 3, 6) / 86_400_000
  const start = from.getUTCFullYear() - (day < april ? 1 : 0)
  const year = `${start}/${String((start + 1) % 100).padStart(2, '0')}`
  return (
    <>
      <Ways sheet={sheet} items={items} people={people} year={year} show={show} />
      <Isa people={people} year={year} day={day} show={show} />
      <How groups={['Savings, ISAs and investments', 'Income Tax']}><li>The ways to save use the rates for {nextYear(year)}. Each is worked out by itself, so do not add them up.</li></How>
    </>
  )
}

function Pension({ pay: slips, sheet, items, show }: { pay: Pay; sheet: Sheet; items: Valued[]; show: boolean }) {
  const s = useStore()
  const saved = { ...NOTHING, ...choicesOf(s).tax }, pay = { ...slips, flexible: saved.flexible }
  const n = latest(pay)
  const e = earnings(sheet, [pay.holder])[pay.holder]
  const other = e.interest + e.dividends
  const canChange = n.month < 11
  const [which, setWhich] = useState<'this' | 'next'>(canChange ? 'this' : 'next')
  const c = sheet.choices[pay.holder], base = basisOf(pay, c), { salary, onCash } = base
  const [own, setOwn] = useState(base.own)
  const [taxable, setTaxable] = useState(base.taxable)
  const [stays, setStays] = useState({ this: onCash ? 0 : 12, next: onCash ? 0 : 12 })
  const [used, setUsed] = useState(false)
  const [picked, setPicked] = useState(pay.past[pay.past.length - 1]?.year ?? '')
  const [cost, setCost] = useState<'pay' | 'inside' | 'over'>('over')
  const companyFor = (mine: number) => (c && salary ? salary * companyPays(c, mine / salary) : base.employer)
  const now = allowanceYear(pay, which, base.own, taxable, other), stay = Math.min(stays[which], now.months), canMix = base.cash > 0 || !!onCash
  const then = allowanceYear(pay, which, own, taxable, other, Math.abs(own - base.own) < 0.01 ? base.employer : companyFor(own), { stay, cash: base.cash })
  const setStay = (v: number, w = which) => { setStays({ ...stays, [w]: v }); setUsed(false) }
  const least = Math.min(saved.match ?? 0, base.own)
  const most = mostWithoutCharge(then, own)
  const pot = sum(items.filter((h) => h.type === 'Pension' && h.holder === pay.holder), (h) => h.value)
  const taxFreeLeft = (pot + now.total) * RULES.pensionTaxFree <= RULES.pensionTaxFreeMost
  const chargeRate = then.over > 0 ? then.charge / then.over : now.over > 0 ? now.charge / now.over : RULES.main[2]
  const worth = worthOf(now.taxable, chargeRate, saved.drawRate, taxFreeLeft)
  const cut = now.own - then.own, lost = now.employer - then.employer, cash = then.cash * worth.pay, hand = cut * worth.pay, charge = now.charge - then.charge
  const overall = hand + cash + charge - (cut + lost) * worth.inside
  const changed = Math.abs(cut) >= 1 || then.cash > 0
  const end = Math.max(then.total, now.total, then.allowance) * 1.05
  const past = pay.past.find((p) => p.year === picked)
  const spent = pay.past.length >= 3 && pay.past.slice(-3).every((p) => p.over > 0)
  const top = Math.ceil(base.own / 50) * 50, asWas = c ? whole(c.chosen) : money(base.own, show)
  const options = [['pay', 'Taken as pay', worth.pay], ['inside', 'Pension, within the allowance', worth.inside], ['over', 'Pension, over the allowance', worth.over]] as const
  const why = {
    pay: `Income Tax and National Insurance take ${pct(1 - worth.pay)} of the last £100 of pay.`,
    inside: `The full £100 goes in. Later it is taxed at ${pct(saved.drawRate)} ${taxFreeLeft ? 'on three quarters of it' : 'on all of it, because the pension is about to reach the tax-free cash limit'}.`,
    over: `The full £100 goes in, but a charge of ${pct(chargeRate)} is due for the same year. It is then taxed again when it comes out.`,
  }
  const { facts, list, pick: chosenPlan } = choicesOf(s).plans ?? startingPlans(), plans = { facts, list, pick: chosenPlan }, planned = paidInOf(sheet, facts, pay.holder)
  const put = (change: Partial<typeof saved>) => { const { match, drawRate, flexible, isa } = { ...saved, ...change }; actions.setTax({ match, drawRate, flexible, isa }) }
  return (
    <>
      <div class="head"><Title help="v-allowance">{pay.holder}’s pension allowance</Title><Pills label="Tax year" value={which} pick={setWhich} options={[['this', n.year], ['next', nextYear(n.year)]]} /></div>
      {onCash && <p class="note">{onCash === 'shown' ? `The newest payslip shows no pension payment, so the months still to come are counted as cash instead of pension.` : `Your sheet says ${pay.holder} has switched to cash instead of pension${c?.cash?.since != null ? ` on ${showDay(c.cash.since)}` : ''}. The newest payslip does not show it yet. The figures here count cash from the next one.`}{!base.cash && ' The sheet does not give the amount of cash, so none is counted.'}</p>}
      <section class="card stack">
        <div class="head"><div><p class="big">{then.over > 0 ? `${money(then.over, show)} over` : 'Within the allowance'}</p>
          <p class="mu">{then.over > 0 ? 'more going in than the allowance, on this estimate of income' : 'so no pension charge, on this estimate of income'}</p></div>
          <div class="row facts"><span><strong>{money(then.allowance, show)}</strong><span class="mu sm">allowance</span></span><span><strong>{money(then.total, show)}</strong><span class="mu sm">going in</span></span><span><strong>{money(then.charge, show)}</strong><span class="mu sm">tax charge</span></span></div></div>
        <div class="gauge" role="img" aria-label={`Going in is ${pct(then.total / Math.max(1, then.allowance))} of the allowance`}><i style={{ width: `${(then.employer / end) * 100}%`, background: 'var(--s1)' }} /><i style={{ width: `${(then.own / end) * 100}%`, background: 'var(--s3)' }} /><b style={{ left: `${(then.allowance / end) * 100}%` }} /></div>
        <div class="keys"><span><i style={{ background: 'var(--s1)' }} />Employer<strong>{money(then.employer, show)}</strong></span><span><i style={{ background: 'var(--s3)' }} />{pay.holder}<strong>{money(then.own, show)}</strong></span><span><i class="edge" />Allowance<strong>{money(then.allowance, show)}</strong></span></div>
        <label class="inline"><input type="checkbox" checked={saved.flexible} onChange={(ev) => put({ flexible: ev.currentTarget.checked })} />{pay.holder} has taken taxable money from a pension</label>
        {saved.flexible ? <p class="mu sm">So no more than {money(RULES.pension.flexible, true)} a year can go in without a charge, and nothing can be carried forward. In the year it starts, only payments made after the money was taken count, so this can overstate the first year. Taking only the tax-free lump sum does not lower the limit.</p> : spent ? <p class="mu sm">Nothing is carried forward, because the last three tax years were all over the allowance.</p> : <p class="mu sm">Any unused allowance from the last three tax years is not counted here. It could reduce the charge.</p>}
      </section>
      <div class="grid">
        <section class="card stack w3"><div class="head"><Title help="v-try">Try a change</Title><Reach to="screen" /></div>
          {canMix && now.months > 0 && <Slide help="k-stay" label="Months in the pension, then cash" value={stay} min={0} max={now.months} step={1} say={stay === 0 ? 'Cash throughout' : stay === now.months ? 'Pension throughout' : `${stay} pension, ${now.months - stay} cash`} set={(v) => setStay(v === now.months ? 12 : v)} />}
          {stay === 0 && canMix ? null : c && salary ? <Slide help="k-own" label={`${pay.holder} pays in, share of salary`} value={Math.round((own / salary) * 100)} min={0} max={Math.round(mostOf(c) * 100)} step={1} say={`${Math.round((own / salary) * 100)}%, ${money(own, show)} a month`} set={(v) => { setOwn(v === Math.round(c.chosen * 100) ? base.own : (salary * v) / 100); setUsed(false) }} />
            : <Slide help="k-own" label={`${pay.holder} pays in, a month`} value={own} min={0} max={top} step={10} say={money(own, show)} set={(v) => setOwn(Math.min(v, base.own))} />}
          <Slide help="k-taxable" label="Taxable pay for the year" value={taxable} min={Math.min(100_000, Math.floor(base.taxable / 5e3) * 5e3)} max={Math.max(600_000, Math.ceil(base.taxable / 1e5) * 1e5)} step={5_000} say={money(taxable, show)} set={(v) => setTaxable(v)} />
          <p class="mu sm">{n.likeLastYear ? 'Starts from pay so far, plus the same as last year for the months left.' : 'Starts from pay so far at the same monthly pace.'} {which === 'next' ? 'Next year is assumed to match this one.' : `A change now reaches ${then.months} more ${then.months === 1 ? 'payslip' : 'payslips'} in this tax year’s count.`}{canMix && ` This is pay with ${asWas} going into the pension all year. The app adds what a change frees up.`}</p>
          {canMix && stay < now.months && <p class="line split"><span>Cash instead of pension, a month<br /><span class="mu sm">before tax</span></span><strong>{money(base.cash, show)}</strong></p>}
          {stay === 0 && canMix ? null : c && salary ? <>
            <p class="line split"><span>The company adds, a month</span><strong>{money(companyFor(own), show)}</strong></p>
            <p class={own / salary < fullMatch(c) - 0.001 ? 'note warn' : 'mu sm'}>{whole(fullMatch(c))} is the least that gets the full company match.{own / salary < fullMatch(c) - 0.001 ? ' This is below it, so employer money is lost.' : ''} The steps are on the sheet’s Assumptions tab.</p></>
          : <><Amount label="Least you must pay in for the full employer amount, a month" value={saved.match} show={show} set={(v) => put({ match: v })} />
          {saved.match == null ? <p class="note warn">Ask payroll for this figure before cutting anything. Below it you could lose employer money, which is still worth having.</p> : own < least - 1 && <p class="note warn">This is below what you need for the full employer amount. The app has not taken off the employer money you would lose.</p>}</>}
          {(Math.abs(own - base.own) > 1 || taxable !== base.taxable || stay !== (onCash ? 0 : now.months)) && <div><button onClick={() => { setOwn(base.own); setTaxable(base.taxable); setStays({ this: onCash ? 0 : 12, next: onCash ? 0 : 12 }); setUsed(false) }}>Back to today’s figures</button></div>}
        </section>
        <section class="card stack w3"><Title help="v-result">{changed ? `What that does in ${then.year}` : 'Where the charge stops'}</Title>
          {changed && canMix && <p class="mu sm">Compared with {asWas} going into the pension throughout.</p>}
          {changed ? <div>
            <p class="line split"><span>More take-home pay</span><strong>{hand < 0 ? '-' : '+'}{money(Math.abs(hand), show)}</strong></p>
            {then.cash > 0 && <p class="line split"><span>Cash instead of pension<br /><span class="mu sm">{money(then.cash, show)} before tax</span></span><strong>+{money(cash, show)}</strong></p>}
            <p class="line split"><span>Less pension charge</span><strong>+{money(charge, show)}</strong></p>
            <p class="line split"><span>Less in the pension<br /><span class="mu sm">{money(cut + lost, show)} before tax{lost >= 1 ? `, ${money(lost, show)} of it from the company` : ''}. Worth this after tax</span></span><strong>-{money((cut + lost) * worth.inside, show)}</strong></p>
            <p class="line split"><strong>{overall >= 0 ? 'Better off by' : 'Worse off by'}</strong><strong>{money(Math.abs(overall), show)}</strong></p></div>
            : most == null ? <p>A change now is too late to reach this tax year. See {nextYear(n.year)}.</p>
              : then.over <= 0 ? <p>{pay.holder} can pay in up to {money(Math.min(most, 1e6), show)} a month from now with no charge, if income is as shown.</p>
                : most <= 0 ? <p>{which === 'this' ? 'What has already gone in, with the employer’s payments to come, is' : 'The employer’s payments are'} above the allowance{which === 'this' ? '' : ' by themselves'}. So all of {pay.holder}’s own {money(base.own, show)} a month is over it, at this income.</p>
                  : <p>{pay.holder} can pay in up to {money(most, show)} a month with no charge. The rest of the {money(base.own, show)} is over the allowance, at this income.</p>}
          {which === 'next' && canMix && <div class="stack tight"><p class="mu sm">Your plans count {money(planned, show)} a year going into this pension until retiring.</p>
            {Math.abs(planned - then.total) >= 1 && <div><button onClick={() => { actions.setPlans({ ...plans, facts: { ...plans.facts, paidIn: { ...plans.facts.paidIn, [pay.holder]: Math.round(then.total) } } }); setUsed(true) }}>Use {money(then.total, show)} in every plan</button></div>}
            {used && <p class="mu sm" role="status">Every plan now uses this. Clear the box under Planning, Details to go back to the sheet’s figure.</p>}</div>}
          {!changed && <p class="mu">Move “{pay.holder} pays in” to see what a smaller amount does.</p>}
        </section>
      </div>
      {c && salary && <Compare pay={pay} c={c} salary={salary} taxable={taxable} other={other} worth={worth} own={own} stay={which === 'next' ? stay : null} pick={(p, m) => { setOwn(p === c.chosen ? base.own : p ? salary * p : own); if (canMix) { setWhich('next'); setStay(m, 'next') } }} drawRate={saved.drawRate} show={show} />}
      <Fold help="v-hundred" title="What £100 of pay is worth after all tax" says={`Counts ${whole(saved.drawRate)} Income Tax when the pension is taken. Change it here`} reach="screen">
          <Pills label="Income Tax when the pension is taken" value={String(saved.drawRate)} pick={(v) => put({ drawRate: Number(v) })} options={RULES.main.map((r) => [String(r), `${Math.round(r * 100)}% later`] as const)} />
          <div>{options.map(([id, name, v]) => <button class={cost === id ? 'pick on' : 'pick'} aria-expanded={cost === id} onClick={() => setCost(id)}><span class="split"><span>{name}</span><strong>£{Math.round(v * 100)}</strong></span><i class="mini" style={{ width: `${Math.max(0, v) * 100}%`, background: id === 'pay' ? 'var(--s2)' : id === 'inside' ? 'var(--s1)' : 'var(--s4)' }} />{cost === id && <span class="mu sm">{why[id]}</span>}</button>)}</div>
          <p class="mu sm">Employer money over the allowance is worth £{Math.round(worth.employerOver * 100)} for each £100, and costs you no pay. The buttons set the Income Tax rate you expect when you take the pension. Growth is left out, because it is tax-free in a pension and in an ISA.</p></Fold>
        {pay.past.length > 0 && <Fold help="v-past" title="Over the allowance in earlier years" says="What went over each year, and the estimated charge">
          <Columns items={pay.past.map((p) => ({ id: p.year, name: p.year, value: p.over, label: show ? moneyShort(p.over, true) : '', say: money(p.over, show) }))} picked={picked} pick={setPicked} />
          {past && <div><p class="line split"><span>{past.year} allowance</span><strong>{money(past.allowance, show)}</strong></p><p class="line split"><span>Over by</span><strong>{money(past.over, show)}</strong></p><p class="line split"><span>Charge on the sheet’s estimate</span><strong>{money(past.charge, show)}</strong></p></div>}
          <p class="mu sm">From the sheet’s Pay tab. A charge goes on the tax return for its year. The scheme has to pay it from the pension only if more than {money(RULES.pension.most, true)} went in and you ask by 31 July in the year after the tax year ends. If less went in, it can choose to, and the tax is still due by 31 January. Pick an earlier year under Return to see what was declared.</p></Fold>}
    </>
  )
}

const thousands = (n: number) => `${n < 0 ? '-' : ''}£${(Math.abs(n) / 1000).toFixed(1)}k`
const mixName = (x: Choice) => (x.stay === 0 ? 'cash all year' : x.stay === 12 ? `${whole(x.own)} all year` : `${whole(x.own)} for ${x.stay} ${x.stay === 1 ? 'month' : 'months'}, then cash`)

/** "stay" is the months in the pension picked for next year, or null while this year is shown. */
function Compare({ pay, c, salary, taxable, other, worth, own, stay, pick, drawRate, show }: { pay: Pay; c: Choices; salary: number; taxable: number; other: number; worth: { pay: number; inside: number }; own: number; stay: number | null; pick: (p: number, months: number) => void; drawRate: number; show: boolean }) {
  const list = compareChoices(pay, c, salary, taxable, other, worth)
  const best = list.reduce((a, b) => (b.worth > a.worth + 1 ? b : a))
  const id = (p: number) => String(Math.round(p * 100))
  const name = (p: number) => (p === 0 && c.cash ? 'Cash' : `${id(p)}%`)
  const now = list.find((x) => id(x.own) === id(c.chosen)) ?? list[list.length - 1]
  const share = own > 0 ? own / salary : fullMatch(c)
  const here = c.cash ? (stay === 12 ? list.find((x) => id(x.own) === id(own / salary)) : stay === 0 ? list[0] : undefined) : list.find((x) => id(x.own) === id(own / salary))
  const shown = here ?? (c.cash && stay != null ? fullYear(pay, c, salary, taxable, other, worth, share, stay) : now)
  return (
    <>
      <section class="card stack"><Title help="v-percent">What each percentage is worth in a full year</Title>
        <p>{best.own === 0 ? (c.cash ? 'Cash all year comes out best' : 'Paying nothing in comes out best') : <><strong>{whole(best.own)}</strong> comes out best</>} on these figures{best.own !== now.own && <>, by <strong>{money(best.worth - now.worth, show)}</strong> a year over {whole(now.own)}</>}. This is after Income Tax, National Insurance, the pension charge and {whole(drawRate)} tax later, compared with {c.cash ? 'no pension and no cash' : 'paying nothing in'}.</p>
        <Columns items={list.map((x) => ({ id: id(x.own), name: name(x.own), value: x.worth, label: show ? thousands(x.worth) : '', say: money(x.worth, show) }))} picked={here ? id(here.own) : ''} pick={(p) => pick(Number(p) / 100, Number(p) ? 12 : 0)} />
        <div><p class="line split"><span>{shown.stay === 0 ? 'With cash all year' : `At ${mixName(shown)}`}, {pay.holder} pays</span><strong>{money(shown.mine, show)}</strong></p><p class="line split"><span>The company pays</span><strong>{money(shown.company, show)}</strong></p>{c.cash && <p class="line split"><span>Cash before tax</span><strong>{money(shown.cash, show)}</strong></p>}<p class="line split"><span>Pension charge</span><strong>{money(shown.charge, show)}</strong></p><p class="line split"><span>Worth after all tax</span><strong>{money(shown.worth, show)}</strong></p></div>
        {!c.cash && <p class="mu sm">Any cash the company offers instead of a pension is not counted. To beat {whole(best.own)}, it would need to be more than about {money(best.worth / worth.pay, show)} a year before tax, or {pct(best.worth / worth.pay / (salary * 12))} of salary.</p>}</section>
      {c.cash && <Mix {...{ pay, c, salary, taxable, other, worth, stay, pick, show }} share={share} />}
    </>
  )
}

/** Pension for the first months of the tax year, then cash for the rest. */
function Mix({ pay, c, salary, taxable, other, worth, share, stay, pick, show }: { pay: Pay; c: Choices; salary: number; taxable: number; other: number; worth: { pay: number; inside: number }; share: number; stay: number | null; pick: (p: number, months: number) => void; show: boolean }) {
  const { best, free } = useMemo(() => bestMix(pay, c, salary, taxable, other, worth), [pay, c, salary, taxable, other, worth.pay, worth.inside])
  const list = Array.from({ length: 13 }, (_, m) => fullYear(pay, c, salary, taxable, other, worth, share, m))
  const top = list.reduce((a, b) => (b.worth > a.worth + 1 ? b : a))
  const same = best.own === free.own && best.stay === free.stay
  const on = (x: Choice) => stay === x.stay && (x.stay === 0 || Math.abs(share - x.own) < 0.001)
  const offer = (x: Choice, title: string, more: string) => (
    <button class={on(x) ? 'pick on' : 'pick'} aria-pressed={on(x)} onClick={() => pick(x.own, x.stay)}><span class="split"><span>{title}: {mixName(x)}</span><strong>{money(x.worth, show)}</strong></span><i class="mini" style={{ width: `${Math.max(0, x.worth / best.worth) * 100}%`, background: 'var(--s1)' }} /><span class="mu sm">{more}</span></button>)
  return (
    <section class="card stack"><Title help="v-months">Pension for some months, then cash</Title>
      <p>The first months use up the allowance and collect the company’s money. Cash then avoids the charge. Tap one to try it above.</p>
      <div>{offer(best, same ? 'Best' : 'Highest', best.over > 0 ? `${money(best.over, show)} over the allowance, with a charge of ${money(best.charge, show)} already taken off. The charge has to go on a tax return.` : 'No pension charge.')}
        {!same && offer(free, 'Best with no charge', `${money(best.worth - free.worth, show)} a year less, and nothing extra to report.`)}</div>
      <p class="mu">Months at {whole(share)} before changing to cash:</p>
      <Columns items={list.map((x) => ({ id: String(x.stay), name: String(x.stay), value: x.worth, label: show && x === top ? thousands(x.worth) : '', say: `${mixName(x)}, ${money(x.worth, show)}` }))} picked={stay == null ? '' : String(stay)} pick={(m) => pick(share, Number(m))} />
      <p class="mu sm">This counts April as the first month. Check with the company first: many let you change only once a tax year, and may put you back into the pension each April.</p></section>
  )
}

function Ways({ sheet, items, people, year, show }: { sheet: Sheet; items: Valued[]; people: string[]; year: string; show: boolean }) {
  const [asked] = useState(useStore().aim.way ?? ''), here = useArrive<HTMLButtonElement>()
  const [open, setOpen] = useState(asked)
  const list = useMemo(() => waysToSave(sheet, items, people, yearEnd(nextYear(year))), [sheet, items, year])
  const most = Math.max(...list.map((w) => w.saves), 1)
  const e = earnings(sheet, people)
  const unknown = people.filter((p) => !e[p].dividends)
  if (!list.length) return null
  return (
    <section class="card stack"><Title help="v-ways">Other ways to pay less tax</Title><p class="mu">Estimated tax saved in {nextYear(year)}, largest first. Tap one to see how it works and what to check.</p>
      <div>{list.map((w) => <button key={w.id} ref={w.id === asked ? here : undefined} class={open === w.id ? 'pick on' : 'pick'} aria-expanded={open === w.id} onClick={() => setOpen(open === w.id ? '' : w.id)}>
        <span class="split"><span>{w.title}{w.kind === 'inheritance' && <> <span class="tag plain">Inheritance Tax</span></>}</span><strong>{money(w.saves, show)}</strong></span><i class="mini" style={{ width: `${(w.saves / most) * 100}%`, background: w.kind === 'yearly' ? 'var(--s3)' : 'var(--s4)' }} />
        {open === w.id && <span class="mu sm">{w.how}</span>}{open === w.id && <span class="mu sm"><strong>Check:</strong> {w.check}</span>}</button>)}</div>
      {unknown.length > 0 && <p class="mu sm">The sheet has no dividend figures for {unknown.join(' or ')}, so {unknown.length > 1 ? 'their' : 'that person’s'} tax may be a little higher than used here.</p>}</section>
  )
}

function Isa({ people, year, day, show }: { people: string[]; year: string; day: Day; show: boolean }) {
  const s = useStore()
  const saved = { ...NOTHING, ...choicesOf(s).tax }
  const paid: Record<string, number> = saved.isa.year === year ? saved.isa.paid : {}
  const last = yearEnd(year)
  const set = (p: string, n: number | null) => { const next = { ...paid }; if (n == null) delete next[p]; else next[p] = n; actions.setTax({ match: saved.match, drawRate: saved.drawRate, flexible: saved.flexible, isa: { year, paid: next } }) }
  return (
    <section class="card stack"><div class="head"><Title help="v-isa">ISA allowance for {year}</Title><span class="tag">{daysAway(last, day)} left</span></div>
      <p class="mu">Up to {money(RULES.isaYearly, true)} each by {showDay(last)}. It cannot be carried forward. Type what each of you has paid in since 6 April, not counting transfers.</p>
      <div class="fields">{people.map((p) => <div class="stack tight"><Amount label={`${p} has paid in`} value={paid[p] ?? null} show={show} set={(n) => set(p, n)} />
        {paid[p] != null && <><div class="span" role="img" aria-label={`${pct(Math.min(1, paid[p] / RULES.isaYearly))} used`}><i style={{ width: `${Math.min(1, paid[p] / RULES.isaYearly) * 100}%` }} /></div>
          <span class="mu sm">{paid[p] > RULES.isaYearly ? 'More than the allowance. Check with the provider.' : `${money(RULES.isaYearly - paid[p], show)} still to use`}</span></>}</div>)}</div></section>
  )
}
