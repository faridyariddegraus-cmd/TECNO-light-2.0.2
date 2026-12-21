import test from 'node:test';
import assert from 'node:assert/strict';
import {Memory} from '../web/memory.mjs';
import {MaestrusLight} from '../web/maestrus.mjs';
test('CONCLAVE requests two actual sequential model generations, never fake independent models',async()=>{
 const calls=[],routes=[]; const engine={ready:true,generate:async m=>{calls.push(m);return calls.length===1?'proposta':'revisão'},stop(){}};
 const core=new MaestrusLight({engine,memory:new Memory(),getMode:()=> 'web',onRoute:r=>routes.push(r)});
 const input='/conclave compare duas opções';
 assert.equal(await core.generate(core.makeMessages(input),{input}),'revisão');
 assert.equal(calls.length,2);assert.match(calls[1][1].content,/proposta/);assert.match(routes[0].label,/1 modelo/);
});
test('CONCLAVE cancellation prevents second generation',async()=>{
 let resolve,calls=0;const engine={ready:true,generate:()=>{calls++;return new Promise(r=>resolve=r)},stop(){}};
 const core=new MaestrusLight({engine,memory:new Memory(),getMode:()=> 'web'});
 const p=core.generate([],{input:'/conclave teste'});core.stop();resolve('tarde');
 await assert.rejects(p,{name:'AbortError'});assert.equal(calls,1);
});
