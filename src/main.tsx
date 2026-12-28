import { render } from 'preact'
import { App } from './app'
import { applyTheme } from './tools/settings'
import { watchForUpdates } from './update'
import './ui.css'

applyTheme()
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme)
render(<App />, document.getElementById('app')!)
watchForUpdates().catch(() => {})
