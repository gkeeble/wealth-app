/** A size someone chose: columns out of six, and either rows of a list or steps of chart height. */
export interface Size { w?: number; h?: number }
/** What the content of a widget can fill at the moment. */
export interface Reach { by: 'rows' | 'chart'; min: number; max: number; start: number }

export const STEP = 20 // pixels of chart height in one step
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** How many of the six columns a width fills. A tablet has room for halves and full rows only. */
export const seen = (w: number, tablet: boolean) => (!tablet ? w : w <= 3 ? 3 : 6)

const widths = ([min, max]: readonly [number, number]) => Array.from({ length: max - min + 1 }, (_, i) => min + i)

/** The next narrower or wider size that looks different, or null at the widget's limit. */
export function nextWidth(w: number, dir: 1 | -1, bounds: readonly [number, number], tablet: boolean): number | null {
  const now = seen(w, tablet)
  const list = widths(bounds).filter((x) => (seen(x, tablet) - now) * dir > 0)
  return list.length ? (dir > 0 ? Math.min(...list) : Math.max(...list)) : null
}

/** The allowed width closest to where the corner was dragged. The width it started from wins a tie. */
export function nearestWidth(from: number, moved: number, bounds: readonly [number, number], tablet: boolean): number {
  const want = seen(from, tablet) + moved, off = (x: number) => Math.abs(seen(x, tablet) - want)
  return widths(bounds).reduce((best, x) => (off(x) < off(best) ? x : best), clamp(from, ...bounds))
}

/** Keeps a saved size inside what the content can fill today. */
export const heightNow = (h: number | undefined, r: Reach) => Math.min(r.max, Math.max(r.min, h ?? r.start))

/** Where a limit bar ends: a little past the larger of the two, so the mark and any room left can be seen. A share of the total stops at 100%, but pounds do not. */
export const meterEnd = (now: number, limit: number) => { const end = Math.max(now, limit) * 1.25; return (limit < 1 && now <= 1 ? Math.min(1, end) : end) || 1 }
