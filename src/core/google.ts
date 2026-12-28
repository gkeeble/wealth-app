import { giftTab, TABS, SheetProblem, type RawSheet } from './sheet'
import type { AppData } from './appdata'

const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets'
const DRIVE = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
const APP_FILE = { name: 'Wealth app data.json', tag: { wealthApp: 'data' } }

interface Config { clientId: string; apiKey: string; projectNumber: string }
declare global { interface Window { google?: any; gapi?: any } }

export class SignInNeeded extends Error {}
export class GoogleProblem extends Error {
  constructor(message: string, readonly status = 0) { super(message) }
}

let config: Config | null = null
let chooseAccount = false
let token: { value: string; until: number } | null = null

export async function loadConfig(): Promise<boolean> {
  if (!config) {
    const r = await fetch('./config.json', { cache: 'no-cache' }).catch(() => null)
    if (r?.ok) config = await r.json()
  }
  return !!(config?.clientId && config.apiKey && config.projectNumber)
}

const scripts = new Map<string, Promise<void>>()
function script(src: string) {
  let p = scripts.get(src)
  if (!p) {
    p = new Promise<void>((ok, bad) => {
      const el = document.createElement('script')
      el.src = src
      el.onload = () => ok()
      el.onerror = () => { scripts.delete(src); el.remove(); bad(new GoogleProblem('Google could not be reached. Check your connection and try again.')) }
      document.head.append(el)
    })
    scripts.set(src, p)
  }
  return p
}

/** Load Google's sign-in code early, because browsers block a sign-in window that opens late after a click. */
export const prepareSignIn = () => script('https://accounts.google.com/gsi/client')

export const signedIn = () => !!token && token.until > Date.now()

export async function signIn(): Promise<void> {
  if (signedIn()) return
  if (!(await loadConfig())) throw new GoogleProblem('This copy of the app has not been linked to a Google project yet.')
  await prepareSignIn()
  await new Promise<void>((ok, bad) => {
    window.google.accounts.oauth2.initTokenClient({
      client_id: config!.clientId,
      scope: SCOPE,
      callback: (r: any) => {
        if (r.error) return bad(new GoogleProblem(r.error === 'access_denied' ? 'Google sign-in was cancelled.' : `Google sign-in failed (${r.error}).`))
        if (!window.google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return bad(new GoogleProblem('The app needs the Drive permission to read the sheet you choose. Sign in again and leave it ticked.'))
        token = { value: r.access_token, until: Date.now() + (Number(r.expires_in) - 60) * 1000 }
        chooseAccount = false
        ok()
      },
      error_callback: (e: any) =>
        bad(new GoogleProblem(e.type === 'popup_failed_to_open' ? 'Your browser blocked the Google window. Allow pop-ups for this app and try again.' : 'The Google window was closed before sign-in finished.')),
    }).requestAccessToken(chooseAccount ? { prompt: 'select_account' } : {})
  })
}

export const forgetToken = () => { token = null }

/** Permission is not revoked, because that would cut off the person's other devices too. */
export function signOut() {
  token = null
  chooseAccount = true
}

/**
 * The only route to Google. It refuses any request that could change the wealth sheet:
 * Sheets requests may only read, and Drive changes may only touch files the app made.
 */
export function assertAllowed(url: string, method: string, ownFileId?: string) {
  if (method === 'GET') return
  const u = new URL(url)
  if (u.hostname === 'www.googleapis.com') {
    const path = u.pathname
    if (method === 'POST' && (path === '/drive/v3/files' || path === '/upload/drive/v3/files' || /^\/drive\/v3\/files\/[^/]+\/copy$/.test(path))) return
    if (method === 'PATCH' && ownFileId && path === `/upload/drive/v3/files/${ownFileId}`) return
  }
  throw new Error('Blocked: the app only reads the sheet.')
}

async function call(url: string, init: RequestInit = {}, ownFileId?: string): Promise<Response> {
  assertAllowed(url, init.method ?? 'GET', ownFileId)
  if (!signedIn()) throw new SignInNeeded()
  const r = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token!.value}` } }).catch(() => {
    throw new GoogleProblem('No connection. Showing the last saved copy.')
  })
  if (r.ok) return r
  if (r.status === 401) { token = null; throw new SignInNeeded() }
  const detail = await r.json().then((j) => j.error?.message, () => '')
  if (r.status === 404) throw new GoogleProblem('This Google account cannot open that file. Check which account you signed in with.', 404)
  if (r.status === 429) throw new GoogleProblem('Google is busy. Wait a minute and try again.', 429)
  throw new GoogleProblem(`Google refused the request (${r.status}). ${detail ?? ''}`.trim(), r.status)
}

export async function pickSheet(): Promise<{ id: string; name: string } | null> {
  await script('https://apis.google.com/js/api.js')
  await new Promise<void>((ok, bad) => window.gapi.load('picker', { callback: ok, onerror: () => bad(new GoogleProblem('Google’s file chooser did not load.')) }))
  const { picker } = window.google
  return new Promise((done) => {
    const view = new picker.DocsView(picker.ViewId.SPREADSHEETS).setMode(picker.DocsViewMode.LIST)
    new picker.PickerBuilder()
      .setTitle('Choose your wealth sheet')
      .addView(view)
      .setOAuthToken(token!.value)
      .setDeveloperKey(config!.apiKey)
      .setAppId(config!.projectNumber)
      .setCallback((r: any) => {
        if (r.action === picker.Action.PICKED) done({ id: r.docs[0].id, name: r.docs[0].name })
        if (r.action === picker.Action.CANCEL) done(null)
      })
      .build()
      .setVisible(true)
  })
}

export async function readSheet(id: string): Promise<{ name: string; raw: RawSheet }> {
  const base = `${SHEETS}/${encodeURIComponent(id)}`
  const about = await (await call(`${base}?fields=properties.title,sheets.properties.title`)).json()
  const titles: string[] = about.sheets.map((s: any) => s.properties.title)
  const tabs = Object.entries(TABS).flatMap(([name, t]) => {
    const title = titles.find(t.find)
    return title ? [{ name, range: `'${title.replaceAll("'", "''")}'!${t.cells}` }] : []
  })
  for (const title of titles) {
    const gift = giftTab(title)
    if (gift) tabs.push({ name: gift.name, range: `'${title}'!${gift.cells}` })
  }
  if (!tabs.length) throw new SheetProblem('This does not look like the wealth sheet. Choose another file.')
  const q = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' })
  for (const t of tabs) q.append('ranges', t.range)
  const got = await (await call(`${base}/values:batchGet?${q}`)).json()
  const raw: RawSheet = {}
  tabs.forEach((t, i) => { raw[t.name] = got.valueRanges[i].values ?? [] })
  return { name: about.properties.title, raw }
}

const multipart = (meta: object, body: string) => {
  const mark = `wealth-${crypto.randomUUID()}`
  return {
    headers: { 'Content-Type': `multipart/related; boundary=${mark}` },
    body: `--${mark}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${mark}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${mark}--`,
  }
}

export async function findAppFile(): Promise<{ id: string; data: unknown } | null> {
  const q = new URLSearchParams({
    q: "trashed = false and appProperties has { key='wealthApp' and value='data' }",
    orderBy: 'createdTime', pageSize: '1', fields: 'files(id)',
  })
  const { files } = await (await call(`${DRIVE}?${q}`)).json()
  if (!files.length) return null
  return { id: files[0].id, data: await (await call(`${DRIVE}/${files[0].id}?alt=media`)).json() }
}

export async function saveAppFile(id: string | undefined, data: AppData): Promise<string> {
  const text = JSON.stringify(data, null, 1)
  if (id) {
    await call(`${UPLOAD}/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: text }, id)
    return id
  }
  const r = await call(`${UPLOAD}?uploadType=multipart&fields=id`, { method: 'POST', ...multipart({ name: APP_FILE.name, appProperties: APP_FILE.tag }, text) })
  return (await r.json()).id
}

async function backupFolder(): Promise<string> {
  const q = new URLSearchParams({ q: "trashed = false and appProperties has { key='wealthApp' and value='backups' }", pageSize: '1', fields: 'files(id)' })
  const { files } = await (await call(`${DRIVE}?${q}`)).json()
  if (files.length) return files[0].id
  const r = await call(`${DRIVE}?fields=id`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Wealth app backups', mimeType: 'application/vnd.google-apps.folder', appProperties: { wealthApp: 'backups' } }),
  })
  return (await r.json()).id
}

/** Copies the whole sheet and the app's own file into a backup folder. The original sheet is not touched. */
export async function backUp(sheet: { id: string; name: string }, data: AppData, when: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${when.getFullYear()}-${p(when.getMonth() + 1)}-${p(when.getDate())} ${p(when.getHours())}${p(when.getMinutes())}`
  const parents = [await backupFolder()]
  await call(`${DRIVE}/${encodeURIComponent(sheet.id)}/copy?fields=id`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: `${sheet.name} backup ${stamp}`, parents }),
  })
  await call(`${UPLOAD}?uploadType=multipart&fields=id`, { method: 'POST', ...multipart({ name: `Wealth app data backup ${stamp}.json`, parents }, JSON.stringify(data, null, 1)) })
}

export async function exportSheet(id: string): Promise<Blob> {
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  return (await call(`${DRIVE}/${encodeURIComponent(id)}/export?mimeType=${encodeURIComponent(type)}`)).blob()
}
