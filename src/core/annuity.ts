import type { Day } from './format'

/** Kinds of income for life the plans can try. The joint ones go on at half after the holder dies. */
export type AnnuityKind = 'level' | 'prices' | 'joint' | 'jointRising'
export interface Annuity { share: number; age: number; kind: AnnuityKind; /** Yearly income for each £100,000, when a real quote replaces the example. */ quote?: number }

/** Example rates, not quotes. Yearly income before tax for each £100,000, in average health, at ages 55, 60, 65, 70 and 75. */
export const EXAMPLES = {
  checked: Date.UTC(2026, 11, 10) / 86_400_000 as Day,
  source: 'https://www.pensionbible.co.uk/guides/annuity-rates-uk',
  rates: {
    level: [7_049, 7_406, 8_176, 8_916, 10_208],
    prices: [4_503, 4_897, 5_631, 6_503, 7_763],
    joint: [6_687, 7_072, 7_616, 8_226, 9_143],
    jointRising: [4_588, 5_010, 5_574, 6_256, 7_263],
  } satisfies Record<AnnuityKind, number[]>,
}
/** The example for an age, on a straight line between the ages that are published. */
export function exampleRate(kind: AnnuityKind, age: number) {
  const r = EXAMPLES.rates[kind], x = Math.min(4, Math.max(0, (age - 55) / 5)), i = Math.min(3, Math.floor(x))
  return r[i] + (r[i + 1] - r[i]) * (x - i)
}
export const survivorShare = (kind: AnnuityKind) => (kind === 'joint' || kind === 'jointRising' ? 0.5 : 0)
export const riseOf = (kind: AnnuityKind, inflation: number) => (kind === 'prices' ? inflation : kind === 'jointRising' ? 0.03 : 0)
