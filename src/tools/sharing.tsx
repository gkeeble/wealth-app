import { showTime } from '../core/format'
import { actions, isViewer, useStore } from '../core/store'
import { Title } from './help'

/** What someone who can only view sees above every tool. */
export function ViewerNote() {
  const s = useStore()
  if (!isViewer(s) || !s.sheet || s.tool === 'settings') return null
  if (Object.keys(s.trial).length) return <section class="card note split" role="status"><span>You are trying changes. Only you can see them, and they are not saved.</span><button onClick={actions.endTrial}>Put back</button></section>
  if (s.vault.shared) return null
  return (
    <section class="card note stack"><p>You can see the sheet, but no plans, risk limits or added dates have been opened yet, so the app shows example ones.</p>
      <div class="row"><button class="main" disabled={!!s.busy} onClick={actions.openShared}>Open shared plans</button></div>
      <p class="mu sm">The sheet’s owner shares them in the app, under Settings.</p></section>
  )
}

export function Sharing() {
  const s = useStore()
  if (s.demo || !s.vault.rights) return null
  const off = !!s.busy
  if (isViewer(s)) return (
    <section class="card stack"><Title help="x-viewer">View only</Title>
      <p>This Google account can view the sheet but not change it, so the app is read-only here. You can try changes in the planning tools. They are not saved.</p>
      <p>{s.vault.shared ? <>Plans, risk limits and dates come from {s.vault.shared.by || 'the sheet’s owner'}. Last read {showTime(s.vault.shared.readAt)}.</> : 'No shared plans have been opened yet.'}</p>
      <div><button disabled={off} onClick={actions.openShared}>{s.vault.shared ? 'Open a different file' : 'Open shared plans'}</button></div></section>
  )
  return (
    <section class="card stack"><Title help="x-share">Sharing your plans</Title>
      <p>Let someone who can open your sheet also see your plans, risk limits, Save tax choices and added dates. They cannot change them. This includes the birth months, pay and pension amounts you typed in the app.</p>
      {s.people == null ? <div><button disabled={off} onClick={actions.loadPeople}>See who can open the sheet</button></div>
        : !s.people.length ? <p class="mu">Nobody else has been given the sheet by name. Share it in Google Sheets first, as Viewer.</p>
          : <div>{s.people.map((p) => <div class="line split" key={p.email}><span><strong>{p.name}</strong><br /><span class="mu sm">{p.email}. {p.canEdit ? 'Can change the sheet' : 'Can only view the sheet'}{p.shared ? ', and sees your plans' : ''}</span></span>
            {p.shared ? <button disabled={off} onClick={() => actions.stopSharing(p)}>Stop sharing</button> : <button class="main" disabled={off} onClick={() => actions.sharePlans(p)}>Share plans</button>}</div>)}</div>}
      {s.people?.some((p) => p.shared) && <p class="mu sm">The shared copy updates each time your settings are saved. Google does not send an email. If you stop sharing, their app removes its copy the next time they press Refresh.</p>}</section>
  )
}
