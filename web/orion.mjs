// ORIÓN is a project voice profile, not a proprietary model name.
// This adapter uses a candidate Piper/VITS voice locally in the browser.
// No paid TTS or audio inference request; the pinned runtime/weights may need internet.
// API: https://github.com/diffusionstudio/vits-web
export const ORION_URI = 'tecno:orion-faber';
export const ORION_MODEL = 'pt_BR-faber-medium';
export const ORION_RUNTIME = 'https://esm.sh/@diffusionstudio/vits-web@1.0.3?bundle';
const sample = 'Olá. Esta é uma amostra de síntese de voz do TECNO LIGHT.';
const abort = () => new DOMException('Voz interrompida.', 'AbortError');
const withTimeout=(promise,ms,message)=>new Promise((resolve,reject)=>{
 const timer=setTimeout(()=>reject(Error(message)),ms);
 Promise.resolve(promise).then(v=>{clearTimeout(timer);resolve(v)},e=>{clearTimeout(timer);reject(e)});
});
function workerLibrary(env){
 const worker=new env.Worker(new URL('./orion-worker.mjs?v=2.0.9',import.meta.url),{type:'module'});
 const pending=new Map();let next=0,closed=false;
 const dispose=(message='Worker de voz encerrado.')=>{
  if(closed)return;closed=true;worker.terminate();
  for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error(message))}
  pending.clear();
 };
 worker.onmessage=({data})=>{
  const p=pending.get(data?.id);if(!p)return;
  if(data.progress){p.progress?.(data.progress);return}
  clearTimeout(p.timer);pending.delete(data.id);
  data.error?p.reject(Error(data.error)):p.resolve(data.result);
 };
 worker.onerror=()=>dispose('Não foi possível executar o runtime neural ORIÓN.');
 const call=(method,args=[],progress)=>{
  if(closed)return Promise.reject(Error('Runtime de voz encerrado.'));
  const id=++next;return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>dispose('Tempo excedido no runtime de voz; abra a instalação novamente.'),method==='download'?600000:120000);
   pending.set(id,{resolve,reject,progress,timer});
   try{worker.postMessage({id,method,args})}catch(e){clearTimeout(timer);pending.delete(id);reject(e)}
  });
 };
 return {stored:()=>call('stored'),download:(id,progress)=>call('download',[id],progress),predict:o=>call('predict',[o]),dispose,get closed(){return closed}};
}
export class OrionVoice {
 constructor({env=globalThis, load, onStatus=()=>{}}={}){
  Object.assign(this,{env,load:load??(()=>workerLibrary(env)),onStatus});
  this.requiresWorker=!load;
  this.lib=null;this.ready=false;this.busy=false;this.operation=null;this.context=null;this.resumePromise=null;
 }
 get speaking(){return !!this.operation}
 get supported(){return !!(this.env.AudioContext||this.env.webkitAudioContext)&&!!this.env.navigator?.storage?.getDirectory&&(!this.requiresWorker||typeof this.env.Worker==='function')}
 _status(message){try{this.onStatus(message)}catch{}}
 _library=async()=>{
  if(!this.supported)throw Error('O navegador não disponibiliza armazenamento local OPFS ou áudio.');
  if(!this.lib||this.lib.closed){
   const lib=await withTimeout(this.load(),45000,'Runtime ORIÓN não carregou. Verifique a conexão.');
   if(!['stored','download','predict'].every(k=>typeof lib?.[k]==='function'))throw Error('Runtime de voz incompatível.');
   this.lib=lib;
  }
  return this.lib;
 };
 async prepare({allowDownload=false}={}){
  if(this.busy||this.operation)throw Error('Aguarde a operação de voz atual.');
  this.busy=true;this.ready=false;
  try{
   const lib=await this._library();
   const has=async()=>{const ids=await withTimeout(lib.stored(),10000,'Não foi possível consultar a voz em cache.');return Array.isArray(ids)&&ids.includes(ORION_MODEL)};
   if(!await has()){
    if(!allowDownload)throw Error('Voz ORIÓN não encontrada em cache. Autorize a instalação novamente.');
    this._status('Baixando voz Faber (cerca de 63 MB, além do runtime).');
    // Keep busy until the real library call settles; never start a parallel download.
    await lib.download(ORION_MODEL,p=>{const n=Number(p?.loaded),d=Number(p?.total);if(d>0&&n>=0)this._status('Baixando arquivos de voz: '+Math.min(100,Math.round(n/d*100))+'%')});
    if(!await has())throw Error('O runtime não confirmou o modelo no armazenamento local.');
   }
   this._status('Testando síntese neural local…');
   // The installation is only considered ready after it actually produces a WAV.
   const wav=await lib.predict({text:sample,voiceId:ORION_MODEL});
   await this._validateWav(wav);
   this.ready=true;this._status('ORIÓN / Faber: síntese WAV confirmada. Ouça a amostra para validar o som.');
   return true;
  }catch(e){if(this.lib?.closed)this.lib=null;this._status('ORIÓN: '+String(e?.message||e));throw e}
  finally{this.busy=false}
 }
 async _validateWav(blob){
  if(!blob||typeof blob.arrayBuffer!=='function'||blob.size<44)throw Error('Síntese não retornou um arquivo de áudio válido.');
  const bytes=new Uint8Array(await blob.slice(0,12).arrayBuffer());
  if(String.fromCharCode(...bytes.slice(0,4))!=='RIFF'||String.fromCharCode(...bytes.slice(8,12))!=='WAVE')throw Error('A saída não é áudio WAV.');
 }
 // Must be invoked from a user gesture before delayed inference/playback.
 unlock(){
  const C=this.env.AudioContext||this.env.webkitAudioContext;
  if(!C)return;
  try{
   if(!this.context||this.context.state==='closed')this.context=new C();
   this.resumePromise=Promise.resolve(this.context.resume?.()).catch(()=>{});return this.resumePromise;
  }catch{}
 }
 async speak(text){
  if(!this.ready||this.busy)throw Error('Prepare e teste ORIÓN antes de reproduzir.');
  if(this.operation)throw Error('ORIÓN ainda está processando áudio.');
  text=String(text??'').trim();
  if(!text||text.length>2200)throw Error('A voz recebe entre 1 e 2200 caracteres.');
  const ctx=this.context;
  const op={cancelled:false,source:null,finish:null};this.operation=op;
  try{
   if(this.resumePromise)await withTimeout(this.resumePromise,5000,'O áudio não foi habilitado. Toque em Ouvir novamente.');
   if(op.cancelled)throw abort();
   if(!ctx||ctx.state!=='running')throw Error('Toque em Ouvir resposta ou Ouvir amostra para habilitar o áudio.');
   const lib=await this._library();
   const ids=await lib.stored();
   if(op.cancelled)throw abort();
   if(!ids.includes(ORION_MODEL)){this.ready=false;throw Error('A voz saiu do cache. Autorize novamente o download.');}
   // No generation fallback to a service. Text is processed by the local ONNX runtime.
   this._status('Sintetizando voz ORIÓN / Faber…');
   const wav=await lib.predict({text,voiceId:ORION_MODEL});
   if(op.cancelled)throw abort();
   await this._validateWav(wav);
   const buffer=await ctx.decodeAudioData(await wav.arrayBuffer());
   if(op.cancelled)throw abort();
   await new Promise((resolve,reject)=>{
    const source=ctx.createBufferSource();
    op.source=source;source.buffer=buffer;source.connect(ctx.destination);
    let timer;
    const finish=(error)=>{clearTimeout(timer);source.onended=null;op.finish=null;try{source.disconnect()}catch{};error?reject(error):resolve()};
    op.finish=finish;source.onended=()=>finish();
    timer=setTimeout(()=>{try{source.stop()}catch{};finish(Error('Reprodução ORIÓN excedeu o prazo.'))},Math.max(15000,buffer.duration*1000+5000));
    try{source.start();this._status('Falando com ORIÓN / Faber.')}catch(e){finish(e)}
   });
   this._status('Reprodução ORIÓN concluída.');
  }catch(e){if(op.cancelled)throw abort();if(this.lib?.closed)this.lib=null;throw e}
  finally{if(this.operation===op)this.operation=null;if(op.cancelled)this._status('ORIÓN interrompido.');}
 }
 release(){
  if(this.busy||this.operation)throw Error('Aguarde a operação ORIÓN.');
  this.lib?.dispose?.('Runtime de voz liberado para economizar memória.');
  this.lib=null;this.ready=false;
  const ctx=this.context;this.context=null;this.resumePromise=null;
  try{Promise.resolve(ctx?.close?.()).catch(()=>{})}catch{}
  this._status('ORIÓN descarregado. Arquivos locais preservados.');
 }
 stop(){
  const op=this.operation;if(!op)return;
  op.cancelled=true;
  if(op.source){try{op.source.stop()}catch{};op.finish?.(abort())}
  else if(this.lib?.dispose){this.lib.dispose('Síntese interrompida.');this.lib=null}
  // Keep the operation locked until the promise settles; existing weights remain cached.
 }
}
