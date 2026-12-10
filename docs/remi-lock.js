// App lock for the REMI web app, using the device's own Face ID / Touch ID / screen lock
// through a passkey (WebAuthn). No server is involved: the passkey's public key is kept in
// this browser's storage, and every unlock checks a fresh signature against it.
(() => {
  const STORE = 'remi.lock.credential';
  const enc = new TextEncoder();

  const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64url = (text) => {
    const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
    return Uint8Array.from(atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4)), (c) => c.charCodeAt(0));
  };
  const random = (n) => crypto.getRandomValues(new Uint8Array(n));
  const sameBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

  function saved() {
    try {
      return JSON.parse(localStorage.getItem(STORE) || 'null');
    } catch {
      return null;
    }
  }

  // WebAuthn ECDSA signatures are DER encoded; WebCrypto wants raw r||s.
  function derToRaw(der) {
    let offset = 2;
    if (der[1] & 0x80) offset += der[1] & 0x7f;
    const read = () => {
      if (der[offset] !== 0x02) throw new Error('Bad signature');
      const length = der[offset + 1];
      let value = der.slice(offset + 2, offset + 2 + length);
      offset += 2 + length;
      while (value.length > 32 && value[0] === 0) value = value.slice(1);
      const out = new Uint8Array(32);
      out.set(value, 32 - value.length);
      return out;
    };
    const r = read();
    const s = read();
    const raw = new Uint8Array(64);
    raw.set(r, 0);
    raw.set(s, 32);
    return raw;
  }

  async function verifySignature(credential, authData, clientDataJSON, signature) {
    const signed = new Uint8Array(authData.length + 32);
    signed.set(authData, 0);
    signed.set(new Uint8Array(await crypto.subtle.digest('SHA-256', clientDataJSON)), authData.length);
    const spki = unb64url(credential.publicKey);
    if (credential.alg === -7) {
      const key = await crypto.subtle.importKey('spki', spki, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, derToRaw(signature), signed);
    }
    if (credential.alg === -257) {
      const key = await crypto.subtle.importKey('spki', spki, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
      return crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, signed);
    }
    return false;
  }

  window.remiLock = {
    async available() {
      try {
        return Boolean(window.PublicKeyCredential &&
          await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
      } catch {
        return false;
      }
    },

    hasCredential() {
      return saved() !== null;
    },

    /** Creates the lock passkey. Must run from a tap. Resolves to true when Face ID (or the screen lock) confirmed it. */
    async register() {
      const credential = await navigator.credentials.create({
        publicKey: {
          rp: { name: 'REMI', id: location.hostname },
          user: { id: random(16), name: 'REMI app lock', displayName: 'REMI app lock' },
          challenge: random(32),
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
          authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
          attestation: 'none',
          timeout: 60000,
        },
      });
      const response = credential.response;
      const publicKey = response.getPublicKey?.();
      const alg = response.getPublicKeyAlgorithm?.();
      if (!publicKey || (alg !== -7 && alg !== -257)) throw new Error('This browser cannot set up the app lock');
      localStorage.setItem(STORE, JSON.stringify({ id: b64url(credential.rawId), publicKey: b64url(publicKey), alg }));
      return true;
    },

    /** Asks for Face ID / the screen lock and checks the signed answer. Resolves to true only for a valid unlock. */
    async verify() {
      const credential = saved();
      if (!credential) return false;
      const challenge = random(32);
      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge,
          rpId: location.hostname,
          allowCredentials: [{ type: 'public-key', id: unb64url(credential.id) }],
          userVerification: 'required',
          timeout: 60000,
        },
      });
      const response = assertion.response;
      const clientDataJSON = new Uint8Array(response.clientDataJSON);
      const clientData = JSON.parse(new TextDecoder().decode(clientDataJSON));
      if (clientData.type !== 'webauthn.get' || clientData.origin !== location.origin) return false;
      if (!sameBytes(unb64url(clientData.challenge), challenge)) return false;
      const authData = new Uint8Array(response.authenticatorData);
      const rpIdHash = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(location.hostname)));
      if (!sameBytes(authData.slice(0, 32), rpIdHash)) return false;
      const flags = authData[32];
      if (!(flags & 0x01) || !(flags & 0x04)) return false; // user present and verified
      return verifySignature(credential, authData, clientDataJSON, new Uint8Array(response.signature));
    },

    clear() {
      localStorage.removeItem(STORE);
    },
  };
})();
