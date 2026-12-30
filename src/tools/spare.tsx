import { useMemo, useState } from 'preact/hooks'
import { money, showDay } from '../core/format'
import { BOTH, COSTS, giftKey, regularGifts, spareKey, spareOf, spareRecord, spareYears, type Cost, type SpareYear } from '../core/spare'
import { RULES } from '../core/tax'
import { Fold } from './fold'
import { Pills } from './parts'
import { Amount, type PlanView } from './planning'

const Out = ({ to, children }: { to: string; children: string }) => <a href={`https://www.gov.uk/${to}`} target="_blank" rel="noreferrer">{children}</a>

/** Tests regular gifts against the income they came from, one person and tax year at a time, because that is how HMRC looks at them. */
export function SpareIncome({ v }: { v: PlanView }) {
  const { plans: { facts }, sheet, items, day, show, people, worker, setFacts } = v
  const years = spareYears(sheet, day)
  const [year, setYear] = useState(years[0]), [who, setWho] = useState(worker)
  const s = spareOf(sheet, items, facts, who, year, day), key = spareKey(year, who), own = facts.spare?.[key]
  const all = regularGifts(sheet, year), unset = all.filter((g) => !facts.givers?.[giftKey(g)])
  const put = (change: SpareYear) => setFacts({ spare: { ...facts.spare, [key]: { ...own, ...change } } })
  const cost = (id: Cost, n: number | null) => { const costs = { ...own?.costs }; if (n == null) delete costs[id]; else costs[id] = n; put({ costs }) }
  // Decided once for each person and year, so the boxes do not close after the first one is filled in.
  const costsOpen = useMemo(() => s.costs == null, [key])
  const whole = Math.max(s.net, (s.costs ?? 0) + s.given, 1)
  const bar = [['Living costs', s.costs ?? 0, 'var(--s6)'], ['Regular gifts', s.given, 'var(--s4)'], [s.costs == null ? 'Not yet known' : 'Still spare', Math.max(0, s.net - (s.costs ?? 0) - s.given), s.costs == null ? 'var(--ln)' : 'var(--s3)']] as const
  const download = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob(['\ufeff', spareRecord(sheet, items, facts, people, day)], { type: 'text/csv' }))
    link.download = 'gifts-from-income.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
  }
  return (
    <Fold help="h-spare" title="Gifts from spare income" says="How much each of you could give from income, with a record for HMRC" reach="here">
      <p class="mu">Regular gifts out of income can be free of Inheritance Tax at once, with no seven-year wait. HMRC looks at each person and each tax year.</p>
      <div class="row">{people.length > 1 && <Pills label="Whose income" value={who} pick={setWho} options={people.map((p) => [p, p] as const)} />}
        <label class="inline">Tax year<select value={year} onChange={(e) => setYear(e.currentTarget.value)}>{years.map((y) => <option value={y}>{y}</option>)}</select></label></div>
      {s.room == null ? <p class="note warn">Add {who}’s living costs for {year} below to see how much is spare.</p>
        : s.room >= 0 ? <div><p class="mid">{money(s.room, show)}</p><p class="mu">{s.income.estimate ? 'more could be given this tax year from income, on these estimates' : `was still spare in ${year}, after living costs and regular gifts`}</p></div>
          : <p class="note warn">{who}’s living costs and regular gifts come to {money(-s.room, show)} more than income in {year}. {s.left! <= 0 ? 'On these figures, nothing was spare for gifts.' : 'Part of the gifts may still qualify.'}</p>}
      <div class="flow" role="img" aria-label={bar.map(([n, x]) => `${n} ${Math.round((x / whole) * 100)}%`).join(', ')}>{bar.filter(([, x]) => x > 0).map(([n, x, c]) => <i key={n} style={{ width: `${(x / whole) * 100}%`, background: c }} />)}</div>
      <div class="keys">{bar.filter(([, x]) => x > 0).map(([n, x, c]) => <span><i style={{ background: c }} />{n}<strong>{money(x, show)}</strong></span>)}</div>
      {s.room != null && s.room > 0 && s.income.estimate && <p class="mu sm">If the estate is taxed at {RULES.estateRate * 100}%, each £1,000 that qualifies saves your family about {money(1_000 * RULES.estateRate, true)}.</p>}

      <details><summary>{who}’s income after tax: {money(s.net, show)}</summary>
        {s.typed && <p class="mu sm">You typed this figure, so it is used instead of the lines below.</p>}
        {s.income.parts.map((p) => <p class="line split"><span>{p.name}</span><strong>{money(p.value, show)}</strong></p>)}
        <p class="line split"><span>Income Tax<br /><span class="mu sm">{s.income.estimate ? 'Estimate' : 'Tax taken from pay, plus an estimate for the rest'}</span></span><strong>-{money(s.income.tax, show)}</strong></p>
        {s.income.ni > 0 && <p class="line split"><span>National Insurance<br /><span class="mu sm">Estimate, at today’s rates</span></span><strong>-{money(s.income.ni, show)}</strong></p>}
        <p class="mu sm">{s.income.estimate ? 'A full year at today’s pay, balances and savings rates. ' : 'From the Tax Return and Dividends tabs. Interest inside ISAs is not on the sheet for past years. '}Growth on investments is not income. Any pension charge is not taken off. Pay can include shares that vested, so ask an adviser if those count.</p>
        <div class="fields"><Amount label="Use this figure instead" hint="(after tax)" value={own?.net ?? null} show={show} set={(n) => put({ net: n ?? undefined })} /></div></details>
      {s.income.missing.length > 0 && !s.typed && <p class="note warn">Income for {year} is not complete. The sheet has nothing for {s.income.missing.join(', ')}.</p>}

      <details key={key} open={costsOpen}><summary>{who}’s living costs: {s.costs == null ? 'not entered' : money(s.costs, show)}</summary>
        <p class="mu sm">Enter {who}’s share for {year}. These are the headings on HMRC’s form. If you do not want to split it, put the whole amount in the last box.</p>
        <div class="fields">{COSTS.map(([id, name]) => <Amount key={`${key}-${id}`} label={name} value={own?.costs?.[id] ?? null} show={show} set={(n) => cost(id, n)} />)}</div></details>

      <div><strong>Regular gifts in {year}</strong>
        {!all.length && <p class="mu">None are marked on your sheet. Use “Add a gift” under “Gifts already made” and say it is a regular gift from spare income.</p>}
        {all.map((g) => <div class="line split"><span>{g.to}, {g.item}<br /><span class="mu sm">{g.dateUnsure ? `By ${showDay(g.day)}` : showDay(g.day)}, {money(g.amount, show)}</span></span>
          <label class="sm">Given by <select aria-label={`Who gave ${g.item} to ${g.to}`} value={facts.givers?.[giftKey(g)] ?? ''} onChange={(e) => { const givers = { ...facts.givers }, k = giftKey(g); if (e.currentTarget.value) givers[k] = e.currentTarget.value; else delete givers[k]; setFacts({ givers }) }}>
            <option value="">Not set</option>{people.map((p) => <option value={p}>{p}</option>)}{people.length > 1 && <option value={BOTH}>Both, half each</option>}</select></label></div>)}
        {unset.length > 0 && <p class="note warn">{unset.length === 1 ? 'One gift has' : `${unset.length} gifts have`} no giver set, so {unset.length === 1 ? 'it is' : 'they are'} not counted for anyone.</p>}</div>

      <div><strong>What HMRC asks</strong><ol>
        <li>Was it <Out to="hmrc-internal-manuals/inheritance-tax-manual/ihtm14231">part of a normal habit</Out>? A regular pattern, or a written promise to give, helps to show this.</li>
        <li>Did it come <Out to="hmrc-internal-manuals/inheritance-tax-manual/ihtm14250">out of income</Out>, not savings? HMRC normally treats income kept for more than two years as savings.</li>
        <li>Was enough income left for <Out to="hmrc-internal-manuals/inheritance-tax-manual/ihtm14255">the usual standard of living</Out>?</li></ol></div>
      <div class="row"><button disabled={!show} onClick={download}>Save the record</button><span class="mu sm">{show ? 'A spreadsheet file with every year, for your family to keep with the will. It holds amounts and is not locked.' : 'Turn on Show values to save it.'}</span></div>
      <p class="mu sm">HMRC decides after a death, using <Out to="government/publications/inheritance-tax-gifts-and-other-transfers-of-value-iht403">form IHT403</Out>. This page tests the figures only. Check it again when income drops, such as at retirement.</p></Fold>
  )
}
