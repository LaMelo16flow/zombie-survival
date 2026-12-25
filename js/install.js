// PC only: no install-as-an-app and no offline worker any more. If an old browser copy registered one, remove it.
export function initInstall() {
  try { navigator.serviceWorker?.getRegistrations?.().then(rs => rs.forEach(r => r.unregister())).catch(() => {}); } catch {}   // "Try it" in My workplace runs in a locked frame, where asking throws
  try { if (window.caches) caches.keys().then(ks => ks.forEach(k => caches.delete(k))).catch(() => {}); } catch {}
}
