const pounds = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 })
const percent = new Intl.NumberFormat('en-GB', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 })
const longDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const dateTime = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** Hidden amounts always have the same length, so they give no clue to size. */
export const HIDDEN = '£XXX,XXX'

export const money = (value: number, show: boolean) => (show ? pounds.format(value) : HIDDEN)

const pennies = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })
/** To the penny, for a bill to pay. */
export const moneyExact = (value: number, show: boolean) => (show ? pennies.format(value) : HIDDEN)

/** Tidies what is typed in a money box: £, commas and up to two decimals. Anything that is not a figure is dropped. */
export function typedMoney(text: string) {
  const [, whole = '', rest] = /^(\d*)(?:(\.\d{0,2}).*)?/.exec(text.replace(/[^\d.]/g, '')) ?? []
  if (!whole && rest == null) return ''
  return `£${(whole.replace(/^0+(?=\d)/, '') || '0').replace(/\B(?=(\d{3})+$)/g, ',')}${rest ?? ''}`
}
export const moneyBox = (value: number | null) => (value == null ? '' : typedMoney(Number.isInteger(value) ? String(value) : value.toFixed(2)))
/** The figure in a money box, or null when it is empty. */
export const readMoney = (text: string) => { const t = text.replace(/[^\d.]/g, ''); return /\d/.test(t) ? Number(t) : null }

export function moneyChange(value: number, show: boolean) {
  if (!show) return HIDDEN
  return Math.round(value) === 0 ? 'No change' : `${value > 0 ? '+' : ''}${pounds.format(value)}`
}

export function moneyShort(value: number, show: boolean) {
  if (!show) return HIDDEN
  if (Math.abs(value) < 500) return '£0'
  return Math.abs(value) >= 1e6 ? `£${(value / 1e6).toFixed(2)}m` : `£${Math.round(value / 1e3)}k`
}

/** Hides any amounts inside a note from the sheet. */
export const quiet = (note: string, show: boolean) => (show ? note : note.replace(/£[\d,.]*\d/g, '£XXX'))

export const pct = (value: number) => percent.format(value)

/** Dates are days since 1970, so time zones cannot move them. */
export type Day = number
const MS = 86_400_000
export const showDay = (day: Day) => longDate.format(day * MS)
export const showTime = (ms: number) => dateTime.format(ms)
export const fromSheetDay = (serial: number): Day => Math.floor(serial) - 25_569
export function today(now = new Date()): Day {
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / MS
}

/** The same day some months later, or the last day of a shorter month. */
export function addMonths(day: Day, months: number): Day {
  const d = new Date(day * MS), y = d.getUTCFullYear(), m = d.getUTCMonth() + months
  return Date.UTC(y, m, Math.min(d.getUTCDate(), new Date(Date.UTC(y, m + 1, 0)).getUTCDate())) / MS
}

export function daysAway(day: Day, from: Day) {
  const n = day - from
  if (n === 0) return 'Today'
  if (n === 1) return 'Tomorrow'
  if (n < 0) return `${-n} ${n === -1 ? 'day' : 'days'} ago`
  return `${n.toLocaleString('en-GB')} days`
}
