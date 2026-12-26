// "Install REMI" on a computer: Chrome and Edge offer it once, early, so it is kept until asked for.
(() => {
  let offer = null;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    offer = event;
  });
  window.addEventListener('appinstalled', () => { offer = null; });
  window.remiInstall = {
    ready: () => offer !== null,
    /** True when REMI already runs in its own window. */
    installed: () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
    async ask() {
      if (!offer) return false;
      const event = offer;
      offer = null; // it can only be used once
      await event.prompt();
      return (await event.userChoice).outcome === 'accepted';
    },
  };
})();
