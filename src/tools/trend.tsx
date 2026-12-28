import { useState } from 'preact/hooks'
import { money, moneyShort, showDay } from '../core/format'
import { STEP } from '../core/size'
import type { Point } from '../core/wealth'
import { useFit } from './parts'

const W = 640, TOP = 14

export function Trend({ points, show }: { points: Point[]; show: boolean }) {
  const [at, setAt] = useState<number | null>(null)
  const empty = points.length < 2
  const H = useFit('chart', empty ? 11 : 7, empty ? 11 : 22, 11).now * STEP, BOTTOM = H - 30
  if (empty) return <p class="mu">A line appears here once the History tab has a snapshot from an earlier day.</p>
  const values = points.map((p) => p.value)
  const low = Math.min(...values), high = Math.max(...values)
  const pad = (high - low || high || 1) * 0.12
  const [min, max] = [low - pad, high + pad]
  const [from, to] = [points[0].day, points[points.length - 1].day]
  const x = (day: number) => ((day - from) / (to - from)) * W
  const y = (v: number) => BOTTOM - ((v - min) / (max - min)) * (BOTTOM - TOP)
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.day).toFixed(1)} ${y(p.value).toFixed(1)}`).join('')
  const here = at == null ? null : points[at]
  const move = (e: PointerEvent) => {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    let best = 0
    points.forEach((p, i) => { if (Math.abs(x(p.day) - px) < Math.abs(x(points[best].day) - px)) best = i })
    setAt(best)
  }
  const ticks = [low, high]
  return (
    <>
      <div class="chart" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ height: `${H}px` }} role="img" aria-label={`Total from ${showDay(from)} to ${showDay(to)}`}>
          {(low === high ? [low] : ticks).map((t) => <line x1="0" x2={W} y1={y(t)} y2={y(t)} stroke="var(--ln)" vector-effect="non-scaling-stroke" />)}
          <path class="draw" d={line} pathLength={1} stroke-dasharray="1" fill="none" stroke="var(--s1)" stroke-width="2.5" stroke-linejoin="round" />
          {here && <line x1={x(here.day)} x2={x(here.day)} y1={TOP} y2={BOTTOM} stroke="var(--mu)" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" />}
        </svg>
        {(low === high ? [low] : ticks).map((t) => (
          <span class="mu sm" style={{ position: 'absolute', left: 0, top: `${y(t) - (t === high ? 22 : -2)}px`, background: 'var(--sf)', paddingRight: '6px' }}>{moneyShort(t, show)}</span>
        ))}
        {(here ? [here] : [points[points.length - 1]]).map((p) => (
          <span style={{ position: 'absolute', left: `calc(${(x(p.day) / W) * 100}% - 6px)`, top: `${y(p.value) - 6}px`, width: '12px', height: '12px', borderRadius: '6px', background: 'var(--s1)', border: '2px solid var(--sf)' }} />
        ))}
        {here && <span class="tip" style={x(here.day) > W / 2 ? { right: `${100 - (x(here.day) / W) * 100}%`, marginRight: '10px' } : { left: `${(x(here.day) / W) * 100}%`, marginLeft: '10px' }}>{showDay(here.day)}<br /><strong>{money(here.value, show)}</strong></span>}
        <div class="split mu sm" style={{ marginTop: '-22px' }}><span>{showDay(from)}</span><span>{showDay(to)}</span></div>
      </div>
      <details>
        <summary>Show as a table</summary>
        <table><thead><tr><th scope="col">Date</th><th scope="col">Total</th></tr></thead>
          <tbody>{points.map((p) => <tr><td>{showDay(p.day)}</td><td>{money(p.value, show)}</td></tr>)}</tbody></table>
      </details>
    </>
  )
}
