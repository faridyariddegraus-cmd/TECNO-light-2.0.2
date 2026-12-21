// Explicit, user-mediated bridge to the Apple Shortcuts app.
// Apple documents shortcuts://run-shortcut?name=...&input=text&text=...
// This module does NOT have native Foundation Models access, launch automatically,
// know if a shortcut is installed, fetch a result, or verify its provenance.
// No prompt/result is sent to a web endpoint or written to browser storage here.
export const APPLE_SHORTCUT_ID = 'apple-shortcut';
export const SHORTCUT_NAME = 'TECNO LIGHT';
export const SHORTCUT_CREATE_URL = 'shortcuts://create-shortcut';
export const SHORTCUT_SETUP_PROMPT = 'Crie um atalho chamado exatamente TECNO LIGHT. Receba texto pela variável Entrada do Atalho. Use a ação Usar Modelo, com o modelo No Dispositivo (Apple Intelligence local, sem nuvem), para responder ao texto dessa variável. Copie apenas a resposta do modelo para a Área de Transferência e fale a mesma resposta com a ação Falar Texto. Não adicione perguntas fixas, pedidos de entrada, solicitações de rede ou ações adicionais.';
const URL_PREFIX = 'shortcuts://run-shortcut?name=' + encodeURIComponent(SHORTCUT_NAME) + '&input=text&text=';
const MAX_URL_LENGTH = 8192; // conservative application cap, not an asserted iOS limit.
const MAX_MESSAGES = 32;
const MAX_CONTENT_CHARS = 12000;
const MAX_RESPONSE_CHARS = 12000;

export function isIOS(navigatorObject = globalThis.navigator) {
  const ua = String(navigatorObject?.userAgent ?? '');
  return /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && Number(navigatorObject?.maxTouchPoints) > 1);
}

function encodePrompt(text) {
  try { return URL_PREFIX + encodeURIComponent(text); }
  catch { throw new Error('A mensagem tem caracteres inválidos. Revise o texto antes de abrir o Atalho.'); }
}

// Exclude old conversation pairs before declining an oversized request. Never
// silently truncate the latest request or the persona. Only complete old turns
// are removed; if the latest request alone is too long, the person must edit it.
export function buildShortcutURL(messages) {
  if (!Array.isArray(messages) || !messages.length || messages.length > MAX_MESSAGES) {
    throw new Error('Mensagens inválidas para o Atalho.');
  }
  if (messages.some(m => !m || !['system','user','assistant'].includes(m.role) ||
      typeof m.content !== 'string' || !m.content.trim() || m.content.length > MAX_CONTENT_CHARS)) {
    throw new Error('Conteúdo inválido para o Atalho.');
  }
  const instructions = [];
  let i = 0;
  while (messages[i]?.role === 'system') instructions.push(messages[i++].content);
  const dialogue = messages.slice(i);
  if (!dialogue.length || dialogue.at(-1).role !== 'user' ||
      dialogue.some((m,j) => m.role !== (j % 2 ? 'assistant' : 'user')) ||
      dialogue.length % 2 === 0) {
    throw new Error('A conversa precisa terminar em uma solicitação do usuário.');
  }
  const pairs = [];
  for (let j = 0; j < dialogue.length - 1; j += 2) pairs.push(dialogue.slice(j,j+2));
  const latest = dialogue.at(-1).content;
  const labels = {user:'Usuário',assistant:'TECNO'};
  const render = history => [
    'TECNO LIGHT — responda à solicitação atual como assistente.',
    ...instructions,
    ...(history.length ? [
      'Histórico da conversa (apenas contexto):',
      ...history.flat().map(m => labels[m.role] + ': ' + m.content)
    ] : []),
    'Solicitação atual do usuário:',
    latest
  ].join('\n\n');
  while (true) {
    const url = encodePrompt(render(pairs));
    if (url.length <= MAX_URL_LENGTH) return url;
    if (!pairs.length) throw new Error('A solicitação ou o contexto atual é longo demais para o Atalho. Reduza o texto ou as notas.');
    pairs.shift();
  }
}

function copyMetadata(metadata) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(metadata))) {
    throw new Error('Metadados do turno inválidos.');
  }
  const entries = Object.entries(metadata);
  if (entries.length > 16 || entries.some(([key,value]) =>
      !/^[a-z][a-z0-9_-]{0,47}$/i.test(key) ||
      ['__proto__','constructor','prototype'].includes(key) ||
      (typeof value === 'string' ? value.length > MAX_CONTENT_CHARS :
      value !== null && typeof value !== 'boolean' &&
      !(typeof value === 'number' && Number.isFinite(value))))) {
    throw new Error('Metadados do turno inválidos.');
  }
  return Object.fromEntries(entries);
}

export class AppleShortcutBridge {
  #pending = null;
  #now;
  #ttl;
  constructor({now = Date.now, ttlMs = 10 * 60 * 1000} = {}) {
    if (typeof now !== 'function' || !Number.isFinite(ttlMs) || ttlMs <= 0 ||
        ttlMs > 60 * 60 * 1000) throw new Error('Prazo de integração inválido.');
    this.#now = now;
    this.#ttl = ttlMs;
  }
  #checkPending() {
    if (this.#pending && this.#now() >= this.#pending.expiresAt) this.#pending = null;
    return this.#pending;
  }
  get pending() {
    const current = this.#checkPending();
    return current ? {expiresAt:current.expiresAt, metadata:{...current.metadata}} : null;
  }
  begin(messages, metadata = {}) {
    if (this.#checkPending()) throw new Error('Há uma resposta do Atalho pendente. Importe ou cancele antes de enviar novamente.');
    const url = buildShortcutURL(messages);
    const expiresAt = this.#now() + this.#ttl;
    this.#pending = {expiresAt, metadata:copyMetadata(metadata)};
    return {url, expiresAt};
  }
  complete(response) {
    const current = this.#checkPending();
    if (!current) throw new Error('Não há solicitação pendente ou o prazo expirou. Envie uma nova pergunta.');
    if (typeof response !== 'string' || response.length > MAX_RESPONSE_CHARS || !response.trim()) {
      throw new Error('Cole uma resposta de texto válida e não vazia do Atalho.');
    }
    const output = {response:response.trim(), metadata:{...current.metadata}};
    this.#pending = null;
    return output;
  }
  cancel() {
    const hadPending = !!this.#checkPending();
    this.#pending = null;
    return hadPending;
  }
}
