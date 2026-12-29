import type { Day } from './format'
import { latest } from './pay'
import type { Sheet } from './sheet'
import { personalTax, RULES } from './tax'
import { sum, totalOf, type Valued } from './wealth'

/** One way to pay less tax. "saves" is an estimate for a full year from April 2027, by itself. */
export interface Way { id: string; title: string; saves: number; kind: 'yearly' | 'inheritance'; how: string; check: string }
export interface Earns { other: number; interest: number; dividends: number }

const bill = (e: Earns) => { const t = personalTax(e); return t.income + t.gains }

/** Taxable income for each person: pay, interest at today's balances and rates, and dividends from the newest full tax year. */
export function earnings(sheet: Sheet, people: string[]): Record<string, Earns> {
  const t = sheet.taxReturns
  return Object.fromEntries(people.map((p) => {
    const line = t?.people.find((x) => x.name === p)?.lines.find((l) => /^total taxable dividends$/i.test(l.label))
    const numbers = (line?.values ?? []).filter((v): v is number => typeof v === 'number')
    return [p, {
      other: sheet.pay?.holder === p ? latest(sheet.pay).taxable : 0,
      interest: sum(t?.interest.rows.filter((r) => r.holder === p) ?? [], (r) => r.estimate ?? 0),
      dividends: numbers.length ? Math.max(...numbers.slice(-2)) : 0,
    }]
  }))
}

/** Interest-paying accounts outside an ISA that are free to move by the given day, best rate first. */
export const movable = (items: Valued[], holder: string, by: Day) =>
  items.filter((h) => h.holder === holder && (h.type === 'Savings' || h.type === 'GIA') && (h.rate ?? 0) > 0 && h.value > 0 && (h.matures == null || h.matures <= by)).sort((a, b) => b.rate! - a.rate!)

export function waysToSave(sheet: Sheet, items: Valued[], people: string[], endOfNextYear: Day): Way[] {
  const earns = earnings(sheet, people)
  const now = Object.fromEntries(people.map((p) => [p, bill(earns[p])]))
  const out: Way[] = []
  for (const p of people) {
    let room = RULES.isaYearly, interest = 0
    for (const h of movable(items, p, endOfNextYear)) { const part = Math.min(room, h.value); interest += part * h.rate!; room -= part }
    interest = Math.min(interest, earns[p].interest)
    if (interest > 0) out.push({ id: `isa-${p}`, title: `Move ${p}’s taxed savings into an ISA`, kind: 'yearly', saves: now[p] - bill({ ...earns[p], interest: earns[p].interest - interest }),
      how: `Interest in an ISA is tax-free. This assumes £20,000 moves, taken from ${p}’s best-paying savings that are free to move by April 2028, and earns the same rate in the ISA. Another £20,000 can move each tax year, so the saving can build up.`, check: 'Cash ISAs often pay a different rate. A fixed account usually has to mature first.' })
  }
  const [high, low] = [...people].sort((a, b) => earns[b].other - earns[a].other)
  if (low && earns[high].other > 0) {
    const both = now[high] + now[low]
    const move = (k: 'interest' | 'dividends') => both - bill({ ...earns[high], [k]: 0 }) - bill({ ...earns[low], [k]: earns[low][k] + earns[high][k] })
    out.push({ id: 'interest', title: `Hold ${high}’s taxed savings in ${low}’s name`, kind: 'yearly', saves: move('interest'),
      how: `${high} pays a higher rate on interest than ${low} would.`, check: `The money has to become ${low}’s outright. Check the £120,000 protection limit for each person at each bank.` })
    out.push({ id: 'dividends', title: `Hold dividend-paying shares in ${low}’s name`, kind: 'yearly', saves: move('dividends'),
      how: `Dividends would be taxed at ${low}’s rate. Moving shares between spouses or civil partners who live together is normally free of Capital Gains Tax.`, check: `The shares have to become ${low}’s outright, and ${low} takes on their original cost.` })
  }
  for (const p of people) {
    const held = items.filter((h) => h.holder === p && h.type !== 'ISA' && h.type !== 'Pension' && h.type !== 'VCT' && h.paidIn != null && h.value > 0)
    const gain = totalOf(held) - sum(held, (h) => h.paidIn!)
    const taxable = earns[p].other + earns[p].interest + earns[p].dividends
    if (gain > 0) out.push({ id: `gains-${p}`, title: `Use ${p}’s yearly tax-free gains`, kind: 'yearly', saves: Math.min(gain, RULES.gainsFree) * (taxable > RULES.allowance + RULES.basicBand ? RULES.gains[1] : RULES.gains[0]),
      how: `Each person can make £3,000 of gains a tax year with no tax. It cannot be carried forward. This is the later tax avoided if the gain would have been taxed anyway.`, check: 'Buying the same investment again within 30 days cancels the effect, unless it is bought inside an ISA or by a spouse. Gains already made this tax year use the same allowance. A loss can be set against gains, but has to be claimed within four years of the end of that tax year.' })
    if (earns[p].other === 0 && people.length > 1) out.push({ id: `small-${p}`, title: `Pay £2,880 a year into a pension for ${p}`, kind: 'yearly', saves: RULES.smallPension.gross - RULES.smallPension.net,
      how: `Someone under 75 with no earnings can still get tax relief on this much. The pension provider adds £720, making £3,600.`, check: 'Normally a quarter comes out tax-free and the rest is taxed as income. From April 2028 the earliest age to take it is normally 57.' })
  }
  const estate = totalOf(items.filter((h) => h.type !== 'Pension')) + (sheet.home ?? 0)
  if (estate > RULES.nilBand * people.length + RULES.homeBand * people.length) out.push({ id: 'gifts', title: 'Use the £3,000 yearly gift allowance', kind: 'inheritance', saves: RULES.giftYearly * people.length * RULES.estateRate,
    how: `Each of you can give £3,000 a tax year that leaves your estate at once, with no seven-year wait. Last year’s can also be used if it was not.`, check: 'This cuts Inheritance Tax later, not your tax this year. Separate gifts of up to £250 each to other people, and some wedding gifts, are free too. Larger gifts are under Planning, Inheritance.' })
  return out.filter((w) => w.saves >= 1).sort((a, b) => (a.kind === b.kind ? b.saves - a.saves : a.kind === 'yearly' ? -1 : 1))
}
