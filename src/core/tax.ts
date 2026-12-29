/**
 * Tax rules as data, for the 2027/28 tax year in England. When a Budget changes a figure, change it here.
 * rules.ts puts each one in words beside the page it came from.
 */
export const RULES = {
  /** The day every rule was last checked, as a day number: 28 December 2026. rules.ts lists the page for each. */
  checked: Date.UTC(2026, 11, 28) / 86_400_000,
  /** Thresholds are fixed until the tax year that starts in this year. After that the app raises some with inflation. */
  frozenUntil: 2031,
  allowance: 12_570, allowanceFalls: 100_000, basicBand: 37_700, additional: 125_140,
  main: [0.2, 0.4, 0.45], savings: [0.24, 0.44, 0.49], dividends: [0.1075, 0.3575, 0.3935],
  savingsStart: 5_000, savingsFree: [1_000, 500, 0], dividendFree: 500,
  gains: [0.18, 0.24], gainsFree: 3_000,
  pension: { most: 60_000, least: 10_000, falls: 260_000, threshold: 200_000, flexible: 10_000, schemePays: 2_000 },
  ni: { upper: 50_270, rates: [0.08, 0.02], givenUpFree: 2_000 },
  /** The most someone with no earnings can pay into a pension with tax relief, before and after the relief. */
  smallPension: { gross: 3_600, net: 2_880 }, giftYearly: 3_000, giftSmall: 250, giftWedding: [5_000, 2_500],
  isaYearly: 20_000, pensionTaxFree: 0.25, pensionTaxFreeMost: 268_275, recycling: [7_500, 0.3],
  statePensionAge: 67, statePensionWeek: [241.3, 250.7],
  /** Qualifying years for the full State Pension, and the weekly price of filling a gap in 2026/27. */
  /** Savings above the first limit mean paying for all your own care in England. Below the second they are not counted. */
  care: [23_250, 14_250],
  niYears: 35, niClass3: 18.4,
  estateRate: 0.4, estateRateCharity: 0.36, nilBand: 325_000, homeBand: 175_000, homeBandFalls: 2_000_000,
  /** Share of the full rate on a gift, by whole years between the gift and the death. */
  giftRate: [1, 1, 1, 0.8, 0.6, 0.4, 0.2],
}

/** The bands that move with inflation once the freeze ends. The others have no yearly increase in law. */
export interface Bands { allowance: number; basicBand: number; nilBand: number; homeBand: number; homeBandFalls: number }
export function bandsFor(taxYear: number, inflation: number): Bands {
  const k = (1 + inflation) ** Math.max(0, taxYear - RULES.frozenUntil + 1)
  const { allowance, basicBand, nilBand, homeBand, homeBandFalls } = RULES
  return { allowance: allowance * k, basicBand: basicBand * k, nilBand: nilBand * k, homeBand: homeBand * k, homeBandFalls: homeBandFalls * k }
}
export const bandsNow = () => bandsFor(0, 0)

export interface Income { other: number; interest: number; dividends: number; gains?: number }

/** Income Tax and Capital Gains Tax for one person for one year. "other" is pay and pensions. */
export function personalTax(i: Income, b: Bands = bandsNow()) {
  const total = i.other + i.interest + i.dividends
  const allowance = Math.max(0, b.allowance - Math.max(0, total - RULES.allowanceFalls) / 2)
  const other = Math.max(0, i.other - allowance)
  const spare = allowance - Math.min(allowance, i.other)
  const top = Math.max(b.basicBand, RULES.additional)
  const taxable = Math.max(0, total - allowance)
  const level = taxable > top ? 2 : taxable > b.basicBand ? 1 : 0
  const band = (from: number, amount: number, rates: number[]) => {
    const upTo = (edge: number) => Math.max(0, Math.min(from + amount, edge) - from)
    const basic = upTo(b.basicBand), higher = upTo(top) - basic
    return basic * rates[0] + higher * rates[1] + (amount - basic - higher) * rates[2]
  }
  const startLeft = Math.max(0, RULES.savingsStart - other)
  const free = RULES.savingsFree[level]
  // What is left of the allowance goes on interest or dividends, whichever costs least.
  const least = Math.min(...[spare, 0, i.interest - startLeft - free, spare - i.dividends + RULES.dividendFree].map((x) => {
    const onInterest = Math.min(i.interest, spare, Math.max(0, x))
    const interest = i.interest - onInterest
    const dividends = Math.max(0, i.dividends - (spare - onInterest))
    const interestFree = Math.min(interest, startLeft + free)
    const dividendFree = Math.min(dividends, RULES.dividendFree)
    return band(other + interestFree, interest - interestFree, RULES.savings) + band(other + interest + dividendFree, dividends - dividendFree, RULES.dividends)
  }))
  const gain = Math.max(0, (i.gains ?? 0) - RULES.gainsFree)
  const roomAtBasic = Math.max(0, b.basicBand - taxable)
  const gains = Math.min(gain, roomAtBasic) * RULES.gains[0] + Math.max(0, gain - roomAtBasic) * RULES.gains[1]
  return { income: band(0, other, RULES.main) + least, gains }
}

export interface Gift { amount: number; years: number }
export interface Estate {
  /** Everything except the home and pensions, after debts. */
  assets: number
  /** The home, after any mortgage, that passes to children or grandchildren. */
  home: number
  /** Pensions that count for Inheritance Tax. */
  pension: number
  gifts?: Gift[]
  /** How many people's allowances can be used. The second one comes from a husband, wife or civil partner who died first. */
  nilBands: number
  homeBands: number
}

export function estateTax(e: Estate, b: Bands = bandsNow()) {
  const value = Math.max(0, e.assets + e.home + e.pension)
  let nil = b.nilBand * e.nilBands, giftsCounted = 0, giftTax = 0
  // Older gifts use the allowance first.
  for (const g of [...(e.gifts ?? [])].filter((g) => g.years < 7).sort((x, y) => y.years - x.years)) {
    const covered = Math.min(nil, g.amount)
    nil -= covered
    giftsCounted += g.amount
    giftTax += (g.amount - covered) * RULES.estateRate * RULES.giftRate[Math.max(0, Math.floor(g.years))]
  }
  const fullHome = b.homeBand * e.homeBands
  const homeBand = Math.min(Math.max(0, e.home), Math.max(0, fullHome - Math.max(0, value - b.homeBandFalls) / 2))
  const taxable = Math.max(0, value - nil - homeBand)
  const tax = taxable * RULES.estateRate
  return { value, nil: Math.min(nil, value), homeBand, homeLost: Math.max(0, Math.min(fullHome, Math.max(0, e.home)) - homeBand), giftsCounted, giftTax, taxable, tax, pensionTax: value ? (tax * e.pension) / value : 0 }
}

/** The part of the first person's unused home allowance that passes on. It shrinks when their own estate is above the limit. */
export function homeBandPassed(firstEstate: number, b: Bands) {
  return Math.max(0, b.homeBand - Math.max(0, firstEstate - b.homeBandFalls) / 2) / b.homeBand
}

/** The same day of the year, seven years on, when a gift stops counting. */
export const sevenOn = (day: number) => { const d = new Date(day * 86_400_000); return Date.UTC(d.getUTCFullYear() + 7, d.getUTCMonth(), d.getUTCDate()) / 86_400_000 }
