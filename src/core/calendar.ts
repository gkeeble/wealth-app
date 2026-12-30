import type { DateKind, OwnDate, Tick } from './appdata'
import type { Day } from './format'
import type { Sheet } from './sheet'
import { RULES } from './tax'
import { deadline } from './taxreturn'
import type { Valued } from './wealth'

export interface Entry { id: string; day: Day; title: string; kind: DateKind; holder?: string; source: string; link?: string; value?: number; own?: boolean; /** The key of the account that matures. */ account?: string; /** Whose tax bill this is. */ pays?: string }
export type Done = Record<string, Tick>
/** The date is part of the key, so an account renewed to a new date is waiting again. */
export const doneKey = (e: Pick<Entry, 'id' | 'day'>) => `${e.id}@${e.day}`
export const sentKey = (year: string, name: string) => `sent|${year}|${name}`
export const isTicked = (done: Done | undefined, key: string) => !!done?.[key]?.on

const at = (y: number, m: number, d: number): Day => Date.UTC(y, m - 1, d) / 86_400_000
const yy = (y: number) => `${y}/${String((y + 1) % 100).padStart(2, '0')}`
const SA = 'https://www.gov.uk/self-assessment-tax-returns/deadlines'

const SCHEME = 'https://www.gov.uk/hmrc-internal-manuals/pensions-tax-manual/ptm056430'
const VOLUNTARY = 'https://www.gov.uk/hmrc-internal-manuals/pensions-tax-manual/ptm056410'
/** A scheme only has to pay a charge over £2,000 when more than the full allowance went in. Then it can be asked until 31 July. If it pays by choice, the usual tax deadline stands. */
const schemeDates = (sheet: Sheet): Entry[] => (sheet.pay?.past ?? []).filter((p) => p.charge > 0).map((p) => {
  const must = p.charge > RULES.pension.schemePays && p.allowance + p.over > RULES.pension.most
  return { id: `scheme-${p.year}`, day: must ? at(+p.year.slice(0, 4) + 2, 7, 31) : deadline(p.year), title: must ? `Last day to ask the pension scheme to pay the ${p.year} pension charge` : `Any ${p.year} pension charge is due, even if the pension scheme agrees to pay it`, kind: 'Tax', holder: sheet.pay!.holder, source: 'GOV.UK', link: must ? SCHEME : VOLUNTARY }
})

const GAPS = 'https://www.gov.uk/voluntary-national-insurance-contributions/deadlines'
/** The oldest gap that can still be filled drops off each 5 April. Listed once, and only for a State Pension below the full rate. */
const gapDates = (sheet: Sheet, from: Day): Entry[] => {
  const y = new Date(from * 86_400_000).getUTCFullYear(), year = from <= at(y, 4, 5) ? y : y + 1
  return sheet.pensions.filter((p) => /^state pension$/i.test(p.name) && p.yearly != null && p.yearly < RULES.statePensionWeek[0] * 52).map((p) => ({
    id: `gaps-${year}-${p.holder}`, day: at(year, 4, 5), title: `Last day to fill a ${yy(year - 7)} gap in National Insurance, if there is one`, kind: 'Tax', holder: p.holder, source: 'GOV.UK', link: GAPS }))
}

/** Once someone's return is sent, only their payment is left. The others still have the return to send. */
function afterSending(sheet: Sheet, list: Entry[], done: Done | undefined): Entry[] {
  const people = sheet.taxReturns?.people ?? [], years = people[0]?.years ?? []
  for (const year of years) {
    const sent = people.filter((p) => isTicked(done, sentKey(year, p.name))), left = people.filter((p) => !sent.includes(p)), due = deadline(year)
    if (!sent.length) continue
    const names = (e: Entry) => people.find((p) => e.title.includes(p.name))
    list = list.flatMap((e) => {
      if (e.kind !== 'Tax' || e.pays || !/\breturn\b/i.test(e.title) || (e.day !== due && e.id !== `tax-${due - 32}`)) return [e]
      const who = names(e)
      return who ? (sent.includes(who) ? [] : [e]) : left.map((p) => ({ ...e, id: `${e.id}-${p.name}`, holder: p.name }))
    })
    for (const p of sent) if (!list.some((e) => e.pays === p.name && e.day === due)) list.push({ id: `pay-${year}-${p.name}`, day: due, title: `Pay the tax for ${year}`, kind: 'Tax', holder: p.name, source: 'GOV.UK', link: PAY, pays: p.name })
  }
  return list
}
const PAY = 'https://www.gov.uk/pay-self-assessment-tax-bill'

/** Dates that come round every tax year. */
function taxDates(from: Day, to: Day): Entry[] {
  const out: Entry[] = []
  const add = (day: Day, title: string, link?: string) => {
    if (day >= from && day <= to) out.push({ id: `tax-${day}`, day, title, kind: 'Tax', source: link ? 'GOV.UK' : 'End of the tax year', link })
  }
  const first = new Date(from * 86_400_000).getUTCFullYear()
  for (let y = first; y <= first + 3; y++) {
    add(at(y, 1, 31), `Send your ${yy(y - 2)} tax return online and pay the tax`, SA)
    add(at(y, 4, 5), `Last day to use ${yy(y - 1)} allowances`)
    add(at(y, 7, 31), 'Second payment on account, if you make them', SA)
    add(at(y, 10, 5), `Tell HMRC if you need to send a ${yy(y - 1)} return for the first time`, SA)
    add(at(y, 12, 30), `Send your ${yy(y - 1)} return by today to pay through your tax code, if you can`, SA)
  }
  return out
}

const kindOf = (event: string): DateKind =>
  /\bgift/i.test(event) ? 'Gifts' : /\bvct\b/i.test(event) ? 'Investments' : /tax|allowance|pension/i.test(event) ? 'Tax' : 'Other'

function nextMonthly(date: number, from: Day, count: number): Day[] {
  const d = new Date(from * 86_400_000), first = d.getUTCMonth() + (d.getUTCDate() > date ? 1 : 0)
  return Array.from({ length: count }, (_, i) => Date.UTC(d.getUTCFullYear(), first + i, date) / 86_400_000)
}

export function entries(sheet: Sheet, items: Valued[], own: OwnDate[], from: Day, to: Day, monthly: number[] = [], done?: Done, back = 0): Entry[] {
  const early = from - back
  const inRange = (d: Day | null | undefined): d is Day => d != null && d >= early && d <= to
  const sheetDates: Entry[] = sheet.keyDates.filter((k) => inRange(k.day)).map((k) => ({ id: `key-${k.day}-${k.event}`, day: k.day, title: k.event, kind: kindOf(k.event), source: 'Dashboard tab', ...(k.amount && { value: k.amount }), ...(/^pay\b/i.test(k.event) && { pays: sheet.taxReturns?.people.find((p) => k.event.includes(p.name))?.name }) }))
  const taken = new Set(sheetDates.filter((e) => e.kind === 'Tax' && !e.pays).map((e) => e.day))
  const list: Entry[] = [
    ...sheetDates,
    // The sheet's own wording wins when it already covers the same tax date.
    ...taxDates(early, to).filter((e) => !taken.has(e.day)),
    ...[...schemeDates(sheet), ...gapDates(sheet, from)].filter((e) => inRange(e.day)),
    ...items.filter((h) => h.value > 0 && inRange(h.matures)).map((h): Entry => ({ id: `mat-${h.key}`, day: h.matures!, title: `${h.account} matures`, kind: 'Savings', holder: h.holder, value: h.value, account: h.key, source: 'Our Portfolio tab' })),
    ...own.filter((o) => inRange(o.day)).map((o): Entry => ({ id: o.id, day: o.day, title: o.title, kind: o.kind, source: 'Added by you', own: true })),
  ]
  // Only the next three, so a monthly reminder does not crowd out everything else.
  for (const d of monthly) for (const day of nextMonthly(d, from, 3)) if (inRange(day)) list.push({ id: `update-${day}`, day, title: 'Update your values', kind: 'Other', source: 'Learned from use' })
  if (inRange(sheet.vct?.holdUntil) && !sheetDates.some((e) => e.day === sheet.vct!.holdUntil)) list.push({ id: 'vct', day: sheet.vct!.holdUntil!, title: 'VCT holding period ends', kind: 'Investments', source: 'VCT tab' })
  return afterSending(sheet, list, done).filter((e) => inRange(e.day)).sort((a, b) => a.day - b.day || a.title.localeCompare(b.title))
}

/** The days to draw for one month, in weeks that start on Monday. Null is an empty square. */
export function monthDays(first: Day): (Day | null)[] {
  const d = new Date(first * 86_400_000)
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / 86_400_000
  return [...Array<null>((d.getUTCDay() + 6) % 7).fill(null), ...Array.from({ length: next - first }, (_, i) => first + i)]
}

/** A file any calendar app can open. Amounts are left out on purpose. */
export function toIcs(list: Entry[], stamp: Date): string {
  const d = (day: Day) => new Date(day * 86_400_000).toISOString().slice(0, 10).replaceAll('-', '')
  const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, ' ')
  const fold = (line: string) => {
    const parts: string[] = []
    let part = '', size = 0
    for (const ch of line) {
      const n = new TextEncoder().encode(ch).length
      if (size + n > 73) { parts.push(part); part = ' '; size = 1 }
      part += ch
      size += n
    }
    return [...parts, part].join('\r\n')
  }
  const now = stamp.toISOString().replace(/[-:]|\.\d+/g, '')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Wealth app//EN']
  for (const e of list) {
    lines.push('BEGIN:VEVENT', `UID:${encodeURIComponent(e.id)}@wealth-app`, `DTSTAMP:${now}`, `DTSTART;VALUE=DATE:${d(e.day)}`, `DTEND;VALUE=DATE:${d(e.day + 1)}`,
      `SUMMARY:${esc(e.holder ? `${e.title} (${e.holder})` : e.title)}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Reminder', 'TRIGGER:-P7D', 'END:VALARM', 'END:VEVENT')
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n'
}
