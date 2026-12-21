// VOX — browser speech adapter. No external dependencies and no model dependency.
// Browser services may be remote unless local processing is explicitly requested.
const PT = 'pt-BR';
const CANCELLED = 'Operação de voz interrompida.';
const recognitionMessages = {
  'no-speech': 'Nenhuma fala foi detectada.',
  'audio-capture': 'Não foi possível acessar o microfone.',
  'not-allowed': 'O navegador não autorizou o microfone.',
  'service-not-allowed': 'Serviço de reconhecimento indisponível ou não autorizado.',
  'language-not-supported': 'Reconhecimento local em português não disponível. Verifique o pacote de idioma.',
  'network': 'Falha de rede no reconhecimento de fala.',
  'aborted': CANCELLED,
};
export class VoiceError extends Error {
  constructor(message, code = 'voice-error') {
    super(message);
    this.name = code === 'aborted' ? 'AbortError' : 'VoiceError';
    this.code = code;
  }
}
function errorOf(cause, fallback) {
  return cause instanceof VoiceError ? cause : new VoiceError(cause?.message || fallback);
}
function portuguese(voice) {
  return typeof voice?.lang === 'string' && /^pt(?:-|$)/i.test(voice.lang);
}
function rank(voice) {
  return (voice.localService === true ? 8 : 0) +
    (voice.lang?.toLowerCase() === 'pt-br' ? 4 : portuguese(voice) ? 2 : 0) +
    (voice.default ? 1 : 0);
}
export class Voice {
  constructor({onStatus = () => {}, env = globalThis, startTimeoutMs = 8000,
    recognitionTimeoutMs = 60000, utteranceTimeoutMs = null} = {}) {
    this.env = env;
    this.onStatus = onStatus;
    this.startTimeoutMs = startTimeoutMs;
    this.recognitionTimeoutMs = recognitionTimeoutMs;
    this.utteranceTimeoutMs = utteranceTimeoutMs;
    this.operation = null;
  }

  get recognitionCtor() {
    return this.env.SpeechRecognition || this.env.webkitSpeechRecognition;
  }
  get synthesis() { return this.env.speechSynthesis; }
  get listening() { return this.operation?.kind === 'listen'; }
  get speaking() { return this.operation?.kind === 'speak'; }

  _status(status) {
    try { this.onStatus(status); } catch { /* UI observers do not own the audio lifecycle. */ }
  }

  _voices() {
    try { return Array.from(this.synthesis?.getVoices() || []); } catch { return []; }
  }

  listVoices() {
    return this._voices().sort((a, b) => rank(b) - rank(a)).map(v => ({
      voiceURI: v.voiceURI, name: v.name, lang: v.lang,
      localService: v.localService === true, default: !!v.default,
    }));
  }

  onVoicesChanged(callback) {
    const synth = this.synthesis;
    if (!synth?.addEventListener) return () => {};
    const handler = () => callback(this.listVoices());
    synth.addEventListener('voiceschanged', handler);
    return () => synth.removeEventListener('voiceschanged', handler);
  }

  diagnostics() {
    const Recognition = this.recognitionCtor;
    let localRecognition = false;
    try {
      if (Recognition) localRecognition = 'processLocally' in Recognition.prototype ||
        'processLocally' in new Recognition();
    } catch { /* unsupported */ }
    return {
      recognition: !!Recognition,
      synthesis: !!(this.synthesis && this.env.SpeechSynthesisUtterance),
      // API support only — availability of the language pack is separate.
      localRecognition,
      localVoices: this.listVoices().filter(v => v.localService && portuguese(v)),
    };
  }

  async localRecognitionAvailability() {
    const Recognition = this.recognitionCtor;
    if (!this.diagnostics().localRecognition) return 'unsupported';
    if (typeof Recognition.available !== 'function') return 'unknown';
    try {
      return await Recognition.available({langs: [PT], processLocally: true});
    } catch { return 'unknown'; }
  }

  // Call only after explicit user approval to download a language pack.
  canInstallLocalRecognition() {
    const Recognition = this.recognitionCtor;
    return this.diagnostics().localRecognition && typeof Recognition?.install === 'function';
  }

  async installLocalRecognition() {
    const Recognition = this.recognitionCtor;
    if (!this.canInstallLocalRecognition()) {
      throw new VoiceError('Instalação de idioma não suportada neste navegador.', 'unsupported');
    }
    return !!(await Recognition.install({langs: [PT], processLocally: true}));
  }

  _schedule(op, name, ms, callback) {
    this._clear(op, name);
    op.timers.set(name, setTimeout(() => {
      op.timers.delete(name);
      if (this.operation === op) callback();
    }, ms));
  }

  _clear(op, name) {
    if (op.timers.has(name)) clearTimeout(op.timers.get(name));
    op.timers.delete(name);
  }

  _settle(op, error, value, terminate = false) {
    if (this.operation !== op) return;
    this.operation = null;
    for (const t of op.timers.values()) clearTimeout(t);
    op.timers.clear();
    // Clear handlers before cancelling, since some engines synchronously emit end/error.
    for (const name of op.handlers) op.target[name] = null;
    if (terminate) {
      try {
        if (op.kind === 'listen') op.target.abort();
        else op.synth.cancel();
      } catch { /* the operation has already ended */ }
    }
    this._status(error ? error.message : 'Pronto');
    if (error) op.reject(error);
    else op.resolve(value);
  }

  stop() {
    const op = this.operation;
    if (op) this._settle(op, new VoiceError(CANCELLED, 'aborted'), undefined, true);
  }

  finishListening() {
    const op = this.operation;
    if (op?.kind !== 'listen' || op.finishing) return false;
    op.finishing = true;
    this._clear(op, 'max');
    this._schedule(op, 'finish', 6000, () => this._settle(op,
      new VoiceError('O navegador não concluiu a transcrição.', 'timeout'), undefined, true));
    try { op.target.stop(); }
    catch (cause) { this._settle(op, errorOf(cause, 'Não foi possível concluir a fala.'), undefined, true); }
    return true;
  }

  listen({allowNetwork = false, onPartial = () => {}} = {}) {
    this.stop();
    const Recognition = this.recognitionCtor;
    if (!Recognition) return Promise.reject(new VoiceError('Reconhecimento de fala indisponível neste navegador.', 'unsupported'));
    let target;
    try {
      target = new Recognition();
      target.lang = PT;
      target.interimResults = true;
      target.continuous = false;
      target.maxAlternatives = 1;
      if (allowNetwork !== true) {
        if (!('processLocally' in target)) throw new VoiceError(
          'O navegador não garante transcrição local. Digite ou autorize explicitamente o serviço de voz do navegador.', 'local-unavailable');
        target.processLocally = true;
        if (target.processLocally !== true) throw new VoiceError(
          'Não foi possível exigir o reconhecimento local.', 'local-unavailable');
      }
    } catch (cause) {
      return Promise.reject(errorOf(cause, 'Não foi possível preparar o microfone.'));
    }
    return new Promise((resolve, reject) => {
      const op = {kind: 'listen', target, resolve, reject, timers: new Map(), handlers: [
        'onstart', 'onresult', 'onerror', 'onend'
      ], final: '', finishing: false};
      this.operation = op;
      this._status('Preparando microfone');
      target.onstart = () => {
        if (this.operation !== op) return;
        this._clear(op, 'start');
        this._status('Ouvindo');
      };
      target.onresult = event => {
        if (this.operation !== op) return;
        let final = [], partial = [];
        // The list includes finalized results and still-changing interim results.
        // Rebuilding it prevents duplicate text across repeated onresult events.
        for (let i = 0; i < event.results.length; i++) {
          const result = event.results[i];
          const piece = result[0]?.transcript?.trim();
          if (piece) (result.isFinal ? final : partial).push(piece);
        }
        op.final = final.join(' ');
        try { onPartial([...final, ...partial].join(' ').trim(), op.final); } catch { /* UI observer */ }
      };
      target.onerror = event => {
        if (this.operation !== op) return;
        const code = event.error || 'recognition-error';
        this._settle(op, new VoiceError(recognitionMessages[code] || 'Falha na transcrição: ' + code, code), undefined, true);
      };
      target.onend = () => {
        if (this.operation !== op) return;
        if (op.final) this._settle(op, null, op.final);
        else this._settle(op, new VoiceError('Nenhuma transcrição final. Tente novamente ou digite.', 'no-speech'));
      };
      this._schedule(op, 'start', this.startTimeoutMs, () => this._settle(op,
        new VoiceError('O microfone não iniciou. Verifique permissões e toque novamente.', 'timeout'), undefined, true));
      this._schedule(op, 'max', this.recognitionTimeoutMs, () => this.finishListening());
      // Deliberately no await here: mobile browsers may require the original user gesture.
      try { target.start(); }
      catch (cause) { this._settle(op, errorOf(cause, 'Falha ao iniciar o microfone.'), undefined, true); }
    });
  }

  speak(text, {voiceURI = '', rate = 1, allowNetwork = false} = {}) {
    this.stop();
    text = String(text ?? '').trim();
    if (!text) return Promise.reject(new VoiceError('Não há texto para reproduzir.', 'empty'));
    const synth = this.synthesis, Utterance = this.env.SpeechSynthesisUtterance;
    if (!synth || !Utterance) return Promise.reject(new VoiceError('Síntese de voz indisponível neste navegador.', 'unsupported'));
    const voices = this._voices();
    const allowed = voices.filter(v => allowNetwork === true || v.localService === true);
    let selected = voiceURI ? allowed.find(v => v.voiceURI === voiceURI) : null;
    if (voiceURI && !selected) return Promise.reject(new VoiceError('Voz selecionada indisponível ou não autorizada para uso local.', 'voice-unavailable'));
    selected ||= allowed.filter(portuguese).sort((a, b) => rank(b) - rank(a))[0];
    if (!selected && allowNetwork !== true) return Promise.reject(new VoiceError(
      'Nenhuma voz local em português detectada. Use texto ou selecione uma voz local instalada.', 'local-unavailable'));
    let target;
    try {
      target = new Utterance(text);
      target.lang = selected?.lang || PT;
      if (selected) target.voice = selected;
      target.rate = Number.isFinite(Number(rate)) ? Math.min(1.3, Math.max(0.7, Number(rate))) : 1;
    } catch (cause) { return Promise.reject(errorOf(cause, 'Falha ao preparar a síntese.')); }
    return new Promise((resolve, reject) => {
      // Strong reference to the utterance until it completes prevents premature disposal.
      const op = {kind: 'speak', target, synth, resolve, reject, timers: new Map(), handlers: [
        'onstart', 'onerror', 'onend'
      ]};
      this.operation = op;
      this._status('Preparando reprodução');
      target.onstart = () => {
        if (this.operation !== op) return;
        this._clear(op, 'start');
        this._status('Falando');
      };
      target.onerror = event => {
        const code = event.error || 'speech-error';
        this._settle(op, new VoiceError('Falha na reprodução de voz: ' + code, code), undefined, true);
      };
      target.onend = () => {
        if (this.operation !== op) return;
        this._settle(op, null, undefined);
      };
      this._schedule(op, 'start', this.startTimeoutMs, () => this._settle(op,
        new VoiceError('A voz não iniciou. Toque em reproduzir novamente e verifique o volume.', 'timeout'), undefined, true));
      const timeout = this.utteranceTimeoutMs ?? Math.min(180000, Math.max(18000, text.length * 190 / target.rate));
      this._schedule(op, 'max', timeout, () => this._settle(op,
        new VoiceError('O navegador não concluiu a reprodução de voz.', 'timeout'), undefined, true));
      try {
        // Invoke directly from a click when possible. Some browsers restrict autoplay.
        synth.speak(target);
      } catch (cause) { this._settle(op, errorOf(cause, 'Falha ao iniciar a síntese de voz.'), undefined, true); }
    });
  }
}
