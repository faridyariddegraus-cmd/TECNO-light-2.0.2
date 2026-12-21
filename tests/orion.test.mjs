import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OrionVoice, ORION_MODEL, validateOrionWav } from '../web/orion.mjs';
import { encodeWav } from '../web/essential-voice.mjs';
function wav(){return encodeWav(Float32Array.from({length:2205},(_,i)=>.2*Math.sin(i*2*Math.PI*200/22050)));}
function fake({installed=false,output=wav()}={}){
 let state=installed,downloads=0,predictions=0,spoken='';
 const lib={stored:async()=>state?[ORION_MODEL]:[],download:async()=>{downloads++;state=true},predict:async({text,voiceId})=>{assert.equal(voiceId,ORION_MODEL);predictions++;spoken=text;return output}};
 let played=0;
 class AudioContext{
  state='running';resume=async()=>{};destination={};
  decodeAudioData=async()=>({duration:0.01});
  createBufferSource(){return {connect(){},disconnect(){},start(){played++;queueMicrotask(()=>this.onended?.())},stop(){}}}
 }
 const voice=new OrionVoice({env:{AudioContext,navigator:{storage:{getDirectory(){}}}},load:async()=>lib});
 return {voice,get downloads(){return downloads},get predictions(){return predictions},get played(){return played},get spoken(){return spoken},evict(){state=false}}
}
test('ORION requires explicit authorization then confirms download and WAV synthesis',async()=>{
 const f=fake();
 await assert.rejects(f.voice.prepare(),/Autorize/);
 assert.equal(f.downloads,0);assert.equal(f.voice.ready,false);
 await f.voice.prepare({allowDownload:true});
 assert.equal(f.downloads,1);assert.equal(f.predictions,1);assert.equal(f.voice.ready,true);
 f.voice.unlock();await f.voice.speak('Teste de voz.');
 assert.equal(f.spoken,'Teste de voz.');assert.equal(f.played,1);
 f.evict();await assert.rejects(f.voice.speak('Novo texto'),/cache/);assert.equal(f.downloads,1);
});
test('ORION reopens existing model without downloading and rejects invalid WAV',async()=>{
 const f=fake({installed:true});
 await f.voice.prepare();assert.equal(f.downloads,0);assert.equal(f.voice.ready,true);
 const bad=fake({installed:true,output:new Blob(['not-audio'])});
 await assert.rejects(bad.voice.prepare(),/áudio/);assert.equal(bad.voice.ready,false);
});
test('ORION does not load runtime when browser lacks OPFS or audio',async()=>{
 const v=new OrionVoice({env:{},load:()=>{throw Error('unexpected')}});
 await assert.rejects(v.prepare({allowDownload:true}),/OPFS/);
});

test('ORIÓN release disposes idle runtime and disables the neural voice without deleting files',()=>{
 let disposed=0,closed=0;
 const voice=new OrionVoice({env:{}});
 voice.lib={dispose(){disposed++}};voice.ready=true;
 voice.context={close(){closed++;return Promise.resolve()}};
 voice.release();
 assert.equal(disposed,1);assert.equal(closed,1);assert.equal(voice.ready,false);assert.equal(voice.lib,null);
});

test('ORIÓN rejects headers without PCM data and valid but silent WAV',async()=>{
 const bogus=new Blob([new Uint8Array([82,73,70,70,0,0,0,0,87,65,86,69]),new Uint8Array(64)],{type:'audio/wav'});
 await assert.rejects(validateOrionWav(bogus),/PCM/);
 await assert.rejects(validateOrionWav(encodeWav(new Float32Array(2205))),/silencioso/);
 assert.equal(await validateOrionWav(wav()),true);
});
test('ORIÓN resumes playback after microphone suspends its context and exports identical validated WAV',async()=>{
 let resumed=0,exported=null;
 const valid=wav();
 const voice=new OrionVoice({env:{AudioContext:class{
  state='running';destination={};
  async resume(){resumed++;this.state='running';}
  async decodeAudioData(){return {duration:.1}}
  createBufferSource(){return {connect(){},disconnect(){},start(){queueMicrotask(()=>this.onended?.())}}}
 },navigator:{storage:{getDirectory(){}}}},onAudio:b=>{exported=b},load:async()=>({stored:async()=>[ORION_MODEL],download:async()=>{},predict:async()=>valid})});
 await voice.prepare();await voice.unlock();
 voice.context.state='suspended';
 await voice.speak('Resposta neural.');
 assert.equal(resumed,2);assert.equal(exported,valid);
});
test('ORIÓN cancellation during preparation must not publish a ready state',async()=>{
 let resolveLoad;
 const voice=new OrionVoice({env:{AudioContext:class{},navigator:{storage:{getDirectory(){}}}},load:()=>new Promise(resolve=>{resolveLoad=resolve})});
 const prior=voice.prepare();voice.stop();resolveLoad({stored:async()=>[ORION_MODEL],download:async()=>{},predict:async()=>wav(),dispose(){}});
 await assert.rejects(prior,{name:'AbortError'});assert.equal(voice.ready,false);assert.equal(voice.busy,false);
});
