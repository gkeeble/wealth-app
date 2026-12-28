import { actions } from './core/store'

let waiting: ServiceWorker | null = null

export async function watchForUpdates() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return
  const reg = await navigator.serviceWorker.register('./sw.js')
  const ready = (w: ServiceWorker | null) => {
    if (w && navigator.serviceWorker.controller) { waiting = w; actions.updateReady() }
  }
  ready(reg.waiting)
  reg.addEventListener('updatefound', () => {
    const w = reg.installing
    w?.addEventListener('statechange', () => { if (w.state === 'installed') ready(w) })
  })
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}) })
}

export function activateUpdate() {
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
  waiting?.postMessage('activate')
}
