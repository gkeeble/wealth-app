import { beforeEach, describe, expect, it } from 'vitest'
import { merge, migrate, NewerData } from '../src/core/appdata'
import { demoSheet } from '../src/core/demo'
import { HIDDEN, fromSheetDay, money, moneyChange, moneyShort, showDay } from '../src/core/format'
import { assertAllowed } from '../src/core/google'
import { parseSheet, SheetProblem } from '../src/core/sheet'
import { newKey, openVault, saveVault, WrongPassphrase } from '../src/core/vault'
import { groupBy, maturing, outOfDate, rememberGood, totalOf, trend, valueHoldings, withCost, yearlyInterest } from '../src/core/wealth'

const DAY = 20_800
const sheet = () => parseSheet(demoSheet(DAY))

describe('reading the sheet', () => {
  it('reads holdings and leaves out the totals row', () => {
    expect(sheet().holdings).toHaveLength(8)
    expect(sheet().keyDates.map((k) => k.day - DAY)).toEqual([34, 98])
    expect(sheet().sheetTotal).toBeNull()
  })
  it('follows headings when a column moves', () => {
    const raw = demoSheet(DAY)
    raw['Our Portfolio'] = raw['Our Portfolio'].map((r) => ['x', ...r])
    expect(totalOf(valueHoldings(parseSheet(raw), {}))).toBe(totalOf(valueHoldings(sheet(), {})))
  })
  it('stops when a needed tab or heading is gone', () => {
    const raw = demoSheet(DAY)
    raw['Our Portfolio'][0][4] = 'Value'
    expect(() => parseSheet(raw)).toThrow(SheetProblem)
    expect(() => parseSheet({ History: [] })).toThrow(/no Our Portfolio tab/)
  })
  it('converts sheet dates', () => expect(showDay(fromSheetDay(46_379))).toBe('23 Dec 2026'))
})

describe('figures', () => {
  it('uses the last snapshot when the sheet shows an error', () => {
    const shares = valueHoldings(sheet(), {}).find((h) => h.account === 'Company shares')!
    expect(shares).toMatchObject({ value: 69_650, standInFrom: DAY - 5 })
  })
  it('prefers a newer remembered figure', () => {
    const s = sheet()
    const key = s.holdings.find((h) => h.amount == null)!.key
    expect(valueHoldings(s, { [key]: { value: 71_000, day: DAY - 1 } }).find((h) => h.key === key)!.value).toBe(71_000)
    expect(rememberGood(s, { [key]: { value: 71_000, day: DAY - 1 } }, DAY)[key].value).toBe(71_000)
  })
  it('flags a holding with no figure anywhere', () => {
    const s = sheet()
    s.history = []
    expect(valueHoldings(s, {}).filter((h) => h.missing)).toHaveLength(1)
  })
  it('adds up the same however it is split', () => {
    const items = valueHoldings(sheet(), {})
    expect(totalOf(items)).toBe(883_650)
    for (const by of ['holder', 'type', 'assetClass'] as const) expect(groupBy(items, (h) => h[by]).reduce((a, g) => a + g.value, 0)).toBe(883_650)
  })
  it('works out interest, gains, maturities and old values', () => {
    const items = valueHoldings(sheet(), {})
    expect(yearlyInterest(items)).toBeCloseTo(720 + 3_600 + 2_820)
    expect(withCost(items).map((h) => h.gain)).toEqual([30_000, 8_000])
    expect(maturing(items).map((h) => h.matures! - DAY)).toEqual([12, 140])
    expect(outOfDate(items, DAY, 30).map((h) => h.institute)).toEqual(['Bank C', 'Bank B'])
  })
  it('draws one point per snapshot plus today, for everyone or one owner', () => {
    const s = sheet()
    expect(trend(s, 1, DAY)).toHaveLength(6)
    const one = trend(s, 1, DAY, 'Sam').at(-2)!
    expect(one.value).toBe(Math.round(80_000 * 0.995) + Math.round(60_000 * 0.995) + Math.round(90_000 * 0.995))
  })
})

describe('hidden amounts', () => {
  it('always look the same', () => {
    for (const v of [0, 5, 3_000_000, -20]) expect([money(v, false), moneyChange(v, false), moneyShort(v, false)]).toEqual([HIDDEN, HIDDEN, HIDDEN])
  })
})

describe('the sheet is read-only', () => {
  const D = 'https://www.googleapis.com'
  it.each([
    ['PUT', 'https://sheets.googleapis.com/v4/spreadsheets/abc/values/A1'],
    ['POST', 'https://sheets.googleapis.com/v4/spreadsheets/abc:batchUpdate'],
    ['PATCH', `${D}/upload/drive/v3/files/abc`],
    ['PATCH', `${D}/drive/v3/files/abc`],
    ['DELETE', `${D}/drive/v3/files/mine`],
    ['POST', `${D}/drive/v3/files/abc/permissions`],
    ['POST', 'https://example.com/drive/v3/files'],
  ])('blocks %s %s', (method, url) => expect(() => assertAllowed(url, method, 'mine')).toThrow())
  it('allows reading, copying and its own file', () => {
    assertAllowed('https://sheets.googleapis.com/v4/spreadsheets/abc', 'GET')
    assertAllowed(`${D}/drive/v3/files/abc/copy?fields=id`, 'POST')
    assertAllowed(`${D}/upload/drive/v3/files/mine?uploadType=media`, 'PATCH', 'mine')
  })
})

describe('settings', () => {
  const layout = (at: number) => ({ order: [String(at)], hidden: [], at })
  it('keeps the newest version of each part', () => {
    const m = merge({ schema: 1, layouts: { phone: layout(1), computer: layout(9) } }, { schema: 1, layouts: { phone: layout(5), computer: layout(2) }, sheet: { id: 'a', name: 'b', at: 1 } })
    expect([m.layouts.phone!.at, m.layouts.computer!.at, m.sheet!.id]).toEqual([5, 9, 'a'])
  })
  it('refuses data from a newer version', () => expect(() => migrate({ schema: 99, layouts: {} })).toThrow(NewerData))
})

describe('the offline copy', () => {
  const box = new Map<string, string>()
  beforeEach(() => {
    box.clear()
    globalThis.localStorage = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) } as Storage
  })
  it('opens only with the right passphrase and stores nothing readable', async () => {
    await saveVault(await newKey('correct horse battery'), { secret: 'Company shares' })
    expect([...box.values()].join()).not.toContain('shares')
    expect((await openVault<any>('correct horse battery')).content.secret).toBe('Company shares')
    await expect(openVault('wrong')).rejects.toThrow(WrongPassphrase)
  })
})
