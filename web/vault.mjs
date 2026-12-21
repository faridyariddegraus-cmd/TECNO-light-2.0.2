/**
 * Encrypted local vault. Browser storage holds an authenticated envelope only.
 * Keys and temporary plaintext exist in process memory while unlocked.
 * This is not protection against an attacker who controls the running origin.
 */
export const VAULT_KEY = 'tecno.light.202.vault.v1';
export const VAULT_ITERATIONS = 600_000;
const MAX_PAYLOAD = 512 * 1024;
const MAX_ENVELOPE = 750_000;
const MAX_PASSPHRASE = 256;
const AAD = new TextEncoder().encode('tecno.light.202.vault.v1|PBKDF2-SHA256|600000|AES-GCM-256');
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

const fail = message => new Error(message);
const conflict = () => fail('Cofre alterado em outra sessão. Feche e reabra antes de editar.');
function read(storage) {
  try {
    const raw = storage.getItem(VAULT_KEY);
    if (raw !== null && typeof raw !== 'string') throw Error();
    return raw;
  } catch { throw fail('Não foi possível ler o armazenamento local.'); }
}
function encode(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary);
}
function decode(value, min, max) {
  if (typeof value !== 'string' || value.length > Math.ceil(max / 3) * 4 ||
      value.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(value)) {
    throw fail('Formato do cofre inválido.');
  }
  let bytes;
  try { bytes = Uint8Array.from(atob(value), c => c.charCodeAt(0)); }
  catch { throw fail('Formato do cofre inválido.'); }
  if (bytes.length < min || bytes.length > max || encode(bytes) !== value) {
    throw fail('Formato do cofre inválido.');
  }
  return bytes;
}
function unpack(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_ENVELOPE) throw fail('O cofre excede o limite ou está corrompido.');
  let envelope;
  try { envelope = JSON.parse(raw); } catch { throw fail('Formato do cofre inválido.'); }
  if (!envelope || !Object.prototype.hasOwnProperty.call(envelope, 'v') ||
      envelope.v !== 1 || envelope.kdf !== 'PBKDF2-SHA256' ||
      envelope.iterations !== VAULT_ITERATIONS || envelope.cipher !== 'AES-GCM-256') {
    throw fail('Formato ou versão de cofre não reconhecido.');
  }
  return {
    salt: decode(envelope.salt, 16, 16),
    iv: decode(envelope.iv, 12, 12),
    ciphertext: decode(envelope.ciphertext, 16, MAX_PAYLOAD + 16)
  };
}
function parsePayload(bytes) {
  if (bytes.length > MAX_PAYLOAD) throw fail('Limite de tamanho do cofre excedido.');
  let state;
  try { state = JSON.parse(decoder.decode(bytes)); } catch { throw fail('Conteúdo do cofre inválido.'); }
  if (state === null || typeof state !== 'object' || Array.isArray(state)) throw fail('Conteúdo do cofre inválido.');
  return state;
}

export async function openVault(passphrase, storage = undefined) {
  if (typeof passphrase !== 'string' || passphrase.length < 12 ||
      passphrase.length > MAX_PASSPHRASE || !passphrase.trim()) {
    throw fail('Escolha uma frase-senha de 12 a 256 caracteres.');
  }
  if (typeof window !== 'undefined' && globalThis.isSecureContext !== true) {
    throw fail('O cofre exige uma origem segura (HTTPS ou localhost).');
  }
  const crypto = globalThis.crypto;
  if (!crypto?.subtle || typeof crypto.getRandomValues !== 'function') {
    throw fail('Criptografia local Web Crypto indisponível.');
  }
  const useBrowserStorage = storage === undefined;
  if (useBrowserStorage) {
    try { storage = globalThis.localStorage; }
    catch { throw fail('Armazenamento local indisponível.'); }
  }
  if (!storage || ['getItem', 'setItem', 'removeItem'].some(method => typeof storage[method] !== 'function')) {
    throw fail('Armazenamento local indisponível.');
  }

  const passBytes = encoder.encode(passphrase);
  let material;
  try {
    material = await crypto.subtle.importKey('raw', passBytes, 'PBKDF2', false, ['deriveKey']);
  } finally {
    passBytes.fill(0);
    passphrase = ''; // Drop reference; JavaScript strings cannot be reliably scrubbed.
  }
  let snapshot = read(storage);
  let closed = false;
  let busy = false;
  function active() { if (closed || !material) throw fail('Cofre fechado.'); }
  function enter() {
    active();
    if (busy) throw fail('Já existe uma operação no cofre. Aguarde.');
    busy = true;
  }
  function checkSnapshot() {
    active();
    if (read(storage) !== snapshot) throw conflict();
  }
  async function derive(salt) {
    active();
    return crypto.subtle.deriveKey({
      name: 'PBKDF2', salt, iterations: VAULT_ITERATIONS, hash: 'SHA-256'
    }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function decrypt(raw) {
    const { salt, iv, ciphertext } = unpack(raw);
    const key = await derive(salt);
    let clear;
    try {
      clear = new Uint8Array(await crypto.subtle.decrypt({
        name: 'AES-GCM', iv, additionalData: AAD, tagLength: 128
      }, key, ciphertext));
    } catch { throw fail('Frase-senha incorreta ou cofre corrompido. Nenhum dado foi alterado.'); }
    try { return parsePayload(clear); } finally { clear.fill(0); }
  }
  async function withWriteLock(action) {
    // Web Locks serializes cooperative same-origin writers. A fallback still checks the
    // snapshot synchronously immediately before write, but is not a transactional CAS.
    const locks = useBrowserStorage && globalThis.navigator?.locks;
    if (locks && typeof locks.request === 'function') {
      return locks.request(VAULT_KEY, { mode: 'exclusive' }, action);
    }
    return action();
  }
  function close() {
    closed = true;
    material = null;
    snapshot = null;
  }
  // Validate the passphrase and format before returning an unlocked handle.
  try {
    if (snapshot !== null) await decrypt(snapshot);
    checkSnapshot();
  } catch (error) {
    close();
    throw error;
  }

  return {
    async load() {
      enter();
      try {
        checkSnapshot();
        if (snapshot === null) return null;
        const state = await decrypt(snapshot);
        checkSnapshot();
        return state;
      } finally { busy = false; }
    },
    async save(state) {
      enter();
      let bytes;
      try {
        checkSnapshot();
        if (state === null || typeof state !== 'object' || Array.isArray(state)) {
          throw fail('O conteúdo do cofre deve ser um objeto.');
        }
        let json;
        try { json = JSON.stringify(state); } catch { throw fail('Conteúdo do cofre não serializável.'); }
        if (typeof json !== 'string' || json.length > MAX_PAYLOAD) throw fail('Limite de tamanho do cofre excedido.');
        bytes = encoder.encode(json);
        if (bytes.length > MAX_PAYLOAD) throw fail('Limite de tamanho do cofre excedido.');
        // Reject unsupported top-level values produced by custom toJSON methods.
        parsePayload(bytes);
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const key = await derive(salt);
        const ciphertext = new Uint8Array(await crypto.subtle.encrypt({
          name: 'AES-GCM', iv, additionalData: AAD, tagLength: 128
        }, key, bytes));
        const raw = JSON.stringify({
          v: 1, kdf: 'PBKDF2-SHA256', iterations: VAULT_ITERATIONS, cipher: 'AES-GCM-256',
          salt: encode(salt), iv: encode(iv), ciphertext: encode(ciphertext)
        });
        await withWriteLock(() => {
          checkSnapshot();
          try { storage.setItem(VAULT_KEY, raw); }
          catch { throw fail('Falha ao salvar o cofre (por exemplo, espaço insuficiente).'); }
          if (read(storage) !== raw) throw fail('Não foi possível confirmar a gravação. Reabra o cofre.');
          snapshot = raw;
        });
      } finally {
        bytes?.fill(0);
        busy = false;
      }
    },
    async erase() {
      enter();
      try {
        await withWriteLock(() => {
          checkSnapshot();
          try { storage.removeItem(VAULT_KEY); }
          catch { throw fail('Falha ao apagar o cofre.'); }
          if (read(storage) !== null) throw fail('Não foi possível confirmar a exclusão. Reabra o cofre.');
          close();
        });
      } finally { busy = false; }
    },
    close
  };
}
