import { money, pct } from '../core/format'
import { homeForm } from '../core/edit'
import { DEFAULT_LIFE, homeOf, incomesOf, paidInOf, payOf, takesCash } from '../core/plan'
import { useStore } from '../core/store'
import { RULES } from '../core/tax'
import { Edit } from './edit'
import { Reach } from './fold'
import { Title } from './help'
import { Typed } from './parts'
import { Amount, BirthMonths, Slide, type PlanView } from './planning'
import { Checked, RuleList } from './rules'

/** The facts every plan shares, in one place, so a change here is never mistaken for a change to one plan. */
export const Details = ({ v }: { v: PlanView }) => <><Gaps v={v} /><About v={v} /><Home v={v} /><How v={v} /></>

/** The last lines of each plan screen: what is missing, and where the rest is. */
export function Foot({ v, details }: { v: PlanView; details: () => void }) {
  const n = gapsOf(v).length
  return <p class="mu sm">These are estimates, not advice or a forecast. {n > 0 && `${n} ${n === 1 ? 'thing is' : 'things are'} not counted yet. `}<button class="link" onClick={details}>{n > 0 ? 'See what is missing and how this is worked out' : 'See how this is worked out'}</button></p>
}

function About({ v }: { v: PlanView }) {
  const { plans: { facts }, people, setFacts, show, sheet, day, worker } = v
  const incomes = incomesOf(sheet, facts), onCash = takesCash(sheet, worker)
  const put = (key: 'pay' | 'paidIn' | 'statePension', p: string, n: number | null) => { const next = { ...facts[key] }; if (n == null) delete next[p]; else next[p] = n; setFacts({ [key]: next }) }
  return (
    <section class="card stack"><div class="head"><Title help="n-about">What these plans know about you</Title><Reach to="every" /></div>
      <p class="mu">Balances, pensions and gifts come from your sheet. These extra details are kept in the app’s own file in your Drive.</p>
      <BirthMonths people={people} facts={facts} set={setFacts} />
      <div class="fields">
        <Amount label={`${worker}’s yearly pay`} hint={facts.pay[worker] == null ? '(from the Tax Return tab)' : ''} value={payOf(sheet, facts, worker, day)} show={show} set={(n) => put('pay', worker, n)} />
        <Amount label={`Paid into ${worker}’s pension each year until retiring`} hint={facts.paidIn[worker] == null && paidInOf(sheet, facts, worker) > 0 ? '(from the Pay tab)' : facts.paidIn[worker] == null && onCash ? '(none, on cash instead)' : '(from everyone)'} value={paidInOf(sheet, facts, worker) || null} show={show} set={(n) => put('paidIn', worker, n)} />
        {people.filter((p) => !sheet.pensions.some((x) => /^state pension$/i.test(x.name) && x.holder === p)).map((p) => <Amount label={`${p}’s State Pension a year`} hint="(from the GOV.UK forecast)" value={facts.statePension[p] ?? null} show={show} set={(n) => put('statePension', p, n)} />)}
        {incomes.filter((i) => !i.state).map((i) => <label key={`${i.holder}|${i.name}`}>{i.name}, paid from age (50 to 80)<Typed type="number" inputMode="numeric" min="50" max="80" step="1" placeholder="Not known" value={i.from ?? ''}
          done={(t) => { const startAge = { ...facts.startAge }, k = `${i.holder}|${i.name}`; if (t) startAge[k] = Math.min(80, Math.max(50, Math.round(Number(t)))); else delete startAge[k]; setFacts({ startAge }) }} /></label>)}
      </div>
    </section>
  )
}

function Home({ v }: { v: PlanView }) {
  const { plans: { facts }, sheet, day, show, setFacts } = v, { raw } = useStore().vault, homeValue = homeOf(sheet, facts)
  return (
    <section class="card stack"><div class="head"><Title help="h-home">Your home and family</Title><Reach to="every" /></div>
        <div class="fields"><Amount label="Home value today" hint={facts.home == null && sheet.home != null ? '(from your sheet)' : ''} value={homeValue} show={show} set={(n) => setFacts({ home: n })} /><Amount label="Mortgage and other debts" value={facts.debts} show={show} set={(n) => setFacts({ debts: n ?? 0 })} />
          <label class="inline"><input type="checkbox" checked={facts.toChildren} onChange={(ev) => setFacts({ toChildren: ev.currentTarget.checked })} />The home goes to children or grandchildren</label></div>
        <Slide help="k-heirs" label="Income Tax your family would pay on an inherited pension" value={facts.heirRate * 100} min={0} max={45} step={5} say={pct(facts.heirRate).replace('.0', '')} set={(n, keep) => { if (keep) setFacts({ heirRate: n / 100 }) }} />
        <p class="mu sm">Family pay Income Tax on an inherited pension when the owner died at 75 or over.</p>
        {raw && sheet.home != null && <Edit label="Update the value in your sheet" make={() => homeForm(raw, day)} saved={() => setFacts({ home: null })} />}
        <p class="mu sm">The app assumes your wills leave everything to each other first, that you are married or civil partners, and that the home keeps pace with inflation. The plan never sells the home to pay for spending. Other property is not included.</p></section>
  )
}

/** Says what is missing or assumed, so a result is never read as firmer than it is. */
function gapsOf(v: PlanView): string[] {
  const { plans: { facts }, sheet, people, worker } = v
  const incomes = incomesOf(sheet, facts)
  return [
    ...people.filter((p) => !incomes.some((i) => i.state && i.holder === p)).map((p) => `${p} has no State Pension entered, so none is counted.`),
    ...incomes.filter((i) => i.from == null).map((i) => `${i.name} has no start age, so it is not counted.`),
    ...(homeOf(sheet, facts) == null ? ['No home value is entered, so the home is left out of Inheritance Tax.'] : []),
    ...(payOf(sheet, facts, worker, v.day) > 0 && !paidInOf(sheet, facts, worker) ? [`Nothing is added to ${worker}’s pension or savings before retiring.${takesCash(sheet, worker) ? ` The sheet shows ${worker} on cash instead of pension, and that cash is not counted as saved. To plan for paying in again, see Tax, Pension payments.` : ''}`] : [`Any tax charge for paying more than the pension allowance is not taken off. See Tax, Pension payments.`]),
  ]
}

function Gaps({ v }: { v: PlanView }) {
  const list = gapsOf(v)
  return list.length ? <section class="card note stack"><Title help="n-gaps">Not counted yet</Title><ul>{list.map((t) => <li>{t}</li>)}</ul></section> : null
}

function How({ v: { plan, worker } }: { v: PlanView }) {
  return (
      <section class="card stack"><h2>How this is worked out</h2>
        <p class="mu">These are estimates, not advice or a forecast. Check pension withdrawals, gifts and wills with a regulated adviser before you act.</p>
        <details><summary>Show the assumptions</summary><ul class="mu">
          <li>All amounts are in today’s money. The plan starts at the nearest 6 April, with today’s balances.</li>
          <li>Apart from the market test, growth is the same every year: {pct(plan.growth)} above inflation for investments, {pct(plan.cash)} above for savings, with inflation at {pct(plan.inflation)}. Real markets move up and down.</li>
          <li>Tax follows the 2027/28 rules for England. Thresholds stay fixed until April {RULES.frozenUntil}, then the main ones rise with inflation.</li>
          <li>Until {worker} retires, pay covers your spending. Pay, future share awards and National Insurance are not modelled.</li>
          <li>Outside ISAs, 2% of the value of funds and shares is taxed as dividends each year. Gains are taxed when sold, using the “Paid in” cost on your sheet where there is one.</li>
          <li>A quarter of each pension withdrawal is tax-free unless you take that cash first, up to {money(RULES.pensionTaxFreeMost, true)} in total. Fixed savings and the VCT are treated as available when needed.</li>
          <li>An income for life uses example rates for average health, without a guarantee period in the sums. It is taxed as income and ends at death, or goes on at half for a joint one. The firm that pays it is taken to stay in business.</li>
          <li>Spending stays level in today’s money until the first death, unless you set a change later in life. Care costs are left out unless you add them, and no help from the council or the NHS is counted.</li>
          <li>State and work pensions keep pace with inflation, though the State Pension can rise faster. They stop at that person’s death. No survivor’s pension is counted.</li>
          <li>Each of you is taken to live to {DEFAULT_LIFE} unless you change it, and to leave everything to the other, as spouses or civil partners who are both long-term UK residents.</li>
        </ul>
        <Checked /><RuleList groups={['Income Tax', 'Taking a pension', 'Care costs', 'Inheritance Tax']} /></details></section>
  )
}
