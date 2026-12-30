import { useState } from 'preact/hooks'
import { daysAway, money, moneyShort, pct, showDay } from '../core/format'
import { giftForm, homeForm } from '../core/edit'
import { ageOn, homeOf } from '../core/plan'
import { useStore } from '../core/store'
import { bandsNow, estateTax, RULES, sevenOn } from '../core/tax'
import { totalOf } from '../core/wealth'
import { Columns } from './charts'
import { Edit } from './edit'
import { Pills } from './parts'
import { Amount, Slide, type PlanView } from './planning'
import { Ask, Title } from './help'
import { SpareIncome } from './spare'

const CHANGE = Date.UTC(2027, 3, 6) / 86_400_000

export function Inheritance({ v }: { v: PlanView }) {
  const { raw } = useStore().vault
  const { plan, plans: { facts }, result, items, sheet, day, show, people, setPlan, setFacts, worker } = v
  const [when, setWhen] = useState<'now' | 'after' | 'end'>(day < CHANGE ? 'after' : 'end')
  const [age, setAge] = useState('')
  const pensions = totalOf(items.filter((h) => h.type === 'Pension'))
  const homeValue = homeOf(sheet, facts)
  const home = Math.max(0, (homeValue ?? 0) - facts.debts), homeOut = facts.toChildren ? home : 0
  const counted = sheet.gifts.filter((g) => !g.exempt)
  const at = when === 'now' ? day : Math.max(day, CHANGE)
  const today = estateTax({ assets: totalOf(items) - pensions + home - homeOut, home: homeOut, pension: when === 'now' && day < CHANGE ? 0 : pensions, gifts: counted.map((g) => ({ amount: g.amount, years: (at - g.day) / 365.25 })), nilBands: people.length, homeBands: people.length }, bandsNow())
  const end = when === 'end'
  const e = end ? result.end.estate : today
  const pension = end ? result.end.pension : when === 'now' && day < CHANGE ? 0 : pensions
  const outside = end ? 0 : pensions - pension
  const oldEnough = end ? result.end.age >= 75 : people.some((p) => ageOn(facts.born[p], day)! >= 75)
  const heirs = end ? result.end.heirsTax : oldEnough ? Math.max(0, pension - e.pensionTax) * facts.heirRate : 0
  const tax = e.tax + e.giftTax
  const family = e.value + outside - tax - heirs
  const all = Math.max(e.value + outside, 1)
  const flow = [['Reaches your family', family, 'var(--s3)'], ['Inheritance Tax', tax, 'var(--s2)'], ['Income Tax on the pension', heirs, 'var(--s4)']] as const
  const who = result.end.who
  const ages = [75, 80, 85, 90, 95, 100].filter((a) => a > ageOn(facts.born[who], day)! + 2)
  const byAge = ages.map((a) => ({ a, r: v.run({ lives: { ...plan.lives, [who]: a } }) }))
  const chosen = byAge.find((x) => String(x.a) === age)
  const steps = [['Savings and investments', e.value - pension - (end ? result.end.home : home)], ['Pensions', pension], ['Home, after debts', end ? result.end.home : home]] as [string, number][]
  return (
    <>
      <Pills label="When" value={when} pick={setWhen} options={[...(day < CHANGE ? [['now', 'Today'], ['after', 'From April 2027']] as const : [['after', 'Today']] as const), ['end', 'End of this plan']]} />
      <section class="card head"><div><div class="titled"><p class="big">{money(tax, show)}</p><Ask id="h-total" /></div><p class="mu">Inheritance Tax {end ? `when ${who} dies at ${result.end.age}, in today’s money` : 'if you both died with what you have now'}</p></div>
        <div class="row facts"><span><strong>{pct(tax / all)}</strong><span class="mu sm">of what you leave</span></span><span><strong>{money(family, show)}</strong><span class="mu sm">reaches your family</span></span></div></section>
      {homeValue == null && <p class="note warn">Your home is not included. Add its value below, because it changes both the tax and the allowances.</p>}
      <div class="grid">
        <section class="card stack w3"><Title help="h-flow">Where it goes</Title>
          <div class="flow" role="img" aria-label={flow.map(([n, x]) => `${n} ${pct(x / all)}`).join(', ')}>{flow.filter(([, x]) => x > 0).map(([n, x, c]) => <i key={n} style={{ width: `${(x / all) * 100}%`, background: c }} />)}</div>
          <div class="keys one">{flow.filter(([, x]) => x > 0).map(([n, x, c]) => <span><i style={{ background: c }} />{n}<strong>{money(x, show)}</strong><span class="mu">{pct(x / all)}</span></span>)}</div>
          {outside > 0 && <p class="mu sm">Before 6 April 2027 most unused pensions are outside Inheritance Tax. After that they count.</p>}</section>
        <section class="card stack w3"><Title help="h-steps">How the tax is worked out</Title>
          <div>{steps.filter(([, x]) => Math.abs(x) >= 1).map(([n, x]) => <p class="line split"><span>{n}</span><strong>{money(x, show)}</strong></p>)}
            <p class="line split"><span>Tax-free band{people.length > 1 && ', both of you'}<br /><span class="mu sm">{e.giftsCounted > 0 ? `After ${money(e.giftsCounted, show)} of gifts in the last seven years` : 'No recent gifts use it'}</span></span><strong>-{money(e.nil, show)}</strong></p>
            <p class="line split"><span>Home allowance<br /><span class="mu sm">{homeValue == null ? 'Needs a home value' : !facts.toChildren ? 'Only if it goes to children or grandchildren' : e.homeLost > 0 ? `Reduced by ${money(e.homeLost, show)}, because the total is above £2 million` : 'In full'}</span></span><strong>{e.homeBand > 0 && '-'}{money(e.homeBand, show)}</strong></p>
            <p class="line split"><span>Taxable</span><strong>{money(e.taxable, show)}</strong></p>
            <p class="line split"><span>Tax at {pct(RULES.estateRate).replace('.0', '')}{e.giftTax > 0 && ', plus tax on gifts'}</span><strong>{money(tax, show)}</strong></p></div></section>
      </div>
      <div class="grid">
        <section class="card stack w3"><Title help="h-ages">If {who} lives to a different age</Title>
          <Columns items={byAge.map(({ a, r }) => { const t = r.end.estate.tax + r.end.estate.giftTax; return { id: String(a), name: String(a), value: t, label: show ? moneyShort(t, true) : '', say: money(t, show) } })} picked={age} pick={(a) => setAge(a === age ? '' : a)} />
          {chosen ? <div><p class="split"><span>Inheritance Tax at {chosen.a}</span><strong>{money(chosen.r.end.estate.tax + chosen.r.end.estate.giftTax, show)}</strong></p><p class="split"><span>Left at the end</span><strong>{money(chosen.r.end.left, show)}</strong></p><p class="split"><span>Reaches your family</span><strong>{money(chosen.r.end.family, show)}</strong></p>{chosen.r.end.who !== who && <p class="mu sm">Here {chosen.r.end.who} is the last to die, at {chosen.r.end.age}.</p>}</div>
            : <p class="mu sm">Inheritance Tax in today’s money, using this plan’s spending and growth. Tap an age.</p>}</section>
        <section class="card stack w3"><Title help="h-change">Try a change</Title>
          <Slide help="k-gift" label="Give to family" value={plan.gift} min={0} max={1_000_000} step={25_000} say={plan.gift ? money(plan.gift, show) : 'Nothing extra'} set={(n, keep) => setPlan({ gift: n }, keep)} />
          <Slide help="k-gift-age" label={`When ${worker} is`} value={plan.giftAge} min={ageOn(facts.born[worker], day)!} max={90} step={1} say={String(plan.giftAge)} set={(n, keep) => setPlan({ giftAge: n }, keep)} />
          <Slide help="k-heirs" label="Income Tax your family would pay on an inherited pension" value={facts.heirRate * 100} min={0} max={45} step={5} say={pct(facts.heirRate).replace('.0', '')} set={(n, keep) => { if (keep) setFacts({ heirRate: n / 100 }) }} />
          <p class="mu sm">Gifts are part of the plan, so see “End of this plan” for their effect. A gift counts for seven years. Family pay Income Tax on an inherited pension when the owner died at 75 or over.</p></section>
      </div>
      <SpareIncome v={v} />
      <Gifts v={v} />
      <section class="card stack"><Title help="h-home">Your home and debts</Title>
        <div class="fields"><Amount label="Home value today" hint={facts.home == null && sheet.home != null ? '(from your sheet)' : ''} value={homeValue} show={show} set={(n) => setFacts({ home: n })} /><Amount label="Mortgage and other debts" value={facts.debts} show={show} set={(n) => setFacts({ debts: n ?? 0 })} />
          <label class="inline"><input type="checkbox" checked={facts.toChildren} onChange={(ev) => setFacts({ toChildren: ev.currentTarget.checked })} />The home goes to children or grandchildren</label></div>
        {raw && sheet.home != null && <Edit label="Update the value in your sheet" make={() => homeForm(raw, day)} saved={() => setFacts({ home: null })} />}
        <p class="mu sm">The app assumes your wills leave everything to each other first, that you are married or civil partners, and that the home keeps pace with inflation. The plan never sells the home to pay for spending. Other property is not included.</p></section>
    </>
  )
}

function Gifts({ v: { sheet, day, show } }: { v: PlanView }) {
  const { raw } = useStore().vault
  const [open, setOpen] = useState(-1)
  const live = sheet.gifts.filter((g) => !g.exempt && sevenOn(g.day) > day), exempt = sheet.gifts.filter((g) => g.exempt)
  return (
    <section class="card stack"><Title help="h-gifts">Gifts and the seven-year rule</Title>
      {!sheet.gifts.length && <p class="mu">No gifts were read from the sheet. If it has gift tabs, press Refresh on Overview.</p>}
      <div>{live.map((g, i) => { const end = sevenOn(g.day), gone = Math.min(1, Math.max(0, (day - g.day) / (end - g.day))); const years = Math.floor(gone * 7); return (
        <button class={open === i ? 'pick on' : 'pick'} aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}><span class="split"><span><strong>{g.to}</strong> {g.item}</span><strong>{money(g.amount, show)}</strong></span>
          <span class="seven" role="img" aria-label={`${pct(gone)} of seven years passed`}>{Array.from({ length: 7 }, (_, n) => <i key={n}><b style={{ width: `${Math.min(1, Math.max(0, gone * 7 - n)) * 100}%` }} /></i>)}</span>
          <span class="split mu sm"><span>{g.dateUnsure ? 'Only a year is given, so the latest date is used' : showDay(g.day)}</span><span>Clear on {showDay(end)}</span></span>
          {open === i && <span class="mu sm">Stops counting in {daysAway(end, day).toLowerCase()}. Until then it uses part of the tax-free band. Only gifts above that band are taxed, at {pct(RULES.estateRate * RULES.giftRate[years]).replace('.0', '')} for a gift this old.</span>}</button>) })}</div>
      {exempt.length > 0 && <details><summary>{exempt.length} {exempt.length === 1 ? 'gift' : 'gifts'} marked as regular gifts out of income</summary>{exempt.map((g) => <p class="line split"><span>{g.to}, {g.item}<br /><span class="mu sm">{showDay(g.day)}</span></span><strong>{money(g.amount, show)}</strong></p>)}
        <p class="mu sm">Left out of the tax, as the sheet marks them. HMRC decides after a death, so keep records showing they came from spare income.</p></details>}
      {sheet.notGifts.length > 0 && <details><summary>{sheet.notGifts.length} {sheet.notGifts.length === 1 ? 'entry' : 'entries'} kept for reference, not counted</summary>{sheet.notGifts.map((g) => <p class="line split"><span>{g.to}, {g.item}<br /><span class="mu sm">{showDay(g.day)}</span></span><strong>{money(g.amount, show)}</strong></p>)}
        <p class="mu sm">The sheet marks these as not a gift. Money in a <a href="https://www.gov.uk/child-trust-funds" target="_blank" rel="noreferrer">Child Trust Fund</a> belongs to the child. Anything paid into one is a gift in its own right, so list those payments as gifts.</p></details>}
      {raw && <Edit label="Add a gift" make={() => giftForm(raw, day)} />}
      <p class="mu sm">The £3,000 yearly allowance for gifts is not taken off, so the app may count slightly too much. Gifts are set against the last person to die, whoever made them.</p></section>
  )
}
