import type { Entered } from './boxes'
import { mergeLearning, type Learning } from './learn'
import type { Plans } from './plan'
import type { SalePlan } from './sell'
import type { Size } from './size'

/** What the app keeps in its own Drive file. Account data stays in the sheet. */
export const SCHEMA = 9

export interface Layout { order: string[]; hidden: string[]; sizes?: Record<string, Size>; at: number }
export type Device = 'phone' | 'computer'
/** The person's own choices for the Risk view. Holdings are named by their key, never with amounts. */
export type Access = 'days' | 'year' | 'later'
export interface Mix { shares?: number; bonds?: number; dollars?: number }
export interface RiskChoices {
  limits: { company: number; dollars: number; locked: number; bank: number }
  mix: Record<string, Mix>
  access: Record<string, Access>
  banks: Record<string, string>
  at: number
}
/** What the sheet does not say but the Save tax view needs. */
export interface TaxChoices { match: number | null; drawRate: number; flexible?: boolean; isa: { year: string; paid: Record<string, number> }; at: number }
export type DateKind = 'Tax' | 'Savings' | 'Investments' | 'Gifts' | 'Other'
export interface Tick { at: number; on: boolean }
export interface OwnDate { id: string; title: string; day: number; kind: DateKind }
export interface AppData {
  schema: number
  sheet?: { id: string; name: string; at: number }
  layouts: Partial<Record<Device, Layout>>
  risk?: RiskChoices
  plans?: Plans & { at: number }
  tax?: TaxChoices
  /** The company share sale being planned. It is not in the shared copy. */
  sale?: SalePlan & { at: number }
  dates?: { items: OwnDate[]; at: number }
  learn?: Learning
  /** Which sections of a tax return have been typed into HMRC's site, and the figures at the time. */
  entered?: Record<string, Entered>
  /** Calendar entries marked complete, and returns marked as sent. */
  done?: Record<string, Tick>
  /** The read-only copy of the plans that other people can be given. */
  sharing?: { id: string; at: number }
  backup?: { at: number; version: string }
}

export const emptyAppData = (): AppData => ({ schema: SCHEMA, layouts: {} })

/** One step per schema change: steps[1] turns schema 1 into schema 2, and so on. */
const steps: Record<number, (d: any) => any> = {
  1: (d) => d, // 2 adds risk and dates, which start empty
  2: (d) => d, // 3 adds plans, which start empty
  3: (d) => d, // 4 adds tax, which starts empty
  4: (d) => d, // 5 adds learn, which starts empty
  5: (d) => d, // 6 adds sharing, which starts empty
  6: (d) => d, // 7 adds entered, which starts empty
  7: (d) => d, // 8 adds done, which starts empty
  8: (d) => d, // 9 adds sale, which starts empty
}

export class NewerData extends Error {}

export function migrate(data: any): AppData {
  if (!data || typeof data.schema !== 'number') return emptyAppData()
  if (data.schema > SCHEMA) throw new NewerData('Your settings were saved by a newer version of the app. Update the app on this device first.')
  let d = structuredClone(data)
  while (d.schema < SCHEMA) d = { ...steps[d.schema](d), schema: d.schema + 1 }
  return d
}

const newer = <T extends { at: number }>(a?: T, b?: T) => (!a ? b : !b ? a : b.at > a.at ? b : a)

function each<T extends { at: number }>(a: Record<string, T> = {}, b: Record<string, T> = {}) {
  const out = { ...a }
  for (const [k, v] of Object.entries(b)) out[k] = newer(out[k], v)!
  return out
}

/** Two devices may both have changes. The newest version of each part wins. */
export function merge(a: AppData, b: AppData): AppData {
  const out: AppData = { schema: SCHEMA, layouts: {} }
  const sheet = newer(a.sheet, b.sheet)
  const backup = newer(a.backup, b.backup)
  const risk = newer(a.risk, b.risk)
  const dates = newer(a.dates, b.dates)
  const plans = newer(a.plans, b.plans)
  const tax = newer(a.tax, b.tax)
  const learn = a.learn && b.learn ? mergeLearning(a.learn, b.learn) : a.learn ?? b.learn
  if (learn) out.learn = learn
  const sharing = newer(a.sharing, b.sharing)
  if (sharing) out.sharing = sharing
  // Each section by itself, so ticks made on a phone and a computer are both kept.
  if (a.entered || b.entered) out.entered = each(a.entered, b.entered)
  if (a.done || b.done) out.done = each(a.done, b.done)
  if (tax) out.tax = tax
  const sale = newer(a.sale, b.sale)
  if (sale) out.sale = sale
  if (plans) out.plans = plans
  if (risk) out.risk = risk
  if (dates) out.dates = dates
  if (sheet) out.sheet = sheet
  if (backup) out.backup = backup
  for (const d of ['phone', 'computer'] as Device[]) {
    const layout = newer(a.layouts[d], b.layouts[d])
    if (layout) out.layouts[d] = layout
  }
  return out
}

/** The parts someone else may be shown. Layout, learning and the sheet's id stay out. */
export type Shareable = Pick<AppData, 'plans' | 'risk' | 'tax' | 'dates'>
export interface SharedFile extends Shareable { kind: 'wealth-plans'; schema: number; by: string }
export const toShare = ({ schema, plans, risk, tax, dates }: AppData, by: string): SharedFile =>
  ({ kind: 'wealth-plans', schema, by, ...(plans && { plans }), ...(risk && { risk }), ...(tax && { tax }), ...(dates && { dates }) })
/** Null when the file is something else. */
export function fromShared(data: any): { by: string; parts: Shareable } | null {
  if (data?.kind !== 'wealth-plans' || typeof data.schema !== 'number') return null
  const { plans, risk, tax, dates } = migrate(data)
  return { by: String(data.by ?? ''), parts: { ...(plans && { plans }), ...(risk && { risk }), ...(tax && { tax }), ...(dates && { dates }) } }
}
