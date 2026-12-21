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
test('voice echo test validates listening and speaking without AI or storing conversation',async()=>{
 const f=fixture({onAnswer:()=>{throw Error('test must not retain input')}});
 f.engine.ready=false;f.engine.generate=()=>{throw Error('test must not generate')};
 assert.equal(await f.turn.run({voiceTest:true}),true);
 assert.deepEqual(f.events,['listening','reply:Teste de voz: ouvi você dizer pergunta.','speaking','Teste de voz: ouvi você dizer pergunta.','idle']);
});
test('a continuous two-turn conversation returns to listening and supports spoken stop',async()=>{
 const f=fixture();
 const input=['Olá','Outra pergunta','TECNO, pare'];
 f.voice.listen=async()=>input.shift();
 assert.equal(await f.turn.run({continuous:true}),true);
 assert.equal(f.events.filter(x=>x==='listening').length,3);
 assert.equal(f.events.filter(x=>x==='speaking').length,2);
 assert.equal(input.length,0);
});
test('explicit utility works before a general model is available',async()=>{
 const f=fixture();f.engine.ready=false;f.engine.readyFor=input=>input==='que horas são';
 assert.equal(await f.turn.run({text:'que horas são'}),true);
});
