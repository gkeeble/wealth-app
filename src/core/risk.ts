import type { Access, Mix, RiskChoices } from './appdata'
import type { Day } from './format'
import type { Sheet } from './sheet'
import { sum, totalOf, type Valued } from './wealth'

/** FSCS limit for each person with each authorised bank, from 1 December 2025. */
export const FSCS_LIMIT = 120_000
export const FSCS_SOURCE = 'https://www.fscs.org.uk/what-we-cover/banks-building-societies-credit-unions/deposit-limit/'

export const startingChoices = (): Omit<RiskChoices, 'at'> => ({
  limits: { company: 0.1, dollars: 0.5, locked: 0.6, bank: FSCS_LIMIT }, mix: {}, access: {}, banks: {},
})

const isCash = (h: Valued) => h.assetClass === 'Cash savings'
const isCompany = (h: Valued) => h.type === 'Shares'
/** NS&I is backed by the Treasury, not by the FSCS, so its limit does not apply. */
const isTreasury = (h: Valued) => /^ns\s*&\s*i$/i.test(h.institute)

/** Savings platforms pass money on to a bank, which is then named as the account. */
const PLATFORMS = /^(raisin|hl|hargreaves lansdown|flagstone|aj bell|insignis|akoni|moneybox)$/i
export function bankOf(h: Valued, choices: Pick<RiskChoices, 'banks'>) {
  const chosen = choices.banks[h.key]?.trim()
  if (chosen) return chosen
  if (!PLATFORMS.test(h.institute)) return h.institute
  return h.account.replace(/\s+-\s+.*$/, '').replace(/\s+\d+\s*d(ays?)?\s+notice.*$/i, '').replace(/\s+savings$/i, '').trim()
}

export function byBank(items: Valued[], choices: Pick<RiskChoices, 'banks'>) {
  const rows = new Map<string, { holder: string; bank: string; value: number }>()
  for (const h of items) {
    if (!isCash(h) || h.value <= 0 || isTreasury(h)) continue
    const bank = bankOf(h, choices)
    const id = `${h.holder}|${bank.toLowerCase()}`
    const row = rows.get(id) ?? { holder: h.holder, bank, value: 0 }
    row.value += h.value
    rows.set(id, row)
  }
  return [...rows.values()].sort((a, b) => b.value - a.value)
}

/** What a holding is made of. Undefined parts are not known, and are never guessed. */
export const insideOf = (h: Valued, sheet: Pick<Sheet, 'inside'>) => sheet.inside.find((x) => x.holder === h.holder && x.account.toLowerCase() === h.account.toLowerCase())
/** A figure typed in the app comes before the sheet's. */
export function mixOf(h: Valued, choices: Pick<RiskChoices, 'mix'>, sheet: Pick<Sheet, 'shareCost' | 'inside'>): Mix {
  if (isCash(h)) return { shares: 0, bonds: 0, dollars: 0 }
  const set = choices.mix[h.key] ?? {}, from = insideOf(h, sheet)
  // The share pool tab prices the company shares in dollars.
  if (isCompany(h)) return { shares: 1, bonds: 0, dollars: set.dollars ?? from?.dollars ?? (sheet.shareCost != null ? 1 : undefined) }
  return { shares: set.shares ?? from?.shares, bonds: set.bonds ?? (set.shares == null ? from?.bonds : undefined), dollars: set.dollars ?? from?.dollars }
}
export const needsMix = (h: Valued) => !isCash(h) && !isCompany(h) && h.value > 0

export type Reach = Access | 'unknown'
export function reachOf(h: Valued, choices: Pick<RiskChoices, 'access'>, sheet: Pick<Sheet, 'vct'>, day: Day): Reach {
  const chosen = choices.access[h.key]
  if (chosen) return chosen
  const until = h.type === 'VCT' ? sheet.vct?.holdUntil : h.matures
  if (until != null) return until <= day ? 'days' : until - day <= 365 ? 'year' : 'later'
  if (h.type === 'Pension' || h.type === 'VCT' || h.type === 'Trust') return 'unknown'
  if (isCash(h)) {
    if (/\bnotice\b/i.test(h.account)) return 'year'
    if (/\bfixed\b/i.test(h.account)) return 'unknown'
  }
  return 'days'
}

/** Without a bond figure, everything that is not in shares counts as bonds. */
export const bondsIn = (m: Mix) => (m.shares == null ? undefined : m.bonds ?? 1 - m.shares)

export interface Falls { market: number; bond: number; company: number; dollar: number }
export function stress(items: Valued[], choices: RiskChoices | Omit<RiskChoices, 'at'>, sheet: Sheet, f: Falls) {
  const rows = items.filter((h) => h.value > 0).map((h) => {
    const m = mixOf(h, choices, sheet)
    // Without a dollar figure the fall in its shares still counts, and the screen says the dollar part is missing.
    const known = m.shares != null, noDollars = known && m.dollars == null
    const fall = isCompany(h) ? f.company : (m.shares ?? 0) * f.market + (bondsIn(m) ?? 0) * f.bond
    return { h, known, noDollars, loss: known ? h.value * (1 - (1 - fall) * (1 - (m.dollars ?? 0) * f.dollar)) : 0 }
  })
  const untested = rows.filter((r) => !r.known).map((r) => r.h)
  return { rows, loss: sum(rows, (r) => r.loss), noDollars: rows.filter((r) => r.noDollars).map((r) => r.h), untested, untestedValue: totalOf(untested) }
}

export function measures(items: Valued[], choices: Omit<RiskChoices, 'at'>, sheet: Sheet, day: Day) {
  const total = totalOf(items) || 1
  const company = items.filter(isCompany).sort((a, b) => b.value - a.value)[0]
  const mixes = items.filter((h) => h.value > 0).map((h) => ({ h, m: mixOf(h, choices, sheet) }))
  const reach = (r: Reach) => totalOf(items.filter((h) => reachOf(h, choices, sheet, day) === r))
  return {
    company: { name: company?.assetClass ?? '', share: (company?.value ?? 0) / total },
    dollars: { share: sum(mixes, (x) => x.h.value * (x.m.dollars ?? 0)) / total, unknown: sum(mixes, (x) => (x.m.dollars == null ? x.h.value : 0)) / total },
    locked: { share: reach('later') / total, unknown: reach('unknown') / total },
    reach: (['days', 'year', 'later', 'unknown'] as Reach[]).map((r) => ({ reach: r, value: reach(r), share: reach(r) / total })),
    banks: byBank(items, choices),
  }
}
