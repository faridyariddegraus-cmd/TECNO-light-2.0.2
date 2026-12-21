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
function chunksOf(text, limit = 220) {
  // Short utterances reduce the chance that mobile speech engines cut off long
  // replies. Preserve punctuation and avoid splitting surrogate pairs.
  const chunks = [];
  let chars = Array.from(text);
  while (chars.length > limit) {
    const head = chars.slice(0, limit);
    let cut = -1;
    for (let i = head.length - 1; i >= Math.floor(limit * 0.5); i--) {
      if (/[.!?;:\n]/.test(head[i])) { cut = i + 1; break; }
    }
    if (cut < 0) {
      for (let i = head.length - 1; i > 0; i--) {
        if (/\s/.test(head[i])) { cut = i + 1; break; }
      }
    }
    const part = chars.splice(0, cut > 0 ? cut : limit).join('').trim();
    if (part) chunks.push(part);
  }
  const rest = chars.join('').trim();
  if (rest) chunks.push(rest);
  return chunks;
}
// SpeechSynthesisVoice carries no standardized gender or quality fields.
// Use conservative, name-based hints for common masculine Brazilian voices;
// never advertise gender/naturalness as confirmed based on these hints alone.
export function voiceProfileHints(voice) {
  const name = String(voice?.name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return {
    masculineHint: /(?:^|[^a-z])(?:felipe|ricardo|jorge|antonio|andre|paulo|pedro|bruno|joao|gabriel|male|masculino)(?:$|[^a-z])/.test(name),
    enhancedHint: /(?:^|[^a-z])(?:premium|enhanced|natural|neural|aprimorada|aprimorado)(?:$|[^a-z])/.test(name)
  };
}
function rank(voice) {
  const hints = voiceProfileHints(voice);
  return (voice.localService === true ? 32 : 0) +
    (voice.lang?.toLowerCase() === 'pt-br' ? 16 : portuguese(voice) ? 4 : 0) +
    (hints.masculineHint ? 8 : 0) + (hints.enhancedHint ? 2 : 0) +
    (voice.default ? 1 : 0);
}
export class Voice {
  constructor({onStatus = () => {}, env = globalThis, startTimeoutMs = 8000,
    recognitionTimeoutMs = 60000, utteranceTimeoutMs = null, finalDelayMs = 500, transitionDelayMs = 0} = {}) {
    this.env = env;
    this.onStatus = onStatus;
    this.startTimeoutMs = startTimeoutMs;
    this.recognitionTimeoutMs = recognitionTimeoutMs;
    this.utteranceTimeoutMs = utteranceTimeoutMs;
    this.finalDelayMs = finalDelayMs;
    this.transitionDelayMs = transitionDelayMs;
    this.voiceCache = null;
    this.recognitionCapability = null;
    this.operation = null;
    this.primedKey = null;
    this.localRecognitionState = 'unknown';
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

  _voices(refresh = false) {
    if (this.voiceCache === null || refresh) {
      try { this.voiceCache = Array.from(this.synthesis?.getVoices() || []); } catch { this.voiceCache = []; }
    }
    return [...this.voiceCache];
  }

  listVoices() {
    return this._voices().sort((a, b) => rank(b) - rank(a)).map(v => ({
      voiceURI: v.voiceURI, name: v.name, lang: v.lang,
      localService: v.localService === true, default: !!v.default,
    }));
  }

  refreshVoices() { this._voices(true); return this.listVoices(); }

  onVoicesChanged(callback) {
    const synth = this.synthesis;
    if (!synth?.addEventListener) return () => {};
    const handler = () => { this._voices(true); callback(this.listVoices()); };
    synth.addEventListener('voiceschanged', handler);
    return () => synth.removeEventListener('voiceschanged', handler);
  }

  diagnostics() {
    const Recognition = this.recognitionCtor;
    // Query capabilities once rather than constructing native recognizers
    // on every UI refresh, especially while the microphone is active.
    if (this.recognitionCapability?.ctor !== Recognition || !this.recognitionCapability) {
      let local = false;
      try {
        if (Recognition) local = 'processLocally' in Recognition.prototype ||
          'processLocally' in new Recognition();
      } catch { /* unsupported */ }
      this.recognitionCapability = {ctor: Recognition, local};
    }
    const localRecognition = this.recognitionCapability.local;
    return {
      recognition: !!Recognition,
      synthesis: !!(this.synthesis && this.env.SpeechSynthesisUtterance),
      // API support only — availability of the language pack is separate.
      localRecognition,
      localVoices: this.listVoices().filter(v => v.localService && portuguese(v)),
    };
  }

  canListen({allowNetwork = false} = {}) {
    const d = this.diagnostics();
    return d.recognition && ((d.localRecognition && !['unavailable','downloadable','downloading'].includes(this.localRecognitionState)) || allowNetwork === true);
  }

  _selection({voiceURI = '', allowNetwork = false} = {}, refresh = false) {
    const synth = this.synthesis, Utterance = this.env.SpeechSynthesisUtterance;
    if (!synth || !Utterance) throw new VoiceError('Síntese de voz indisponível neste navegador.', 'unsupported');
    const allowed = this._voices(refresh).filter(v => allowNetwork === true || v.localService === true);
    let selected = voiceURI ? allowed.find(v => v.voiceURI === voiceURI) : null;
    if (voiceURI && !selected) throw new VoiceError('Voz selecionada indisponível ou não autorizada para uso local.', 'voice-unavailable');
    selected ||= allowed.filter(portuguese).sort((a, b) => rank(b) - rank(a))[0];
    if (!selected && allowNetwork !== true) throw new VoiceError(
      'Nenhuma voz local em português detectada. Escolha uma voz local ou autorize o serviço de voz do navegador.', 'local-unavailable');
    // When Safari does not enumerate voices, its default is allowed exclusively
    // after explicit consent. No claim of local execution is made in this case.
    const key = JSON.stringify([allowNetwork === true, selected?.voiceURI ?? 'system-default']);
    return {synth, Utterance, selected, key};
  }

  canSpeak(options = {}) {
    try { this._selection(options); return true; } catch { return false; }
  }

  isPrimed(options = {}) {
    try { return this.primedKey !== null && this.primedKey === this._selection(options).key; }
    catch { return false; }
  }

  // Must be called immediately inside a trusted click. The greeting is a real
  // utterance, not muted/simulated success. A fresh page or changed voice must
  // be verified again, and the user may still need a further microphone gesture.
  prime(options = {}) {
    if (this.isPrimed(options)) return Promise.resolve(true);
    return this.speak('Pronto. Pode falar.', options).then(() => true);
  }

  async localRecognitionAvailability() {
    const Recognition = this.recognitionCtor;
    if (!this.diagnostics().localRecognition) return 'unsupported';
    if (typeof Recognition.available !== 'function') return 'unknown';
    try {
      const state = await Recognition.available({langs: [PT], processLocally: true});
      this.localRecognitionState = state;
      return state;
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
    const installed = !!(await Recognition.install({langs: [PT], processLocally: true}));
    if (installed) this.localRecognitionState = 'available';
    return installed;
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
    if (op.target) for (const name of op.handlers) op.target[name] = null;
    if (terminate) {
      try {
        if (op.kind === 'listen') { if (!op.ended) op.target.abort(); }
        else if (!op.utteranceEnded) op.synth.cancel();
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
    this._clear(op, 'final');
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
      if (allowNetwork !== true || (this.localRecognitionState === 'available' && 'processLocally' in target)) {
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
        'onstart', 'onresult', 'onerror', 'onend', 'onspeechend'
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
        this._clear(op, 'final');
        // continuous=false ordinarily ends the recognizer by itself. A
        // final-only result also arms a short watchdog for engines that omit
        // onend; an interim result resets it instead of cutting off speech.
        if (op.final && !partial.length && !op.finishing) {
          this._schedule(op, 'final', this.finalDelayMs, () => this.finishListening());
        }
        try { onPartial([...final, ...partial].join(' ').trim(), op.final); } catch { /* UI observer */ }
      };
      target.onspeechend = () => {
        if (this.operation !== op || op.finishing) return;
        // Let the final result arrive before asking for the recognition end.
        if (op.final) this._schedule(op, 'final', this.finalDelayMs, () => this.finishListening());
      };
      target.onerror = event => {
        if (this.operation !== op) return;
        const code = event.error || 'recognition-error';
        if (target.processLocally === true && code === 'language-not-supported') this.localRecognitionState = 'unavailable';
        this._settle(op, new VoiceError(recognitionMessages[code] || 'Falha na transcrição: ' + code, code), undefined, true);
      };
      target.onend = () => {
        if (this.operation !== op) return;
        if (op.ended) return;
        op.ended = true;
        op.finishing = true;
        for (const timer of ['start','max','final','finish']) this._clear(op,timer);
        for (const name of op.handlers) target[name] = null;
        const complete = () => {
          if (op.final) this._settle(op, null, op.final);
          else this._settle(op, new VoiceError('Nenhuma transcrição final. Tente novamente ou digite.', 'no-speech'));
        };
        // Let WebKit release its audio session before inference or synthesis.
        if (this.transitionDelayMs) this._schedule(op,'handoff',this.transitionDelayMs,complete);
        else complete();
      };
      this._schedule(op, 'start', this.startTimeoutMs, () => this._settle(op,
        new VoiceError('O microfone não iniciou. Verifique permissões e toque novamente.', 'timeout'), undefined, true));
      this._schedule(op, 'max', this.recognitionTimeoutMs, () => this.finishListening());
      // Deliberately no await here: mobile browsers may require the original user gesture.
      try { target.start(); }
      catch (cause) { this._settle(op, errorOf(cause, 'Falha ao iniciar o microfone.'), undefined, true); }
    });
  }

  speak(text, options = {}) {
    this.stop();
    text = String(text ?? '').trim();
    if (!text) return Promise.reject(new VoiceError('Não há texto para reproduzir.', 'empty'));
    let selection;
    // Refresh on actual playback, because some mobile engines publish voices
    // asynchronously without emitting voiceschanged. UI diagnostics stay cached.
    try { selection = this._selection(options, true); }
    catch (error) { return Promise.reject(error); }
    const {synth, Utterance, selected, key} = selection;
    const rate = Number.isFinite(Number(options.rate)) ? Math.min(1.3, Math.max(0.7, Number(options.rate))) : 1;
    const chunks = chunksOf(text);
    return new Promise((resolve, reject) => {
      // Keep a strong reference for mobile engines. One logical turn owns
      // all chunks, so Stop interrupts the entire reply, not just one part.
      const op = {kind: 'speak', target: null, synth, resolve, reject, timers: new Map(), handlers: [
        'onstart', 'onerror', 'onend'
      ]};
      this.operation = op;
      this._status('Preparando reprodução');
      let index = 0;
      const fail = error => {
        this.primedKey = null;
        this._settle(op, error, undefined, true);
      };
      const advance = () => {
        if (this.operation !== op) return;
        let target;
        try {
          target = new Utterance(chunks[index]);
          target.lang = selected?.lang || PT;
          if (selected) target.voice = selected;
          target.rate = rate;
          target.volume = 1;
        } catch (cause) {
          // No target means there are no event handlers to clear.
          if (!op.target) op.target = {};
          fail(errorOf(cause, 'Falha ao preparar a síntese.'));
          return;
        }
        op.target = target;
        op.utteranceEnded = false;
        let started = false;
        const current = () => this.operation === op && op.target === target;
        target.onstart = () => {
          if (!current()) return;
          started = true;
          this._clear(op, 'start');
          this._status('Falando');
        };
        target.onerror = event => {
          if (!current()) return;
          const code = event.error || 'speech-error';
          fail(new VoiceError(
            code === 'not-allowed' ? 'O navegador bloqueou a voz. Toque em ouvir ou conversar para liberar o áudio.' : 'Falha na reprodução de voz: ' + code,
            code));
        };
        target.onend = event => {
          if (!current() || op.utteranceEnded) return;
          // Some WebKit versions omit onstart. Accept a real elapsed speech
          // duration, but never call an instantaneous end a successful test.
          if (!started && !(Number.isFinite(event?.elapsedTime) && event.elapsedTime > 0)) {
            fail(new VoiceError('A reprodução terminou sem confirmação de áudio. Toque em ouvir e teste o volume.', 'unconfirmed'));
            return;
          }
          op.utteranceEnded = true;
          this._clear(op, 'start');
          this._clear(op, 'max');
          for (const h of op.handlers) target[h] = null;
          index++;
          const next = () => {
            if (index < chunks.length) advance();
            else {
              this.primedKey = key;
              this._settle(op, null, undefined);
            }
          };
          // Avoid re-entering WebKit's speech engine (or reopening mic)
          // directly from its native completion callback.
          if (this.transitionDelayMs) this._schedule(op,'handoff',this.transitionDelayMs,next);
          else next();
        };
        this._schedule(op, 'start', this.startTimeoutMs, () => fail(
          new VoiceError('A voz não iniciou. Toque em reproduzir novamente e verifique o volume.', 'timeout')));
        const timeout = this.utteranceTimeoutMs ?? Math.min(180000, Math.max(18000, chunks[index].length * 190 / rate));
        this._schedule(op, 'max', timeout, () => fail(
          new VoiceError('O navegador não concluiu a reprodução de voz.', 'timeout')));
        try {
          // First call stays inside click when possible. Resume a stuck
          // synthesis queue after an OS audio interruption, but never assume
          // resume() bypasses browser autoplay policy.
          if (synth.paused === true) synth.resume?.();
          synth.speak(target);
        } catch (cause) { fail(errorOf(cause, 'Falha ao iniciar a síntese de voz.')); }
      };
      advance();
    });
  }
}
