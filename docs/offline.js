window.addEventListener('flutter-first-frame', () => {
  document.getElementById('remi-launch')?.remove();
  if (window.isSecureContext && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('remi-worker.js').catch((error) => {
      console.warn('REMI could not enable offline startup', error);
    });
  }
}, { once: true });

// A newer REMI that is already downloaded takes over as soon as this is the only REMI window, so
// a refresh is enough. The worker refuses while another window still runs the older one.
if (window.isSecureContext && 'serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistration().then((registration) => {
    if (!registration?.waiting) return;
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    registration.waiting.postMessage({ type: 'remi-update' });
  }).catch(() => {});
}
