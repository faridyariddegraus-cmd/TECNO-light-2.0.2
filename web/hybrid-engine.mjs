// Routes an EXPLICIT selected model to its backend. This is not silent fallback.
import {ModelEngine as GpuEngine} from './engine.mjs';
import {CpuEngine} from './cpu-engine.mjs?v=2.1.0-dev.1';

export class HybridEngine {
  constructor({onStatus=()=>{},onProgress=()=>{},gpuEnvironment,cpuEnvironment,makeGPU,makeCPU,mobileSafe=false}={}) {
    this.onStatus=onStatus;this.onProgress=onProgress;this.mobileSafe=mobileSafe;this._state='idle';this._models=[];
    this._selected=null;this._probing=false;this._epoch=0;
    const sink=backend=>({
      onStatus:(state,message)=>{
        if(!this._probing&&this._selected===backend){this._status(state,message);}
      },
      onProgress:p=>{if(this._selected===backend)this.onProgress(p);}
    });
    const gpuOpts={...sink('gpu'),environment:gpuEnvironment},cpuOpts={...sink('cpu'),environment:cpuEnvironment,conservative:mobileSafe};
    this.gpu=makeGPU?makeGPU(gpuOpts):new GpuEngine(gpuOpts);
    this.cpu=makeCPU?makeCPU(cpuOpts):new CpuEngine(cpuOpts);
  }
  _status(state,message){this._state=state;this.onStatus(state,message);}
  get _current(){return this._selected==='cpu'?this.cpu:this._selected==='gpu'?this.gpu:null;}
  get ready(){return !!this._current?.ready;}
  get state(){return this._state;}
  get model(){return this._current?.model??null;}
  get models(){return this._models.map(model=>({...model}));}
  async probe(){
    if(this._probing||['loading','generating','stopping'].includes(this._state))throw new Error('Aguarde a operação anterior.');
    if(this.ready)return this.models;
    const epoch=++this._epoch; this._probing=true;this._status('probing','Detectando modelos para CPU e WebGPU.');
    const [cpu,gpu]=await Promise.allSettled([this.cpu.probe(),this.mobileSafe?Promise.resolve([]):this.gpu.probe()]);
    if(epoch!==this._epoch)throw new DOMException('Operação cancelada.','AbortError');
    this._probing=false;
    const cpuModels=cpu.status==='fulfilled'?cpu.value.filter(m=>!this.mobileSafe||m.id==='cpu-smollm2-135m-q8'):[];
    const gpuModels=gpu.status==='fulfilled'?gpu.value.map(model=>({...model,backend:'gpu'})):[];
    // Small CPU candidate first on browsers without a supported GPU. Cached first.
    this._models=[...gpuModels,...cpuModels].sort((a,b)=>Number(b.cached===true)-Number(a.cached===true)||Number(b.recoverable===true)-Number(a.recoverable===true));
    if(!this._models.length){
      const message='Nenhum modelo local detectado. '+String(cpu.reason?.message||'')+' '+String(gpu.reason?.message||'');
      this._status('error',message);throw new Error(message);
    }
    this._status('idle',gpuModels.length?'Modelos CPU/WebGPU disponíveis para seleção; teste necessário.':this.mobileSafe?'iPhone: modo de memória reduzida; somente o menor modelo CPU experimental.':'WebGPU indisponível. Selecione um modelo CPU experimental; sem download automático.');
    return this.models;
  }
  // Recover only the explicitly preferred model (never silently replace it).
  // A candidate is not "ready" until its backend has generated a test reply.
  async recoverCached(preferredId=null){
    if(this.ready){
      if(preferredId&&this.model!==preferredId)throw new Error('Outro modelo está ativo; descarregue-o antes de recuperar o desejado.');
      return this.model;
    }
    if(!this._models.length)await this.probe();
    const selected=preferredId?this._models.find(m=>m.id===preferredId):this._models.find(m=>m.cached===true||m.recoverable===true);
    if(!selected)throw new Error(this.mobileSafe?'Modelo não disponível no perfil protegido deste iPhone. O cache de outros apps/formatos não é acessível; nenhum download iniciado.':'Nenhum modelo compatível em cache foi encontrado; nenhum download iniciado.');
    if(selected.cached!==true&&selected.recoverable!==true)throw new Error('Não foram encontrados arquivos utilizáveis para o modelo selecionado; nenhum download iniciado.');
    return this.start(selected.id,{allowDownload:false,tryIncompleteCache:selected.recoverable===true});
  }
  async start(id,options={}){
    if(this._probing||['loading','generating','stopping'].includes(this._state))throw new Error('Aguarde a operação anterior.');
    const model=this._models.find(m=>m.id===id);
    if(!model)throw new Error('Selecione um modelo local detectado.');
    const target=model.backend;
    if(this._selected&&target!==this._selected)await this._current.unload();
    this._selected=target;
    const epoch=++this._epoch,engine=this._current;
    try{return await engine.start(id,options);}
    catch(error){if(epoch===this._epoch&&!engine.ready&&error.name!=='AbortError')this._status('error',String(error?.message||error));throw error;}
  }
  async generate(messages){if(!this.ready)throw new Error('O motor selecionado não está pronto.');return this._current.generate(messages);}
  stop(){++this._epoch;if(this._probing){this._probing=false;this.cpu.stop();this.gpu.stop();this._status('idle','Detecção interrompida.');}else this._current?.stop();}
  async unload(){++this._epoch;this._probing=false;await Promise.all([this.cpu.unload(),this.gpu.unload()]);this._selected=null;this._status('idle','Modelos descarregados; arquivos em cache preservados.');}
}
