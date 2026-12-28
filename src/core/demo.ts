import { today } from './format'
import type { RawSheet } from './sheet'

/** Made-up figures for trying the app and for tests. Not anyone's data. */
export function demoSheet(now = today()): RawSheet {
  const s = (offset: number) => now + 25_569 + offset
  const head = ['Institute', 'Account', 'Type', 'Holder', 'Amount', 'Maturing', 'Fixed Interest', 'Annual Income', 'Potential Interest', 'Annual Potential', 'Notes', 'Last updated', 'Asset class', 'Paid in', 'Gain']
  const row = (i: string, a: string, t: string, h: string, amount: number | string, c: string, x: { m?: number; r?: number; u?: number; p?: number } = {}) =>
    [i, a, t, h, amount, x.m == null ? '' : s(x.m), x.r ?? '', '', '', '', '', x.u == null ? '' : s(x.u), c, x.p ?? '', '']
  const holdings = [
    row('Bank A', 'Easy access', 'GIA', 'Alex', 24_000, 'Cash savings', { r: 0.03, u: -4 }),
    row('Bank B', 'One-year fixed', 'GIA', 'Sam', 80_000, 'Cash savings', { m: 12, r: 0.045, u: -40 }),
    row('Bank C', 'One-year fixed', 'GIA', 'Sam', 60_000, 'Cash savings', { m: 140, r: 0.047 }),
    row('Platform D', 'Funds ISA', 'ISA', 'Alex', 150_000, 'Funds', { u: -4, p: 120_000 }),
    row('Platform D', 'Funds ISA', 'ISA', 'Sam', 90_000, 'Funds', { u: -4, p: 82_000 }),
    row('Provider E', 'Workplace pension', 'Pension', 'Alex', 410_000, 'Pension', { u: -4 }),
    row('Broker F', 'Company shares', 'Shares', 'Alex', '#N/A', 'Company shares', { u: -4 }),
    row('Fund house H', 'Growth VCT', 'VCT', 'Alex', 30_000, 'VCT', { u: -4, p: 32_000 }),
    row('Bank G', 'Old saver', 'GIA', 'Sam', 0, 'Cash savings'),
  ]
  const snap = (offset: number, factor: number) =>
    holdings.filter((r) => r[4] !== 0).map((r) => [s(offset), r[0], r[1], r[2], r[3], r[12], Math.round((typeof r[4] === 'number' ? r[4] : 70_000) * factor), '', 'Our Portfolio'])
  return {
    'Our Portfolio': [head, ...holdings, ['', '', '', '', '#N/A'], []],
    History: [
      ['Wealth history'], [], [],
      ['Date', 'Institute', 'Account', 'Type', 'Holder', 'Asset class', 'Value', 'Money in or out since last snapshot', 'Source'],
      ...[[-330, 0.9], [-240, 0.93], [-150, 0.92], [-60, 0.97], [-5, 0.995]].flatMap(([d, f]) => snap(d, f)),
    ],
    Dashboard: [
      ['Wealth dashboard'], [], [], ['Total wealth'], ['#N/A'], [],
      ['', '', '', '', '', '', 'Key dates'],
      ['', '', '', '', '', '', 'Event', '', '', 'Date', 'Days left'],
      ['', '', '', '', '', '', 'Tax return due', '', '', s(34), 34],
      ['', '', '', '', '', '', 'Last day to use ISA allowances', '', '', s(98), 98],
    ],
    VCT: [
      ['Example VCT'], ['Amount invested', 32_000], ['Income tax relief claimed', 9_600], ['Current value', 30_000], ['Dividends received', 3_100],
      ['Total return before tax relief', 1_100], ['Total return including tax relief', 10_700], ['Holding period ends', s(700)],
    ],
    Dividends: [
      ['Payment log'], ['Holding', 'Dividend', 'Payment date', 'Amount used (£)', 'Tax year', 'Status'],
      ['Growth VCT', 'First', s(-400), 1_500, '2025/26', 'Confirmed'], ['Growth VCT', 'Second', s(-200), 1_600, '2026/27', 'Confirmed'], ['Company shares', 'Quarter', s(-30), 120, '2026/27', 'Estimated'],
    ],
    'Share pool': [['Cost of the pool', 81_000]],
    Assumptions: [['Assumptions'], ['Value is out of date after (days)', 30], ['Highlight maturities within (days)', 90], [], ['Pensions that pay an income'],
      ['Pension', 'Holder', 'Yearly amount', 'Paid from age', 'Note'], ['Old employer', 'Alex', 4_000, 65, 'Before tax'], ['State Pension', 'Alex', 12_000, 67, '']],
  }
}
