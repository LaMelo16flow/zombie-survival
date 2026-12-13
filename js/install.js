// PC only: no install-as-an-app and no offline worker any more. If an old browser copy registered one, remove it.
export function initInstall() {
  navigator.serviceWorker?.getRegistrations?.().then(rs => rs.forEach(r => r.unregister())).catch(() => {});
  if (window.caches) caches.keys().then(ks => ks.forEach(k => caches.delete(k))).catch(() => {});
}
