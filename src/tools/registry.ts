import type { ComponentType } from 'preact'
import { Overview } from './overview'
import { Settings } from './settings'

/** Each tool is a separate part with its own version. To add one, write it and list it here. */
export interface Tool { id: string; title: string; version: string; view: ComponentType }

export const tools: Tool[] = [
  { id: 'overview', title: 'Overview', version: '1.0', view: Overview },
  { id: 'settings', title: 'Settings', version: '1.0', view: Settings },
]
