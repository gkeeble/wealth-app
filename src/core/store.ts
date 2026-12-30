import { useEffect, useState } from 'preact/hooks'
import { emptyAppData, fromShared, merge, migrate, toShare, type AppData, type Device, type Shareable, type Layout, type OwnDate, type RiskChoices, type TaxChoices } from './appdata'
import { snapshot, type Box } from './boxes'
import type { Size } from './size'
import { undo, say, type Change } from './edit'
import { today } from './format'
import * as google from './google'
import { inForce, savedSheet, sawView, startedWith, startLearning, type Learning, type Suggestion } from './learn'
import type { Plans } from './plan'
import { startingChoices } from './risk'
import type { SalePlan } from './sell'
import { parseSheet, SheetProblem, type RawSheet, type Sheet } from './sheet'
import { eraseVault, newKey, openVault, saveVault, vaultExists, WrongPassphrase, type Key } from './vault'
import { rememberGood, type LastGood } from './wealth'
import { fetchWeekly, weeklyDue, type Weekly } from './weekly'

/** Everything kept on this device, always encrypted. */
interface Vault {
  app: AppData
  appFileId?: string
  /** Settings changed here but not yet saved to Drive. */
  unsaved: boolean
  /** Whether those include something the person typed or chose, and not only notes about use. */
  waiting?: boolean
  /** The settings as this device and Drive last had in common, so changes from two devices can be joined. */
  common?: AppData
  raw?: RawSheet
  readAt?: number
  lastGood: LastGood
  /** Whether the person turned on changes to the sheet on this device. */
  editing?: boolean
  rights?: google.Rights
  /** Plans, limits and dates that the sheet's owner lets this person view. */
  shared?: { id: string; by: string; parts: Shareable; readAt: number }
  /** Changes made from this device, newest first, so they can be undone. */
  changes?: Made[]
  /** Read on this device with the key in the settings. */
  weekly?: Weekly
}
export interface Made { at: number; change: Change; undone?: boolean }

export interface Sharer extends google.Person { shared?: string }

/** One thing a link asks for: an account, a type or source of money, a person, a bank, a day, an idea, a gift or the pensions. */
export interface Aim { account?: string; group?: string; source?: string; owner?: string; bank?: string; day?: number; way?: string; gift?: number; pensions?: true }

export interface State {
  phase: 'new' | 'locked' | 'open'
  linked: boolean
  demo: boolean
  show: boolean
  busy: string
  problem: string
  notice: string
  /** When the notice is about a change that can be undone, the time it was made. */
  undoable: number
  updateReady: boolean
  /** Signed in, but this Google account has no saved sheet choice yet. */
  needsSheet: boolean
  /** The tool on screen. */
  tool: string
  /** The part of a tool to open first, when a link asks for one. */
  part: string
  /** What a link asked to see. Used once: moving to another view clears it. */
  aim: Aim
  /** Goes up when a view has to be drawn afresh. */
  visit: number
  vault: Vault
  sheet: Sheet | null
  /** Changes a viewer is trying out. They are never saved anywhere. */
  trial: Shareable & Pick<AppData, 'sale'>
  /** Who can open the sheet, once asked for. Never kept. */
  people: Sharer[] | null
}

const emptyVault = (): Vault => ({ app: emptyAppData(), unsaved: false, lastGood: {} })
const LOCK_AFTER = 10 * 60_000

let state: State = {
  phase: vaultExists() ? 'locked' : 'new',
  linked: true, demo: false, show: false, busy: '', problem: '', notice: '', undoable: 0, updateReady: false, needsSheet: false, tool: 'overview', part: '', aim: {}, visit: 0,
  vault: emptyVault(), sheet: null, trial: {}, people: null,
}
let key: Key | null = null
const listeners = new Set<() => void>()

function set(change: Partial<State>) {
  state = { ...state, ...change }
  listeners.forEach((l) => l())
}

export function useStore(): State {
  const [, redraw] = useState(0)
  useEffect(() => {
    const l = () => redraw((n) => n + 1)
    listeners.add(l)
    return () => { listeners.delete(l) }
  }, [])
  return state
}

/** Google says this account may look at the sheet but not change it. */
export const isViewer = (s: State) => s.vault.rights?.canEdit === false
/** What this device may use: the owner's own choices, or for a viewer the shared copy with anything they try. */
type Choices = Shareable & Pick<AppData, 'sale'>
export const choicesOf = (s: State): Choices => (isViewer(s) ? { ...s.vault.shared?.parts, ...s.trial } : s.vault.app)

/** Something typed here has not reached the person's other devices, and will not until they sign in. */
export const isWaiting = (s: State) => !s.demo && !s.busy && !!s.vault.app.sheet && (s.vault.waiting ?? s.vault.unsaved) && !google.signedIn()

export const device = (): Device => (matchMedia('(max-width: 760px)').matches ? 'phone' : 'computer')

let saving: Promise<void> = Promise.resolve()
function keep(change: Partial<Vault>) {
  const vault = { ...state.vault, ...change }
  set({ vault })
  if (!key || state.demo) return Promise.resolve()
  const k = key
  // One at a time, so an older copy can never land after a newer one.
  saving = saving.catch(() => {}).then(() => saveVault(k, vault))
  return saving
}

/** Saves here at once, and to Drive when signed in. Otherwise Drive catches up at the next refresh. */
function changeApp(change: Partial<AppData>) {
  void keep({ app: { ...state.vault.app, ...change }, unsaved: true, waiting: true })
    .then(() => (google.signedIn() && !state.busy ? saveSettings() : undefined))
    .catch((e) => set({ problem: words(e) }))
}

/** For the parts a viewer may not change, a change lasts only until it is put back. */
function changeShared(change: Choices) {
  if (isViewer(state)) set({ trial: { ...state.trial, ...change } })
  else changeApp(change)
}

/** Reads what the owner shares. When it is no longer shared, the copy here goes too. */
async function readSharedPlans(id = state.vault.shared?.id) {
  id ??= await google.findShared()
  const got = id ? await google.readShared(id) : null
  const found = got ? fromShared(got) : null
  await keep({ shared: id && found ? { id, ...found, readAt: Date.now() } : undefined })
  return !!found
}

/** Notes about use wait on this device and go to Drive with the next save, so opening a view never causes a request. */
function noticed(next: (l: Learning) => Learning) {
  const was = state.vault.app.learn ?? startLearning(), now = next(was)
  if (now !== was) void keep({ app: { ...state.vault.app, learn: now }, unsaved: true })
}
let started = false
/** The timer that takes “Up to date.” away. */
let clearing: number | undefined
function firstOpened(tool: string) {
  if (started) return
  started = true
  noticed((l) => startedWith(l, tool, Date.now()))
}

const words = (e: unknown) =>
  e instanceof google.SheetMoved ? `Nothing was saved, because the sheet has changed since the app read it. ${e.list.slice(0, 3).map((d) => (state.show ? `${d.label}: the app had ${say(d.kind, d.read)}, the sheet now has ${say(d.kind, d.now)}.` : `${d.label} is different.`)).join(' ')} The app has read the sheet again, so check the figures and start again.`
    : e instanceof google.SignInNeeded ? 'Sign in to Google again to refresh.'
    : e instanceof Error ? e.message : 'Something went wrong. Try again.'

async function task(label: string, work: () => Promise<void>) {
  if (state.busy) return
  set({ busy: label, problem: '', notice: '', undoable: 0 })
  try { await work() } catch (e) { set({ problem: words(e) }) } finally { set({ busy: '' }) }
}

async function afterOpening() {
  set({ linked: await google.loadConfig() })
  google.prepareSignIn().catch(() => {})
}

/** Reads the whole sheet and keeps it. A sheet that cannot be understood never replaces the saved copy. */
async function readInto(app: AppData, appFileId?: string) {
  const { name, raw } = await google.readSheet(app.sheet!.id)
  const sheet = parseSheet(raw)
  const next = { ...app, sheet: { ...app.sheet!, name } }
  set({ sheet })
  await keep({ app: next, appFileId, raw, readAt: Date.now(), lastGood: rememberGood(sheet, state.vault.lastGood, today()), unsaved: true })
  return next
}

/** The weekly prices for the share on the sheet now. */
export const weeklyOf = (s: State) => (s.vault.weekly && s.vault.weekly.symbol === s.sheet?.market?.symbol ? s.vault.weekly : null)

/** Why the sheet cannot be changed from here, or nothing when it can. */
export function whyNot(s: State): '' | 'demo' | 'refresh' | 'viewer' | 'off' {
  if (s.demo) return 'demo'
  if (!s.vault.rights) return 'refresh'
  return !s.vault.rights.canEdit ? 'viewer' : !s.vault.editing ? 'off' : ''
}

const DAY = 86_400_000
/** Writes a change to the sheet. Returns true once the sheet has been read back and shows it. */
async function write(change: Change, record: (at: number, list: Made[]) => Made[], say: string) {
  let done = false
  await task('Saving to your sheet', async () => {
    if (whyNot(state)) throw new Error('Changes to the sheet are turned off on this device.')
    await google.signIn()
    const { app, rights } = state.vault
    if (!app.sheet) throw new SheetProblem('Choose your sheet first.')
    if (!app.backup || Date.now() - app.backup.at > DAY) {
      set({ busy: 'Making a backup first' })
      await google.backUp(app.sheet, app, new Date())
      await keep({ app: { ...state.vault.app, backup: { at: Date.now(), version: __VERSION__ } }, unsaved: true })
      set({ busy: 'Saving to your sheet' })
    }
    try {
      await google.writeChange(app.sheet.id, change, `${rights?.name || 'Owner'}, in the wealth app`, new Date())
    } catch (e) {
      if (e instanceof google.SheetMoved) await readInto(state.vault.app, state.vault.appFileId).catch(() => {})
      throw e
    }
    done = true
    noticed((l) => savedSheet(l, today()))
    const at = Date.now()
    await keep({ changes: record(at, state.vault.changes ?? []).slice(0, 30) })
    await readInto(state.vault.app, state.vault.appFileId).catch(() => { throw new Error('Saved to your sheet, but the app could not read it back. Press Refresh on Overview.') })
    await saveSettings().catch(() => {}) // Drive catches up at the next refresh
    set({ notice: say, undoable: state.vault.changes?.[0]?.at === at && !state.vault.changes[0].undone ? at : 0 })
  })
  return done
}

export const actions = {
  setEditing: (editing: boolean) => void keep({ editing }),
  saveChange: (change: Change) => write(change, (at, list) => [{ at, change }, ...list], `Saved to your sheet: ${change.title}.`),
  undoChange(at: number) {
    const made = state.vault.changes?.find((m) => m.at === at && !m.undone)
    if (!made) return Promise.resolve(false)
    return write(undo(made.change), (_, list) => list.map((m) => (m.at === at ? { ...m, undone: true } : m)), `Undone: ${made.change.title}.`)
  },
  toggleShow: () => set({ show: !state.show }),
  /** Opening a view afresh leaves the one showing now, even in the same tool. */
  open(tool: string, part = '', afresh = false) {
    set({ tool, part, visit: state.visit + (afresh ? 1 : 0), notice: '', undoable: 0 })
    scrollTo(0, 0)
    if (tool !== 'settings' && tool !== 'overview') firstOpened(tool)
    actions.saw(tool, part)
  },
  /** Opens a view at one thing in it. Only the visit is noted, never which thing. */
  openAt(tool: string, part: string, aim: Aim) {
    actions.open(tool, part)
    set({ aim })
  },
  openAccount: (account: string) => actions.openAt('portfolio', '', { account }),
  /** Notes that a view was opened today, for suggestions. Holds no amounts. */
  saw(tool: string, part = '') {
    set({ aim: {} })
    noticed((l) => sawView(l, part ? `${tool}/${part}` : tool, today()))
  },
  dismiss: () => set({ problem: '', notice: '', undoable: 0 }),

  create: (passphrase: string) => task('Setting up', async () => {
    key = await newKey(passphrase)
    await keep({})
    navigator.storage?.persist?.().catch(() => {})
    set({ phase: 'open' })
    await afterOpening()
  }),

  unlock: (passphrase: string) => task('Unlocking', async () => {
    try {
      const opened = await openVault<Vault>(passphrase)
      key = opened.key
      const vault = { ...emptyVault(), ...opened.content, app: migrate(opened.content.app) }
      // Only the first opening goes to the usual place. After a lock, the same screen comes back.
      const usual = started ? undefined : inForce(vault.app.learn, 'start', today())[0]
      set({ vault, sheet: vault.raw ? parseSheet(vault.raw) : null, phase: 'open', ...(usual ? { tool: usual } : {}) })
      if (usual) started = true
    } catch (e) {
      throw e instanceof WrongPassphrase ? new Error('That passphrase did not work. Try again.') : e
    }
    await afterOpening()
  }),

  lock() {
    if (state.demo || state.phase !== 'open') return
    key = null
    google.forgetToken()
    set({ phase: 'locked', vault: emptyVault(), sheet: null, trial: {}, people: null, needsSheet: false, show: false, problem: '', notice: '', undoable: 0 })
  },

  forget() {
    google.signOut()
    eraseVault()
    key = null
    set({ phase: 'new', vault: emptyVault(), sheet: null, trial: {}, people: null, needsSheet: false, show: false, problem: '', notice: '', undoable: 0 })
  },

  /** Signs in if needed, reads the sheet, backs up once per version, then saves settings. */
  refresh: (chooseAgain = false) => task('Reading your sheet', async () => {
    if (state.demo) return
    await google.signIn()
    const found = await google.findAppFile()
    let app = found ? merge(state.vault.app, migrate(found.data), state.vault.common) : state.vault.app
    if (!app.sheet && !chooseAgain) return set({ needsSheet: true })
    set({ trial: {}, people: null })
    if (chooseAgain) {
      const picked = await google.pickSheet()
      if (!picked) return
      app = { ...app, sheet: { ...picked, at: Date.now() } }
    }
    // If Google does not answer, someone known to be a viewer stays one.
    const rights = await google.readRights(app.sheet!.id).catch(() => (isViewer(state) ? state.vault.rights : undefined))
    await keep({ rights })
    app = await readInto(app, found?.id)
    set({ needsSheet: false })
    if (isViewer(state)) await readSharedPlans()
    const { weekly } = state.vault, priceKey = state.vault.app.priceKey?.key, symbol = state.sheet?.market?.symbol
    if (weekly && !priceKey) await keep({ weekly: undefined }) // the key was removed on another device
    // Older weekly prices stay, with their date on screen, when new ones cannot be read.
    if (priceKey && symbol && weeklyDue(weekly, symbol, today())) await fetchWeekly(symbol, priceKey).then((w) => keep({ weekly: w })).catch(() => {})
    // A backup would put a copy of the whole sheet in the Drive of whoever is signed in, so only someone who can change it gets one.
    if (rights?.canEdit && app.backup?.version !== __VERSION__) {
      set({ busy: 'Making a backup' })
      await google.backUp(app.sheet!, (found?.data as AppData) ?? app, new Date())
      await keep({ app: { ...state.vault.app, backup: { at: Date.now(), version: __VERSION__ } } })
    }
    await saveSettings()
    set({ notice: 'Up to date.' })
    // Each refresh gets its full time. The timer of an earlier one would take this message away early.
    clearTimeout(clearing)
    clearing = window.setTimeout(() => { if (state.notice === 'Up to date.') set({ notice: '' }) }, 4000)
  }),

  /** Signs in, then sends the changes made here and brings in those from other devices. */
  send: () => task('Sending your changes', async () => {
    await google.signIn()
    await saveSettings()
    set({ notice: 'Your changes are saved. On another device, press Refresh on Overview to see them.' })
  }),

  backUpNow: () => task('Making a backup', async () => {
    await google.signIn()
    const { app } = state.vault
    if (!app.sheet) throw new SheetProblem('Choose your sheet first.')
    if (!state.vault.rights?.canEdit) throw new Error('Only someone who can change the sheet can make a backup. Press Refresh if that is you.')
    await google.backUp(app.sheet, app, new Date())
    await keep({ app: { ...app, backup: { at: Date.now(), version: __VERSION__ } }, unsaved: true })
    await saveSettings()
    set({ notice: 'Backup saved in the “Wealth app backups” folder in your Google Drive.' })
  }),

  exportAll: () => task('Preparing your file', async () => {
    await google.signIn()
    const { app } = state.vault
    if (!app.sheet) throw new SheetProblem('Choose your sheet first.')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(await google.exportSheet(app.sheet.id))
    link.download = `${app.sheet.name}.xlsx`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  }),

  /** The key is kept only once it has brought back prices. */
  getWeekly: (typed?: string) => task('Getting weekly prices', async () => {
    const priceKey = typed ?? state.vault.app.priceKey?.key, symbol = state.sheet?.market?.symbol
    if (state.demo || !priceKey || !symbol) return
    const weekly = await fetchWeekly(symbol, priceKey)
    await keep({ weekly })
    if (!typed) return
    await keep({ app: { ...state.vault.app, priceKey: { key: priceKey, at: Date.now() } }, unsaved: true, waiting: true })
    if (google.signedIn()) await saveSettings()
  }),
  dropWeekly() { void keep({ weekly: undefined }); changeApp({ priceKey: { key: '', at: Date.now() } }) },

  switchAccount() {
    google.signOut()
    void keep({ common: undefined })
    set({ needsSheet: false, problem: '', notice: '', undoable: 0 })
  },

  /** A new size leaves the order as it was saved, so widgets moved up by a suggestion are not fixed there. */
  setSize(id: string, size?: Size) {
    const saved = state.vault.app.layouts[device()], { [id]: _, ...sizes } = saved?.sizes ?? {}
    actions.setLayout({ order: saved?.order ?? [], hidden: saved?.hidden ?? [], sizes: size ? { ...sizes, [id]: size } : sizes })
  },

  setLayout(layout: Omit<Layout, 'at'>) {
    changeApp({ layouts: { ...state.vault.app.layouts, [device()]: { ...layout, at: Date.now() } } })
  },

  setRisk: (risk: Omit<RiskChoices, 'at'>) => changeShared({ risk: { ...risk, at: Date.now() } }),
  setPlans: (plans: Plans) => changeShared({ plans: { ...plans, at: Date.now() } }),
  setTax: (tax: Omit<TaxChoices, 'at'>) => changeShared({ tax: { ...tax, at: Date.now() } }),
  setLearning(change: Partial<Learning>) { changeApp({ learn: { ...(state.vault.app.learn ?? startLearning()), ...change, at: Date.now() } }) },
  /** Nothing a suggestion offers happens until this is called. */
  answer(s: Suggestion, yes: boolean) {
    const l = state.vault.app.learn ?? startLearning(), at = Date.now()
    if (yes && s.bank) {
      const { limits, mix, access, banks } = state.vault.app.risk ?? startingChoices()
      actions.setRisk({ limits, mix, access, banks: { ...banks, ...Object.fromEntries(s.bank.keys.map((k) => [k, s.bank!.name])) } })
    }
    if (yes && s.rule) actions.setLearning({ rules: [...l.rules.filter((r) => r.id !== s.id), { ...s.rule, on: true, at }] })
    else actions.setLearning({ no: { ...l.no, [s.id]: at } })
    if (yes && s.open) actions.open(...s.open)
  },
  /** Ticks a section of the return as entered with HMRC, keeping the figures shown now. Unticking is kept too, so another device follows. */
  setEntered: (key: string, on: boolean, boxes: Box[]) => changeApp({ entered: { ...state.vault.app.entered, [key]: { at: Date.now(), on, was: on ? snapshot(boxes) : {} } } }),
  setDone: (key: string, on: boolean) => changeApp({ done: { ...state.vault.app.done, [key]: { at: Date.now(), on } } }),
  setSale: (sale: SalePlan) => changeShared({ sale: { ...sale, at: Date.now() } }),
  setDates: (items: OwnDate[]) => changeShared({ dates: { items, at: Date.now() } }),

  endTrial: () => set({ trial: {} }),
  openShared: () => task('Opening the shared plans', async () => {
    await google.signIn()
    if (!state.vault.shared && (await readSharedPlans())) return
    const picked = await google.pickShared()
    if (!picked) return
    if (!(await readSharedPlans(picked.id))) throw new Error('That file does not hold shared plans. Ask the sheet’s owner to share them in the app, under Settings.')
    set({ trial: {}, notice: 'Shared plans opened.' })
  }),
  loadPeople: () => task('Checking who can open the sheet', async () => { await google.signIn(); await findPeople() }),
  sharePlans: (p: Sharer) => task('Sharing your plans', async () => {
    if (!state.vault.rights?.canEdit) throw new Error('Only someone who can change the sheet can share plans.')
    await google.signIn()
    const { app, rights } = state.vault
    const id = await google.saveShared(app.sharing?.id, toShare(app, rights.name))
    if (id !== app.sharing?.id) await keep({ app: { ...state.vault.app, sharing: { id, at: Date.now() } }, unsaved: true })
    await google.letView(id, p.email)
    await saveSettings()
    await findPeople()
    set({ notice: `${p.name} can now view your plans. In their app, they press “Open shared plans” once and choose the file.` })
  }),
  stopSharing: (p: Sharer) => task('Stopping', async () => {
    const id = state.vault.app.sharing?.id
    if (!id || !p.shared) return
    await google.signIn()
    await google.stopView(id, p.shared)
    await findPeople()
    set({ notice: `${p.name} can no longer view your plans. They can still open the sheet.` })
  }),

  sheetLink: () => (state.vault.app.sheet ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(state.vault.app.sheet.id)}/edit` : ''),
  updateReady: () => set({ updateReady: true }),
  async startDemo() {
    const { demoSheet } = await import('./demo')
    set({ demo: true, phase: 'open', linked: true, sheet: parseSheet(demoSheet()), vault: { ...emptyVault(), readAt: Date.now() } })
  },
}

async function findPeople() {
  const { sheet, sharing } = state.vault.app
  if (!sheet) throw new SheetProblem('Choose your sheet first.')
  const [all, viewers] = await Promise.all([google.peopleOn(sheet.id), sharing?.id ? google.peopleOn(sharing.id) : []])
  set({ people: all.map((p) => ({ ...p, shared: viewers.find((v) => v.email === p.email)?.permission })) })
}

let lastShared = ''
/** Keeps the copy others view in step. A failure here never stops the person's own settings from being saved. */
async function updateShared(app: AppData) {
  if (!app.sharing?.id || !state.vault.rights?.canEdit) return
  const copy = toShare(app, state.vault.rights.name), text = JSON.stringify(copy)
  if (text === lastShared) return
  try { await google.saveShared(app.sharing.id, copy); lastShared = text } catch { set({ problem: 'Your settings are saved, but the copy you share could not be updated. Press Refresh to try again.' }) }
}

let settingsQueue: Promise<void> = Promise.resolve()
function saveSettings() {
  settingsQueue = settingsQueue.catch(() => {}).then(async () => {
    if (!state.vault.unsaved || state.demo || !key) return
    const mine = state.vault.app
    // Another device may have saved since this one last read the file, so its changes are read and kept.
    const found = await google.findAppFile()
    const sent = found ? merge(mine, migrate(found.data), state.vault.common) : mine
    const id = await google.saveAppFile(found?.id, sent)
    const more = state.vault.app !== mine
    await keep({ app: more ? merge(state.vault.app, sent, mine) : sent, appFileId: id, common: sent, unsaved: more, waiting: more && state.vault.waiting })
    await updateShared(sent)
  })
  return settingsQueue
}

// Lock after ten minutes out of sight.
let hiddenAt = 0
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now()
  else if (hiddenAt && Date.now() - hiddenAt > LOCK_AFTER) actions.lock()
})
