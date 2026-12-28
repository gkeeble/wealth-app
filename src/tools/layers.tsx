import { money, moneyShort } from '../core/format'

export interface Layer { name: string; color: string; values: number[] }
const W = 640, H = 220, TOP = 14

/** Amounts stacked over the years, as filled areas or bars. Drag, tap or use the slider to read one year. */
export function Layers({ layers, marks, at, pick, show, bars, line, ages, label }: { layers: Layer[]; marks: string[]; at: number; pick: (n: number) => void; show: boolean; bars?: boolean; line?: number[]; ages: string; label: string }) {
  const n = marks.length
  const used = layers.filter((l) => l.values.some((v) => v > 1))
  const sums = marks.map((_, i) => used.reduce((a, l) => a + l.values[i], 0))
  const most = Math.max(...sums, ...(line ?? []), 1) * 1.05
  const y = (v: number) => H - (v / most) * (H - TOP)
  const step = W / n
  const x = (i: number) => (bars ? (i + 0.5) * step : n > 1 ? (i / (n - 1)) * W : 0)
  const base = marks.map(() => 0)
  const shapes = used.map((l) => {
    const low = [...base]
    l.values.forEach((v, i) => { base[i] += v })
    const high = [...base]
    const d = bars
      ? high.map((h, i) => (l.values[i] > 0 ? `M${i * step + step * 0.12} ${y(low[i])}V${y(h)}h${step * 0.76}V${y(low[i])}Z` : '')).join('')
      : `M${high.map((h, i) => `${x(i).toFixed(1)} ${y(h).toFixed(1)}`).join('L')}L${low.map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).reverse().join('L')}Z`
    return { ...l, d }
  })
  const move = (e: PointerEvent) => {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const f = (e.clientX - box.left) / box.width
    pick(Math.max(0, Math.min(n - 1, bars ? Math.floor(f * n) : Math.round(f * (n - 1)))))
  }
  const every = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (n - 1)))
  return (
    <div class="stack">
      <div class="chart" onPointerDown={move} onPointerMove={(e) => { if (e.pointerType === 'mouse' || e.buttons) move(e) }}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
          <line x1="0" x2={W} y1={TOP} y2={TOP} stroke="var(--ln)" vector-effect="non-scaling-stroke" />
          {shapes.map((l) => <path key={l.name} d={l.d} fill={l.color} stroke="var(--sf)" stroke-width="1" vector-effect="non-scaling-stroke" />)}
          {line && <path d={`M${line.map((v, i) => `${x(i)} ${y(v)}`).join('L')}`} fill="none" stroke="var(--ink)" stroke-width="2" stroke-dasharray="5 4" vector-effect="non-scaling-stroke" />}
          <line x1={x(at)} x2={x(at)} y1="0" y2={H} stroke="var(--ink)" stroke-width="1.5" vector-effect="non-scaling-stroke" />
        </svg>
        <span class="mu sm top">{moneyShort(most, show)}</span>
      </div>
      <div class="split mu sm">{every.map((i) => <span>{marks[i]}</span>)}</div>
      <input type="range" aria-label={ages} min="0" max={n - 1} value={at} onInput={(e) => pick(e.currentTarget.valueAsNumber)} aria-valuetext={marks[at]} />
      <div class="keys">{used.map((l) => <span key={l.name}><i style={{ background: l.color }} />{l.name}<strong>{money(l.values[at], show)}</strong></span>)}
        {line && <span><i class="dash" />Spending you want<strong>{money(line[at], show)}</strong></span>}</div>
    </div>
  )
}

/** Up to three totals over the same years. Each line has its own dash pattern as well as a colour. */
export const DASHES = ['', '9 5', '2 4']
export function Lines({ lines, marks, at, pick, show, label }: { lines: Layer[]; marks: string[]; at: number; pick: (n: number) => void; show: boolean; label: string }) {
  const n = marks.length
  const most = Math.max(...lines.flatMap((l) => l.values), 1) * 1.05
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * W : 0), y = (v: number) => H - (v / most) * (H - TOP)
  const move = (e: PointerEvent) => {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
    pick(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - box.left) / box.width) * (n - 1)))))
  }
  return (
    <div class="stack">
      <div class="chart" onPointerDown={move} onPointerMove={(e) => { if (e.pointerType === 'mouse' || e.buttons) move(e) }}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
          <line x1="0" x2={W} y1={TOP} y2={TOP} stroke="var(--ln)" vector-effect="non-scaling-stroke" /><line x1="0" x2={W} y1={H} y2={H} stroke="var(--ln)" vector-effect="non-scaling-stroke" />
          {lines.map((l, k) => <path key={k} d={`M${l.values.map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('L')}`} fill="none" stroke={l.color} stroke-width="3" stroke-dasharray={DASHES[k]} stroke-linejoin="round" vector-effect="non-scaling-stroke" />)}
          <line x1={x(at)} x2={x(at)} y1="0" y2={H} stroke="var(--mu)" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" />
        </svg>
        <span class="mu sm top">{moneyShort(most, show)}</span>
      </div>
      <div class="split mu sm">{[0, 0.25, 0.5, 0.75, 1].map((f) => <span>{marks[Math.round(f * (n - 1))]}</span>)}</div>
      <input type="range" aria-label="Age to look at" min="0" max={n - 1} value={at} onInput={(e) => pick(e.currentTarget.valueAsNumber)} aria-valuetext={marks[at]} />
      <p><strong>{marks[at]}</strong></p>
      <div class="keys">{lines.map((l, k) => <span key={k}><svg width="26" height="8" aria-hidden="true"><line x1="0" x2="26" y1="4" y2="4" stroke={l.color} stroke-width="3" stroke-dasharray={DASHES[k]} /></svg>{l.name}<strong>{at < l.values.length ? money(l.values[at], show) : 'Ended'}</strong></span>)}</div>
    </div>
  )
}
