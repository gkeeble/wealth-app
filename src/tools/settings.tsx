import { useState } from 'preact/hooks'
import { showTime } from '../core/format'
import { actions, isViewer, useStore } from '../core/store'
import { Changes } from './edit'
import { Learned } from './learning'
import { tools } from './registry'
import { GROUPS } from '../core/rules'
import { Checked, RuleList } from './rules'
import { Sharing } from './sharing'
import { Title } from './help'

export const THEME = 'wealth.theme'
export function applyTheme() {
  const t = localStorage.getItem(THEME)
  document.documentElement.classList.toggle('dark', t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches)
}

export function Settings() {
  const s = useStore()
  const [theme, setTheme] = useState(localStorage.getItem(THEME) ?? '')
  const [sure, setSure] = useState(false)
  const { app } = s.vault, viewer = isViewer(s)
  const off = !!s.busy || s.demo
  const pick = (t: string) => { t ? localStorage.setItem(THEME, t) : localStorage.removeItem(THEME); setTheme(t); applyTheme() }
  return (
    <>
      <section class="card stack"><Title help="x-sheet">Your sheet</Title>
        <p>{app.sheet ? <>The app reads <strong>{app.sheet.name}</strong>.{s.vault.readAt && ` Last read ${showTime(s.vault.readAt)}.`}</> : 'No sheet chosen yet.'}</p>
        <div class="row"><button disabled={off} onClick={() => actions.refresh()}>Refresh</button><button disabled={off} onClick={() => actions.refresh(true)}>Choose another sheet</button></div></section>
      <Sharing />
      <Changes />
      <Learned />
      <section class="card stack"><Title help="x-copies">{viewer ? 'Copies' : 'Backups'}</Title>
        <p>{viewer ? 'The app never puts a copy of the sheet in your Google Drive. It keeps only your own screen layout there.' : <>{app.backup ? `Last backup ${showTime(app.backup.at)}.` : 'No backup yet.'} A copy of the sheet and your settings goes in the “Wealth app backups” folder in your Google Drive the first time you use each new version.</>}</p>
        <div class="row">{!viewer && <button disabled={off} onClick={actions.backUpNow}>Back up now</button>}<button disabled={off} onClick={actions.exportAll}>Download as Excel</button></div></section>
      <section class="card stack"><Title help="x-rules">Tax rules and sources</Title>
        <Checked /><RuleList groups={GROUPS} /></section>
      <section class="card stack"><h2>Appearance</h2>
        <div class="row">{[['', 'Match this device'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => <button class={theme === v ? 'on' : ''} aria-pressed={theme === v} onClick={() => pick(v)}>{l}</button>)}</div></section>
      <section class="card stack"><Title help="x-device">This device</Title>
        <p>The copy kept here is encrypted with your passphrase. The app locks when it has been out of sight for ten minutes.</p>
        <div class="row"><button disabled={off} onClick={actions.lock}>Lock now</button>
          {sure ? <><button disabled={off} onClick={actions.forget}>Yes, remove it</button><button onClick={() => setSure(false)}>Keep it</button></> : <button disabled={off} onClick={() => setSure(true)}>Remove my data from this device</button>}</div>
        {sure && <p class="mu">This signs the app out of Google and removes the copy on this device. Your sheet, settings file and backups in Google Drive stay.</p>}</section>
      <section class="card stack"><h2>Versions</h2>
        <p>App {__VERSION__}. {tools.map((t) => `${t.title} ${t.version}`).join(', ')}.</p></section>
    </>
  )
}
