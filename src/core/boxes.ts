import type { Cell } from './sheet'
import type { Entry } from './taxreturn'

/** HMRC's forms for 2025/26. The box numbers on the sheet follow these, and each is checked against its notes. */
const FILES = 'https://assets.publishing.service.gov.uk/media/'
export const FORMS: Record<string, { name: string; file: string }> = {
  SA100: { name: 'Main return', file: `${FILES}69c14d07cfa346b9d4704a8d/SA100-2026.pdf` },
  SA102: { name: 'Employment', file: `${FILES}69bd6a7a7e02b81c0d1c75ae/SA102-2026.pdf` },
  SA106: { name: 'Foreign', file: `${FILES}69bbd5d34b1db2e4ba9b645f/SA106_2026.pdf` },
  SA108: { name: 'Capital gains', file: `${FILES}69bd8990cfa346b9d47049e4/SA108-2026.pdf` },
  SA101: { name: 'Additional information', file: `${FILES}69c25b9ab920af63be1c770c/SA101_2026.pdf` },
}

/** Ready to copy, part of the figure is missing, a question to settle first, only on your own papers, or nothing to enter. */
export type State = 'ready' | 'part' | 'check' | 'you' | 'blank'
export const STATES: Record<State, string> = { ready: 'Ready', part: 'Not complete', check: 'Check first', you: 'Only you know', blank: 'Leave blank' }
/** The least settled part of a box decides for the whole box. */
const WORST: State[] = ['check', 'part', 'you', 'ready', 'blank']

export interface Part { amount: Entry; state: State; source: string }
export interface Box { who: string; form: string; section: string; box: string; asks: string; round: 'down' | 'up' | 'count'; parts: Part[]; state: State; exact: number | null; enter: number | null; words: string }
export interface Boxes { year: string; list: Box[] }

const text = (c: Cell) => (c == null ? '' : String(c).trim())
/** Whole pounds only: HMRC says to round income down, and expenses and tax paid up. The small amount stops 45.10 + 0.90 landing on the wrong side. */
export const whole = (n: number, round: Box['round']) => (round === 'up' ? Math.ceil(n - 1e-6) : Math.floor(n + 1e-6)) || 0

/** Reads the Return Boxes tab. Rows with the same person, form, section and box are parts of one box, and are added before rounding. */
export function parseBoxes(rows: Cell[][] | undefined): Boxes | null {
  const at = rows?.findIndex((r) => ['Who', 'Form', 'Box', 'Amount', 'Status'].every((n) => r.some((c) => text(c) === n))) ?? -1
  const year = rows?.slice(0, Math.max(at, 0)).flat().map((c) => text(c).match(/\d{4}\/\d{2}/)?.[0]).find(Boolean)
  if (!rows || at < 0 || !year) return null
  const head = rows[at].map(text), col = (r: Cell[], n: string) => r[head.indexOf(n)]
  const found = new Map<string, Box>()
  for (const r of rows.slice(at + 1)) {
    const [who, form, section, box] = ['Who', 'Form', 'Section', 'Box'].map((n) => text(col(r, n)))
    if (!who || !form || !box) continue
    const raw = col(r, 'Amount'), amount: Entry = typeof raw === 'number' ? raw : text(raw) || null
    const label = text(col(r, 'Status')).toLowerCase()
    const state = (Object.keys(STATES) as State[]).find((s) => STATES[s].toLowerCase() === label) ?? 'check'
    const key = [who, form, section, box].join('|'), round = text(col(r, 'Round')).toLowerCase()
    const b = found.get(key) ?? { who, form, section, box, asks: text(col(r, 'What the box asks for')), round: round === 'up' || round === 'count' ? round : 'down', parts: [], state: 'blank', exact: null, enter: null, words: '' }
    b.parts.push({ amount, state, source: text(col(r, 'Where the figure comes from')) })
    found.set(key, b)
  }
  for (const b of found.values()) {
    const figures = b.parts.flatMap((p) => (typeof p.amount === 'number' ? [p.amount] : []))
    b.state = WORST.find((s) => b.parts.some((p) => p.state === s)) ?? 'check'
    // A figure can only be called ready when every part of it is a figure.
    if (b.state === 'ready' && figures.length > 0 && figures.length < b.parts.length) b.state = 'part'
    if (b.state === 'ready' && b.parts.every((p) => p.amount == null)) b.state = 'part'
    b.exact = figures.length ? figures.reduce((a, n) => a + n, 0) : null
    b.enter = b.exact == null ? null : whole(b.exact, b.round)
    b.words = b.exact == null ? b.parts.map((p) => p.amount).find((a) => typeof a === 'string') as string ?? '' : ''
  }
  return { year, list: [...found.values()] }
}

export const boxesOf = (b: Boxes | null, who: string, year: string) => (b && b.year === year ? b.list.filter((x) => x.who === who) : [])
/** Boxes with something to enter, and how many of those are settled. */
export function progress(list: Box[]) {
  const used = list.filter((b) => b.state !== 'blank')
  return { ready: used.filter((b) => b.state === 'ready').length, of: used.length }
}
