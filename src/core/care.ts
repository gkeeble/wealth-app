import type { Day } from './format'

/** Published averages to start from, not forecasts. Weekly fees are for people in the UK who pay for themselves. */
export const CARE = {
  checked: Date.UTC(2026, 11, 28) / 86_400_000 as Day,
  residential: 1_327, nursing: 1_574, weeks: 52,
  source: 'https://www.carehome.co.uk/advice/care-home-fees-and-costs-how-much-do-you-pay',
  /** Average stay in one study of 11,565 residents, and the share who stayed more than three years. */
  stayDays: 801, long: 0.27, staySource: 'https://researchonline.lse.ac.uk/id/eprint/33895',
}
/** What the setting starts at when it is turned on: the average for a care home without nursing, and the average stay. */
export const startingCare = (who: string[]) => ({ who, years: Math.round(CARE.stayDays / 365.25), yearly: Math.round((CARE.residential * CARE.weeks) / 1_000) * 1_000 })
