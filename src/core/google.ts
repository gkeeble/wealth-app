import { GIFTS, giftTab, TABS, SheetProblem, text, type Cell, type RawSheet } from './sheet'
import type { AppData, SharedFile } from './appdata'
import { differences, FORMULAS, formulaCells, landed, LOG_HEAD, logRows, onlyEdits, partsOf, requests, rowsOf, type Change, type Difference, type Look } from './edit'

const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets'
const DRIVE = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
const APP_FILE = { name: 'Wealth app data.json', tag: { wealthApp: 'data' } }
const SHARED_FILE = { name: 'Wealth plans to view.json', tag: { wealthApp: 'shared' } }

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

/** One named person who may look and nothing more: never a link for anyone, an editor or a new owner. */
const onlyViewer = (b: any) => Object.keys(b).sort().join() === 'emailAddress,role,type' && b.type === 'user' && b.role === 'reader' && typeof b.emailAddress === 'string'

/** What one request may touch besides reading. */
interface Allowed { ownFileId?: string; sheetId?: string; sharedFileId?: string }

/**
 * The only route to Google. Everything may be read, but only three things may be changed: files the app made, who may
 * view the shared copy of the plans, and single cells in the chosen sheet, through the short list of requests in edit.ts.
 */
export function assertAllowed(url: string, method: string, { ownFileId, sheetId, sharedFileId }: Allowed = {}, body?: unknown) {
  if (method === 'GET') return
  const u = new URL(url)
  const path = u.pathname
  if (u.hostname === 'www.googleapis.com') {
    if (method === 'POST' && (path === '/drive/v3/files' || path === '/upload/drive/v3/files' || /^\/drive\/v3\/files\/[^/]+\/copy$/.test(path))) return
    if (method === 'PATCH' && ownFileId && path === `/upload/drive/v3/files/${ownFileId}`) return
    const people = `/drive/v3/files/${sharedFileId}/permissions`
    if (method === 'POST' && sharedFileId && path === people && typeof body === 'string' && onlyViewer(JSON.parse(body))) return
    if (method === 'DELETE' && sharedFileId && path.startsWith(`${people}/`) && !path.slice(people.length + 1).includes('/')) return
  }
  if (u.hostname === 'sheets.googleapis.com' && method === 'POST' && sheetId && path === `/v4/spreadsheets/${encodeURIComponent(sheetId)}:batchUpdate` && typeof body === 'string' && onlyEdits(JSON.parse(body))) return
  throw new Error('Blocked: the app may not make this change.')
}

async function call(url: string, init: RequestInit = {}, allowed: Allowed = {}): Promise<Response> {
  assertAllowed(url, init.method ?? 'GET', allowed, init.body)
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

type Picked = { id: string; name: string } | null
export const pickSheet = () => pick('Choose your wealth sheet', (picker) => new picker.DocsView(picker.ViewId.SPREADSHEETS))
/** Google lets the app open a file from someone else only after the person has picked it once. */
export const pickShared = () => pick(`Choose “${SHARED_FILE.name}”`, (picker) => new picker.DocsView(picker.ViewId.DOCS).setMimeTypes('application/json').setOwnedByMe(false))

async function pick(title: string, make: (picker: any) => any): Promise<Picked> {
  await script('https://apis.google.com/js/api.js')
  await new Promise<void>((ok, bad) => window.gapi.load('picker', { callback: ok, onerror: () => bad(new GoogleProblem('Google’s file chooser did not load.')) }))
  const { picker } = window.google
  return new Promise((done) => {
    const view = make(picker).setMode(picker.DocsViewMode.LIST)
    new picker.PickerBuilder()
      .setTitle(title)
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

/** Tabs the app can change that also hold formulas, which it must leave alone. */
const EDITED = ['Our Portfolio', 'Assumptions', 'Dividends', 'Tax Return']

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
  const sums = tabs.filter((t) => EDITED.includes(t.name))
  const f = new URLSearchParams({ valueRenderOption: 'FORMULA' })
  for (const t of sums) f.append('ranges', t.range)
  const [got, formulas] = await Promise.all([`${base}/values:batchGet?${q}`, ...(sums.length ? [`${base}/values:batchGet?${f}`] : [])].map(async (u) => (await call(u)).json()))
  const raw: RawSheet = {}
  tabs.forEach((t, i) => { raw[t.name] = got.valueRanges[i].values ?? [] })
  raw[FORMULAS] = sums.map((t, i) => [t.name, formulaCells(formulas.valueRanges[i].values ?? [])])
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
    q: "trashed = false and 'me' in owners and appProperties has { key='wealthApp' and value='data' }",
    orderBy: 'createdTime', pageSize: '1', fields: 'files(id)',
  })
  const { files } = await (await call(`${DRIVE}?${q}`)).json()
  if (!files.length) return null
  return { id: files[0].id, data: await (await call(`${DRIVE}/${files[0].id}?alt=media`)).json() }
}

export async function saveAppFile(id: string | undefined, data: AppData): Promise<string> {
  const text = JSON.stringify(data, null, 1)
  if (id) {
    await call(`${UPLOAD}/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: text }, { ownFileId: id })
    return id
  }
  const r = await call(`${UPLOAD}?uploadType=multipart&fields=id`, { method: 'POST', ...multipart({ name: APP_FILE.name, appProperties: APP_FILE.tag }, text) })
  return (await r.json()).id
}

/** Makes the copy that others may view, or brings it up to date. */
export async function saveShared(id: string | undefined, data: SharedFile): Promise<string> {
  const text = JSON.stringify(data, null, 1)
  if (id) {
    await call(`${UPLOAD}/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: text }, { ownFileId: id })
    return id
  }
  const r = await call(`${UPLOAD}?uploadType=multipart&fields=id`, { method: 'POST', ...multipart({ name: SHARED_FILE.name, appProperties: SHARED_FILE.tag }, text) })
  return (await r.json()).id
}

/** A shared copy this person has opened before, perhaps on another device. */
export async function findShared(): Promise<string | undefined> {
  const q = new URLSearchParams({ q: "trashed = false and not 'me' in owners and appProperties has { key='wealthApp' and value='shared' }", pageSize: '1', fields: 'files(id)' })
  return (await (await call(`${DRIVE}?${q}`)).json()).files[0]?.id
}

/** Null when the file is gone or no longer shared with this person. */
export async function readShared(id: string): Promise<unknown> {
  return call(`${DRIVE}/${encodeURIComponent(id)}?alt=media`).then((r) => r.json()).catch((e) => { if (e instanceof GoogleProblem && e.status === 404) return null; throw e })
}

export interface Person { name: string; email: string; canEdit: boolean; permission: string }
/** People given a file by name, without its owner. */
export async function peopleOn(id: string): Promise<Person[]> {
  const { permissions = [] } = await (await call(`${DRIVE}/${encodeURIComponent(id)}?fields=permissions(id,type,role,emailAddress,displayName,deleted)`)).json()
  return permissions.filter((p: any) => p.type === 'user' && p.role !== 'owner' && p.emailAddress && !p.deleted)
    .map((p: any) => ({ name: p.displayName || p.emailAddress, email: p.emailAddress, canEdit: p.role === 'writer', permission: p.id }))
}
export const letView = (id: string, email: string) => call(`${DRIVE}/${encodeURIComponent(id)}/permissions?sendNotificationEmail=false`,
  { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'user', role: 'reader', emailAddress: email }) }, { sharedFileId: encodeURIComponent(id) })
export const stopView = (id: string, permission: string) => call(`${DRIVE}/${encodeURIComponent(id)}/permissions/${encodeURIComponent(permission)}`, { method: 'DELETE' }, { sharedFileId: encodeURIComponent(id) })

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

export interface Rights { canEdit: boolean; name: string }
/** Google decides who may change the sheet. The name goes in the Change Log. */
export async function readRights(id: string): Promise<Rights> {
  const [file, about] = await Promise.all([
    call(`${DRIVE}/${encodeURIComponent(id)}?fields=capabilities(canEdit)`).then((r) => r.json()),
    call('https://www.googleapis.com/drive/v3/about?fields=user(displayName)').then((r) => r.json()).catch(() => null),
  ])
  return { canEdit: file.capabilities?.canEdit === true, name: about?.user?.displayName ?? '' }
}

/** The sheet no longer holds what the app read, so nothing was written. */
export class SheetMoved extends Error {
  constructor(readonly list: Difference[]) { super('The sheet has changed since the app last read it.') }
}

const quoted = (title: string) => `'${title.replaceAll("'", "''")}'`

/** Reads the rows a change touches, as they are now. */
async function lookAt(id: string, title: string, c: Change): Promise<{ look: Look; sheet: number; log: number }> {
  const q = new URLSearchParams({ fields: 'sheets(properties(sheetId,title),data(startRow,rowData(values(userEnteredValue(formulaValue),effectiveValue,effectiveFormat(numberFormat(type))))))' })
  for (const r of rowsOf(c)) q.append('ranges', `${quoted(title)}!A${r + 1}:Z${r + 1}`)
  q.append('ranges', "'Change Log'!A1:I1")
  const got = await (await call(`${SHEETS}/${encodeURIComponent(id)}?${q}`)).json()
  const tab = (name: string) => got.sheets.find((s: any) => s.properties.title === name)
  const log = tab('Change Log'), sheet = tab(title)
  const heads = (log?.data?.[0]?.rowData?.[0]?.values ?? []).map((v: any) => text(v.effectiveValue?.stringValue))
  if (!sheet || !LOG_HEAD.every((h, i) => heads[i] === h)) throw new SheetProblem('The Change Log tab is missing or its headings have changed, so nothing was saved.')
  const rows = new Map<number, any[]>()
  for (const d of sheet.data ?? []) (d.rowData ?? []).forEach((r: any, i: number) => rows.set((d.startRow ?? 0) + i, r.values ?? []))
  const look: Look = (row, col) => {
    const cell = rows.get(row)?.[col], v = cell?.effectiveValue ?? {}
    return { value: (v.numberValue ?? v.stringValue ?? v.boolValue ?? (v.errorValue ? '#ERROR' : '')) as Cell, formula: cell?.userEnteredValue?.formulaValue ?? '', isDate: /^DATE/.test(cell?.effectiveFormat?.numberFormat?.type ?? '') }
  }
  return { look, sheet: sheet.properties.sheetId, log: log.properties.sheetId }
}

/** Checks the cells again, writes them with their Change Log rows in one step, then reads them back. */
export async function writeChange(id: string, c: Change, by: string, now: Date) {
  const parts = partsOf(c).map((part) => ({ part, title: part.tab.startsWith(GIFTS) ? part.tab.slice(GIFTS.length) : part.tab }))
  const look = () => Promise.all(parts.map(({ part, title }) => lookAt(id, title, part)))
  const before = await look()
  const moved = parts.flatMap(({ part }, i) => differences(part, before[i].look))
  if (moved.length) throw new SheetMoved(moved)
  const serial = (now.getTime() - now.getTimezoneOffset() * 60_000) / 86_400_000 + 25_569
  const body = JSON.stringify({ requests: parts.flatMap(({ part, title }, i) => requests(part, before[i], before[i].look, logRows(part, title, by, serial))) })
  const unsure = 'Google did not confirm this change, so it may or may not be in the sheet. Press Refresh and check before you try again.'
  try {
    await call(`${SHEETS}/${encodeURIComponent(id)}:batchUpdate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }, { sheetId: id })
  } catch (e) {
    throw e instanceof GoogleProblem && (e.status === 0 || e.status >= 500) ? new GoogleProblem(unsure, e.status) : e
  }
  const after = await look().catch(() => { throw new GoogleProblem(unsure) })
  if (!parts.every(({ part }, i) => landed(part, after[i].look))) throw new GoogleProblem('The sheet does not show the new figures as expected. Open the sheet and check this entry before you go on.')
}
