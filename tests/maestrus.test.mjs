import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Memory} from '../web/memory.mjs';
import {MaestrusLight} from '../web/maestrus.mjs';
test('N0 command works before model and never calls inference; N1 uses project memory and explicit profile when ready',async()=>{
 const memory=new Memory(),routes=[],calls=[];
 memory.addNote('Projeto de linguística');
 const engine={ready:false,async generate(m){calls.push(m);return 'Resposta de teste do modelo.'},stop(){}};
 const m=new MaestrusLight({engine,memory,getMode:()=>'web',getAgent:()=>'MAESTRUS',mobileSafe:true,onRoute:r=>routes.push(r)});
 const input='Anote estudar Libras';
 assert.equal(m.readyFor(input),true);assert.match(await m.generate(m.makeMessages(input),{input}),/Nota criada/);
 assert.equal(memory.notes.length,2);assert.equal(calls.length,0);assert.equal(routes.at(-1).level,'N0');
 const question='Explique sintaxe';
 assert.match(await m.generate(m.makeMessages(question),{input:question}),/não usa IA generativa/);
 engine.ready=true;
 const request='/agente LINGUS Explique sintaxe';
 assert.match(await m.generate(m.makeMessages(request),{input:request}),/Resposta de teste/);
 assert.equal(routes.at(-1).level,'N1');assert.equal(routes.at(-1).agentId,'LINGUS');
 assert.match(calls[0][0].content,/LINGUS/);assert.match(calls[0].at(-1).content,/Projeto de linguística/);
});
test('a missing desktop LLM does not pretend generative intelligence',()=>{
 const m=new MaestrusLight({engine:{ready:false},memory:new Memory(),getMode:()=>'web'});
 assert.equal(m.readyFor('Explique sintaxe'),false);assert.equal(m.readyFor('/hora'),true);
});
