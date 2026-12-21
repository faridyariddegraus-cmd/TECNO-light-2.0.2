import {CPU_MODELS, getCpuModel, modelIsCached, inspectCpuCache} from './cpu-catalog.mjs?v=2.1.0-dev.1';
import {boundMessages} from './engine.mjs';
const abortError = () => new DOMException('Operação cancelada.', 'AbortError');
const MB=1024*1024;
function within(promise,milliseconds,fallback) {
  let timer;
  return Promise.race([Promise.resolve(promise),new Promise(resolve=>{timer=setTimeout(()=>resolve(fallback),milliseconds);})]).finally(()=>clearTimeout(timer));
}
function humanError(error) {
  const raw=String(error?.message||error||'Erro desconhecido').slice(0,300);
  if (/memory|allocation|out.of.memory|quota/i.test(raw)) return 'Memória ou armazenamento insuficiente para o modelo CPU. '+raw;
  if (/cache|cached|local_files_only/i.test(raw)) return 'Arquivos locais incompletos. Autorize uma nova instalação se necessário.';
  if (/fetch|network|import|download/i.test(raw)) return 'Não foi possível carregar o motor/modelo CPU. Verifique a conexão Wi-Fi. '+raw;
  return raw;
}
const defaultEnvironment={
  navigator:globalThis.navigator, secure:globalThis.isSecureContext,
  supported:()=>typeof WebAssembly==='object'&&typeof Worker==='function',
  cache:globalThis.caches, base:globalThis.location?.href,
  createWorker:()=>new Worker(new URL('./cpu-worker.mjs?v=2.1.0-dev.1',import.meta.url),{type:'module'}),
};

export class CpuEngine {
  constructor({onStatus=()=>{},onProgress=()=>{},environment={},conservative=false}={}) {
    this.env={...defaultEnvironment,...environment};this.conservative=conservative;
    this.onStatus=onStatus; this.onProgress=onProgress; this._state='idle';
    this._model=null; this._worker=null; this._active=null; this._pendingStart=null; this._probeToken=null;this._models=[]; this._seq=0;
  }
  get ready(){return !!this._worker&&this._state==='ready';}
  get state(){return this._state;}
  get model(){return this._model;}
  get models(){return this._models.map(model=>({...model}));}
  _status(state,message){this._state=state;this.onStatus(state,message);}
  _dropWorker(){this._worker?.terminate();this._worker=null;this._model=null;}
  async probe(){
    if(this._active||this._pendingStart||this._probeToken) throw new Error('Aguarde a operação de CPU atual.');
    if(this.ready)return this.models;
    const token={}; this._probeToken=token;
    this._status('probing','Verificando execução local por CPU/WASM.');
    if(this.env.secure===false||!this.env.supported()||!this.env.cache){
      this._probeToken=null;this._models=[];this._status('error','CPU/WASM ou cache local não disponível neste navegador.');
      throw new Error('CPU/WASM ou cache local não disponível neste navegador.');
    }
    const models=await Promise.all(CPU_MODELS.map(async model=>{
      const cacheState=await within(inspectCpuCache(this.env.cache,model.id,this.env.base),5000,'unknown');
      return {...model,cached:cacheState==='verified',recoverable:cacheState==='recoverable',cacheState};
    }));
    if(this._probeToken!==token)throw abortError();
    this._probeToken=null;this._models=models;
    this._status('idle','Modelos CPU candidatos; compatibilidade e desempenho precisam ser testados.');
    return this.models;
  }
  _call(worker,message,timeout){
    if(this._active) throw new Error('Aguarde a operação anterior.');
    const id=++this._seq;
    return new Promise((resolve,reject)=>{
      const finish=(error,value)=>{
        if(this._active?.id!==id)return;
        clearTimeout(timer);worker.removeEventListener('message',onMessage);
        worker.removeEventListener('error',onError);worker.removeEventListener('messageerror',onError);
        this._active=null;
        if(error)reject(error);else resolve(value);
      };
      const onMessage=event=>{
        const response=event.data;
        if(response?.id!==id)return;
        if(response.type==='progress'){
          const progress=Number.isFinite(response.progress)?Math.max(0,Math.min(1,response.progress)):null;
          this.onProgress({progress,text:String(response.text||'').slice(0,200)});
        } else if(response.type==='result')finish(null,response.value);
        else if(response.type==='error')finish(new Error(String(response.message||'Falha no motor CPU.').slice(0,300)));
      };
      const onError=()=>finish(new Error('Worker CPU interrompido ou incompatível com o navegador.'));
      const timer=setTimeout(()=>finish(new Error('O processamento CPU excedeu o tempo limite.')),timeout);
      this._active={id,cancel:()=>finish(abortError())};
      worker.addEventListener('message',onMessage);
      worker.addEventListener('error',onError);worker.addEventListener('messageerror',onError);
      try {worker.postMessage({...message,id});} catch(error){finish(error);}
    });
  }
  async start(id,{allowDownload=false,tryIncompleteCache=false}={}){
    if(this.ready&&id===this._model)return id;
    if(this._active||this._pendingStart||this._probeToken)throw new Error('Aguarde a operação anterior.');
    const model=this._models.find(m=>m.id===id);
    if(!model||!getCpuModel(id))throw new Error('Selecione um modelo CPU detectado.');
    const token={};this._pendingStart=token;
    let worker;
    try {
      this._status('loading','Verificando arquivos locais do modelo CPU.');
      model.cacheState=await within(inspectCpuCache(this.env.cache,id,this.env.base),5000,'unknown');
      model.cached=model.cacheState==='verified';model.recoverable=model.cacheState==='recoverable';
      if(this._pendingStart!==token)throw abortError();
      const recovery=tryIncompleteCache===true&&model.recoverable;
      const download=allowDownload===true&&!model.cached;
      if(!model.cached&&!recovery&&!download)throw new Error('Autorize o download do modelo CPU para iniciar.');
      if(download){
        try{
          const estimate=await within(this.env.navigator?.storage?.estimate?.(),5000,null);
          const free=estimate?.quota-estimate?.usage;
          if(Number.isFinite(free)&&free<(model.downloadMB+100)*MB)throw new Error('Armazenamento insuficiente para o modelo CPU e os arquivos auxiliares.');
        }catch(error){if(/Armazenamento insuficiente/.test(String(error?.message)))throw error;}
      }
      if(this._pendingStart!==token)throw abortError();
      this._dropWorker();
      this._status('loading',model.cached?'Inicializando modelo CPU em cache.':!download?'Tentando recuperar arquivos existentes sem baixar pesos.':'Instalando modelo CPU autorizado; aguarde o primeiro teste.');
      worker=this.env.createWorker();this._worker=worker;
      const result=await this._call(worker,{type:'start',modelId:id,allowDownload:download,conservative:this.conservative},20*60*1000);
      if(this._pendingStart!==token||this._worker!==worker)throw abortError();
      if(result?.tested!==true)throw new Error('O modelo CPU não confirmou uma inferência real.');
      model.cached=await within(modelIsCached(this.env.cache,id,this.env.base),5000,false);
      model.cacheState=model.cached?'verified':model.cacheState;
      if(this._pendingStart!==token||this._worker!==worker)throw abortError();
      this._model=id;
      this._status('ready',model.cached?'Modelo CPU disponível, com inferência de teste concluída.':'Modelo CPU disponível nesta sessão; os arquivos não ficaram integralmente confirmados em cache.');
      return id;
    }catch(error){
      if(this._pendingStart===token){this._dropWorker();this._status(error.name==='AbortError'?'idle':'error',humanError(error));}
      throw error;
    }finally{
      if(this._pendingStart===token)this._pendingStart=null;
    }
  }
  async generate(messages){
    if(!this.ready||this._active||this._pendingStart)throw new Error('O motor CPU ainda não está pronto.');
    if(!Array.isArray(messages)||!messages.length||messages.some(m=>!['system','user','assistant'].includes(m.role)||typeof m.content!=='string'))throw new Error('Mensagens inválidas.');
    const bounded=boundMessages(messages,{budget:this.conservative?960:1600});
    const worker=this._worker;
    this._status('generating',bounded.shortened?'Processando no dispositivo; histórico antigo reduzido.':'Processando no dispositivo por CPU.');
    try{
      const result=await this._call(worker,{type:'generate',messages:bounded.messages,conservative:this.conservative},180000);
      if(this._worker!==worker)throw abortError();
      if(typeof result!=='string'||!result.trim())throw new Error('O modelo CPU retornou resposta vazia.');
      this._status('ready','Resposta local disponível.');
      return result.trim();
    }catch(error){
      if(this._worker===worker){this._dropWorker();this._status(error.name==='AbortError'?'idle':'error',humanError(error));}
      throw error;
    }
  }
  stop(){
    if(!this._active&&!this._pendingStart&&!this._probeToken)return;
    this._pendingStart=null;this._probeToken=null;this._active?.cancel();this._dropWorker();this._status('idle','Interrompido. Reinicie o modelo CPU para continuar.');
  }
  async unload(){
    this.stop();this._dropWorker();this._status('idle','Motor CPU descarregado; os arquivos em cache não foram apagados.');
  }
}
