// Optional real-runtime check with the two pinned upstream files already downloaded.
// Usage: node scripts/verify-essential-runtime.mjs /path/to/assets
// This emulates the browser Worker and output device in Node; validates actual PCM,
// not physical audibility or iOS compatibility. No cloud speech endpoint is used.
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {EssentialVoice,ESSENTIAL_ASSETS,verifyAsset} from '../web/essential-voice.mjs';
const directory=process.argv[2];
if(!directory)throw Error('Provide the directory containing the pinned worker.js and worker.data files.');
const bytes=[];
for(const [index,asset] of ESSENTIAL_ASSETS.entries()){
 const file=await fs.readFile(directory+'/'+(index===0?'worker.js':'worker.data'));
 const buffer=file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength);
 if(!await verifyAsset(buffer,asset,webcrypto.subtle))throw Error('Invalid asset '+asset.name);
 bytes.push(buffer);
}
class VmWorker{
 constructor(url){
  this.closed=false;
  const outgoing=data=>{
   if(this.closed)return;
   // Structured clone converts transferred buffers into the receiver's realm.
   if(data?.result?.[0]&&Object.prototype.toString.call(data.result[0])==='[object ArrayBuffer]'){
    data={...data,result:[Uint8Array.from(new Uint8Array(data.result[0])).buffer,data.result[1]]};
   }
   queueMicrotask(()=>{if(!this.closed)this.onmessage?.({data})});
  };
  const owner=this;
  const sandbox={
   console:{log(){},warn(){},error(...v){console.error(...v)}},
   setTimeout,clearTimeout,performance,TextDecoder,TextEncoder,URL,
   location:{pathname:'/worker.js',href:'https://local.test/worker.js'},
   WorkerGlobalScope:function(){},importScripts(){throw Error('Unexpected importScripts')},
   postMessage:outgoing,
   XMLHttpRequest:class{
    open(method,url){this.url=url}
    async send(){
     try{
      if(!this.url.startsWith('blob:'))throw Error('External access in local runtime test');
      const response=await fetch(this.url);
      if(!response.ok)throw Error('Data blob invalid');
      const data=new Uint8Array(await response.arrayBuffer());
      const local=vm.runInContext('new Uint8Array('+data.length+')',owner.context);
      local.set(data);this.status=200;this.response=local.buffer;this.onload();
     }catch(e){owner.onerror?.(e)}
    }
   }
  };
  sandbox.self=sandbox;this.sandbox=sandbox;this.context=vm.createContext(sandbox);
  (async()=>{try{
   const script=await (await fetch(url)).text();
   vm.runInContext(script,this.context,{filename:'espeak.worker.js',timeout:20000});
  }catch(e){if(!this.closed)this.onerror?.(e)}})();
 }
 postMessage(data){queueMicrotask(()=>{try{if(!this.closed)this.sandbox.onmessage({data})}catch(e){this.onerror?.(e)}})}
 terminate(){this.closed=true;}
}
const reports=[];
class OutputCapture{
 state='suspended';destination={};
 resume(){this.state='running';return Promise.resolve();}
 createBuffer(n,length,rate){const pcm=new Float32Array(length);return{duration:length/rate,sampleRate:rate,pcm,getChannelData:()=>pcm}}
 createBufferSource(){
  return{
   connect(){},disconnect(){},stop(){},
   start(){
    const pcm=this.buffer.pcm;
    let energy=0,peak=0;
    for(const x of pcm){energy+=x*x;peak=Math.max(peak,Math.abs(x))}
    reports.push({samples:pcm.length,seconds:this.buffer.duration,rms:Math.sqrt(energy/pcm.length),peak});
    queueMicrotask(()=>this.onended?.());
   }
  };
 }
}
const env={Worker:VmWorker,AudioContext:OutputCapture,URL,Blob,crypto:webcrypto,navigator:{audioSession:{type:'auto'}}};
const waves=[];
const voice=new EssentialVoice({env,load:async()=>bytes,onAudio:wav=>waves.push(wav)});
try{
 await voice.unlock();await voice.prepare();
 await voice.speak('Olá. O horário do dispositivo é quinze horas e dez minutos.');
 await voice.speak('Nota criada no projeto Estudos.');
 if(reports.length!==2||reports.some(x=>x.samples<1000||x.rms<.001))throw Error('Real PCM missing');
 if(waves.length!==2||waves.some(w=>w.type!=='audio/wav'||w.size<44))throw Error('WAV fallback missing');
 console.log(JSON.stringify({engine:'real eSpeak-NG pt-BR, pinned bytes',physicalPlayback:false,wavBytes:waves.map(w=>w.size),outputs:reports},null,2));
}finally{voice._drop();}
