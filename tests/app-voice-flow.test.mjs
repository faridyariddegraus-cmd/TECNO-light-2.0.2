import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
class Element{
 constructor(id){Object.assign(this,{id,value:'',textContent:'',checked:false,disabled:false,hidden:false,dataset:{},children:[],option:{disabled:true}})}
 replaceChildren(...children){this.children=children;if(children[0]?.value!==undefined)this.value=children[0].value;}
 add(child){this.children.push(child)}
 append(...children){this.children.push(...children)}
 querySelector(){return this.option}
 querySelectorAll(){return []}
}
test('first tap authorizes browser voice explicitly; real event sequencing tests echo and continuous two turns',async()=>{
 const html=await readFile(new URL('../web/index.html',import.meta.url),'utf8');
 const elements=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(x=>[x[1],new Element(x[1])]));
 const get=id=>elements.get(id);
 const storage=new Map([['tecno.203.mode','web'],['tecno.203.approvedModel','cpu-qwen2.5-0.5b-q8'],['tecno.203.autoload','yes'],['tecno.203.orionApproved','yes'],['tecno.203.voice','tecno:orion-faber']]);
 let heavyStarts=0;
 let consent=0,recognitions=0;
 const utterances=[],queue=['Olá TECNO','Que horas são?','Anote revisar Libras.','TECNO, pare'];
 class Recognizer{
  start(){
   recognitions++;
   queueMicrotask(()=>{
    this.onstart?.();
    const text=queue.shift();
    const result=[{transcript:text}];result.isFinal=true;
    this.onresult?.({results:[result]});
    this.onend?.();
   });
  }
  stop(){this.onend?.()} abort(){}
 }
 class Utterance{constructor(text){this.text=text}}
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{userAgent:'iPhone',clipboard:{},gpu:{requestAdapter(){heavyStarts++;throw Error('GPU unexpectedly loaded')}},storage:{getDirectory(){throw Error('OPFS unexpectedly opened')}}}});
 globalThis.window=globalThis;globalThis.document={getElementById:get,createElement:()=>new Element()};
 globalThis.Option=class{constructor(label,value){this.label=label;this.value=value}};
 globalThis.location={href:'https://example.test/web/'};
 globalThis.confirm=()=>{consent++;return true};
 globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
 globalThis.isSecureContext=true;
 globalThis.Worker=class{constructor(){heavyStarts++;throw Error('Worker unexpectedly loaded')}};
 globalThis.AudioContext=class{constructor(){heavyStarts++;throw Error('AudioContext unexpectedly loaded')}};
 globalThis.SpeechRecognition=Recognizer;
 globalThis.SpeechSynthesisUtterance=Utterance;
 globalThis.speechSynthesis={getVoices:()=>[],speak:u=>{utterances.push(u.text);queueMicrotask(()=>{u.onstart?.({});u.onend?.({elapsedTime:1})})},cancel(){}};
 await import('../web/main.js');await new Promise(r=>setTimeout(r,10));
 assert.equal(get('voiceCheck').disabled,false);
 assert.equal(get('engineMode').value,'local');
 assert.equal(get('mobileAI').hidden,false);
 assert.equal(get('voice').value,'');
 assert.equal(heavyStarts,0,'old Qwen and ORIÓN must not restore automatically on iPhone');
 assert.equal(get('allowNetwork').checked,false);
 await get('voiceCheck').onclick();
 assert.equal(consent,1);
 assert.equal(storage.get('tecno.203.voiceNetworkApproved'),'yes');
 assert.match(get('reply').value,/Teste de voz.*Olá TECNO/);
 assert.equal(utterances[0],'Pronto. Pode falar.');
 assert.equal(recognitions,1);
 await get('listen').onclick();
 assert.equal(consent,1);
 assert.equal(recognitions,4);
 assert.ok(utterances.some(t=>t.includes('Horário do dispositivo')));
 assert.ok(utterances.some(t=>t.includes('Nota criada')));
 assert.match(get('status').textContent,/encerrada por comando de voz/);
 assert.equal(get('notes').children.length,1);
 assert.equal(heavyStarts,0);
});
