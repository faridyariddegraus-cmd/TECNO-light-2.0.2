import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TurnController} from '../web/turn.mjs';
function fixture(overrides={}){
 const events=[];
 const engine={ready:true,generate:async()=> 'resposta',stop:()=>events.push('stop-engine')};
 const voice={listen:async()=> 'pergunta',speak:async v=>events.push(v),stop:()=>events.push('stop-voice')};
 const turn=new TurnController({engine,voice,makeMessages:v=>[{role:'user',content:v}],onReply:v=>events.push('reply:'+v),onStatus:(s,m)=>events.push(s),...overrides});
 return {turn,engine,voice,events};
}
test('voice recognition works even when model is absent',async()=>{const f=fixture();f.engine.ready=false;assert.equal(await f.turn.run({continuous:true}),false);assert.deepEqual(f.events,['listening','idle'])});
test('typed message yields text and voice',async()=>{const f=fixture();assert.equal(await f.turn.run({text:'oi'}),true);assert.deepEqual(f.events,['thinking','reply:resposta','speaking','resposta','idle'])});
test('voice failure keeps textual reply',async()=>{const f=fixture();f.voice.speak=async()=>{throw Error('audio')};assert.equal(await f.turn.run({text:'oi'}),false);assert.ok(f.events.includes('reply:resposta'));assert.equal(f.events.at(-1),'error')});
test('stop prevents late generation output',async()=>{const f=fixture();let resolve;f.engine.generate=()=>new Promise(r=>resolve=r);const running=f.turn.run({text:'oi'});f.turn.stop();resolve('late');assert.equal(await running,false);assert.ok(!f.events.includes('reply:late'))});
test('concurrent turns rejected',async()=>{const f=fixture();let resolve;f.engine.generate=()=>new Promise(r=>resolve=r);const first=f.turn.run({text:'a'});assert.equal(await f.turn.run({text:'b'}),false);resolve('ok');assert.equal(await first,true)});

test('Apple transcript-only never runs WebLLM or auto-launches Shortcut',async()=>{
 const f=fixture();f.engine.generate=async()=>{throw Error('must not generate')};
 assert.equal(await f.turn.run({continuous:true,transcribeOnly:true}),true);
 assert.deepEqual(f.events,['listening','idle']);
});
test('cancel while listening leaves an independently prepared engine alone',async()=>{
 const f=fixture();let resolve;f.voice.listen=()=>new Promise(r=>resolve=r);
 const running=f.turn.run({transcribeOnly:true});f.turn.stop();resolve('tarde');
 assert.equal(await running,false);assert.ok(!f.events.includes('stop-engine'));
});
test('save failure remains visible and stops continuous operation, while speech and text still work',async()=>{
 const statuses=[];const f=fixture({onStatus:(s,m)=>statuses.push([s,m]),onAnswer:async()=>{throw Error('conflito')}});
 assert.equal(await f.turn.run({text:'oi',continuous:true}),false);
 assert.ok(f.events.includes('resposta')); assert.deepEqual(statuses.at(-1),['error','Resposta disponível. Não foi possível salvar a memória: conflito']);
});
