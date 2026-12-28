import { useState } from 'preact/hooks'
import { showDay, today } from '../core/format'
import { daysSeen, startLearning, VIEWS, type Suggestion } from '../core/learn'
import { actions, useStore } from '../core/store'
import { Title } from './help'

/** One suggestion at a time, so Overview stays about the figures. */
export const Suggest = ({ s }: { s: Suggestion }) => (
  <section class="card note stack" aria-label="Suggestion"><div><p class="mu sm">Suggestion</p><h2>{s.title}</h2></div><p>{s.why}</p>
    <div class="row"><button class="main" onClick={() => actions.answer(s, true)}>{s.yes}</button><button onClick={() => actions.answer(s, false)}>No thanks</button></div></section>
)

/** Everything the app has learned, why, and a switch for each. */
export function Learned() {
  const l = useStore().vault.app.learn ?? startLearning()
  const [sure, setSure] = useState(false)
  const day = today()
  const used = Object.keys(VIEWS).map((v) => ({ v, n: daysSeen(l, v, day) })).filter((x) => x.n).sort((a, b) => b.n - a.n)
  const noticed = used.length > 0 || l.saves.length > 0 || Object.keys(l.starts).length > 0
  return (
    <section class="card stack"><div class="head"><Title help="x-learn">Learning from use</Title>
      <button class="switch" role="switch" aria-checked={l.on} onClick={() => actions.setLearning({ on: !l.on })}>Make suggestions<span class="track" aria-hidden="true"><i /></span></button></div>
      <p>{l.on ? 'The app notes which views you open and the days you update your sheet, then suggests changes on Overview. Nothing changes until you say yes.' : 'Off. The app notes nothing new, and what it learned before has no effect.'}</p>
      <div><h3>What it has learned</h3>
        {l.rules.length ? l.rules.map((r) => { const over = r.until != null && r.until < day; return (
          <div class="line split" key={r.id}><span><strong>{r.what}</strong><br /><span class="mu sm">{r.why} You said yes on {showDay(Math.floor(r.at / 86_400_000))}.{over ? ' This has now ended.' : ''}</span></span>
            {!over && <button class="switch" role="switch" aria-checked={r.on} aria-label={r.what} disabled={!l.on} onClick={() => actions.setLearning({ rules: l.rules.map((x) => (x.id === r.id ? { ...x, on: !x.on, at: Date.now() } : x)) })}><span class="track" aria-hidden="true"><i /></span></button>}</div>) })
          : <p class="mu">Nothing yet. Suggestions you accept are listed here.</p>}</div>
      {used.length > 0 && <details><summary>What it has noticed in the last 30 days</summary>
        <div class="stack">{used.map((x) => <div><div class="split"><span>{VIEWS[x.v]}</span><strong>{x.n} {x.n === 1 ? 'day' : 'days'}</strong></div><div class="bar" style={{ width: `${(x.n / 30) * 100}%` }} /></div>)}</div></details>}
      {noticed && <div class="row">{sure ? <><button onClick={() => { actions.setLearning({ seen: {}, saves: [], starts: {}, no: {}, cleared: Date.now() }); setSure(false) }}>Yes, clear it</button><button onClick={() => setSure(false)}>Keep it</button></> : <button onClick={() => setSure(true)}>Clear what it has noticed</button>}</div>}
      <p class="mu sm">These notes hold no amounts. They are encrypted on this device and kept in the app’s own file in your Google Drive. They are not sent anywhere else.</p></section>
  )
}
