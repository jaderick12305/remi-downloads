// Browser side of REMI's closed-app reminders (Web Push). Called from Dart via window.remiPush.
// On iPhone, Web Push works only in a web app added to the Home Screen (iOS 16.4 or later).
(() => {
  const tapListeners = [];

  function isStandalone() {
    return window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  }

  function isAppleMobile() {
    return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function keyBytes(base64url) {
    const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  }

  async function registration() {
    if (!('serviceWorker' in navigator)) throw new Error('unsupported');
    // offline.js registers the worker after the first frame; make sure it exists.
    const existing = await navigator.serviceWorker.getRegistration();
    if (!existing) await navigator.serviceWorker.register('remi-worker.js');
    return navigator.serviceWorker.ready;
  }

  function serialize(subscription) {
    if (!subscription) return '';
    const json = subscription.toJSON();
    return JSON.stringify({ endpoint: json.endpoint, keys: json.keys });
  }

  navigator.serviceWorker?.addEventListener('message', (event) => {
    if (event.data?.type !== 'remi-open') return;
    for (const listener of tapListeners) listener(String(event.data.target ?? ''));
  });

  window.remiPush = {
    /** JSON: { supported, standalone, appleMobile, permission } */
    support() {
      const supported = window.isSecureContext && 'serviceWorker' in navigator &&
        'PushManager' in window && 'Notification' in window;
      return JSON.stringify({
        supported,
        standalone: isStandalone(),
        appleMobile: isAppleMobile(),
        permission: 'Notification' in window ? Notification.permission : 'unsupported',
      });
    },

    /** Must run directly from a tap: Safari only shows the prompt for a user gesture. */
    requestPermission() {
      if (!('Notification' in window)) return Promise.resolve('unsupported');
      return Notification.requestPermission();
    },

    /** A reminder while REMI is open behind another window. In front, REMI shows it itself. */
    async notify(title, body, tag, data, sticky) {
      try {
        if (!('Notification' in window) || Notification.permission !== 'granted') return;
        if (document.visibilityState === 'visible' && document.hasFocus()) return;
        const icon = new URL('icons/remi-192.png', document.baseURI).href;
        const reg = await registration();
        // The same tag as the reminder server, so a reminder never shows twice.
        await reg.showNotification(title, { body, tag, icon, badge: icon, requireInteraction: sticky, data: { target: data } });
      } catch (error) {
        console.warn('REMI could not show a reminder', error);
      }
    },

    async subscribe(vapidPublicKey) {
      const reg = await registration();
      let subscription = await reg.pushManager.getSubscription();
      const wanted = keyBytes(vapidPublicKey);
      const current = subscription?.options?.applicationServerKey;
      if (subscription && current && new Uint8Array(current).join() !== wanted.join()) {
        await subscription.unsubscribe();
        subscription = null;
      }
      subscription ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted });
      return serialize(subscription);
    },

    async current() {
      if (!('serviceWorker' in navigator)) return '';
      const reg = await navigator.serviceWorker.getRegistration();
      return serialize(await reg?.pushManager.getSubscription());
    },

    async unsubscribe() {
      const reg = await navigator.serviceWorker?.getRegistration();
      const subscription = await reg?.pushManager.getSubscription();
      if (subscription) await subscription.unsubscribe();
      return true;
    },

    /** Notification the app was opened from (set by the service worker), once. */
    takeLaunchTarget() {
      const url = new URL(window.location.href);
      const target = url.searchParams.get('remi_n') ?? '';
      if (target) {
        url.searchParams.delete('remi_n');
        window.history.replaceState(window.history.state, '', url.href);
      }
      return target;
    },

    onTap(listener) {
      tapListeners.push(listener);
    },
  };
})();
