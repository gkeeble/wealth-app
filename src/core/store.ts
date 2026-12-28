import { useEffect, useState } from 'preact/hooks'
import { emptyAppData, merge, migrate, type AppData, type Device, type Layout, type OwnDate, type RiskChoices, type TaxChoices } from './appdata'
import { today } from './format'
import * as google from './google'
import type { Plans } from './plan'
import { parseSheet, SheetProblem, type RawSheet, type Sheet } from './sheet'
import { eraseVault, newKey, openVault, saveVault, vaultExists, WrongPassphrase, type Key } from './vault'
import { rememberGood, type LastGood } from './wealth'

/** Everything kept on this device, always encrypted. */
interface Vault {
  app: AppData
  appFileId?: string
  /** Settings changed here but not yet saved to Drive. */
  unsaved: boolean
  raw?: RawSheet
  readAt?: number
  lastGood: LastGood
}

export interface State {
  phase: 'new' | 'locked' | 'open'
  linked: boolean
  demo: boolean
  show: boolean
  busy: string
  problem: string
  notice: string
  updateReady: boolean
  /** Signed in, but this Google account has no saved sheet choice yet. */
  needsSheet: boolean
  /** The tool on screen. */
  tool: string
  /** The part of a tool to open first, when a link asks for one. */
  part: string
  vault: Vault
  sheet: Sheet | null
}

const emptyVault = (): Vault => ({ app: emptyAppData(), unsaved: false, lastGood: {} })
const LOCK_AFTER = 10 * 60_000

let state: State = {
  phase: vaultExists() ? 'locked' : 'new',
  linked: true, demo: false, show: false, busy: '', problem: '', notice: '', updateReady: false, needsSheet: false, tool: 'overview', part: '',
  vault: emptyVault(), sheet: null,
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
  void keep({ app: { ...state.vault.app, ...change }, unsaved: true })
    .then(() => (google.signedIn() && !state.busy ? saveSettings() : undefined))
    .catch((e) => set({ problem: words(e) }))
}

const words = (e: unknown) =>
  e instanceof google.SignInNeeded ? 'Sign in to Google again to refresh.'
    : e instanceof Error ? e.message : 'Something went wrong. Try again.'

async function task(label: string, work: () => Promise<void>) {
  if (state.busy) return
  set({ busy: label, problem: '', notice: '' })
  try { await work() } catch (e) { set({ problem: words(e) }) } finally { set({ busy: '' }) }
}

async function afterOpening() {
  set({ linked: await google.loadConfig() })
  google.prepareSignIn().catch(() => {})
}

export const actions = {
  toggleShow: () => set({ show: !state.show }),
  open(tool: string, part = '') { set({ tool, part, notice: '' }); scrollTo(0, 0) },
  dismiss: () => set({ problem: '', notice: '' }),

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
      set({ vault, sheet: vault.raw ? parseSheet(vault.raw) : null, phase: 'open' })
    } catch (e) {
      throw e instanceof WrongPassphrase ? new Error('That passphrase did not work. Try again.') : e
    }
    await afterOpening()
  }),

  lock() {
    if (state.demo || state.phase !== 'open') return
    key = null
    google.forgetToken()
    set({ phase: 'locked', vault: emptyVault(), sheet: null, needsSheet: false, show: false, problem: '', notice: '' })
  },

  forget() {
    google.signOut()
    eraseVault()
    key = null
    set({ phase: 'new', vault: emptyVault(), sheet: null, needsSheet: false, show: false, problem: '', notice: '' })
  },

  /** Signs in if needed, reads the sheet, backs up once per version, then saves settings. */
  refresh: (chooseAgain = false) => task('Reading your sheet', async () => {
    if (state.demo) return
    await google.signIn()
    const found = await google.findAppFile()
    let app = found ? merge(state.vault.app, migrate(found.data)) : state.vault.app
    if (!app.sheet && !chooseAgain) return set({ needsSheet: true })
    if (chooseAgain) {
      const picked = await google.pickSheet()
      if (!picked) return
      app = { ...app, sheet: { ...picked, at: Date.now() } }
    }
    const { name, raw } = await google.readSheet(app.sheet!.id)
    const sheet = parseSheet(raw) // throws before the saved copy is replaced
    app = { ...app, sheet: { ...app.sheet!, name } }
    set({ sheet, needsSheet: false })
    await keep({ app, appFileId: found?.id, raw, readAt: Date.now(), lastGood: rememberGood(sheet, state.vault.lastGood, today()), unsaved: true })
    if (app.backup?.version !== __VERSION__) {
      set({ busy: 'Making a backup' })
      await google.backUp(app.sheet!, (found?.data as AppData) ?? app, new Date())
      await keep({ app: { ...state.vault.app, backup: { at: Date.now(), version: __VERSION__ } } })
    }
    await saveSettings()
    set({ notice: 'Up to date.' })
    setTimeout(() => { if (state.notice === 'Up to date.') set({ notice: '' }) }, 4000)
  }),

  backUpNow: () => task('Making a backup', async () => {
    await google.signIn()
    const { app } = state.vault
    if (!app.sheet) throw new SheetProblem('Choose your sheet first.')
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

  switchAccount() {
    google.signOut()
    set({ needsSheet: false, problem: '', notice: '' })
  },

  setLayout(layout: Omit<Layout, 'at'>) {
    changeApp({ layouts: { ...state.vault.app.layouts, [device()]: { ...layout, at: Date.now() } } })
  },

  setRisk: (risk: Omit<RiskChoices, 'at'>) => changeApp({ risk: { ...risk, at: Date.now() } }),
  setPlans: (plans: Plans) => changeApp({ plans: { ...plans, at: Date.now() } }),
  setTax: (tax: Omit<TaxChoices, 'at'>) => changeApp({ tax: { ...tax, at: Date.now() } }),
  setDates: (items: OwnDate[]) => changeApp({ dates: { items, at: Date.now() } }),

  sheetLink: () => (state.vault.app.sheet ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(state.vault.app.sheet.id)}/edit` : ''),
  updateReady: () => set({ updateReady: true }),
  async startDemo() {
    const { demoSheet } = await import('./demo')
    set({ demo: true, phase: 'open', linked: true, sheet: parseSheet(demoSheet()), vault: { ...emptyVault(), readAt: Date.now() } })
  },
}

let settingsQueue: Promise<void> = Promise.resolve()
function saveSettings() {
  settingsQueue = settingsQueue.catch(() => {}).then(async () => {
    if (!state.vault.unsaved || state.demo || !key) return
    const sent = state.vault.app
    const id = await google.saveAppFile(state.vault.appFileId, sent)
    await keep({ appFileId: id, unsaved: state.vault.app !== sent })
  })
  return settingsQueue
}

// Lock after ten minutes out of sight.
let hiddenAt = 0
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now()
  else if (hiddenAt && Date.now() - hiddenAt > LOCK_AFTER) actions.lock()
})
