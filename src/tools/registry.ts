import type { ComponentType } from 'preact'
import { Calendar } from './calendar'
import { Overview } from './overview'
import { Portfolio } from './portfolio'
import { Settings } from './settings'
import { Planning } from './planning'
import { TaxReturn } from './tax'

/** Each tool is a separate part with its own version. To add one, write it and list it here. */
export interface Tool { id: string; title: string; version: string; view: ComponentType }

export const tools: Tool[] = [
  { id: 'overview', title: 'Overview', version: '1.3', view: Overview },
  { id: 'portfolio', title: 'Portfolio', version: '1.2', view: Portfolio },
  { id: 'calendar', title: 'Calendar', version: '1.1', view: Calendar },
  { id: 'planning', title: 'Planning', version: '1.0', view: Planning },
  { id: 'tax', title: 'Tax return', version: '1.0', view: TaxReturn },
  { id: 'settings', title: 'Settings', version: '1.0', view: Settings },
]
