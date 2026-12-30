import { addMonths, fromSheetDay, moneyBox, moneyExact, showDay, type Day } from './format'
import { taxYearOf } from './pay'
import { FSCS_LIMIT } from './risk'
import { findLabel, GIFTS, table, text, type Cell, type Dividend, type Holding, type PensionIncome, type RawSheet, type Sheet } from './sheet'
import { isGap, isPart, partNote, withoutPart } from './taxreturn'

/**
 * Every change the app can make to the sheet. A change names each cell, what it held when it was read and what it will hold.
 * Nothing here talks to Google: google.ts checks the cells again just before it writes them.
 */
export type Kind = 'money' | 'percent' | 'date' | 'number' | 'text' | 'choice' | 'formula'
export interface CellEdit {
  row: number; col: number; label: string; kind: Kind
  /** For a formula these hold its text, because its result can change on its own. */
  before: Cell; after: Cell
  /** Not listed for the person or in the Change Log, such as the “Last updated” date. */
  silent?: boolean
}
export interface Change {
  title: string
  /** The name the app uses for the tab. */
  tab: string
  reason: string
  cells: CellEdit[]
  /** Cells that must still read the same, so a moved row or column is noticed. */
  anchors: { row: number; col: number; value: Cell }[]
  /** Add one empty row here first. Rows in cells count from after that, and rows in anchors from before it. */
  insertAt?: number
  /** One row in the Change Log for the whole change, for a new entry. */
  whole?: boolean
  warn?: string
  /** A change to another tab, saved and undone together with this one. */
  also?: Change
}

export interface Field {
  id: string; label: string; kind: Kind; value: Cell
  options?: [string, string][]
  /** Words offered while typing. */
  suggest?: string[]
  hint?: string; required?: boolean
  /** Show the options as buttons. */
  pills?: boolean
  /** Fields that go back to their suggested value when this one changes. */
  resets?: string[]
  /** Why it cannot be changed here. */
  locked?: string
}
export interface Form {
  title: string; hint?: string; fields: Field[]
  /** The fields to show after what has been typed, for a form that depends on its answers. */
  next?: (typed: Record<string, Cell>) => Field[]
  review: (typed: Record<string, Cell>) => Change
}
/** A change and the one that goes with it, each on its own tab. */
export const partsOf = (c: Change): Change[] => [c, ...(c.also ? partsOf(c.also) : [])]
/** Something the person can put right. */
export class FormProblem extends Error {}

const SERIAL = 25_569
export const toSheetDay = (day: Day) => day + SERIAL
const blank = (c: Cell) => c == null || c === ''
export function same(a: Cell, b: Cell) {
  if (blank(a) || blank(b)) return blank(a) && blank(b)
  return typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-6 : a === b
}
const squash = (c: Cell) => text(c).replace(/\s/g, '')
export function a1(row: number, col: number) {
  let name = ''
  for (let n = col + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name
  return `${name}${row + 1}`
}
const slashDay = (serial: number) => new Date(fromSheetDay(serial) * 86_400_000).toISOString().slice(0, 10).split('-').reverse().join('/')

/** Which cells hold formulas, saved with each reading so the app can lock them. */
export function formulaCells(rows: Cell[][]) {
  return rows.flatMap((r, i) => r.flatMap((c, j) => (typeof c === 'string' && c.startsWith('=') ? [`${i},${j}`] : []))).join(' ')
}
export const FORMULAS = 'Formulas'
const isFormula = (raw: RawSheet, tab: string, row: number, col: number) =>
  ` ${text(raw[FORMULAS]?.find((r) => r[0] === tab)?.[1])} `.includes(` ${row},${col} `)

const LOOKS_PRIVATE = [/\b[A-Z]{2} ?\d{2} ?\d{2} ?\d{2} ?[A-D]\b/i, /\b\d{2}-\d{2}-\d{2}\b/, /\d{8,}/, /\b\d{10}K?\b/]
/** Turns what was typed into a cell, or says what is wrong. */
export function clean(f: Field, typed: Cell): Cell {
  if (blank(typed) || text(typed) === '') { if (f.required) throw new FormProblem(`Fill in “${f.label}”.`); return '' }
  if (f.kind === 'text' || f.kind === 'choice') {
    const words = text(typed)
    if (f.kind === 'choice') return words
    if (words.length > 400) throw new FormProblem(`“${f.label}” is too long. Keep it under 400 characters.`)
    if (LOOKS_PRIVATE.some((p) => p.test(words))) throw new FormProblem(`“${f.label}” seems to hold an account, tax or reference number. Leave it out, so the sheet stays safe if someone sees it.`)
    return words
  }
  const n = typeof typed === 'number' ? typed : Number(typed)
  if (!Number.isFinite(n)) throw new FormProblem(`“${f.label}” needs a number.`)
  if (f.kind === 'date') {
    const year = new Date(fromSheetDay(n) * 86_400_000).getUTCFullYear()
    if (!(year >= 1990 && year <= 2100)) throw new FormProblem(`Check the year in “${f.label}”.`)
  } else if (n < 0) throw new FormProblem(`“${f.label}” cannot be below zero.`)
  if (f.kind === 'percent' && n > 0.25) throw new FormProblem(`“${f.label}” is above 25%. Check the decimal point.`)
  if (f.kind === 'money' && n > 1e8) throw new FormProblem(`“${f.label}” is too large. Check the decimal point.`)
  return f.kind === 'money' ? Math.round(n * 100) / 100 : f.kind === 'percent' ? Number(n.toFixed(6)) : n
}

/** Makes a form for cells in one row. Fields left alone are not written. */
function rowForm(raw: RawSheet, tab: string, title: string, row: number, head: { row: number; cells: string[] }, ids: number[],
  fields: (Field & { col: number })[], stamp: { col: number; day: Day; label: string } | null, reason: string, hint?: string): Form {
  const at = (col: number) => raw[tab][row]?.[col]
  const list = fields.filter((f) => f.col >= 0).map((f) => ({
    ...f, value: at(f.col) ?? '',
    locked: isFormula(raw, tab, row, f.col) ? 'Worked out by a formula in the sheet, so it cannot be changed here.'
      : f.kind === 'text' && typeof at(f.col) === 'number' ? 'The sheet uses this number in a formula, so change it there.' : undefined,
  }))
  return {
    title, hint, fields: list,
    review(typed) {
      const cells: CellEdit[] = []
      for (const f of list) {
        if (f.locked || !(f.id in typed)) continue
        const after = clean(f, typed[f.id])
        if (!same(after, f.value)) cells.push({ row, col: f.col, label: f.label, kind: f.kind, before: f.value, after })
      }
      const stamped = stamp && stamp.col >= 0 && !isFormula(raw, tab, row, stamp.col) ? stamp : null
      if (!cells.length && !stamped) throw new FormProblem('Nothing has changed.')
      const checked = !cells.length
      if (stamped) {
        const [before, after] = [at(stamped.col) ?? '', toSheetDay(stamped.day)]
        if (checked && same(before, after)) throw new FormProblem('Nothing has changed, and today’s date is already there.')
        if (!same(before, after)) cells.push({ row, col: stamped.col, label: stamped.label, kind: 'date', before, after, silent: !checked })
      }
      return {
        title, tab, reason: checked ? 'Checked, and the figures are still right' : reason, cells, warn: bigStep(cells),
        anchors: [...ids.map((col) => ({ row, col, value: at(col) ?? '' })), ...headings(head, cells)],
      }
    },
  }
}
const headings = (head: { row: number; cells: string[] }, cells: { col: number }[]) =>
  [...new Set(cells.map((c) => c.col))].filter((c) => head.cells[c]).map((col) => ({ row: head.row, col, value: head.cells[col] }))

function bigStep(cells: CellEdit[]) {
  for (const { kind, before, after, label } of cells) {
    if (kind !== 'money' || typeof before !== 'number' || typeof after !== 'number' || before < 1 || after < 1) continue
    const times = after / before
    if (times >= 3 || times <= 1 / 3) return `${label} would be ${times >= 3 ? `${times.toFixed(1)} times the old figure` : `${Math.round(times * 100)}% of the old figure`}. Check the decimal point.`
  }
}

const PORTFOLIO = 'Our Portfolio'
const NOTE = 'Leave out account numbers and references.'
function portfolio(raw: RawSheet) {
  const t = table(raw[PORTFOLIO], PORTFOLIO, ['Institute', 'Account', 'Type', 'Holder', 'Amount'])
  return { col: (n: string) => t.head.indexOf(n), head: { row: t.at, cells: t.head } }
}
const who = (h: Holding) => `${h.institute}, ${h.account}`
const ID = ['Institute', 'Account', 'Type', 'Holder']

export function holdingForm(raw: RawSheet, h: Holding, day: Day): Form {
  const { col, head } = portfolio(raw)
  const f = (id: string, label: string, kind: Kind, hint?: string) => ({ id, label, kind, hint, col: col(id), value: '' as Cell })
  return rowForm(raw, PORTFOLIO, who(h), h.row, head, ID.map(col), [
    { ...f('Amount', 'Value', 'money'), required: true }, f('Maturing', 'Matures on', 'date'), f('Fixed Interest', 'Interest rate (%)', 'percent'), { ...f(PAYS, 'When interest is paid', 'choice'), options: payOptions(Number(termIn(h.account)) || (h.matures == null ? 0 : 24), h.pays), ...(isCash(h) ? {} : { col: -1 }) }, f('Paid in', 'Paid in', 'money'), f('Notes', 'Notes', 'text', NOTE),
  ], { col: col('Last updated'), day, label: 'Last updated' }, 'Figures updated', 'If the figures are still right, press Review without changing them. That records today as the date you checked.')
}

const PAYS = 'Interest paid'
const isCash = (x: { assetClass: string }) => x.assetClass === 'Cash savings'
/** Over a year or less, yearly and at maturity are the same payment. Without a fixed term nothing matures. */
export function payOptions(months: number, now = ''): [string, string][] {
  const list = months > 12 ? ['Monthly', 'Yearly', 'At maturity'] : months ? ['Monthly', 'At maturity'] : ['Monthly', 'Yearly']
  return [['', 'Not set'], ...[...list, ...(now && !list.includes(now) ? [now] : [])].map((x): [string, string] => [x, x])]
}

/** Only accounts whose amount is typed in, not worked out, can be closed or paid into. */
export const canClose = (raw: RawSheet, h: Holding) => !!h.amount && !isFormula(raw, PORTFOLIO, h.row, portfolio(raw).col('Amount'))

const TERMS: [string, string][] = [['3', '3 months'], ['6', '6 months'], ['9', '9 months'], ['12', '1 year'], ['18', '18 months'], ['24', '2 years'], ['36', '3 years'], ['48', '4 years'], ['60', '5 years']]
const NONE = 'none'
/** The length in the account's name, such as “1yr fixed”, or '' when it does not say. */
export function termIn(name: string): string {
  const [, n, unit] = /\b(\d+|one|two|three|four|five|six|nine)[\s-]*(y|yr|year|m|mth|month)s?\b/i.exec(name) ?? []
  if (!n) return ''
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, nine: 9 }
  const months = String((words[n.toLowerCase()] ?? Number(n)) * (/^y/i.test(unit) ? 12 : 1))
  return TERMS.some(([v]) => v === months) ? months : ''
}
const pennies = (n: number) => Math.round(n * 100) / 100
/** Interest at a yearly rate, added once a year. */
export const interestOver = (amount: number, rate: number, months: number) => pennies(amount * ((1 + rate) ** (months / 12) - 1))

interface TaxPlace { row: number; col: number; note: number; head: { row: number; cells: string[] }; rows: Cell[][] }
/** Where interest from an account goes in the Tax Return tab's list, or why it cannot go there. '' means it does not belong there. */
function taxPlace(raw: RawSheet, h: Holding, year: string): TaxPlace | string {
  const t = tax(raw, 'Provider', 'Holder')
  if (!t || h.type === 'ISA' || !isCash(h) || /premium bond/i.test(h.account)) return ''
  const yours = 'Its interest is not added to the Tax Return tab, because'
  const end = t.rows.findIndex((r, i) => i > t.at && !text(r[0]))
  const row = t.rows.findIndex((r, i) => i > t.at && (end < 0 || i < end) && text(r[0]).toLowerCase() === h.institute.toLowerCase() && text(r[1]) === h.holder)
  if (row < 0) return `${yours} the list there has no ${h.institute} row for ${h.holder}.`
  const col = t.head.cells.indexOf(year), note = t.head.cells.indexOf('Note')
  if (col < 0 || note < 0) return `${yours} it has no ${col < 0 ? year : 'Note'} column yet.`
  const now = t.rows[row][col]
  if (isFormula(raw, 'Tax Return', row, col) || isFormula(raw, 'Tax Return', row, note)) return `${yours} a formula fills that cell.`
  if (!isGap(typeof now === 'number' ? now : text(now) || null) && !isPart(text(t.rows[row][note]), year)) return `${yours} a total for ${year} is already there. Check that it includes this account.`
  return { row, col, note, head: t.head, rows: t.rows }
}
/** Adds one account's interest, and notes that the year's total is not complete. */
function taxEntry({ row, col, note, head, rows }: TaxPlace, h: Holding, year: string, sum: number, on: Day): Change {
  const at = (c: number) => rows[row][c] ?? '', had = at(col), title = `${h.institute} interest, ${h.holder}`
  const cells: CellEdit[] = [
    { row, col, label: `Tax Return tab: ${title}, ${year}`, kind: 'money', before: had, after: pennies((typeof had === 'number' ? had : 0) + sum) },
    { row, col: note, label: 'Tax Return tab: note', kind: 'text', before: at(note), after: [text(at(note)), partNote(year, moneyExact(sum, true), h.account, slashDay(toSheetDay(on)))].filter(Boolean).join(' ') },
  ]
  return { title, tab: 'Tax Return', reason: 'Interest from an account that matured', cells, anchors: [...[0, 1].map((c) => ({ row, col: c, value: at(c) })), ...headings(head, cells)] }
}

/** What to do when an account matures or closes: extend it, move the money, or close it. */
export function maturityForm(raw: RawSheet, sheet: Sheet, h: Holding, day: Day): Form {
  const { col, head } = portfolio(raw)
  const others = sheet.holdings.filter((o) => o.key !== h.key && o.amount != null && !isFormula(raw, PORTFOLIO, o.row, col('Amount')))
  const places = others.map((o): [string, string] => [o.key, `${who(o)} (${o.holder})`])
  const fixed = h.matures != null, NEW = '+new'
  const free = (name: string, x: Holding) => col(name) >= 0 && !isFormula(raw, PORTFOLIO, x.row, col(name))
  /** Interest counts in the tax year it is paid. */
  const earned = taxYearOf(h.matures ?? day)
  // A renewal runs from the day the old term ends, even when it is recorded late.
  const next = (typed: Record<string, Cell>): Field[] => {
    const at = (f: Field) => (f.id in typed ? typed[f.id] : f.value)
    const action: Field = { id: 'action', label: 'What happens to the money', kind: 'choice', pills: true, value: fixed ? 'extend' : 'move', options: [...(fixed ? [['extend', 'Extend'] as [string, string]] : []), ['move', 'Move'], ['close', 'Close']], resets: ['stays', 'to', 'rate', 'term', 'until', 'pays', 'rest'] }
    const doing = at(action), list = [action]
    const add = (f: Field) => { list.push(f); return at(f) }
    let total: Cell = h.amount, hint = 'With the interest, if it was added.'
    if (fixed && h.rate && h.pays === 'Monthly') hint = 'The balance only, because its interest was paid out each month. Change it if the last payment is included.'
    else if (fixed && h.rate) {
      const ran = Number(add({ id: 'ran', label: 'Length of the term that ended', kind: 'choice', value: termIn(h.account), options: [['', 'Choose'], ...TERMS], resets: ['total', 'stays', 'taxed'], hint: 'Used to work out the interest.' }))
      // Interest paid out each year leaves only the last payment.
      const interest = ran ? interestOver(h.amount!, h.rate, h.pays === 'Yearly' ? ran % 12 || 12 : ran) : 0
      total = pennies(h.amount! + interest)
      hint = ran ? `An estimate: ${moneyExact(h.amount!, true)} plus ${moneyExact(interest, true)} ${h.pays === 'Yearly' ? 'for the last interest payment' : 'interest'} at ${words('percent', h.rate)}. Use the bank’s figure if it differs.` : 'The balance without interest. Choose the length of the term to add it, or type the bank’s figure.'
    }
    const paid = add({ id: 'total', label: 'Total paid out, with interest', kind: 'money', value: total, required: true, hint, resets: ['stays', 'taxed'] })
    const interest = typeof paid === 'number' ? pennies(paid - h.amount!) : 0
    if (interest > 0 && typeof taxPlace(raw, h, earned) !== 'string') add({ id: 'taxed', label: `Interest for the Tax Return tab, ${earned}`, kind: 'money', value: interest, hint: `Added to ${h.holder}’s ${h.institute} interest. Lower it if some belongs to an earlier tax year, or enter 0 to leave it out.` })
    if (doing === 'close') return list
    const to = doing === 'move' ? add({ id: 'to', label: 'Move it to', kind: 'choice', value: '', required: true, options: [['', 'Choose'], [NEW, 'A new account'], ...places], resets: ['rate', 'term', 'until', 'pays', 'rest'] }) : ''
    const target = others.find((o) => o.key === to)
    if (to === NEW) {
      add({ id: 'Institute', label: 'Bank or provider', kind: 'text', value: '', required: true, suggest: unique(sheet.holdings.map((x) => x.institute)) })
      add({ id: 'Account', label: 'Account name', kind: 'text', value: '', required: true, hint: `Added for ${h.holder} as ${h.type}. ${NOTE}` })
    }
    const stays = add({ id: 'stays', label: doing === 'move' ? 'Amount to move there' : 'Amount to extend', kind: 'money', value: paid, required: true, hint: 'Lower this to put some of it, such as the interest, elsewhere.' })
    if (typeof paid === 'number' && typeof stays === 'number' && stays < paid) add({ id: 'rest', label: `Where the other ${moneyExact(paid - stays, true)} went`, kind: 'choice', value: '', options: [['', 'Not in the sheet'], ...places.filter(([k]) => k !== to)] })
    if (doing === 'extend' || to === NEW || (target && isCash(target))) {
      add({ id: 'rate', label: 'New interest rate (%)', kind: 'percent', value: target?.rate ?? '', required: doing === 'extend', hint: doing === 'extend' && h.rate ? `It was ${words('percent', h.rate)}.` : undefined })
      const from = doing === 'extend' && h.matures != null ? h.matures : Math.max(day, h.matures ?? day)
      const term = text(add({ id: 'term', label: 'New term', kind: 'choice', value: '', options: [['', target ? 'Leave as it is' : 'Choose'], ...TERMS, [NONE, 'No fixed term']], resets: ['until', 'pays'] }))
      const ends = term === NONE ? '' : add({ id: 'until', label: 'New maturity date', kind: 'date', value: term ? toSheetDay(addMonths(from, Number(term))) : target?.matures != null ? toSheetDay(target.matures) : '', hint: term ? `Counted from ${showDay(from)}. Change it if the bank gives another date.` : 'Filled in from the term, or type it.', resets: ['pays'] })
      if (col(PAYS) >= 0) {
        const months = Number(term) || (typeof ends !== 'number' ? 0 : ends <= toSheetDay(addMonths(from, 12)) ? 12 : 24)
        const now = target ? target.pays : doing === 'extend' ? h.pays : '', options = payOptions(months, target && !term ? now : '')
        add({ id: 'pays', label: 'When interest is paid', kind: 'choice', value: options.some(([v]) => v === now) ? now : '', options })
      }
    }
    return list
  }
  return {
    title: who(h), fields: next({}), next,
    hint: 'Extending keeps this account. If you move or close it, it stays in the sheet with nothing in it, so its history is kept.',
    review(typed) {
      const fields = next(typed)
      const got: Record<string, Cell> = Object.fromEntries(fields.map((f) => [f.id, clean(f, f.id in typed ? typed[f.id] : f.value)]))
      const { action, to, rate = '', term } = got
      const until = got.until ?? '', extend = action === 'extend', shut = action === 'close', fresh = to === NEW
      const total = got.total as number, stays = shut ? 0 : (got.stays as number), rest = pennies(total - stays)
      const target = others.find((o) => o.key === to), spare = shut ? undefined : others.find((o) => o.key === got.rest)
      if (rest < 0) throw new FormProblem('You cannot keep more than the total paid out. To add money of your own, save this first and then press Update.')
      if (!shut && !stays) throw new FormProblem('The amount is zero. Choose Close instead.')
      if ((extend || fresh) && term === '' && until === '') throw new FormProblem('Choose the new term, or “No fixed term”.')
      if (typeof until === 'number' && !(target?.matures != null && until === toSheetDay(target.matures)) && until <= toSheetDay(extend ? Math.max(day, h.matures ?? day) : day)) throw new FormProblem('The new maturity date must be in the future, and after the old one when you extend.')
      const cells: CellEdit[] = []
      const put = (x: Holding, name: string, label: string, kind: Kind, after: Cell, silent?: boolean) => {
        const before = raw[PORTFOLIO][x.row][col(name)] ?? ''
        if (free(name, x) && !same(before, after)) cells.push({ row: x.row, col: col(name), label, kind, before, after, silent })
      }
      const stamp = (x: Holding) => put(x, 'Last updated', 'Last updated', 'date', toSheetDay(day), true)
      const receive = (x: Holding, sum: number) => {
        put(x, 'Amount', `${x.account}: value`, 'money', pennies(x.amount! + sum))
        // Money moved in is not growth.
        if (x.paidIn != null) put(x, 'Paid in', `${x.account}: paid in`, 'money', pennies(x.paidIn + sum))
        stamp(x)
      }
      let made: { row: number; last: number; insertAt?: number; cells: CellEdit[] } | null = null
      if (fresh) {
        const own: Record<string, Cell> = { Institute: got.Institute, Account: got.Account, Holder: h.holder, Type: h.type, 'Asset class': h.assetClass === 'Not set' ? '' : h.assetClass, Amount: stays, Maturing: until, 'Fixed Interest': rate, [PAYS]: got.pays }
        if (sheet.holdings.some((x) => ID.every((n, i) => x[(['institute', 'account', 'type', 'holder'] as const)[i]].toLowerCase() === text(own[n]).toLowerCase()))) throw new FormProblem('The sheet already has this account. Choose it in the list, or give this one a different name.')
        const kinds: Record<string, [string, Kind]> = { Amount: ['value', 'money'], Maturing: ['matures on', 'date'], 'Fixed Interest': ['interest rate (%)', 'percent'], [PAYS]: ['interest paid', 'choice'] }
        made = newRow(raw, sheet, Object.keys(own).map((id): Field => ({ id, label: `New account: ${kinds[id]?.[0] ?? { Institute: 'provider', Account: 'name', Holder: 'owner' }[id] ?? id.toLowerCase()}`, kind: kinds[id]?.[1] ?? 'text', value: '' })), own, day)
      }
      if (extend) {
        put(h, 'Amount', 'Value', 'money', stays)
        put(h, 'Fixed Interest', 'Interest rate (%)', 'percent', rate)
        put(h, 'Maturing', 'Matures on', 'date', until)
        if ('pays' in got) put(h, PAYS, 'When interest is paid', 'choice', got.pays)
        // Interest is taken out before the money first paid in.
        if (h.paidIn != null) put(h, 'Paid in', 'Paid in', 'money', Math.min(h.paidIn, stays))
      } else {
        put(h, 'Amount', 'Value', 'money', 0)
        put(h, 'Maturing', 'Matures on', 'date', '')
        put(h, 'Paid in', 'Paid in', 'money', '')
      }
      const old = raw[PORTFOLIO][h.row][col('Notes')], gain = pennies(total - h.amount!), on = slashDay(toSheetDay(day))
      const did = extend ? `Extended ${on}${until === '' ? '' : ` to ${slashDay(until as number)}`}` : shut ? `Closed ${on}` : `Closed ${on}, moved to ${target ? who(target) : `${text(got.Institute)}, ${text(got.Account)}`}`
      if (typeof old !== 'number') put(h, 'Notes', 'Notes', 'text', [text(old), did + (gain > 0 ? `, with ${moneyExact(gain, true)} interest` : '')].filter(Boolean).join('. '))
      stamp(h)
      if (target) {
        receive(target, stays)
        if ('rate' in got && !same(rate, target.rate)) put(target, 'Fixed Interest', `${target.account}: interest rate (%)`, 'percent', rate)
        if (term === NONE || until !== '') put(target, 'Maturing', `${target.account}: matures on`, 'date', until)
        if ('pays' in got) put(target, PAYS, `${target.account}: when interest is paid`, 'choice', got.pays)
      }
      if (rest && spare) receive(spare, rest)

      const goes = shut ? [undefined] : [...(extend ? [] : [fresh ? h : target]), ...(rest ? [spare] : [])]
      const place = isCash(h) && gain > 0 ? taxPlace(raw, h, earned) : ''
      const also = typeof place !== 'string' && got.taxed ? taxEntry(place, h, earned, got.taxed as number, h.matures ?? day) : undefined
      const early = h.matures != null && h.matures > day
      const full = (x: Holding, value: number) => isCash(x) && !/^NS&I/i.test(x.institute) && value > FSCS_LIMIT
      const over = extend ? full(h, stays) : fresh ? full({ ...h, institute: text(got.Institute) }, stays) : !!target && full(target, target.amount! + stays)
      const warn = [
        typeof place === 'string' && place,
        early && `This account does not mature until ${showDay(h.matures!)}. Save this once the bank has confirmed it.`,
        (shut ? total : spare ? 0 : rest) > 0 && `This lowers your total wealth, because ${moneyExact(shut ? total : rest, true)} is not added to another account.`,
        (over || (spare && full(spare, spare.amount! + rest))) && `An account would hold more than ${moneyBox(FSCS_LIMIT)}, the most that is protected for each person with each bank.`,
        h.type === 'ISA' && goes.some((x) => x?.type !== 'ISA') && 'Money taken out of an ISA usually stops being tax-free. To keep it tax-free, ask the new provider for an ISA transfer.',
        (total < h.amount! || total > h.amount! * 1.5) && `The total paid out is ${total < h.amount! ? 'less' : 'much more'} than the ${moneyExact(h.amount!, true)} in the sheet. Check it.`,
      ].filter(Boolean).join(' ')
      const { insertAt } = made ?? {}
      const all = [...cells.map((c) => (insertAt != null && c.row >= insertAt ? { ...c, row: c.row + 1 } : c)), ...(made?.cells ?? [])]
      const touched = [h, target, rest ? spare : undefined].filter((x) => !!x)
      const names = (row: number) => ID.map((n) => ({ row, col: col(n), value: raw[PORTFOLIO][row][col(n)] ?? '' }))
      const rows = [...new Set([...touched.map((x) => x.row), ...(insertAt == null ? [] : [made!.last])])]
      return {
        title: `${extend ? 'Extend' : shut ? 'Close' : 'Move'} ${who(h)}`, tab: PORTFOLIO, reason: extend ? 'Fixed term extended' : shut ? 'Account matured or closed' : 'Account matured, money moved', cells: all, insertAt,
        anchors: [...rows.flatMap(names), ...headings(head, all)], warn: warn || undefined, also,
      }
    },
  }
}

const unique = (list: string[]) => [...new Set(list.filter(Boolean))].sort()
const pairs = (list: string[]) => unique(list).map((x): [string, string] => [x, x])

/** The cells of a new account, and where its row goes. */
function newRow(raw: RawSheet, sheet: Sheet, fields: Field[], got: Record<string, Cell>, day: Day) {
  const { col, head } = portfolio(raw)
  const rows = raw[PORTFOLIO]
  const own = sheet.holdings.map((h) => h.row)
  const last = Math.max(...own)
  let row = rows.findIndex((r, i) => i > Math.min(...own) && i < last && r.slice(0, head.cells.length).every(blank))
  // A new row goes just above the last account, so sums over the whole list still cover it.
  const insertAt = row < 0 ? last : undefined
  if (row < 0) row = last
  const cells: CellEdit[] = fields.filter((f) => col(f.id) >= 0 && !blank(got[f.id])).map((f) => ({ row, col: col(f.id), label: f.label, kind: f.kind, before: '', after: got[f.id] }))
  const cell = (n: string) => a1(row, col(n))
  const sums: [string, string[], () => string][] = [
    ['Annual Income', ['Amount', 'Fixed Interest'], () => `=${cell('Amount')}*${cell('Fixed Interest')}`],
    ['Annual Potential', ['Amount', 'Potential Interest'], () => `=${cell('Amount')}*${cell('Potential Interest')}`],
    ['Gain', ['Amount', 'Paid in'], () => `=IF(${cell('Paid in')}="",,${cell('Amount')}-${cell('Paid in')})`],
  ]
  for (const [n, uses, make] of sums) if ([n, ...uses].every((x) => col(x) >= 0)) cells.push({ row, col: col(n), label: n, kind: 'formula', before: '', after: make(), silent: true })
  if (col('Last updated') >= 0) cells.push({ row, col: col('Last updated'), label: 'Last updated', kind: 'date', before: '', after: toSheetDay(day), silent: true })
  // Google copies some formulas from the row above into a new table row, so every other column is written as empty.
  head.cells.forEach((name, c) => { if (name && !cells.some((x) => x.col === c)) cells.push({ row, col: c, label: name, kind: 'text', before: '', after: '', silent: true }) })
  cells.sort((a, b) => a.col - b.col)
  return { row, last, insertAt, cells }
}

export function accountForm(raw: RawSheet, sheet: Sheet, day: Day): Form {
  const { col, head } = portfolio(raw)
  const choose = (list: string[]): [string, string][] => [['', 'Choose'], ...pairs(list)]
  const fields: Field[] = [
    { id: 'Institute', label: 'Bank or provider', kind: 'text', value: '', required: true, suggest: unique(sheet.holdings.map((h) => h.institute)) },
    { id: 'Account', label: 'Account name', kind: 'text', value: '', required: true, hint: NOTE },
    { id: 'Holder', label: 'Owner', kind: 'choice', value: '', required: true, options: choose(sheet.holdings.map((h) => h.holder)) },
    { id: 'Type', label: 'Account type', kind: 'choice', value: '', required: true, options: choose(sheet.holdings.map((h) => h.type)) },
    { id: 'Asset class', label: 'What it holds', kind: 'choice', value: '', required: true, options: choose(sheet.holdings.filter((h) => h.assetClass !== 'Not set').map((h) => h.assetClass)) },
    { id: 'Amount', label: 'Value', kind: 'money', value: '', required: true },
    { id: 'Maturing', label: 'Matures on', kind: 'date', value: '', resets: [PAYS] },
    { id: 'Fixed Interest', label: 'Interest rate (%)', kind: 'percent', value: '' },
    { id: PAYS, label: 'When interest is paid', kind: 'choice', value: '' },
    { id: 'Paid in', label: 'Paid in', kind: 'money', value: '', hint: 'For investments, so growth can be shown.' },
    { id: 'Notes', label: 'Notes', kind: 'text', value: '', hint: NOTE },
  ]
  const next = (typed: Record<string, Cell>) => fields.filter((f) => col(f.id) >= 0 && (f.id !== PAYS || isCash({ assetClass: text(typed['Asset class']) }))).map((f) => (f.id !== PAYS ? f
    : { ...f, options: payOptions(typeof typed.Maturing !== 'number' ? 0 : typed.Maturing <= toSheetDay(addMonths(day, 12)) ? 12 : 24) }))
  return {
    title: 'Add an account', fields: next({}), next,
    review(typed) {
      const got = Object.fromEntries(next(typed).map((f) => [f.id, clean(f, typed[f.id])]))
      const match = (h: Holding) => (['institute', 'account', 'type', 'holder'] as const).every((k, i) => h[k].toLowerCase() === text(got[ID[i]]).toLowerCase())
      if (sheet.holdings.some(match)) throw new FormProblem('The sheet already has this account. Update that one, or give this one a different name.')
      const { last, insertAt, cells } = newRow(raw, sheet, fields, got, day)
      return {
        title: `Add ${text(got.Institute)}, ${text(got.Account)}`, tab: PORTFOLIO, reason: 'New account', cells, insertAt, whole: true,
        anchors: [...headings(head, cells), ...(insertAt == null ? [] : ID.map((n) => ({ row: last, col: col(n), value: raw[PORTFOLIO][last][col(n)] ?? '' })))],
      }
    },
  }
}

/** A labelled section on the Assumptions tab. */
function section(raw: RawSheet, label: string, needed: string[]) {
  const a = raw.Assumptions ?? []
  const from = findLabel(a, label)
  if (!from) return null
  try {
    const t = table(a.slice(from.r + 1), 'Assumptions', needed)
    return { t, start: from.r + 1 + t.at + 1, head: { row: from.r + 1 + t.at, cells: t.head } }
  } catch { return null }
}
const upTo = <T,>(rows: T[], stop: (r: T) => boolean) => { const end = rows.findIndex(stop); return end < 0 ? rows : rows.slice(0, end) }

export function homeForm(raw: RawSheet, day: Day): Form | null {
  const s = section(raw, 'Property', ['Property', 'Value'])
  if (!s) return null
  const col = (n: string) => s.head.cells.indexOf(n)
  const i = upTo(s.t.body, (r) => !text(r[col('Property')])).findIndex((r) => /^home$/i.test(text(r[col('Property')])))
  if (i < 0) return null
  return rowForm(raw, 'Assumptions', 'Home', s.start + i, s.head, [col('Property')], [{ id: 'Value', label: 'Home value', kind: 'money', value: '', required: true, col: col('Value') }],
    { col: col('As at'), day, label: 'As at' }, 'New estimate')
}

export function pensionForm(raw: RawSheet, p: PensionIncome): Form | null {
  const s = section(raw, 'Pensions that pay an income', ['Pension', 'Holder', 'Yearly amount'])
  if (!s) return null
  const col = (n: string) => s.head.cells.indexOf(n)
  const i = upTo(s.t.body, (r) => !text(r[col('Pension')])).findIndex((r) => text(r[col('Pension')]) === p.name && text(r[col('Holder')]) === p.holder)
  if (i < 0) return null
  return rowForm(raw, 'Assumptions', `${p.name} (${p.holder})`, s.start + i, s.head, [col('Pension'), col('Holder')], [
    { id: 'Yearly amount', label: 'Yearly amount, before tax', kind: 'money', value: '', required: true, col: col('Yearly amount') },
    { id: 'Paid from age', label: 'Paid from age', kind: 'number', value: '', col: col('Paid from age') },
    { id: 'Note', label: 'Note', kind: 'text', value: '', hint: `${NOTE} Give the month a pension starts, not the exact day.`, col: col('Note') },
  ], null, 'Pension details updated')
}

/** Writes one new entry into an empty row. */
function entry(title: string, tab: string, reason: string, row: number, head: { row: number; cells: string[] }, cells: Omit<CellEdit, 'row' | 'before'>[]): Change {
  const filled = cells.filter((c) => !blank(c.after)).map((c) => ({ ...c, row, before: '' }))
  return { title, tab, reason, whole: true, cells: filled, anchors: headings(head, filled) }
}
const notAhead = (f: Field, value: Cell, day: Day) => { if (typeof value === 'number' && value > toSheetDay(day)) throw new FormProblem(`“${f.label}” is in the future.`) }

const REGULAR = 'Gifts Out of Normal Expenditure (Section 21 IHTA 1984)'
export function giftForm(raw: RawSheet, day: Day): Form | null {
  const tabs = Object.keys(raw).filter((t) => t.startsWith(GIFTS) && ['Date', 'Item', 'Amount'].every((n, i) => text(raw[t][0]?.[i]) === n))
  if (!tabs.length) return null
  const names = tabs.map((t): [string, string] => [t, t.slice(GIFTS.length)])
  const fields: Field[] = [
    { id: 'who', label: 'Who it went to', kind: 'choice', value: names[0][0], required: true, options: names },
    { id: 'date', label: 'Date given', kind: 'date', value: '', required: true },
    { id: 'item', label: 'What it was for', kind: 'text', value: '', required: true, hint: NOTE },
    { id: 'amount', label: 'Amount', kind: 'money', value: '', required: true },
    { id: 'regular', label: 'Regular gift from spare income?', kind: 'choice', value: 'no', options: [['no', 'No'], ['yes', 'Yes, mark it that way']], hint: 'These are left out of Inheritance Tax if your records show they came from income.' },
  ]
  return {
    title: 'Add a gift', fields,
    review(typed) {
      const [tab, date, item, amount] = fields.map((f) => clean(f, f.id in typed ? typed[f.id] : f.value))
      notAhead(fields[1], date, day)
      const rows = raw[text(tab)]
      const total = rows.findIndex((r) => r.some((c) => /^total$/i.test(text(c))))
      const row = rows.findIndex((r, i) => i > 0 && (total < 0 || i < total) && r.every(blank))
      if (row < 0 && total >= 0) throw new FormProblem(`The ${text(tab).slice(GIFTS.length)} tab has no empty row above its total. Add one in the sheet, then refresh here.`)
      const marked = rows.map((r) => r.findIndex((c) => /normal expenditure/i.test(text(c)))).find((c) => c >= 0) ?? 7
      return entry(`Gift to ${text(tab).slice(GIFTS.length)}`, text(tab), 'New gift', row < 0 ? rows.length : row, { row: 0, cells: rows[0].map(text) }, [
        { col: 0, label: 'Date', kind: 'date', after: date }, { col: 1, label: 'For', kind: 'text', after: item }, { col: 2, label: 'Amount', kind: 'money', after: amount },
        { col: marked, label: 'Marked as', kind: 'text', after: typed.regular === 'yes' ? REGULAR : '' },
      ])
    },
  }
}

const PAID = 'Amount paid, from voucher (£)'
function dividends(raw: RawSheet) {
  try {
    const t = table(raw.Dividends ?? [], 'Dividends', ['Holding', 'Payment date', PAID, 'Amount used (£)'])
    return { t, col: (n: string) => t.head.indexOf(n), head: { row: t.at, cells: t.head } }
  } catch { return null }
}
const longMonth = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })

export function dividendForm(raw: RawSheet, sheet: Sheet, day: Day): Form | null {
  const d = dividends(raw)
  if (!d || !sheet.payers.length) return null
  const fields: Field[] = [
    { id: 'holding', label: 'Paid by', kind: 'choice', value: '', required: true, options: [['', 'Choose'], ...sheet.payers.map((p): [string, string] => [p.name, p.name])] },
    { id: 'date', label: 'Date paid', kind: 'date', value: '', required: true },
    { id: 'amount', label: 'Amount in pounds', kind: 'money', value: '', required: true, hint: 'From the voucher or payment email.' },
  ]
  return {
    title: 'Add a dividend', fields, hint: 'US tax taken from a dividend still goes in the sheet itself.',
    review(typed) {
      const [holding, date, amount] = fields.map((f) => clean(f, typed[f.id]))
      notAhead(fields[1], date, day)
      if (sheet.dividends.some((x) => x.holding === holding && toSheetDay(x.day) === date)) throw new FormProblem(`The sheet already has a payment from ${holding} on that day.`)
      const used = d.col('Amount used (£)')
      // Only a row the sheet has prepared, with its sums already in place.
      const row = raw.Dividends.findIndex((r, i) => i > d.t.at && ['Holding', 'Payment date', PAID].every((n) => blank(r[d.col(n)])) && isFormula(raw, 'Dividends', i, used))
      if (row < 0) throw new FormProblem('The Dividends tab has no prepared empty row left. Copy one down in the sheet, then refresh here.')
      return entry(`Dividend from ${holding}`, 'Dividends', 'Dividend received', row, d.head, [
        { col: d.col('Holding'), label: 'Paid by', kind: 'text', after: holding }, { col: d.col('Dividend'), label: 'Dividend', kind: 'text', after: `Paid ${longMonth.format(fromSheetDay(date as number) * 86_400_000)}` },
        { col: d.col('Payment date'), label: 'Date paid', kind: 'date', after: date }, { col: d.col(PAID), label: 'Amount', kind: 'money', after: amount },
      ].filter((c) => c.col >= 0) as Omit<CellEdit, 'row' | 'before'>[])
    },
  }
}

/** Puts the real amount in place of an estimate. */
export function confirmForm(raw: RawSheet, x: Dividend): Form | null {
  const d = dividends(raw)
  if (!d) return null
  return rowForm(raw, 'Dividends', `${x.holding}, ${showDay(x.day)}`, x.row, d.head, [d.col('Holding'), d.col('Payment date')], [
    { id: 'paid', label: 'Amount paid', kind: 'money', value: '', required: true, hint: 'From the voucher or payment email.', col: d.col(PAID) },
  ], null, 'Amount confirmed')
}

const tax = (raw: RawSheet, first: string, second: string) => {
  const rows = raw['Tax Return'] ?? []
  const at = rows.findIndex((r) => text(r[0]) === first && r.some((c) => text(c) === second))
  return at < 0 ? null : { rows, at, head: { row: at, cells: rows[at].map(text) } }
}
export function interestForm(raw: RawSheet, provider: string, holder: string, year: string): Form | null {
  const t = tax(raw, 'Provider', 'Holder')
  const row = t ? t.rows.findIndex((r, i) => i > t.at && text(r[0]) === provider && text(r[1]) === holder) : -1
  if (!t || row < 0 || !t.head.cells.includes(year)) return null
  const form = rowForm(raw, 'Tax Return', `${provider} interest, ${holder}`, row, t.head, [0, 1], [
    { id: 'interest', label: `Interest in ${year}`, kind: 'money', value: '', col: t.head.cells.indexOf(year), hint: 'The total from the yearly statement, or 0 if there was none.' },
  ], null, 'From the yearly statement')
  const col = t.head.cells.indexOf(year), note = t.head.cells.indexOf('Note'), said = text(t.rows[row][note])
  if (!isPart(said, year) || isFormula(raw, 'Tax Return', row, col)) return form
  const field = { ...form.fields[0], hint: 'So far this holds only interest from accounts that matured. Type the total from the yearly statement, or 0 if there was none.' }
  return {
    ...form, fields: [field],
    review(typed) {
      const after = clean({ ...field, required: true }, 'interest' in typed ? typed.interest : field.value)
      const cells: CellEdit[] = [
        ...(same(after, field.value) ? [] : [{ row, col, label: field.label, kind: field.kind, before: field.value, after }]),
        { row, col: note, label: 'Note', kind: 'text', before: t.rows[row][note], after: withoutPart(said, year) },
      ]
      return { title: form.title, tab: 'Tax Return', reason: 'From the yearly statement', cells, anchors: [...[0, 1].map((c) => ({ row, col: c, value: t.rows[row][c] ?? '' })), ...headings(t.head, cells)] }
    },
  }
}
/** The amount of a tax bill in the Dashboard's list of key dates. */
export function billForm(raw: RawSheet, event: string): Form | null {
  const rows = raw.Dashboard ?? []
  const at = rows.findIndex((r) => ['Event', 'Amount', 'Date'].every((n) => r.some((c) => text(c) === n)))
  if (at < 0) return null
  const cells = rows[at].map(text), name = cells.indexOf('Event')
  const row = rows.findIndex((r, i) => i > at && text(r[name]) === event)
  if (row < 0) return null
  return rowForm(raw, 'Dashboard', event, row, { row: at, cells }, [name, cells.indexOf('Date')], [
    { id: 'amount', label: 'Amount to pay', kind: 'money', value: '', col: cells.indexOf('Amount'), hint: 'The amount HMRC shows. Change it if you correct the return.' },
  ], null, 'From HMRC')
}
export function paperForm(raw: RawSheet, name: string, who: string): Form | null {
  const t = tax(raw, 'Paper', 'Status')
  const whose = t ? t.head.cells.indexOf('Who') : -1
  const row = t && whose >= 0 ? t.rows.findIndex((r, i) => i > t.at && text(r[0]) === name && text(r[whose]) === who) : -1
  if (!t || row < 0) return null
  const col = t.head.cells.indexOf('Status')
  return rowForm(raw, 'Tax Return', who === 'Both' ? name : `${name}, ${who}`, row, t.head, [0, whose], [
    { id: 'status', label: 'Status', kind: 'choice', value: '', col, options: pairs(['To get', 'Have it', 'Not needed', text(t.rows[row][col])]) },
  ], null, 'Tax paper status')
}

/** The same cells put back as they were. */
export function undo(c: Change): Change {
  return {
    title: `Undo: ${c.title}`, tab: c.tab, reason: 'Undone in the app', whole: c.whole,
    cells: c.cells.map((x) => ({ ...x, before: x.after, after: x.before })),
    // Rows from the new one down have moved by one. The emptied row stays, ready for the next new account.
    also: c.also && undo(c.also),
    anchors: c.anchors.map((a) => (c.insertAt != null && a.row >= c.insertAt ? { ...a, row: a.row + 1 } : a)),
  }
}

/** One cell as it is in the sheet now. */
export interface Live { value: Cell; formula: string; isDate: boolean }
export type Look = (row: number, col: number) => Live
export interface Difference { label: string; kind: Kind; read: Cell; now: Cell }

export const rowsOf = (c: Change) => [...new Set([...c.cells, ...c.anchors].map((x) => x.row))].sort((a, b) => a - b)

/** What no longer matches the last reading. The change may only be written when this is empty. */
export function differences(c: Change, look: Look): Difference[] {
  const out: Difference[] = c.anchors.filter((a) => !same(a.value, look(a.row, a.col).value)).map((a) => ({ label: `Cell ${a1(a.row, a.col)}`, kind: 'text', read: a.value, now: look(a.row, a.col).value }))
  for (const x of c.cells) {
    if (x.row === c.insertAt) continue // not there yet
    const live = look(c.insertAt != null && x.row > c.insertAt ? x.row - 1 : x.row, x.col)
    if (x.kind === 'formula' ? squash(live.formula) !== squash(x.before) : live.formula || !same(x.before, live.value)) out.push({ label: x.label, kind: x.kind, read: x.before, now: live.formula || live.value })
  }
  return out
}
/** True when every cell holds what was sent. */
export const landed = (c: Change, look: Look) => c.cells.every((x) => { const l = look(x.row, x.col); return x.kind === 'formula' ? squash(l.formula) === squash(x.after) : same(l.value, x.after) })

/** A cell in words, for the person to read. */
export const say = (kind: Kind, c: Cell): string => (blank(c) ? 'Empty' : typeof c !== 'number' ? String(c) : kind === 'date' ? showDay(fromSheetDay(c)) : kind === 'money' ? moneyBox(c) : String(words(kind, c)))
const words = (kind: Kind, c: Cell): Cell => (blank(c) ? '(blank)' : kind === 'date' && typeof c === 'number' ? slashDay(c) : kind === 'percent' && typeof c === 'number' ? `${Number((c * 100).toFixed(4))}%` : c)
export const LOG_HEAD = ['Date', 'Tab', 'Cell', 'Item', 'Old value', 'New value', 'Source', 'Reason', 'Changed by']
export function logRows(c: Change, tabTitle: string, by: string, now: number): Cell[][] {
  const row = (cell: string, item: string, old: Cell, next: Cell): Cell[] => [now, tabTitle, cell, item, old, next, 'Entered in the wealth app', c.reason, by]
  const shown = c.cells.filter((x) => !x.silent)
  if (!c.whole) return shown.map((x) => row(a1(x.row, x.col), `${c.title}: ${x.label}`, words(x.kind, x.before), words(x.kind, x.after)))
  const cols = c.cells.map((x) => x.col), at = c.cells[0].row
  const all = (side: 'before' | 'after') => (shown.every((x) => blank(x[side])) ? '(blank)' : shown.map((x) => `${x.label}: ${words(x.kind, x[side])}`).join('; '))
  return [row(`${a1(at, Math.min(...cols))}:${a1(at, Math.max(...cols))}`, c.title, all('before'), all('after'))]
}

const value = (c: Cell, formula = false) => (blank(c) ? {} : { userEnteredValue: formula ? { formulaValue: c } : typeof c === 'number' ? { numberValue: c } : { stringValue: String(c) } })
const dateFormat = (type: string, pattern: string) => ({ userEnteredFormat: { numberFormat: { type, pattern } } })
const FORMATTED = 'userEnteredValue,userEnteredFormat.numberFormat'

/** One request list, which Google applies as a whole or not at all: the new values and their Change Log rows. */
export function requests(c: Change, ids: { sheet: number; log: number }, look: Look, log: Cell[][]) {
  return [
    ...(c.insertAt == null ? [] : [{ insertDimension: { range: { sheetId: ids.sheet, dimension: 'ROWS', startIndex: c.insertAt, endIndex: c.insertAt + 1 }, inheritFromBefore: true } }]),
    ...c.cells.map((x) => {
      const dress = x.kind === 'date' && !blank(x.after) && (c.insertAt != null || !look(x.row, x.col).isDate)
      return { updateCells: { start: { sheetId: ids.sheet, rowIndex: x.row, columnIndex: x.col }, rows: [{ values: [{ ...value(x.after, x.kind === 'formula'), ...(dress ? dateFormat('DATE', 'dd/mm/yyyy') : {}) }] }], fields: dress ? FORMATTED : 'userEnteredValue' } }
    }),
    { appendCells: { sheetId: ids.log, rows: log.map((r) => ({ values: r.map((v, i) => ({ ...value(v), ...(i === 0 ? dateFormat('DATE_TIME', 'dd/mm/yyyy hh:mm') : {}) })) })), fields: FORMATTED } },
  ]
}

/** True only for the few kinds of request above. Deleting, moving, sharing or clearing whole ranges never passes. */
export function onlyEdits(body: unknown): boolean {
  const list = (body as { requests?: unknown })?.requests
  if (!Array.isArray(list) || !list.length || Object.keys(body as object).length !== 1) return false
  return list.every((r) => {
    if (Object.keys(r).length !== 1) return false
    const { updateCells: u, insertDimension: d, appendCells: a } = r
    if (u) return !u.range && !!u.start && u.rows?.length === 1 && u.rows[0].values?.length === 1 && ['userEnteredValue', FORMATTED].includes(u.fields)
    if (d) return d.range?.dimension === 'ROWS' && d.range.endIndex - d.range.startIndex === 1
    return !!a && a.fields === FORMATTED
  })
}
