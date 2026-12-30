import type { Day } from './format'
import type { Cell } from './sheet'

/** A figure, some words from the sheet such as "Not entered", or null when the cell is empty. */
export type Entry = number | string | null
export type Page = 'Main return' | 'Employment pages' | 'Foreign pages' | 'Capital gains pages' | 'Checks and estimates'
export const PAGES: Page[] = ['Main return', 'Employment pages', 'Foreign pages', 'Capital gains pages', 'Checks and estimates']
export interface TaxLine { label: string; where: string; page: Page; values: Entry[] }
export interface TaxPerson { name: string; years: string[]; lines: TaxLine[]; missing: Entry[] }
export interface InterestRow { provider: string; holder: string; values: Entry[]; estimate: number | null; note: string }
export interface Paper { name: string; where: string; who: string; have: boolean; status: string }
/** One person's papers: their own rows, and any row the sheet still keeps as one for both. The count leaves out what is not needed. */
export function papersOf(t: TaxReturns, name: string, year: string) {
  const list = t.papers.year === year ? t.papers.list.filter((p) => p.who === name || p.who === 'Both') : []
  const needed = list.filter((p) => !/^not needed/i.test(p.status))
  return { list, needed, have: needed.filter((p) => p.have).length }
}
export interface Compared { item: string; note: string; filed: Entry[]; records: Entry[] }
export interface TaxReturns {
  people: TaxPerson[]
  interest: { years: string[]; rows: InterestRow[] }
  papers: { year: string; list: Paper[] }
  past: { name: string; years: string[]; rows: Compared[] }
  extra: { years: string[]; rows: { item: string; note: string; values: Entry[] }[]; total: Entry[] }
}

const text = (c: Cell) => (c == null ? '' : String(c).trim())
const entry = (c: Cell): Entry => (typeof c === 'number' ? c : text(c) || null)
const YEAR = /^\d{4}\/\d{2}$/

/** True when the sheet is still waiting for a figure. */
export const isGap = (e: Entry) => e == null || (typeof e === 'string' && /^(not entered|enter\b|needs )/i.test(e))
/** Lines the sheet marks as guides are never needed for the return. */
export const lineGap = (l: TaxLine, at: number) => !/^a guide only/i.test(l.where) && isGap(l.values[at])
/** The app adds this to a row's note when it enters interest from one account, because the yearly total is not known yet. */
const partOf = (year: string) => new RegExp(`\\s*Part of ${year} only: .*?\\d{2}/\\d{2}/\\d{4}\\.`, 'g')
export const partNote = (year: string, amount: string, account: string, on: string) => `Part of ${year} only: ${amount} from ${account} on ${on}.`
export const isPart = (note: string, year: string) => note.search(partOf(year)) >= 0
export const withoutPart = (note: string, year: string) => note.replace(partOf(year), '').trim()
/** Providers with no interest, or only part of it, entered for a year. While there are any, the sheet's interest total is too low, and may read as zero. */
export const interestToEnter = (t: TaxReturns, name: string, year: string) =>
  t.interest.rows.filter((r) => r.holder === name && (isGap(r.values[t.interest.years.indexOf(year)] ?? null) || isPart(r.note, year)))
export const isInterestTotal = (l: TaxLine) => /^uk interest$/i.test(l.label)
/** The sheet starts a note this way when a point is not settled. */
export const isOpen = (note: string) => /open question/i.test(note)
/** Rows that count things rather than money. */
export const isCount = (label: string) => /\b(sold|estimated)$/i.test(label)

function pageOf(label: string, where: string): Page {
  if (/share|\bgain/i.test(label)) return 'Capital gains pages'
  if (/SA102|employment pages/i.test(where)) return 'Employment pages'
  if (/^SA100|part of SA100/i.test(where)) return 'Main return'
  if (/foreign/i.test(where)) return 'Foreign pages'
  return 'Checks and estimates'
}

export function parseTaxReturn(rows: Cell[][] | undefined): TaxReturns | null {
  if (!rows?.length) return null
  const out: TaxReturns = { people: [], interest: { years: [], rows: [] }, papers: { year: '', list: [] }, past: { name: '', years: [], rows: [] }, extra: { years: [], rows: [], total: [] } }
  /** The rows below a heading, up to the first empty one. */
  const below = (r: number) => {
    const end = rows.findIndex((x, i) => i > r && !text(x?.[0]))
    return rows.slice(r + 1, end < 0 ? undefined : end)
  }
  rows.forEach((head, r) => {
    const [a, b] = [text(head[0]), text(head[1])]
    const title = text(rows[r - 1]?.[0])
    const cols = head.map((c, i) => ({ year: text(c), i })).filter((c) => YEAR.test(c.year))
    const years = cols.map((c) => c.year)
    if (a === 'Line' && years.length) {
      const person: TaxPerson = { name: title, years, lines: [], missing: [] }
      for (const x of below(r)) {
        const label = text(x[0]), values = cols.map((c) => entry(x[c.i]))
        if (label === 'Items missing') person.missing = values
        else person.lines.push({ label, where: text(x[1]), page: pageOf(label, text(x[1])), values })
      }
      out.people.push(person)
    } else if (a === 'Provider' && b === 'Holder' && years.length) {
      const guess = head.findIndex((c) => /^yearly estimate/i.test(text(c))), note = head.findIndex((c) => text(c) === 'Note')
      out.interest = { years, rows: below(r).filter((x) => text(x[1])).map((x) => ({ provider: text(x[0]), holder: text(x[1]), values: cols.map((c) => entry(x[c.i])), estimate: typeof x[guess] === 'number' ? (x[guess] as number) : null, note: text(x[note]) })) }
    } else if (a === 'Paper') {
      const who = head.findIndex((c) => text(c) === 'Who'), status = head.findIndex((c) => text(c) === 'Status')
      out.papers = { year: title.match(/\d{4}\/\d{2}/)?.[0] ?? '', list: below(r).map((x) => ({ name: text(x[0]), where: text(x[1]), who: text(x[who]), status: text(x[status]), have: /^have/i.test(text(x[status])) })) }
    } else if (a === 'Item' && head.some((c) => /^\d{4}\/\d{2} filed$/.test(text(c)))) {
      const list = head.map(text).filter((c) => / filed$/.test(c)).map((c) => c.slice(0, 7))
      const col = (y: string, kind: string) => head.findIndex((c) => text(c) === `${y} ${kind}`)
      out.past = { name: title.match(/^(.+?)['’]s /)?.[1] ?? '', years: list, rows: below(r).map((x) => ({ item: text(x[0]), note: text(x[1]), filed: list.map((y) => entry(x[col(y, 'filed')])), records: list.map((y) => entry(x[col(y, 'records')])) })) }
    } else if (a === 'Item' && years.length && /^possible extra tax/i.test(title)) {
      const all = below(r).map((x) => ({ item: text(x[0]), note: text(x[1]), values: cols.map((c) => entry(x[c.i])) }))
      out.extra = { years, rows: all.filter((x) => !/^total/i.test(x.item)), total: all.find((x) => /^total/i.test(x.item))?.values ?? [] }
    }
  })
  return out.people.length ? out : null
}

const at = (y: number, m: number, d: number): Day => Date.UTC(y, m - 1, d) / 86_400_000
/** Online deadline, and the last day to change the return after that. */
export const deadline = (year: string) => at(+year.slice(0, 4) + 2, 1, 31)
export const lastChange = (year: string) => at(+year.slice(0, 4) + 3, 1, 31)
export const yearStart = (year: string) => at(+year.slice(0, 4), 4, 6)
export const yearEnd = (year: string) => at(+year.slice(0, 4) + 1, 4, 5)

/** The return to work on: the last finished tax year until its deadline passes, then the one after. */
export function currentReturn(years: string[], day: Day) {
  return years.find((y) => deadline(y) >= day) ?? years[years.length - 1]
}
export type Match = 'same' | 'different' | 'unknown'
export const compare = (filed: Entry, records: Entry): Match =>
  typeof filed !== 'number' || typeof records !== 'number' ? 'unknown' : Math.abs(filed - records) < 1 ? 'same' : 'different'
