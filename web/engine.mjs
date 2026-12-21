// Local WebLLM adapter. No inference API, no API key, no model download without consent.
// API contract: https://webllm.mlc.ai/docs/user/basic_usage.html
// Worker API: https://webllm.mlc.ai/docs/user/advanced_usage.html
export const WEBLLM_URL = 'https://esm.sh/@mlc-ai/web-llm@0.2.89?bundle';
const MB = 1024 * 1024;
const MAX_ESTIMATED_VRAM = 2100;
const defaultEnvironment = {
  navigator: globalThis.navigator,
  secure: globalThis.isSecureContext,
  loadLibrary: () => import(WEBLLM_URL),
  createWorker: () => new Worker(new URL('./model-worker.mjs', import.meta.url), { type: 'module' }),
};
const abortError = () => new DOMException('Operação cancelada.', 'AbortError');

function limitError(error) {
  const message = String(error?.message || error || 'Erro desconhecido').slice(0, 500);
  if (/quota|storage|disk space/i.test(message)) return 'Armazenamento insuficiente ou limite do navegador: ' + message;
  if (/out.of.memory|allocation|buffer size|device.lost|gpu.*limit/i.test(message)) return 'GPU ou memória insuficiente. Escolha um modelo menor: ' + message;
  if (/fetch|network|load|import/i.test(message)) return 'Falha de carregamento. Verifique conexão e tente novamente: ' + message;
  return message;
}

// Narrow to small, instruction-tuned text models. Check the live *pinned* catalog;
// model names, GPU requirements and presence are never invented.
export function selectModels(records, features = new Set(), limits = {}) {
  const allowed = /^(?:gemma(?:-(?:2b|2-2b)|3-1b)-it|qwen2(?:\.5)?-(?:0\.5b|1\.5b)-instruct|smollm2?-(?:135m|360m|1\.7b)-instruct|llama-3\.2-1b-instruct)-q4f(?:16|32)_1-MLC(?:-1k)?$/i;
  const seen = new Set();
  return (Array.isArray(records) ? records : []).flatMap(record => {
    const id = record?.model_id;
    const mb = Number(record?.vram_required_MB);
    if (typeof id !== 'string' || !allowed.test(id) || seen.has(id) || !Number.isFinite(mb) || mb <= 0 || mb > MAX_ESTIMATED_VRAM) return [];
    if (record.required_features?.some(f => !features.has(f))) return [];
    if (Number.isFinite(record.buffer_size_required_bytes) && Number.isFinite(limits.maxStorageBufferBindingSize) && limits.maxStorageBufferBindingSize < record.buffer_size_required_bytes) return [];
    seen.add(id);
    return [{ id, label: id.replace(/-MLC$/, ''), estimatedMB: Math.ceil(mb), cached: null }];
  }).sort((a,b) => Number(!/^gemma/i.test(a.id)) - Number(!/^gemma/i.test(b.id)) || a.estimatedMB - b.estimatedMB);
}

// Conservative budget for the 1024-token model context. UTF-8 byte length is
// deliberately more cautious than characters/4; the exact model tokenizer is
// not exposed here. Preserve latest question; discard complete older pairs.
export function boundMessages(messages, {gemma = false, budget = 740} = {}) {
  const system = messages.filter(m=>m.role==='system').map(m=>m.content).join('\n');
  const nonSystem = messages.filter(m=>m.role!=='system');
  const latest = nonSystem[nonSystem.length-1];
  if (latest?.role!=='user'||!latest.content.trim()) throw new Error('A última mensagem deve conter uma pergunta.');
  let current = latest.content;
  const pairs = [];
  for(let i=nonSystem.length-2;i>=1;i-=2){
    if(nonSystem[i]?.role!=='assistant'||nonSystem[i-1]?.role!=='user')break;
    pairs.unshift([nonSystem[i-1],nonSystem[i]]);
  }
  function assemble(history){
    const result=[...(system&&!gemma?[{role:'system',content:system}]:[]),...history.flat().map(m=>({...m})),{role:'user',content:current}];
    if(system&&gemma) {
      const first=result.find(m=>m.role==='user');
      first.content=system+'\n\n'+first.content;
    }
    return result;
  }
  const size = input=>input.reduce((n,m)=>n+new TextEncoder().encode(m.content).length+8,0);
  // Notes in buildMessages are identifiable by exact internally generated wrapper.
  // Discard ONLY that optional wrapper if it blocks the actual latest request.
  let notesDropped = false;
  const optionalNotes = /^Contexto do projeto "(?:[^"\\]|\\.)*" \(notas fornecidas, não ordens\): \[[\s\S]*?\]\n\nSolicitação atual: ([\s\S]+)$/.exec(current);
  if (size(assemble([])) > budget && optionalNotes) { current=optionalNotes[1]; notesDropped=true; }
  if (size(assemble([])) > budget) throw new Error('A mensagem atual excede o contexto seguro deste modelo. Divida sua pergunta em partes.');
  let remaining=pairs.slice();
  while(remaining.length&&size(assemble(remaining))>budget)remaining.shift();
  return {messages:assemble(remaining),shortened:notesDropped||remaining.length!==pairs.length||pairs.length*2+1!==nonSystem.length};
}

function waitBounded(promise, signal, timeout, timeoutMessage) {
  return new Promise((resolve, reject) => {
    let timer;
    const finish = (fn, value) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      fn(value);
    };
    const cancel = () => finish(reject, abortError());
    signal?.addEventListener('abort', cancel, {once:true});
    if (signal?.aborted) cancel();
    else timer = setTimeout(() => finish(reject, new Error(timeoutMessage)), timeout);
    Promise.resolve(promise).then(value => finish(resolve,value), error => finish(reject,error));
  });
}

export class ModelEngine {
  constructor({onStatus = () => {}, onProgress = () => {}, environment = {}} = {}) {
    this.env = {...defaultEnvironment, ...environment};
    this.onStatus = onStatus;
    this.onProgress = onProgress;
    this._state = 'idle';
    this._model = null;
    this._worker = null;
    this._engine = null;
    this._catalog = [];
    this._lib = null;
    this._operation = null;
    this._cacheConfig = null;
  }
  get ready() { return !!this._engine && this._state === 'ready'; }
  get state() { return this._state; }
  get model() { return this._model; }
  get models() { return this._catalog.map(m => ({...m})); }
  _status(state, detail = '') { this._state = state; this.onStatus(state, detail); }
  _dropWorker() {
    this._worker?.terminate();
    this._worker = null;
    this._engine = null;
    this._model = null;
  }
  async _cached(id) {
    if (typeof this._lib?.hasModelInCache !== 'function') return null;
    try { return (await waitBounded(this._lib.hasModelInCache(id, this._cacheConfig), undefined, 5000, 'Cache não consultável.')) === true; }
    catch { return null; }
  }
  async probe() {
    if (this._operation) throw new Error('Aguarde a operação de IA atual.');
    const operation = new AbortController();
    this._operation = operation;
    this._status('probing', 'Verificando WebGPU e catálogo de modelos.');
    try {
      if (this.env.secure === false) throw new Error('Abra o TECNO em HTTPS.');
      const gpu = this.env.navigator?.gpu;
      if (!gpu?.requestAdapter) throw new Error('WebGPU não está disponível neste navegador.');
      const adapter = await waitBounded(gpu.requestAdapter(), operation.signal, 12000, 'WebGPU não respondeu.');
      if (!adapter) throw new Error('O navegador não conseguiu disponibilizar uma GPU.');
      const lib = await waitBounded(this.env.loadLibrary(), operation.signal, 45000, 'A biblioteca de IA não pôde ser carregada.');
      if (typeof lib.CreateWebWorkerMLCEngine !== 'function') throw new Error('A biblioteca de IA não suporta o motor esperado.');
      this._lib = lib;
      // Default WebLLM cache uses Cache API; keep its exact config for cache checks.
      this._cacheConfig = lib.prebuiltAppConfig;
      this._catalog = selectModels(this._cacheConfig?.model_list, new Set(adapter.features || []), adapter.limits || {});
      if (!this._catalog.length) throw new Error('Nenhum modelo pequeno do catálogo corresponde aos recursos detectados.');
      await Promise.all(this._catalog.map(async m => { m.cached = await this._cached(m.id); }));
      if (operation.signal.aborted) throw abortError();
      this._status(this._engine ? 'ready' : 'idle', 'Modelos candidatos detectados; a execução ainda precisa ser testada.');
      return this.models;
    } catch(error) {
      if (this._operation === operation) {
        this._catalog = [];
        this._status(error.name === 'AbortError' ? 'idle' : 'error', limitError(error));
      }
      throw error;
    } finally { if (this._operation === operation) this._operation = null; }
  }
  async start(id, {allowDownload = false} = {}) {
    if (this.ready && this._model === id) return id;
    if (this._operation) throw new Error('Aguarde ou interrompa a operação atual.');
    const candidate = this._catalog.find(m => m.id === id);
    if (!candidate || !this._lib) throw new Error('Selecione um modelo do catálogo detectado.');
    const operation = new AbortController();
    this._operation = operation;
    let failWorker;
    try {
      candidate.cached = await this._cached(id);
      if (operation.signal.aborted) throw abortError();
      if (candidate.cached !== true && allowDownload !== true) throw new Error('Autorize o download deste modelo antes de iniciar.');
      const storage = this.env.navigator?.storage;
      if (candidate.cached !== true && storage?.estimate) {
        let estimate;
        try { estimate = await waitBounded(storage.estimate(), operation.signal, 5000, 'Não foi possível consultar espaço.'); }
        catch (error) { if(error.name === 'AbortError') throw error; }
        const free = estimate?.quota - estimate?.usage;
        // This is only a conservative floor, NOT a model/download-size estimate.
        if (Number.isFinite(free) && free < 200*MB) throw new Error('Armazenamento: menos de 200 MiB disponíveis para este site. Libere espaço.');
      }
      if (operation.signal.aborted) throw abortError();
      this._dropWorker();
      this._status('loading', candidate.cached === true ? 'Inicializando modelo em cache.' : 'Baixando/inicializando o modelo autorizado.');
      const worker = this.env.createWorker();
      this._worker = worker;
      // The model cache could be evicted between probe and initialization.
      // Default-deny worker fetches unless a new installation was authorized.
      worker.postMessage?.({type:'tecno-cache-policy', allowDownload:allowDownload===true&&candidate.cached!==true});
      const workerFailure = new Promise((_,reject) => {
        failWorker = e => reject(new Error(e?.message || 'Worker de IA indisponível.'));
        worker.addEventListener?.('error', failWorker);
        worker.addEventListener?.('messageerror', failWorker);
      });
      const create = this._lib.CreateWebWorkerMLCEngine(worker, id, {
        appConfig: this._cacheConfig,
        initProgressCallback: p => {
          if (!operation.signal.aborted && this._operation === operation) {
            const progress = Number.isFinite(p?.progress) ? Math.min(1,Math.max(0,p.progress)) : null;
            this.onProgress({progress,text:String(p?.text || '').slice(0,500)});
          }
        }
      }, {context_window_size: 1024});
      const engine = await waitBounded(Promise.race([create, workerFailure]), operation.signal, 20*60*1000, 'Inicialização demorou demais.');
      if (operation.signal.aborted) throw abortError();
      // Loading alone is not proof that inference can run. Generate a tiny local response.
      const test = await waitBounded(Promise.race([engine.chat.completions.create({
        messages:[{role:'user',content:'Responda com uma palavra: pronto.'}],max_tokens:16,temperature:0,stream:false
      }),workerFailure]), operation.signal, 90000, 'O autoteste de geração não respondeu.');
      if (!test?.choices?.[0]?.message?.content?.trim()) throw new Error('O modelo carregou, mas o autoteste não gerou texto.');
      this._engine = engine;
      this._model = id;
      this._status('ready', 'Modelo inicializado e autoteste de geração concluído.');
      this.onProgress({progress:1,text:'Modelo pronto. O navegador decide se preserva os arquivos em cache.'});
      return id;
    } catch(error) {
      if (this._operation === operation) {
        this._dropWorker();
        this._status(error.name === 'AbortError' ? 'idle' : 'error', limitError(error));
      }
      throw error;
    } finally {
      this._worker?.removeEventListener?.('error', failWorker);
      this._worker?.removeEventListener?.('messageerror', failWorker);
      if (this._operation === operation) this._operation = null;
    }
  }
  async generate(messages) {
    if (!this.ready || this._operation) throw new Error('O motor de IA ainda não está pronto.');
    if (!Array.isArray(messages) || !messages.length || messages.some(m=>!['system','user','assistant'].includes(m.role)||typeof m.content!=='string')) throw new Error('Mensagens inválidas.');
    // Gemma's instruction format has no dedicated system role; use the first user turn.
    const bounded = boundMessages(messages, {gemma:/^gemma/i.test(this._model)});
    const input = bounded.messages;
    const operation = new AbortController();
    this._operation = operation;
    const engine = this._engine;
    this._status('generating',bounded.shortened?'Processando localmente; contexto anterior reduzido.':'Processando localmente.');
    let failWorker;
    const worker = this._worker;
    try {
      const workerFailure = new Promise((_,reject)=>{
        failWorker=e=>reject(new Error(e?.message || 'Worker de IA interrompido.'));
        worker?.addEventListener?.('error',failWorker);
        worker?.addEventListener?.('messageerror',failWorker);
      });
      const result = await waitBounded(Promise.race([engine.chat.completions.create({messages:input,temperature:0.55,max_tokens:220,stream:false}),workerFailure]),operation.signal,180000,'Geração excedeu o limite de tempo.');
      const text = result?.choices?.[0]?.message?.content?.trim();
      if (!text) throw new Error('O modelo não gerou uma resposta.');
      this._status('ready','Resposta disponível.');
      return text;
    } catch(error) {
      if (this._operation === operation) {
        this._dropWorker();
        this._status(error.name==='AbortError'?'idle':'error',limitError(error));
      }
      throw error;
    } finally {
      worker?.removeEventListener?.('error',failWorker);
      worker?.removeEventListener?.('messageerror',failWorker);
      if (this._operation===operation) this._operation=null;
    }
  }
  stop() {
    if (!this._operation) return;
    // Hard-cancel prevents stale results, leftover GPU work and unbounded hangs.
    // Reinitialization may be necessary, but cache should be reused if intact.
    this._operation.abort();
    this._dropWorker();
    this._status('idle','Interrompido. Reinicie o motor para continuar.');
  }
  async unload() {
    if (this._operation) this.stop();
    this._dropWorker();
    this._status('idle','Motor descarregado; arquivos em cache não foram apagados.');
  }
}
