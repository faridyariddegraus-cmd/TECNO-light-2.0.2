import test from 'node:test';
import assert from 'node:assert/strict';
import { Voice,voiceProfileHints } from '../web/voice.mjs';
function mock(list){
 const spoken=[];let voices=list;
 const env={SpeechSynthesisUtterance:class{constructor(text){this.text=text}},speechSynthesis:{
  getVoices:()=>voices,speak:utterance=>{spoken.push(utterance);queueMicrotask(()=>{utterance.onstart?.();utterance.onend?.({elapsedTime:.1});})},cancel(){}
 }};
 return {vox:new Voice({env}),spoken,replace:list=>{voices=list}};
}
const local=(name,voiceURI,lang='pt-BR')=>({name,voiceURI,lang,localService:true});
test('automatic voice prefers enhanced masculine Brazilian name hints without forcing selected voice',async()=>{
 const f=mock([local('Luciana','luciana'),local('Felipe','felipe'),local('Felipe (Aprimorada)','enhanced'),local('Ricardo','ricardo','pt-PT')]);
 await f.vox.speak('Olá');
 assert.equal(f.spoken.at(-1).voice.voiceURI,'enhanced');
 await f.vox.speak('Olá',{voiceURI:'luciana'});
 assert.equal(f.spoken.at(-1).voice.voiceURI,'luciana');
 assert.equal(voiceProfileHints({name:'Antônio - Natural'}).masculineHint,true);
 assert.equal(voiceProfileHints({name:'Female'}).masculineHint,false);
});
test('local consent is respected and playback refreshes stale iOS voice discovery',async()=>{
 const f=mock([local('Luciana','luciana')]);
 f.vox.listVoices();f.replace([local('Felipe','felipe'),{name:'Antonio Natural',voiceURI:'remote',lang:'pt-BR',localService:false}]);
 await f.vox.speak('Olá');
 assert.equal(f.spoken.at(-1).voice.voiceURI,'felipe');
 await assert.rejects(f.vox.speak('Olá',{voiceURI:'remote'}),{code:'voice-unavailable'});
});
