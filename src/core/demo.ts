import { today } from './format'
import type { RawSheet } from './sheet'

const YEARS = ['2023/24', '2024/25', '2025/26', '2026/27']

/** Made-up figures for trying the app and for tests. Not anyone's data. */
export function demoSheet(now = today()): RawSheet {
  const s = (offset: number) => now + 25_569 + offset
  const head = ['Institute', 'Account', 'Type', 'Holder', 'Amount', 'Maturing', 'Fixed Interest', 'Annual Income', 'Potential Interest', 'Annual Potential', 'Notes', 'Last updated', 'Asset class', 'Paid in', 'Gain', 'Interest paid']
  const row = (i: string, a: string, t: string, h: string, amount: number | string, c: string, x: { m?: number; r?: number; u?: number; p?: number } = {}) =>
    [i, a, t, h, amount, x.m == null ? '' : s(x.m), x.r ?? '', '', '', '', '', x.u == null ? '' : s(x.u), c, x.p ?? '', '', x.m == null ? '' : 'At maturity']
  const holdings = [
    row('Bank A', 'Easy access', 'Savings', 'Alex', 24_000, 'Cash savings', { r: 0.03, u: -4 }),
    row('Bank B', 'One-year fixed', 'Savings', 'Sam', 80_000, 'Cash savings', { m: 12, r: 0.045, u: -40 }),
    row('Bank C', 'One-year fixed', 'Savings', 'Sam', 60_000, 'Cash savings', { m: 140, r: 0.047 }),
    row('Platform D', 'Funds ISA', 'ISA', 'Alex', 150_000, 'Funds', { u: -4, p: 120_000 }),
    row('Platform D', 'Funds ISA', 'ISA', 'Sam', 90_000, 'Funds', { u: -4, p: 82_000 }),
    row('Provider E', 'Workplace pension', 'Pension', 'Alex', 410_000, 'Pension', { u: -4 }),
    row('Broker F', 'Company shares', 'Shares', 'Alex', '#N/A', 'Company shares', { u: -4 }),
    row('Fund house H', 'Growth VCT', 'VCT', 'Alex', 30_000, 'VCT', { u: -4, p: 32_000 }),
    row('Bank G', 'Old saver', 'Savings', 'Sam', 0, 'Cash savings'),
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
      ['Holding', 'Shares held', 'Holder', 'Tax treatment'], ['Growth VCT', 1, 'Alex', 'Tax-free if the VCT conditions are met'], ['Company shares', 1, 'Alex', 'Taxable'], [],
      ['Payment log'], ['Holding', 'Dividend', 'Payment date', 'Amount used (£)', 'Tax year', 'Status'],
      ['Growth VCT', 'First', s(-400), 1_500, '2025/26', 'Confirmed'], ['Growth VCT', 'Second', s(-200), 1_600, '2026/27', 'Confirmed'], ['Company shares', 'Quarter', s(-30), 120, '2026/27', 'Estimated'],
    ],
    'Tax Return': [
      ['Tax return'], [],
      ['Alex'], ['Line', 'Where it goes on the return', ...YEARS],
      ['Pay from work', 'Employment pages (SA102) box 1', 88_000, 91_000, 96_500, 71_000],
      ['Tax taken from pay', 'Employment pages (SA102) box 2', 22_600, 23_900, 26_100, 19_000],
      ['UK interest', 'SA100 box 2 for UK accounts. Added up from the interest list below', 510, 640, 0, 0],
      ['Dividends from UK companies', 'SA100 box 4', 60, 75, 90, 40],
      ['Foreign dividends', 'Foreign pages (SA106)', 0, 300, 410, 120],
      ['US tax actually taken', 'Foreign pages', 0, 45, 'Not entered', 'Not entered'],
      ['Total taxable dividends', 'Check figure', 60, 375, 500, 160],
      ['Company shares sold', 'Includes shares sold to pay the tax', 200, 150, 120, 40],
      ['Share gain or loss', 'Needs the sale dates and prices', 4_200, -1_300, 'Needs sale prices', 'Needs sale prices'],
      ['Items missing', 'Blank cells', 0, 1, 4, 4], [],
      ['Sam'], ['Line', 'Where it goes on the return', ...YEARS],
      ['UK interest', 'SA100 box 2', 3_900, 5_100, 0, 0],
      ['UK fund and company dividends', 'SA100 boxes 4 and 5'],
      ["Yearly interest at today's balances and rates", 'A guide only', '', '', '', 6_420],
      ['Items missing', 'Blank cells', '', '', 3, 3], [],
      ['Interest received outside ISAs'], ['Provider', 'Holder', ...YEARS, 'Yearly estimate now', 'Note'],
      ['Bank A', 'Alex', 510, 640, '', '', 720, 'Annual interest statement'], ['Bank B', 'Sam', 2_100, 2_800, '', '', 3_600, 'Annual interest statement'], ['Bank C', 'Sam', 1_800, 2_300, '', '', 2_820, ''],
      ['Leave out interest from ISAs.'], [],
      ['Papers to collect for 2025/26'], ['Paper', 'Where to get it and what it is for', 'Who', 'Status'],
      ['P60', 'Employer', 'Alex', 'Have it'], ['Interest statements', 'Bank A', 'Alex', 'Have it'], ['Interest statements', 'Banks B and C', 'Sam', 'To get'], ['Gift Aid donations', 'Your own records', 'Sam', 'Not needed'], ['Fund tax report', 'Platform D', 'Both', 'To get'], ['Share sale statement', 'Broker F', 'Alex', 'To get'], [],
      ["Alex's filed returns compared with the records here"], ['Item', 'What the comparison shows', '2023/24 filed', '2024/25 filed', '2023/24 records', '2024/25 records'],
      ['Pay', 'Agrees', 88_000, 91_000, 88_000.4, 91_000.2], ['Foreign dividends', 'Missing from the return', 0, 0, 0, 300], ['UK interest', 'No statement yet', 510, 640, 'Not entered', 640], [],
      ['Possible extra tax if these returns are corrected (estimate)'], ['Item', 'How it is worked out', '2023/24', '2024/25'],
      ['Dividends left out', 'Estimated at £101 or less', 0, 101], ['Pension relief', 'Open question: only if it was claimed twice', 0, 250], ['Total', 'An estimate', 0, 351],
    ],
    'Return Boxes': [
      ['Return boxes for 2025/26'], [], ['Who', 'Form', 'Section', 'Box', 'What the box asks for', 'Amount', 'Round', 'Status', 'Where the figure comes from'],
      ['Alex', 'SA100', 'What makes up your return', 'Q1', 'Employment', 'Yes', '', 'Ready', 'One employer in the year'],
      ['Alex', 'SA100', 'Income: interest and dividends', '1', 'Taxed UK interest', '', 'Down', 'Leave blank', 'No bank took tax off'],
      ['Alex', 'SA100', 'Income: interest and dividends', '2', 'Untaxed UK interest', 730.6, 'Down', 'Ready', 'Bank A statement'],
      ['Alex', 'SA100', 'Income: interest and dividends', '4', 'Dividends from UK companies', 90.75, 'Down', 'Ready', 'Dividend vouchers'],
      ['Alex', 'SA102', 'Employment', '1', 'Pay from this employment', 96_500.9, 'Down', 'Ready', 'P60'],
      ['Alex', 'SA102', 'Employment', '2', 'UK tax taken off pay in box 1', 26_100.1, 'Up', 'Ready', 'P60'],
      ['Alex', 'SA102', 'Employment', '6', 'Were you a director of this company?', '', '', 'Only you know', 'Yes or No'],
      ['Alex', 'SA106', 'Dividends from foreign companies: Ireland', 'Your reference', 'What this entry is', 'Platform D Irish ETFs', '', 'Ready', 'Payments from two funds based in Ireland'],
      ['Alex', 'SA106', 'Dividends from foreign companies: Ireland', 'Includes', 'World fund', 210.25, '', 'Ready', '1 Jul 2025 £210.25'],
      ['Alex', 'SA106', 'Dividends from foreign companies: Ireland', 'Includes', 'Europe fund', 199.75, '', 'Ready', '1 Oct 2025 £199.75'],
      ['Alex', 'SA106', 'Dividends from foreign companies: Ireland', 'B', 'Income before any tax taken off', 410, 'Down', 'Ready', 'Platform D tax report'],
      ['Alex', 'SA108', 'Listed shares and securities', '23', 'Number of disposals', 4, 'Count', 'Ready', 'Company shares'],
      ['Alex', 'SA108', 'Listed shares and securities', '23', 'Number of disposals', 9, 'Count', 'Ready', 'Platform D'],
      ['Alex', 'SA108', 'Listed shares and securities', '26', 'Gains in the year, before losses', 'Needs sale prices', 'Down', 'Not complete', 'Company shares'],
      ['Alex', 'SA108', 'Listed shares and securities', '26', 'Gains in the year, before losses', 310.4, 'Down', 'Ready', 'Platform D'],
      ['Alex', 'SA101', 'Pension savings tax charges', '10', 'Savings above the annual allowance', 1_200, 'Down', 'Check first', 'An estimate'],
      ['Sam', 'SA100', 'Income: interest and dividends', '2', 'Untaxed UK interest', 'Not entered', 'Down', 'Not complete', 'Banks B and C'],
    ],
    'Gifts: Robin': [['Date', 'Item', 'Amount'], [s(-900), 'House deposit', 40_000], [s(-300), 'Yearly savings', 4_000, '', '', 'Gifts out of normal expenditure'], [2_024, 'Rent help', 3_000], [s(-800), 'Child Trust Fund', 12_000, '', '', 'Child’s own money, not a gift'], ['', 'TOTAL', 59_000]],
    Pay: [
      ['Pay from work (Alex)'], [], ['Pension contributions against the yearly allowance'], ['Item', '2024/25', '2025/26', 'Meaning'],
      ['Your pension allowance', 60_000, 60_000], ['Contributions over the allowance', 0, 0], ['Tax charge if nothing is carried forward', 0, 0], [],
      ['Pay date', 'Tax year', 'Tax month', 'Taxable pay to date (£)', 'Tax to date (£)', 'Your pension to date (£)', 'Employer pension to date (£)'],
      ...[[2025, 8_042, 600, 480], [2026, 7_889, 640, 500]].flatMap(([y, pay, own, emp]) => Array.from({ length: y === 2025 ? 12 : 9 }, (_, i) => ['', `${y}/${y - 1999}`, i + 1, pay * (i + 1), 0, own * (i + 1), emp * (i + 1)])),
    ],
    'Share pool': [['Shares in the pool', 500], ['Cost of the pool', 81_000], ['Share price now', 140]],
    Vesting: [['Vesting date', 'Shares vesting', 'Shares kept (estimate)'], [s(40), 50, 21], [s(130), 60, 25], ['Total', 110, 46]],
    Prices: [['Company prices'], ['Price now ($)', 180], ['Highest in the past year ($)', 240], ['Lowest in the past year ($)', 150], ['Trading window closes', s(20)], ['Price a year ago ($)', 200], ['Index change over the year', 0.08],
      ['Share symbol', 'DEMO'], ['Market index', 'Market index M', '', 'Results date', 'Results', 'Status', 'Close before ($)', 'Close after ($)', 'Change'], ['Quarter end', 'Share price ($)'],
      ...[120, 132, 125, 150, 141, 160, 172, 150, 158, 181, 176, 200, 190, 210, 185, 205, 221, 196, 204, 170, 188].map((p, i) => [s(-30 - 91 * i), p, '', ...(i < 6 ? [s(55 - 91 * i), `Quarter ${4 - (i % 4)}`, i ? 'Published' : 'Expected', '', '', i ? [0, -0.05, 0.08, -0.02, 0.12, -0.09][i] : ''] : [])])],
    Assumptions: [['Assumptions'], ['Value is out of date after (days)', 30], ['Highlight maturities within (days)', 90], [], ['Pensions that pay an income'],
      ['Pension', 'Holder', 'Yearly amount', 'Paid from age', 'Note'], ['Old employer', 'Alex', 4_000, 65, 'Before tax'], ['State Pension', 'Alex', 12_000, 67, ''], [],
      ['Workplace pension choices'], ['Own payment', 'Holder', 'Company match', 'From National Insurance', 'Company total', 'Chosen now'],
      [0.03, 'Alex', 0.03, 0, 0.03, 'No'], [0.05, 'Alex', 0.0625, 0, 0.0625, 'No'], [0.08, 'Alex', 0.0625, 0, 0.0625, 'Yes'], ['Cash instead of pension', 'Alex', '', '', 0.05, 'No']],
  }
}
