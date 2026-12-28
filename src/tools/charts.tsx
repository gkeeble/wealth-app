import { useState } from 'preact/hooks'
import type { DateKind } from '../core/appdata'
import { money, moneyChange, pct } from '../core/format'
import { STEP } from '../core/size'
import { device } from '../core/store'
import { useFit } from './parts'

export interface Slice { name: string; value: number; share: number; color: string }

const R = 70, AROUND = 2 * Math.PI * R

/** Tap a slice, or its row in the list, to pick it. The list carries the names, so colour is never the only guide. */
export function Donut({ slices, total, show, picked, pick, whole }: { slices: Slice[]; total: number; show: boolean; picked: string; pick: (name: string) => void; whole: string }) {
  const [over, setOver] = useState('')
  const lit = over || picked
  const here = slices.find((s) => s.name === lit)
  const choose = (name: string) => pick(picked === name ? '' : name)
  let start = 0
  return (
    <div class="donut" onPointerLeave={() => setOver('')}>
      <div class="ring">
        <svg viewBox="0 0 200 200" aria-hidden="true">
          {slices.map((s) => {
            const long = s.share * AROUND
            const gap = slices.length > 1 ? Math.min(2, long / 2) : 0
            const at = start
            start += long
            return <circle key={s.name} class={lit && lit !== s.name ? 'dim' : ''} cx="100" cy="100" r={R} fill="none" stroke={s.color} stroke-width={lit === s.name ? 32 : 26}
              stroke-dasharray={`${long - gap} ${AROUND - long + gap}`} stroke-dashoffset={-at} transform="rotate(-90 100 100)"
              onPointerEnter={(e) => { if (e.pointerType === 'mouse') setOver(s.name) }} onClick={() => choose(s.name)} />
          })}
        </svg>
        <p class="middle"><span class="mu sm">{here?.name ?? whole}</span><strong>{money(here?.value ?? total, show)}</strong><span class="mu sm">{here ? pct(here.share) : ' '}</span></p>
      </div>
      <div class="legend">{slices.map((s) => (
        <button key={s.name} class={picked === s.name ? 'on' : ''} aria-pressed={picked === s.name} onClick={() => choose(s.name)}
          onPointerEnter={(e) => { if (e.pointerType === 'mouse') setOver(s.name) }}>
          <i style={{ background: s.color }} /><span>{s.name}</span><strong>{money(s.value, show)}</strong><span class="share">{pct(s.share)}</span></button>))}</div>
    </div>
  )
}

/** Money paid in beside what it has grown or lost. */
export function PaidIn({ paid, value, show }: { paid: number; value: number; show: boolean }) {
  const gain = value - paid
  const whole = Math.max(paid, value)
  return (
    <div class="stack tight">
      <div class="parts"><i style={{ flexGrow: Math.min(paid, value) / whole, background: 'var(--s1)' }} />{Math.abs(gain) >= 1 && <i class={gain < 0 ? 'lost' : ''} style={{ flexGrow: Math.abs(gain) / whole, background: gain < 0 ? undefined : 'var(--s3)' }} />}</div>
      <div class="split sm"><span>Paid in <strong>{money(paid, show)}</strong></span><span>{gain < 0 ? 'Lost' : 'Growth'} <strong>{moneyChange(gain, show)}</strong> ({pct(gain / paid)})</span></div>
    </div>
  )
}

/** How full a limit is. The mark shows where the limit sits. */
export function Meter({ now, limit, over }: { now: number; limit: number; over: boolean }) {
  const end = Math.min(1, Math.max(now, limit) * 1.25) || 1
  return <div class="meter" aria-hidden="true"><i class={over ? 'over' : ''} style={{ width: `${Math.min(100, (now / end) * 100)}%` }} /><b style={{ left: `${Math.min(100, (limit / end) * 100)}%` }} /></div>
}

/** Columns to tap, one for each year or month. A column with no figure says so instead of looking like zero. */
export function Columns({ items, picked, pick, high }: { items: { id: string; name: string; value: number | null; label: string; say: string }[]; picked: string; pick: (id: string) => void; high?: number }) {
  const most = high ?? Math.max(...items.map((i) => Math.abs(i.value ?? 0)), 1)
  const { chosen, now } = useFit('chart', 4, 14, device() === 'phone' ? 4 : 6)
  return (
    <div class="year" style={{ '--n': items.length, ...(chosen && { '--tall': `${now * STEP}px` }) }}>{items.map((i) => (
      <button key={i.id} class={picked === i.id ? 'on' : ''} aria-pressed={picked === i.id} aria-label={`${i.name}: ${i.say}`} onClick={() => pick(i.id)}>
        <span class="tall"><span class="sm">{i.label}</span>{!!i.value && <i class={i.value < 0 ? 'below' : ''} style={{ height: `calc((100% - 22px) * ${Math.abs(i.value) / most})` }} />}</span><strong>{i.name}</strong></button>))}</div>
  )
}

/** Each type of date has its own shape as well as its own colour. */
export const Mark = ({ kind }: { kind: DateKind }) => <i class={`mark ${kind.toLowerCase()}`} aria-hidden="true" />
