import { money, type Day } from './format'
import { FSCS_LIMIT, FSCS_SOURCE } from './risk'
import { RULES } from './tax'

/** One rule the app uses, in words, with the page it was checked against. */
export interface Rule { group: string; rule: string; link: string }

const G = 'https://www.gov.uk/', P = `${G}government/publications/`, M = `${G}hmrc-internal-manuals/`
const RATES = `${P}budget-2026-overview-of-tax-legislation-and-rates-ootlar/annex-a-rates-and-allowances`
const pounds = (n: number) => money(n, true)
const pct = (n: number) => `${Math.round(n * 1e4) / 100}%`
const list = (r: readonly number[]) => `${pct(r[0])}, ${pct(r[1])} and ${pct(r[2])}`
const { pension: p, ni } = RULES

/** Every tax rule the app relies on. The figures are the ones the sums use, so the list cannot drift from them. */
export const RULEBOOK = {
  // Income Tax
  allowance: { group: 'Income Tax', rule: `The Personal Allowance is ${pounds(RULES.allowance)}. It falls by £1 for every £2 of income above ${pounds(RULES.allowanceFalls)}.`, link: RATES },
  main: { group: 'Income Tax', rule: `Pay and pensions are taxed at ${list(RULES.main)}. The basic band is ${pounds(RULES.basicBand)} and the top rate starts at ${pounds(RULES.additional)}.`, link: RATES },
  savings: { group: 'Income Tax', rule: `Interest is taxed at ${list(RULES.savings)} from 6 April 2027. The first ${pounds(RULES.savingsFree[0])} is free for basic-rate taxpayers, ${pounds(RULES.savingsFree[1])} for higher-rate, and none at the top rate.`, link: RATES },
  savingsStart: { group: 'Income Tax', rule: `Up to ${pounds(RULES.savingsStart)} more interest is free. That falls by £1 for every £1 of other income above the Personal Allowance.`, link: `${G}apply-tax-free-interest-on-savings/how-much-is-tax-free` },
  dividends: { group: 'Income Tax', rule: `Dividends are taxed at ${list(RULES.dividends)}, after the first ${pounds(RULES.dividendFree)}.`, link: RATES },
  order: { group: 'Income Tax', rule: 'From April 2027 the Personal Allowance goes against pay and pensions first. What is left goes wherever it saves most.', link: `${P}changes-to-tax-rates-for-property-savings-and-dividend-income/change-to-tax-rates-for-property-savings-and-dividend-income-technical-note` },
  frozen: { group: 'Income Tax', rule: `Thresholds stay fixed until 5 April ${RULES.frozenUntil}.`, link: `${P}budget-2025-overview-of-tax-legislation-and-rates-ootlar/budget-2025-overview-of-tax-legislation-and-rates-ootlar` },
  ni: { group: 'Income Tax', rule: `Employees pay National Insurance at ${pct(ni.rates[0])}, then ${pct(ni.rates[1])} on pay above ${pounds(ni.upper)}.`, link: RATES },
  deadlines: { group: 'Income Tax', rule: 'Online tax returns and payment are due by 31 January. A second payment on account is due by 31 July, and new returns must be registered by 5 October.', link: `${G}self-assessment-tax-returns/deadlines` },
  // Savings, ISAs and investments
  isa: { group: 'Savings, ISAs and investments', rule: `Each person can pay ${pounds(RULES.isaYearly)} a tax year into ISAs.`, link: RATES },
  cashIsa: { group: 'Savings, ISAs and investments', rule: `All ${pounds(RULES.isaYearly)} can go into a cash ISA. The plan to cut that to £12,000 from April 2027 was dropped.`, link: `${P}tax-free-savings-newsletter-24/tax-free-savings-newsletter-24-october-2026` },
  gains: { group: 'Savings, ISAs and investments', rule: `Gains are taxed at ${pct(RULES.gains[0])} and ${pct(RULES.gains[1])}, after the first ${pounds(RULES.gainsFree)} a tax year.`, link: `${G}guidance/capital-gains-tax-rates-and-allowances` },
  losses: { group: 'Savings, ISAs and investments', rule: 'A loss can be set against gains. It has to be claimed within four years of the end of the tax year of the sale.', link: `${G}capital-gains-tax/losses` },
  shareMatch: { group: 'Savings, ISAs and investments', rule: 'Shares sold are matched first to shares of the same kind acquired that day, then in the next 30 days, then to the average cost of the rest.', link: `${P}shares-and-capital-gains-tax-hs284-self-assessment-helpsheet/hs284-shares-and-capital-gains-tax-2026` },
  vct: { group: 'Savings, ISAs and investments', rule: 'VCT dividends and gains are free of tax. The shares must be kept for five years to keep the Income Tax relief.', link: `${G}guidance/venture-capital-schemes-tax-relief-for-investors` },
  protection: { group: 'Savings, ISAs and investments', rule: `Savings are protected up to ${pounds(FSCS_LIMIT)} for each person with each authorised bank. This limit is not a GOV.UK rule. It comes from the Financial Services Compensation Scheme.`, link: FSCS_SOURCE },
  // Paying into a pension
  pensionMost: { group: 'Paying into a pension', rule: `The pension allowance is ${pounds(p.most)} a tax year, counting the employer’s payments.`, link: `${G}tax-on-your-private-pension/annual-allowance` },
  taper: { group: 'Paying into a pension', rule: `It falls by £1 for every £2 of adjusted income above ${pounds(p.falls)}, to no less than ${pounds(p.least)}. It stays in full if threshold income is ${pounds(p.threshold)} or less.`, link: `${G}guidance/pension-schemes-work-out-your-tapered-annual-allowance` },
  flexible: { group: 'Paying into a pension', rule: `After taking taxable money flexibly from a pension, only ${pounds(p.flexible)} a tax year can go into pots like it without a charge. Unused allowance from earlier years cannot raise that.`, link: `${M}pensions-tax-manual/ptm056510` },
  triggers: { group: 'Paying into a pension', rule: 'Taking income from drawdown sets off that lower limit, and so does cash taken straight from an untouched pot.', link: `${M}pensions-tax-manual/ptm056520` },
  noTrigger: { group: 'Paying into a pension', rule: 'Taking only the tax-free lump sum does not, nor does buying an annuity for life that cannot go down.', link: `${M}pensions-tax-manual/ptm056530` },
  carry: { group: 'Paying into a pension', rule: 'Allowance left over from the last three tax years can be used, the earliest first, if you were in a pension scheme in that year.', link: `${G}guidance/check-if-you-have-unused-annual-allowances-on-your-pension-savings` },
  charge: { group: 'Paying into a pension', rule: 'Anything over the allowance is added to income and taxed at the rates it reaches.', link: `${P}pensions-tax-charges-on-any-excess-over-the-lifetime-allowance-annual-allowance-special-annual-allowance-and-on-unauthorised-payments-hs345-self/hs345-pension-savings-tax-charges-2026` },
  schemePays: { group: 'Paying into a pension', rule: `A scheme has to pay the charge from the pension, if asked in time, only when it is above ${pounds(p.schemePays)} and more than ${pounds(p.most)} went into that scheme. Otherwise it can choose.`, link: `${G}guidance/who-must-pay-the-pensions-annual-allowance-tax-charge` },
  schemeDate: { group: 'Paying into a pension', rule: 'When the scheme has to pay, the last day to ask is 31 July in the year after the tax year ends. When it chooses to pay, the tax is still due by 31 January.', link: `${M}pensions-tax-manual/ptm056430` },
  small: { group: 'Paying into a pension', rule: `Someone with no earnings can pay in ${pounds(RULES.smallPension.net)} a tax year, which tax relief makes up to ${pounds(RULES.smallPension.gross)}.`, link: `${G}tax-on-your-private-pension/pension-tax-relief` },
  givenUp: { group: 'Paying into a pension', rule: `From 6 April 2029 only the first ${pounds(ni.givenUpFree)} a year of pay given up for pension is free of National Insurance. Income Tax relief does not change.`, link: `${P}changes-to-salary-sacrifice-for-pensions-from-april-2029/changes-to-salary-sacrifice-for-pensions-from-april-2029` },
  // Taking a pension
  taxFree: { group: 'Taking a pension', rule: `Usually ${pct(RULES.pensionTaxFree)} of a pension can be taken tax-free, up to ${pounds(RULES.pensionTaxFreeMost)} in a lifetime. The rest is taxed as income.`, link: `${G}tax-on-pension/tax-free` },
  minimumAge: { group: 'Taking a pension', rule: 'The earliest age is normally 55, and 57 from 6 April 2028. Some schemes protect an earlier age.', link: `${P}increasing-normal-minimum-pension-age/increasing-normal-minimum-pension-age` },
  stateAge: { group: 'Taking a pension', rule: `State Pension age is ${RULES.statePensionAge} for people born from 6 March 1961 to 5 April 1977.`, link: `${P}state-pension-age-timetable/state-pension-age-timetable` },
  stateRate: { group: 'Taking a pension', rule: `The full new State Pension is ${RULES.statePensionWeek.map((x) => `£${x.toFixed(2)}`).join(' a week in 2026/27 and ')} in 2027/28.`, link: `${P}benefit-and-pension-rates-2027-to-2028/proposed-benefit-and-pension-rates-2027-to-2028` },
  stateRise: { group: 'Taking a pension', rule: 'It rises each year by the highest of earnings, prices or 2.5%. The plans here use only your inflation figure, which is more cautious.', link: `${G}new-state-pension/what-youll-get` },
  extraYear: { group: 'Taking a pension', rule: `Each National Insurance year added since April 2016 raises a part-built State Pension by about £${(RULES.statePensionWeek[0] / RULES.niYears).toFixed(2)} a week, up to the full rate.`, link: `${P}your-new-state-pension-explained/your-state-pension-explained` },
  gapCost: { group: 'Taking a pension', rule: `Filling a gap costs £${RULES.niClass3.toFixed(2)} a week in 2026/27. The two tax years before that are charged at their own rates.`, link: `${G}voluntary-national-insurance-contributions/rates` },
  gapDate: { group: 'Taking a pension', rule: 'Gaps can be filled for the past six tax years. The deadline is 5 April each year.', link: `${G}voluntary-national-insurance-contributions/deadlines` },
  recycling: { group: 'Taking a pension', rule: `Tax-free cash cannot be planned as a way to pay more into a pension. That can be taxed as an unauthorised payment when the cash is over ${pounds(RULES.recycling[0])} and the extra payments are more than ${pct(RULES.recycling[1])} of it.`, link: `${M}pensions-tax-manual/ptm133810` },
  // Care costs
  care: { group: 'Care costs', rule: `In England, someone with more than ${pounds(RULES.care[0])} normally pays for all of their own care. The council can start to help below that, and ignores the first ${pounds(RULES.care[1])}.`, link: `${P}social-care-charging-for-local-authorities-2026-to-2027/social-care-charging-for-care-and-support-2026-to-2027-local-authority-circular` },
  // Inheritance Tax
  estate: { group: 'Inheritance Tax', rule: `Tax is ${pct(RULES.estateRate)} above the ${pounds(RULES.nilBand)} tax-free band. It can be ${pct(RULES.estateRateCharity)} when at least a tenth goes to charity, which the app does not count.`, link: `${G}inheritance-tax` },
  home: { group: 'Inheritance Tax', rule: `A home left to children or grandchildren adds up to ${pounds(RULES.homeBand)}. That falls by £1 for every £2 of estate above ${pounds(RULES.homeBandFalls)}. Unused amounts pass to a husband, wife or civil partner.`, link: `${G}guidance/inheritance-tax-residence-nil-rate-band` },
  estateFrozen: { group: 'Inheritance Tax', rule: `These limits stay fixed until 5 April ${RULES.frozenUntil}, then rise with prices.`, link: `${P}inheritance-tax-thresholds/inheritance-tax-thresholds` },
  pensionEstate: { group: 'Inheritance Tax', rule: 'Most unused pensions count from 6 April 2027. Those left to a husband, wife or civil partner are free of the tax.', link: `${P}inheritance-tax-on-pensions-technical-note-3/technical-note-3-further-information-on-inheritance-tax-and-pensions` },
  inherited: { group: 'Inheritance Tax', rule: 'Family pay Income Tax on a pension they inherit if the owner died at 75 or over. Below 75 it is usually free of Income Tax.', link: `${G}tax-on-pension-death-benefits` },
  gifts: { group: 'Inheritance Tax', rule: `Gifts count for seven years. Each person can also give ${pounds(RULES.giftYearly)} a tax year, and ${pounds(RULES.giftSmall)} to any number of other people, at once free of the tax. Wedding gifts are free up to ${pounds(RULES.giftWedding[0])} for a child and ${pounds(RULES.giftWedding[1])} for a grandchild.`, link: `${G}inheritance-tax/gifts` },
  spareIncome: { group: 'Inheritance Tax', rule: 'Regular gifts are free of the tax at once if they are normal for the giver, come out of income after tax, and leave enough income for the usual standard of living.', link: `${M}inheritance-tax-manual/ihtm14231` },
  spareYears: { group: 'Inheritance Tax', rule: 'HMRC looks first at income in the year of the gift. Without evidence to the contrary, it treats income as savings after two years.', link: `${M}inheritance-tax-manual/ihtm14250` },
  spouse: { group: 'Inheritance Tax', rule: `Leaving everything to a husband, wife or civil partner is normally free of the tax. There is a limit of ${pounds(RULES.nilBand)} if only the one who dies is a long-term UK resident.`, link: `${M}inheritance-tax-manual/ihtm47030` },
} as const satisfies Record<string, Rule>
export type RuleId = keyof typeof RULEBOOK
export const GROUPS = ['Income Tax', 'Savings, ISAs and investments', 'Paying into a pension', 'Taking a pension', 'Care costs', 'Inheritance Tax'] as const
export type RuleGroup = (typeof GROUPS)[number]
export const rulesIn = (g: RuleGroup): Rule[] => Object.values(RULEBOOK).filter((r) => r.group === g)

/** Rules are due a fresh check once a new tax year has begun. */
export function rulesDue(day: Day) {
  const d = new Date(RULES.checked * 86_400_000), april = (y: number) => Date.UTC(y, 3, 6) / 86_400_000, y = d.getUTCFullYear()
  return day >= (RULES.checked < april(y) ? april(y) : april(y + 1))
}
