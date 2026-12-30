import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import type { Access, RiskChoices } from '../core/appdata'
import { money, pct, type Day } from '../core/format'
import { bankOf, bondsIn, byBank, FSCS_LIMIT, FSCS_SOURCE, insideOf, measures, mixOf, needsMix, reachOf, startingChoices, stress, type Reach } from '../core/risk'
import type { Sheet } from '../core/sheet'
import { actions, choicesOf, useStore } from '../core/store'
import { Meter } from './charts'
import { MoneyBox, Typed, useArrive } from './parts'
import { groupBy, totalOf, type Valued } from '../core/wealth'
import { Title } from './help'
import { openSale, sellable } from './sell'

const REACH: Record<Reach, string> = { days: 'Within days, after selling if needed', year: 'Within a year', later: 'Later than a year', unknown: 'Not known yet' }
type Choices = Omit<RiskChoices, 'at'>

function Check({ name, note, now, limit, state, full, act }: { act?: ComponentChildren; full?: [number, number]; name: string; note: string; now: string; limit: string; state: 'ok' | 'at' | 'over' | 'unsure' }) {
  const words = { ok: 'Within limit', at: 'At the limit', over: 'Over limit', unsure: 'Not fully known' }
  return <tr><th scope="row">{name}<span class="mu sm">{note}</span>{full && <Meter now={full[0]} limit={full[1]} over={state === 'over'} />}{act}</th><td data-l="Now"><strong>{now}</strong></td><td data-l="Your limit">{limit}</td><td data-l="Result"><span class={state === 'ok' ? 'tag good' : 'tag'}>{words[state]}</span></td></tr>
}

function Percent({ label, value, set, blank, hint }: { label: string; value: number | undefined; set: (v: number | undefined) => void; blank?: boolean; hint?: number }) {
  return (
    <span class="percent"><Typed type="number" inputMode="decimal" min="0" max="100" step="any" aria-label={label} placeholder={hint != null ? String(Math.round(hint * 1000) / 10) : blank ? '?' : ''} value={value == null ? '' : String(Math.round(value * 1000) / 10)}
      done={(t) => { if (t) set(Math.min(100, Math.max(0, Number(t))) / 100); else if (blank) set(undefined) }} />%</span>
  )
}

export function Risk({ items, sheet, day }: { items: Valued[]; sheet: Sheet; day: Day }) {
  const s = useStore()
  const show = s.show
  const [asked] = useState(s.aim.bank), here = useArrive<HTMLTableRowElement>()
  const c: Choices = choicesOf(s).risk ?? startingChoices()
  const save = (change: Partial<Choices>) => { const { limits, mix, access, banks } = { ...c, ...change }; actions.setRisk({ limits, mix, access, banks }) }
  const [f, setF] = useState({ market: 0.2, bond: 0.1, company: 0.3, dollar: 0.1 })
  const m = measures(items, c, sheet, day)
  const test = stress(items, c, sheet, f)
  const total = totalOf(items)
  const losses = groupBy(items, (h) => h.assetClass).map((g) => ({ name: g.name, loss: test.rows.filter((r) => r.h.assetClass === g.name).reduce((a, r) => a + r.loss, 0) })).filter((r) => r.loss > 0).sort((a, b) => b.loss - a.loss)
  const top = m.banks[0]
  const bankState = (v: number) => (v > c.limits.bank ? 'over' : v === c.limits.bank ? 'at' : 'ok')
  const share = (now: number, unknown: number, limit: number) => (now > limit ? 'over' : now + unknown > limit ? 'unsure' : 'ok')
  const mixes = items.filter(needsMix)
  const unsureReach = items.filter((h) => h.value > 0 && (c.access[h.key] || reachOf(h, c, sheet, day) === 'unknown'))
  const cash = items.filter((h) => byBank([h], c).length)

  return (
    <>
      <section class="card stack"><Title help="r-checks">Checks against your limits</Title>
        <table class="holdings"><thead><tr><th scope="col">Risk</th><th scope="col">Now</th><th scope="col">Your limit</th><th scope="col">Result</th></tr></thead><tbody>
          {m.company.share > 0 && <Check act={sellable(items, sheet) && <button class="link" onClick={openSale}>Plan a sale</button>} name="One company" note={m.company.name} full={[m.company.share, c.limits.company]} now={pct(m.company.share)} limit={pct(c.limits.company)} state={share(m.company.share, 0, c.limits.company)} />}
          <Check full={[m.dollars.share, c.limits.dollars]} name="US dollars" note={m.dollars.unknown > 0 ? `Not known for ${pct(m.dollars.unknown)} of the total` : 'Including inside funds'} now={`${m.dollars.unknown > 0 ? 'At least ' : ''}${pct(m.dollars.share)}`} limit={pct(c.limits.dollars)} state={share(m.dollars.share, m.dollars.unknown, c.limits.dollars)} />
          <Check full={[m.locked.share, c.limits.locked]} name="Money locked for over a year" note={m.locked.unknown > 0 ? `Not known for ${pct(m.locked.unknown)} of the total` : 'By maturity, holding period or your setting'} now={`${m.locked.unknown > 0 ? 'At least ' : ''}${pct(m.locked.share)}`} limit={pct(c.limits.locked)} state={share(m.locked.share, m.locked.unknown, c.limits.locked)} />
          {top && <Check full={show ? [top.value, c.limits.bank] : undefined} name="Savings with one bank" note={`${top.holder}, ${top.bank}`} now={money(top.value, show)} limit={money(c.limits.bank, true)} state={bankState(top.value)} />}
        </tbody></table>
        <details><summary>Change my limits</summary><div class="fields">
          {([['company', 'One company'], ['dollars', 'US dollars'], ['locked', 'Locked for over a year']] as const).map(([k, l]) => <label>{l}<Percent label={`${l} limit`} value={c.limits[k]} set={(v) => save({ limits: { ...c.limits, [k]: v! } })} /></label>)}
          <label>One bank, each person<MoneyBox value={c.limits.bank} done={(n) => { if (n != null) save({ limits: { ...c.limits, bank: n } }) }} /></label>
        </div><p class="mu sm">These start at example levels, not advice. Only the bank limit comes from a rule: the <a href={FSCS_SOURCE} target="_blank" rel="noreferrer">£120,000 protection limit</a> for each person with each authorised bank.</p></details>
      </section>

      <div class="grid">
        <section class="card stack w2"><Title help="r-falls">What if values fall?</Title>
          {([['market', 'Share markets'], ['bond', 'Bonds'], ['company', 'Company shares'], ['dollar', 'US dollar']] as const).map(([k, l]) => (
            <label><span class="split"><span>{l}</span><strong>{f[k] ? `-${Math.round(f[k] * 100)}%` : 'No fall'}</strong></span><input type="range" min="0" max="60" step="5" value={f[k] * 100} onInput={(e) => setF({ ...f, [k]: e.currentTarget.valueAsNumber / 100 })} /></label>))}
          <p class="mu sm">A test you set, not a forecast.</p></section>
        <section class="card stack w4"><div><p class="mid">{test.loss ? `-${money(test.loss, show)}` : 'No fall'}</p><p class="mu">{pct(total ? test.loss / total : 0)} of the total, leaving {money(total - test.loss, show)}</p></div>
          {losses.map((r) => <div><div class="split"><span>{r.name}</span><strong>-{money(r.loss, show)}</strong></div><div class="bar" style={{ width: `${(r.loss / losses[0].loss) * 100}%` }} /></div>)}
          {test.untested.length > 0 && <p class="note warn pad">{money(test.untestedValue, show)} ({pct(test.untestedValue / total)}) is left out, because the app does not know what is inside {test.untested.map((h) => h.account).join(', ')}. The real fall could be larger. Fill in the table below to include it.</p>}
          {f.dollar > 0 && test.noDollars.length > 0 && <p class="mu sm">No fall in the US dollar is counted for {test.noDollars.map((h) => h.account).join(', ')}, because how much is in dollars is not known.</p>}
        </section>
      </div>

      {mixes.length > 0 && <section class="card stack"><Title help="r-inside">What is inside your funds</Title>
        <p class="mu">The app reads these from the sheet’s Assumptions tab. You can also type them here from each provider’s latest fund list, and clearing a box goes back to the sheet. Leave a box empty if you do not know. If Bonds is empty, the app counts everything not in shares as bonds. Do not count funds hedged to pounds as US dollars.</p>
        <table class="holdings"><thead><tr><th scope="col">Holding</th><th scope="col">In shares</th><th scope="col">In bonds</th><th scope="col">In US dollars</th></tr></thead><tbody>
          {mixes.map((h) => { const mix = mixOf(h, c, sheet); const set = (x: object) => save({ mix: { ...c.mix, [h.key]: { ...c.mix[h.key], ...x } } }); return (
            <tr key={h.key}><th scope="row">{h.account}<span class="mu sm">{h.holder}{insideOf(h, sheet) ? c.mix[h.key] && Object.values(c.mix[h.key]).some((v) => v != null) ? ', changed in the app' : ', from your sheet' : ''}</span></th><td data-l="In shares"><Percent blank label={`${h.account}, share in shares`} value={mix.shares} set={(v) => set({ shares: v })} /></td><td data-l="In bonds"><Percent blank hint={bondsIn(mix)} label={`${h.account}, share in bonds`} value={mix.bonds} set={(v) => set({ bonds: v })} /></td><td data-l="In US dollars"><Percent blank label={`${h.account}, share in US dollars`} value={mix.dollars} set={(v) => set({ dollars: v })} /></td></tr>) })}
        </tbody></table></section>}

      <section class="card stack"><Title help="r-reach">How soon could you reach the money?</Title>
        {m.reach.filter((r) => r.value > 0).map((r) => <div><div class="split"><span>{REACH[r.reach]}</span><span><strong>{money(r.value, show)}</strong> <span class="mu">{pct(r.share)}</span></span></div><div class="bar" style={{ width: pct(r.share) }} /></div>)}
        {unsureReach.length > 0 && <div class="fields">{unsureReach.map((h) => <label key={h.key}>{h.account} ({h.holder})<select value={c.access[h.key] ?? ''} onChange={(e) => { const access = { ...c.access }; const v = e.currentTarget.value; if (v) access[h.key] = v as Access; else delete access[h.key]; save({ access }) }}>
          <option value="">Not known</option>{(['days', 'year', 'later'] as Access[]).map((r) => <option value={r}>{REACH[r]}</option>)}</select></label>)}</div>}
        <p class="mu sm">Fixed savings use their maturity date, and the VCT its holding period. Tax and charges for taking money out are not included.</p></section>

      {m.banks.length > 0 && <section class="card stack"><Title help="r-banks">Savings with each bank</Title>
        <table class="holdings"><thead><tr><th scope="col">Bank</th><th scope="col">Owner</th><th scope="col" class="n">Total</th><th scope="col">Against {money(c.limits.bank, true)}</th></tr></thead><tbody>
          {m.banks.map((b) => { const st = bankState(b.value); return <tr key={b.holder + b.bank} ref={b.holder + b.bank === asked ? here : undefined} class={b.holder + b.bank === asked ? 'here' : ''}><th scope="row">{b.bank}</th><td data-l="Owner">{b.holder}</td><td data-l="Total" class="n"><strong>{money(b.value, show)}</strong></td><td data-l="Result"><span class={st === 'ok' ? 'tag good' : 'tag'}>{st === 'ok' ? 'Within' : st === 'at' ? 'At the limit' : 'Over'}</span></td></tr> })}
        </tbody></table>
        {m.banks.some((b) => b.value === c.limits.bank) && <p class="note warn pad">Accounts at exactly the limit have no room for interest. If interest is added to the account, the balance goes over it.</p>}
        <p class="mu sm">Balances are as entered on the sheet, so interest built up since then is not included. NS&amp;I is left out because the Treasury backs it. The app cannot tell which banks share a licence, so check each one and give banks that share a licence the same name here.</p>
        <details><summary>Correct a bank name</summary><div class="fields">{cash.map((h) => <label key={h.key}>{h.account} ({h.holder})<Typed type="text" value={bankOf(h, c)} done={(t) => { const banks = { ...c.banks }; if (t) banks[h.key] = t; else delete banks[h.key]; save({ banks }) }} /></label>)}</div></details>
      </section>}
      <p class="mu sm">This view compares your holdings with limits you set. It does not recommend buying or selling. The protection limit of {money(FSCS_LIMIT, true)} was checked on 28 December 2026.</p>
    </>
  )
}
