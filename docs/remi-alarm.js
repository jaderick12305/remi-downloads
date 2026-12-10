// Alarm sounds for the REMI web app, while it is open. Called from Dart via window.remiAlarm.
// Browsers only allow sound after a tap, so the first tap anywhere in REMI gets it ready.
(() => {
  let context = null;
  let source = null;
  const buffers = new Map();

  function ready() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return null;
    context ??= new Audio();
    return context;
  }

  function wake() {
    const audio = ready();
    if (audio && audio.state !== 'running') audio.resume().catch(() => {});
  }
  for (const type of ['pointerup', 'touchend', 'keydown']) {
    window.addEventListener(type, wake, { capture: true, passive: true });
  }

  async function load(name) {
    if (!buffers.has(name)) {
      const response = await fetch(new URL(`assets/assets/sounds/${name}.wav`, document.baseURI));
      if (!response.ok) throw new Error(`Alarm sound ${response.status}`);
      buffers.set(name, await ready().decodeAudioData(await response.arrayBuffer()));
    }
    return buffers.get(name);
  }

  function stop() {
    if (source) {
      try { source.stop(); } catch { /* already stopped */ }
      source.disconnect();
      source = null;
    }
    navigator.vibrate?.(0);
    // Let music from other apps go on as before.
    if (navigator.audioSession) navigator.audioSession.type = 'auto';
  }

  window.remiAlarm = {
    /** Repeats the tone until stop(). Resolves to false when the browser won't play it (no tap yet). */
    async start(name) {
      stop();
      if (!ready()) return false;
      // iPhone (iOS 17 and later): play like music, so the silent switch doesn't mute it.
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
      if (context.state !== 'running') {
        // Without a tap first, resume() may wait forever.
        await Promise.race([context.resume(), new Promise((done) => setTimeout(done, 500))]).catch(() => {});
      }
      navigator.vibrate?.([800, 400, 800, 400, 800]);
      if (context.state !== 'running') return false;
      const buffer = await load(name);
      source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(context.destination);
      source.start();
      return true;
    },
    stop,
  };
})();
