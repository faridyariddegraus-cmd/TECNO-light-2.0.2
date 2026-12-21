// VOX Essential: local formant synthesis, independent of SpeechSynthesis.
// Runtime: eSpeak-NG 1.49.1 (GPL-3.0), downloaded from the exact upstream
// revision. No submitted utterance or generated PCM ever leaves this module.
export const ESSENTIAL_URI='tecno:vox-essential-pt';
export const ESSENTIAL_SAMPLE_RATE=22050;
const REV='c023eaca5609b4523613f674d0ee67bd761502f1';
const CACHE='tecno-vox-essential-v1';
export const ESSENTIAL_ASSETS=Object.freeze([
 Object.freeze({name:'espeakng.worker.js',size:776339,sha256:'27dbae622e8dbd2b4f5def07208db1c557554148b83a99bacba37419031e2e2e'}),
 Object.freeze({name:'espeakng.worker.data',size:2553388,sha256:'a1a5de916d3f3d28babe3a0948d6eab84e793ae69e333974a918a69ddec32a67'})
]);
const providers=[
 `https://cdn.jsdelivr.net/gh/pettarin/espeakng.js-cdn@${REV}/js/`,
 `https://raw.githubusercontent.com/pettarin/espeakng.js-cdn/${REV}/js/`
];
const abort=()=>new DOMException('Operação de voz interrompida.','AbortError');
const hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
export function setAudioSession(env,type){
 try{
  const session=env.navigator?.audioSession;
  if(session&&session.type!==type)session.type=type;
  return !!session;
 }catch{return false;}
}
async function bounded(promise,ms,message){
 let timer;return Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms)})]).finally(()=>clearTimeout(timer));
}
export async function verifyAsset(bytes,asset,subtle=globalThis.crypto?.subtle){
 if(!subtle||!(bytes instanceof ArrayBuffer)||bytes.byteLength!==asset.size)return false;
 return hex(await subtle.digest('SHA-256',bytes))===asset.sha256;
}
async function loadAssets(env,allowDownload,signal,onStatus){
 let cache;try{cache=await env.caches?.open(CACHE)}catch{}
 const assets=[];
 for(const asset of ESSENTIAL_ASSETS){
  if(signal.aborted)throw abort();
  const key=providers[0]+asset.name;
  let bytes;
  try{
   const hit=await cache?.match(key);
   if(hit){const b=await hit.arrayBuffer();if(await verifyAsset(b,asset,env.crypto?.subtle))bytes=b}
  }catch{}
  if(!bytes){
   if(!allowDownload)throw Error('Voz local ainda não instalada; autorize os arquivos de 3,3 MB.');
   onStatus('Baixando voz local leve — '+asset.name);
   let lastError;
   for(const provider of providers){
    if(signal.aborted)throw abort();
    const controller=new AbortController();
    const cancel=()=>controller.abort();
    signal.addEventListener('abort',cancel,{once:true});
    const timer=setTimeout(cancel,25000);
    try{
     const res=await env.fetch(provider+asset.name,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-cache'});
     if(!res.ok)throw Error('HTTP '+res.status);
     const b=await res.arrayBuffer();
     if(!await verifyAsset(b,asset,env.crypto?.subtle))throw Error('Integridade do arquivo de voz não confirmada.');
     bytes=b;
     try{await cache?.put(key,new Response(bytes,{headers:{'Content-Type':'application/octet-stream'}}))}catch{}
     break;
    }catch(e){lastError=e;}
    finally{clearTimeout(timer);signal.removeEventListener('abort',cancel)}
   }
   if(!bytes){if(signal.aborted)throw abort();throw Error('Não foi possível preparar a voz local. '+String(lastError?.message||''))}
  }
  assets.push(bytes);
 }
 return assets;
}
export function createEspeakWorker(env,assets){
 const dataURL=env.URL.createObjectURL(new env.Blob([assets[1]],{type:'application/octet-stream'}));
 // The upstream runtime uses Module.locateFile to obtain its private data.
 // Both script and data are integrity verified before this wrapper runs.
 const prefix='var Module={locateFile:function(){return '+JSON.stringify(dataURL)+';}};\n';
 const scriptURL=env.URL.createObjectURL(new env.Blob([prefix,assets[0]],{type:'text/javascript'}));
 try{
  const worker=new env.Worker(scriptURL);
  return {worker,dispose(){worker.terminate();env.URL.revokeObjectURL(scriptURL);env.URL.revokeObjectURL(dataURL)}};
 }catch(e){env.URL.revokeObjectURL(scriptURL);env.URL.revokeObjectURL(dataURL);throw e;}
}
function chunksOf(text,max=250){
 const chunks=[];let rest=String(text??'').trim();
 if(rest.length>6000)throw Error('Resposta longa demais para a voz leve. Divida em partes.');
 while(rest.length>max){
  let cut=Math.max(rest.lastIndexOf('. ',max),rest.lastIndexOf('! ',max),rest.lastIndexOf('? ',max));
  if(cut<max/2)cut=rest.lastIndexOf(' ',max);
  if(cut<1)cut=max-1;
  chunks.push(rest.slice(0,cut+1).trim());rest=rest.slice(cut+1).trim();
 }
 if(rest)chunks.push(rest);return chunks;
}
// The upstream protocol sends stereo duplicated PCM Float32 chunks and a
// final done message. Convert to mono at the real eSpeak sample rate.
export function combinePCM(chunks){
 let length=0,energy=0,peak=0;
 for(const c of chunks){if(!(c instanceof ArrayBuffer)||c.byteLength%8)throw Error('Formato de áudio local incompatível.');length+=c.byteLength/8;}
 if(length<1000||length>ESSENTIAL_SAMPLE_RATE*180)throw Error('Duração de áudio local inválida.');
 const result=new Float32Array(length);let offset=0;
 for(const c of chunks){
  const stereo=new Float32Array(c);
  for(let i=0;i<stereo.length;i+=2){const sample=stereo[i];if(!Number.isFinite(sample))throw Error('Áudio local inválido.');result[offset++]=sample;energy+=sample*sample;peak=Math.max(peak,Math.abs(sample));}
 }
 if(peak<.005||energy/length<1e-7)throw Error('O motor de voz retornou áudio silencioso.');
 return result;
}
export function encodeWav(pcm,rate=ESSENTIAL_SAMPLE_RATE){
 if(!(pcm instanceof Float32Array)||!pcm.length)throw Error('Áudio vazio.');
 const bytes=new ArrayBuffer(44+pcm.length*2),view=new DataView(bytes);
 const str=(at,value)=>{for(let i=0;i<value.length;i++)view.setUint8(at+i,value.charCodeAt(i))};
 str(0,'RIFF');view.setUint32(4,bytes.byteLength-8,true);str(8,'WAVE');str(12,'fmt ');
 view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
 view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);
 str(36,'data');view.setUint32(40,pcm.length*2,true);
 for(let i=0;i<pcm.length;i++)view.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,pcm[i]))*32767),true);
 return new Blob([bytes],{type:'audio/wav'});
}
export class EssentialVoice{
 constructor({env=globalThis,load=loadAssets,makeWorker=createEspeakWorker,onStatus=()=>{},onAudio=()=>{}}={}){
  Object.assign(this,{env,load,makeWorker,onStatus,onAudio});this.ready=false;this.busy=false;this.operation=null;this.runtime=null;this.pending=null;this.seq=0;this.context=null;this.activation=null;this.preparing=null;this.primed=false;
 }
 get supported(){return !!(this.env.AudioContext||this.env.webkitAudioContext)&&typeof this.env.Worker==='function'&&!!this.env.crypto?.subtle&&!!this.env.URL?.createObjectURL&&!!this.env.Blob}
 get speaking(){return !!this.operation}
 _status(m){try{this.onStatus(m)}catch{}}
 unlock(){
  setAudioSession(this.env,'playback');
  const C=this.env.AudioContext||this.env.webkitAudioContext;
  if(!C)return Promise.reject(Error('Áudio Web indisponível.'));
  try{
   if(!this.context||this.context.state==='closed')this.context=new C();
   // resume() is invoked in the user's actual click handler.
   this.activation=bounded(this.context.resume(),5000,'O navegador não liberou o áudio. Toque em Ouvir resposta.').catch(e=>e);
   return this.activation;
  }catch(e){this.activation=Promise.resolve(e);return this.activation;}
 }
 _drop(error=abort()){
  const p=this.pending;this.pending=null;if(p){clearTimeout(p.timer);p.reject(error)}
  this.runtime?.dispose();this.runtime=null;this.ready=false;this.primed=false;
 }
 _connect(assets){
  this.runtime=this.makeWorker(this.env,assets);
  const worker=this.runtime.worker;
  worker.onmessage=({data})=>{
   const p=this.pending;if(!p)return;
   if(p.method==='ready'){if(data==='ready'){this.pending=null;clearTimeout(p.timer);p.resolve(true)}return;}
   if(data?.callback!==p.id)return;
   if(data.done){this.pending=null;clearTimeout(p.timer);p.resolve(p.method==='synthesize'?p.chunks:data.result?.[0]);return;}
   if(p.method==='synthesize'&&data.result?.[0] instanceof ArrayBuffer){
    const chunk=data.result[0];p.bytes+=chunk.byteLength;
    if(p.bytes>ESSENTIAL_SAMPLE_RATE*180*8){this._drop(Error('Áudio excedeu o limite local.'));return;}
    if(chunk.byteLength)p.chunks.push(chunk);
   }
  };
  worker.onerror=()=>this._drop(Error('O motor local de voz foi interrompido.'));
  worker.onmessageerror=()=>this._drop(Error('Amostras de voz inválidas.'));
  return this._call('ready',[],30000);
 }
 _call(method,args=[],ms=20000){
  if(!this.runtime||this.pending)throw Error('Motor de voz indisponível ou ocupado.');
  const id='vox-'+(++this.seq);
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>this._drop(Error('A voz local excedeu o tempo limite.')),ms);
   this.pending={method,id,resolve,reject,timer,chunks:[],bytes:0};
   if(method!=='ready')try{this.runtime.worker.postMessage({method,args,callback:id})}catch(e){this._drop(e)}
  });
 }
 async prepare({allowDownload=false}={}){
  if(this.ready)return true;
  if(this.busy)throw Error('Preparação de voz em andamento.');
  if(!this.supported)throw Error('Síntese local leve indisponível neste navegador.');
  const controller=new AbortController();this.preparing=controller;this.busy=true;
  try{
   const assets=await this.load(this.env,allowDownload,controller.signal,m=>this._status(m));
   if(controller.signal.aborted)throw abort();
   this._status('Iniciando voz sintética local…');
   await this._connect(assets);
   const voices=await this._call('list_voices');
   const pt=Array.isArray(voices)&&voices.find(v=>v.languages?.some(l=>l.name?.toLowerCase()==='pt-br'));
   if(!pt?.identifier)throw Error('Português brasileiro ausente no motor de voz.');
   if(await this._call('set_voice',[pt.identifier])!==0)throw Error('Não foi possível selecionar português brasileiro.');
   await this._call('set_rate',[165]);await this._call('set_pitch',[42]);
   // Real non-silent samples, not only a runtime readiness flag.
   combinePCM(await this._call('synthesize',['Olá. Teste de voz do TECNO.']));
   if(controller.signal.aborted)throw abort();
   this.ready=true;this._status('VOX Essencial: áudio local gerado e validado.');return true;
  }catch(e){this._drop(e);throw e;}
  finally{if(this.preparing===controller)this.preparing=null;this.busy=false;}
 }
 async _play(pcm,op){
  const ctx=this.context;
  if(!ctx)throw Error('Toque em Ouvir resposta para liberar o áudio.');
  setAudioSession(this.env,'playback');
  if(this.activation){const activated=await this.activation;if(activated instanceof Error&&ctx.state!=='running')throw activated;}
  if(ctx.state!=='running')await bounded(ctx.resume(),5000,'O iPhone não reativou a saída de áudio. Toque em Ouvir resposta.');
  if(ctx.state!=='running')throw Error('A saída de áudio está suspensa. Toque em Ouvir resposta.');
  if(op.cancelled)throw abort();
  const buffer=ctx.createBuffer(1,pcm.length,ESSENTIAL_SAMPLE_RATE);
  buffer.getChannelData(0).set(pcm);
  await new Promise((resolve,reject)=>{
   const source=ctx.createBufferSource();source.buffer=buffer;source.connect(ctx.destination);op.source=source;
   let finished=false;
   const finish=error=>{if(finished)return;finished=true;clearTimeout(timer);source.onended=null;op.source=null;op.finish=null;try{source.disconnect()}catch{};error?reject(error):resolve()};
   op.finish=finish;
   const timer=setTimeout(()=>{try{source.stop()}catch{};finish(Error('O áudio local não concluiu a reprodução.'))},Math.max(12000,buffer.duration*1000+5000));
   source.onended=()=>finish();
   try{source.start();this._status('Falando por áudio local (VOX Essencial).')}catch(e){finish(e)}
  });
 }
 async speak(text,{rate=1}={}){
  if(!this.ready||this.busy||this.operation)throw Error('Prepare a voz local antes de reproduzir.');
  const parts=chunksOf(text);if(!parts.length)throw Error('Não há texto para reproduzir.');
  const op={cancelled:false,source:null,finish:null};this.operation=op;
  try{
   await this._call('set_rate',[Math.round(165*Math.max(.7,Math.min(1.3,Number(rate)||1)))]);
   // Build a complete WAV before playback so native media controls can
   // replay the very same response if the browser's Web Audio route is silent.
   const rendered=[];let total=0;
   for(const part of parts){
    this._status('Gerando áudio local…');
    const pcm=combinePCM(await this._call('synthesize',[part],30000));
    if(op.cancelled)throw abort();
    total+=pcm.length;if(total>ESSENTIAL_SAMPLE_RATE*180)throw Error('Resposta de voz acima de três minutos. Divida em partes.');
    rendered.push(pcm);
   }
   const complete=new Float32Array(total);let at=0;
   for(const pcm of rendered){complete.set(pcm,at);at+=pcm.length;}
   try{this.onAudio(encodeWav(complete));}catch{}
   await this._play(complete,op);
   if(op.cancelled)throw abort();
   this.primed=true;this._status('Reprodução local concluída.');
  }catch(e){if(op.cancelled)throw abort();throw e}
  finally{if(this.operation===op)this.operation=null;}
 }
 stop(){
  if(this.preparing){this.preparing.abort();this._drop(abort());}
  const op=this.operation;if(!op)return;
  op.cancelled=true;
  if(op.source){try{op.source.stop()}catch{};op.finish?.(abort())}
  else this._drop(abort());
 }
}
