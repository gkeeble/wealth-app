import { useState } from 'preact/hooks'
import { actions, isViewer, isWaiting, useStore } from './core/store'
import { askHelp, HelpPanel } from './tools/help'
import { tools } from './tools/registry'
import { ViewerNote } from './tools/sharing'
import { activateUpdate } from './update'

function Gate({ fresh }: { fresh: boolean }) {
  const s = useStore()
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [sure, setSure] = useState(false)
  const [hint, setHint] = useState('')
  const [visible, setVisible] = useState(false)
  // Typed as a password field because its autocomplete values only exist for those.
  const type = (visible ? 'text' : 'password') as 'password'
  const submit = (e: Event) => {
    e.preventDefault()
    if (!fresh) return void actions.unlock(a).then(() => setA(''))
    if (a.length < 12) return setHint('Use at least 12 characters. Three or four unrelated words work well.')
    if (a !== b) return setHint('The two passphrases do not match.')
    setHint('')
    void actions.create(a)
  }
  const message = hint || s.problem
  return (
    <div class="gate"><form class="card stack" onSubmit={submit}>
      <h1>{fresh ? 'Set up Wealth' : 'Unlock Wealth'}</h1>
      {fresh && <p>Choose a passphrase for this device. It encrypts the copy kept here, so you will need it each time you open the app. It cannot be recovered, but your sheet stays safe in Google Drive if you forget it.</p>}
      {/* Password managers only offer to save a passphrase that comes with a user name. */}
      <input class="unseen" type="text" name="username" autocomplete="username" value="Wealth app" readOnly tabIndex={-1} aria-hidden="true" />
      <label>Passphrase<input type={type} name="password" autocomplete={fresh ? 'new-password' : 'current-password'} value={a} required autofocus onInput={(e) => setA(e.currentTarget.value)} /></label>
      {fresh && <label>Type it again<input type={type} name="password-again" autocomplete="new-password" value={b} required onInput={(e) => setB(e.currentTarget.value)} /></label>}
      <button type="button" aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? 'Hide passphrase' : 'Show passphrase'}</button>
      {fresh && <p class="mu sm">Save it in your password manager or write it down before you continue.</p>}
      {message && <p role="alert" style={{ color: 'var(--bad)' }}>{message}</p>}
      <button class="main" disabled={!!s.busy}>{s.busy || (fresh ? 'Continue' : 'Unlock')}</button>
      {!fresh && (sure
        ? <div class="stack"><p>This removes the copy on this device, so you can set up again. Your sheet and backups stay in Google Drive.</p><div class="row"><button type="button" onClick={actions.forget}>Remove and start again</button><button type="button" onClick={() => setSure(false)}>Cancel</button></div></div>
        : <button type="button" onClick={() => setSure(true)}>I forgot my passphrase</button>)}
      {s.updateReady && <button type="button" onClick={activateUpdate}>A new version is ready. Update now</button>}
      {fresh && <button type="button" onClick={actions.startDemo}>Look around with made-up figures</button>}
    </form></div>
  )
}

const Connect = () => {
  const s = useStore()
  const width = { maxWidth: '560px' }
  if (s.needsSheet) return (
    <section class="card stack" style={width}><h2>Choose your sheet</h2>
      <p>You are signed in, but this Google account has no saved sheet choice. If you already set up the app on another device, you may have signed in here with a different account.</p>
      <div class="row"><button class="main" disabled={!!s.busy} onClick={() => actions.refresh(true)}>{s.busy || 'Choose sheet'}</button>
        <button disabled={!!s.busy} onClick={actions.switchAccount}>Use another account</button></div>
    </section>
  )
  return (
    <section class="card stack" style={width}><h2>Sign in to Google</h2>
      <p>If you have already chosen your sheet on another device, the app finds it once you sign in with the same Google account. Otherwise you choose it next.</p>
      <p>The app can only open the file you choose and files it makes itself, not the rest of your Drive.</p>
      {s.linked ? <div><button class="main" disabled={!!s.busy} onClick={() => actions.refresh()}>{s.busy || 'Sign in'}</button></div>
        : <p class="mu">This copy of the app has not been linked to a Google project yet, so sign-in is not available.</p>}
    </section>
  )
}

const Gear = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></svg>

export function App() {
  const s = useStore()
  const id = s.tool
  if (s.phase !== 'open') return <Gate key={s.phase} fresh={s.phase === 'new'} />
  const tool = tools.find((t) => t.id === id)!
  const View = tool.view
  return (
    <div class="shell">
      <nav class="nav" aria-label="Tools"><p>Wealth</p>
        {tools.map((t) => <button class={t.id === 'settings' ? 'wide' : ''} aria-current={t.id === id ? 'page' : undefined} onClick={() => actions.open(t.id)}>{t.title}</button>)}</nav>
      <main>
        <header class="head"><div class="named"><h1>{tool.title}</h1>{isViewer(s) && <span class="tag plain">View only</span>}</div>
          <div class="row"><button class="round" aria-label="Help" aria-haspopup="dialog" onClick={() => askHelp()}>?</button><button class="narrow" aria-label="Settings" aria-current={id === 'settings' ? 'page' : undefined} onClick={() => actions.open('settings')}><Gear /></button><button class="switch" role="switch" aria-checked={s.show} onClick={actions.toggleShow}>Show values<span class="track" aria-hidden="true"><i /></span></button></div></header>
        {s.demo && <section class="card note row"><span>These figures are made up.</span><button onClick={() => location.reload()}>Leave</button></section>}
        {s.updateReady && <section class="card note row"><span>A new version is ready.</span><button class="main" onClick={activateUpdate}>Update now</button></section>}
        <div role="status" class="stack">
          {s.busy && s.sheet && !s.problem && <section class="card note">{s.busy}…</section>}
          {s.problem && <section class="card note bad split"><span>{s.problem}</span><button onClick={actions.dismiss}>Close</button></section>}
          {s.notice && <section class="card note split"><span>{s.notice}</span><span class="row">{s.undoable > 0 && <button onClick={() => void actions.undoChange(s.undoable)}>Undo</button>}<button onClick={actions.dismiss}>Close</button></span></section>}
        </div>
        {isWaiting(s) && <section class="card note split waiting"><span>Changes made here have not reached your other devices yet.</span><button onClick={() => void actions.send()}>Send now</button></section>}
        <ViewerNote />
        {tool.id !== 'settings' && !s.sheet ? <Connect /> : <View key={`${id}${s.visit}`} />}
      </main>
      <HelpPanel />
    </div>
  )
}
