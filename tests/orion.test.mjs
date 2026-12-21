import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OrionVoice, ORION_MODEL } from '../web/orion.mjs';
function wav(){return new Blob([new Uint8Array([82,73,70,70,0,0,0,0,87,65,86,69]),new Uint8Array(64)],{type:'audio/wav'})}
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
