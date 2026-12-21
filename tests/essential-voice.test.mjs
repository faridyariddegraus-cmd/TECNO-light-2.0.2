import {test} from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {EssentialVoice,combinePCM,verifyAsset,setAudioSession,encodeWav} from '../web/essential-voice.mjs';
const samples=()=>{const stereo=new Float32Array(4400);for(let i=0;i<stereo.length;i++)stereo[i]=Math.sin(i/5)*.1;return stereo.buffer};
test('VOX checks integrity and rejects silent or invalid audio',async()=>{
 const bytes=new Uint8Array([1,2,3]).buffer;
 const sha=Buffer.from(await webcrypto.subtle.digest('SHA-256',bytes)).toString('hex');
 assert.equal(await verifyAsset(bytes,{size:3,sha256:sha},webcrypto.subtle),true);
 assert.equal(await verifyAsset(bytes,{size:3,sha256:'0'.repeat(64)},webcrypto.subtle),false);
 assert.throws(()=>combinePCM([new Float32Array(4000).buffer]),/silencioso/);
 assert.throws(()=>combinePCM([new ArrayBuffer(1)]),/Formato/);
 assert.equal(combinePCM([samples()]).length,2200);
});
function fake({autoEnd=true}={}){
 const calls=[],playbacks=[],session={type:'auto'};let disposed=0,source;
 class Audio{
  state='suspended';destination={};
  resume(){calls.push('unlock');this.state='running';return Promise.resolve();}
  createBuffer(channels,size,sampleRate){const pcm=new Float32Array(size);return {duration:size/sampleRate,getChannelData:()=>pcm,pcm,sampleRate}}
  createBufferSource(){
   source={connect(){},disconnect(){},start(){playbacks.push(this.buffer);calls.push('play');if(autoEnd)queueMicrotask(()=>this.onended?.())},stop(){}};return source;
  }
 }
 const env={AudioContext:Audio,Worker:function(){},URL,Blob,crypto:webcrypto,navigator:{audioSession:session}};
 const makeWorker=()=>{
  const worker={postMessage({method,args,callback}){
   calls.push([method,...args]);
   queueMicrotask(()=>{
    let result;
    if(method==='list_voices')result=[{identifier:'roa/pt-BR',languages:[{name:'pt-br'}]}];
    else if(method==='set_voice')result=0;
    else if(method==='synthesize')worker.onmessage?.({data:{callback,result:[samples(),[]]}});
    worker.onmessage?.({data:{callback,done:true,result:[result]}});
   });
  }};
  queueMicrotask(()=>worker.onmessage?.({data:'ready'}));
  return {worker,dispose(){disposed++}};
 };
 const voice=new EssentialVoice({env,load:async(_env,allowed)=>{assert.equal(allowed,true);calls.push('download');return []},makeWorker});
 return {voice,calls,playbacks,session,get source(){return source},get disposed(){return disposed}};
}
test('install selects pt-BR with non-silent autotest and plays real PCM in the audio context',async()=>{
 const f=fake(),v=f.voice;
 assert.equal(v.supported,true);
 await v.unlock();assert.equal(f.session.type,'playback');
 await v.prepare({allowDownload:true});
 assert.equal(v.ready,true);
 assert.ok(f.calls.some(x=>Array.isArray(x)&&x[0]==='set_voice'&&x[1]==='roa/pt-BR'));
 await v.speak('São quinze horas.');
 assert.equal(f.playbacks.length,1);
 assert.equal(f.playbacks[0].sampleRate,22050);
 assert.ok(f.playbacks[0].pcm.some(x=>Math.abs(x)>.01));
 assert.equal(v.primed,true);assert.equal(v.speaking,false);
});
test('stop during local audio prevents completion and no replay',async()=>{
 const f=fake({autoEnd:false}),v=f.voice;
 await v.unlock();await v.prepare({allowDownload:true});
 const p=v.speak('Interromper esta resposta.');
 while(!f.source)await new Promise(r=>setTimeout(r,1));
 v.stop();await assert.rejects(p,{name:'AbortError'});assert.equal(v.speaking,false);assert.equal(v.primed,false);
});
test('audio session is optional and reset is explicit',()=>{
 const env={navigator:{audioSession:{type:'auto'}}};assert.equal(setAudioSession(env,'play-and-record'),true);
 assert.equal(env.navigator.audioSession.type,'play-and-record');
 assert.equal(setAudioSession({},'playback'),false);
});

test('WAV fallback is a real playable PCM container, not a speech engine event',async()=>{
 const pcm=combinePCM([samples()]),wav=encodeWav(pcm);
 const bytes=new Uint8Array(await wav.arrayBuffer()),view=new DataView(bytes.buffer);
 assert.equal(wav.type,'audio/wav');
 assert.equal(Buffer.from(bytes.slice(0,4)).toString(),'RIFF');
 assert.equal(Buffer.from(bytes.slice(8,12)).toString(),'WAVE');
 assert.equal(view.getUint16(22,true),1);assert.equal(view.getUint32(24,true),22050);
 assert.equal(view.getUint32(40,true),pcm.length*2);
 assert.ok(bytes.slice(44).some(x=>x!==0));
});
