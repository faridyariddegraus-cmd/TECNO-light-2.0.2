import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {ESSENTIAL_ASSETS,ESSENTIAL_URI} from '../web/essential-voice.mjs';
class Element{
 constructor(id){Object.assign(this,{id,value:'',textContent:'',checked:false,disabled:false,hidden:false,dataset:{},children:[],option:{disabled:true}})}
 replaceChildren(...children){this.children=children;if(children[0]?.value!==undefined)this.value=children[0].value;}
 add(child){this.children.push(child)}
 append(...children){this.children.push(...children)}
 querySelector(){return this.option}
 querySelectorAll(){return []}
}
test('iPhone: explicitly selected synthetic contingency routes conversation to local PCM; heavy incompatible model never restores',async()=>{
 const html=await readFile(new URL('../web/index.html',import.meta.url),'utf8');
 const elements=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(x=>[x[1],new Element(x[1])]));
 const get=id=>elements.get(id);
 const storage=new Map([['tecno.203.mode','web'],['tecno.203.approvedModel','cpu-qwen2.5-0.5b-q8'],['tecno.203.autoload','yes'],['tecno.203.orionApproved','yes'],['tecno.203.voice',ESSENTIAL_URI],['tecno.203.naturalVoiceMigration','yes']]);
 let consent=0,recognitions=0,workers=0,heavyStarts=0,downloads=0,systemVoice=0,played=0;
 const spoken=[],queue=['Olá TECNO','Que horas são?','Anote revisar Libras.','TECNO, pare'];
 class Recognizer{
  start(){
   recognitions++;
   assert.equal(navigator.audioSession.type,'play-and-record');
   queueMicrotask(()=>{
    this.onstart?.();
    const text=queue.shift(),result=[{transcript:text}];result.isFinal=true;
    this.onresult?.({results:[result]});this.onend?.();
   });
  }
  stop(){this.onend?.()} abort(){}
 }
 class Utterance{constructor(text){this.text=text}}
 class WorkerMock{
  constructor(url){workers++;assert.match(String(url),/^blob:/);queueMicrotask(()=>this.onmessage?.({data:'ready'}))}
  postMessage({method,args,callback}){
   queueMicrotask(()=>{
    let output;
    if(method==='list_voices')output=[{identifier:'roa/pt-BR',languages:[{name:'pt-br'}]}];
    else if(method==='set_voice')output=0;
    else if(method==='synthesize'){
     spoken.push(args[0]);const stereo=new Float32Array(4400);stereo.fill(.1);
     this.onmessage?.({data:{callback,result:[stereo.buffer,[]]}});
    }
    this.onmessage?.({data:{callback,done:true,result:[output]}});
   });
  }
  terminate(){}
 }
 class Audio{
  state='suspended';destination={};
  resume(){this.state='running';return Promise.resolve()}
  createBuffer(n,len,rate){const pcm=new Float32Array(len);return{duration:len/rate,getChannelData:()=>pcm,pcm}}
  createBufferSource(){
   return {connect(){},disconnect(){},start(){assert.equal(navigator.audioSession.type,'playback');assert.ok(this.buffer.pcm.some(x=>x>.01));played++;queueMicrotask(()=>this.onended?.())},stop(){}};
  }
 }
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{userAgent:'iPhone',clipboard:{},audioSession:{type:'auto'},gpu:{requestAdapter(){heavyStarts++;throw Error('GPU unexpectedly loaded')}},storage:{getDirectory(){heavyStarts++;throw Error('OPFS unexpectedly opened')}}}});
 Object.defineProperty(globalThis,'crypto',{configurable:true,value:{subtle:{async digest(_algorithm,bytes){const asset=ESSENTIAL_ASSETS.find(x=>x.size===bytes.byteLength);assert.ok(asset);return Uint8Array.from(Buffer.from(asset.sha256,'hex')).buffer}}}});
 globalThis.window=globalThis;globalThis.document={getElementById:get,createElement:()=>new Element()};
 globalThis.Option=class{constructor(label,value){this.label=label;this.value=value}};
 globalThis.location={href:'https://example.test/web/'};
 globalThis.confirm=()=>{consent++;return true};
 globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
 globalThis.isSecureContext=true;globalThis.Worker=WorkerMock;globalThis.AudioContext=Audio;
 globalThis.fetch=async url=>{const asset=ESSENTIAL_ASSETS.find(x=>String(url).endsWith(x.name));assert.ok(asset);downloads++;return new Response(new Uint8Array(asset.size))};
 globalThis.SpeechRecognition=Recognizer;globalThis.SpeechSynthesisUtterance=Utterance;
 globalThis.speechSynthesis={getVoices:()=>[],speak(){systemVoice++;throw Error('System voice should not be used')},cancel(){}};
 await import('../web/main.js');await new Promise(r=>setTimeout(r,10));
 assert.equal(get('voiceCheck').disabled,false);assert.equal(get('engineMode').value,'local');
 assert.equal(get('mobileAI').hidden,false);assert.equal(get('voice').value,ESSENTIAL_URI);
 assert.equal(workers,0);assert.equal(downloads,0);assert.equal(heavyStarts,0);
 await get('voiceCheck').onclick();
 assert.equal(consent,2,'browser recognition and separate local runtime approval');
 assert.equal(storage.get('tecno.203.voiceNetworkApproved'),'yes');
 assert.equal(storage.get('tecno.203.essentialApproved'),'yes');
 assert.match(get('reply').value,/Teste de voz.*Olá TECNO/);
 assert.equal(recognitions,1);assert.ok(spoken.includes('Pronto. Pode falar.'));
 await get('listen').onclick();
 assert.equal(consent,2);assert.equal(recognitions,4);
 assert.ok(spoken.some(t=>t.includes('Horário do dispositivo')));
 assert.ok(spoken.some(t=>t.includes('Nota criada')));
 assert.match(get('status').textContent,/encerrada por comando de voz/);
 assert.equal(get('notes').children.length,1);
 assert.equal(heavyStarts,0);assert.equal(workers,1);assert.equal(downloads,2);
 assert.equal(systemVoice,0);assert.equal(played,4);
 assert.equal(get('localAudio').hidden,false);assert.match(get('localAudio').src,/^blob:/);
});
