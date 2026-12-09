window.addEventListener('flutter-first-frame', () => {
  document.getElementById('remi-launch')?.remove();
  if (window.isSecureContext && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('remi-worker.js').catch((error) => {
      console.warn('REMI could not enable offline startup', error);
    });
  }
}, { once: true });
