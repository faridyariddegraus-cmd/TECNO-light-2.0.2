import test from 'node:test';
import assert from 'node:assert/strict';
import {Memory,buildMessages} from '../web/memory.mjs';
import {MaestrusLight} from '../web/maestrus.mjs';
test('project-specific phrase and style work without any generative model',async()=>{
 const memory=new Memory(), m=new MaestrusLight({engine:{ready:false},memory,getMode:()=> 'web'});
 memory.addProject('Escotismo');
 const call=async input=>m.generate(m.makeMessages(input),{input});
 assert.match(await call('Defina frase de ativação scouting mode'),/configurada/);
 await call('Defina estilo de projeto respostas em tópicos');
 memory.addNote('Primeiros socorros e escotismo');memory.selectProject('general');
 assert.equal(m.readyFor('Scouting mode!'),true);
 assert.match(await call('Scouting mode!'),/Escotismo ativado/);
 assert.match(buildMessages('organize',memory)[0].content,/respostas em tópicos/);
 assert.equal(memory.matchActivation('não usar scouting mode'),null);
 memory.selectProject('general');assert.throws(()=>memory.setActivation('scouting mode'));
 assert.doesNotMatch(buildMessages('organize',memory)[0].content,/respostas em tópicos/);
});
