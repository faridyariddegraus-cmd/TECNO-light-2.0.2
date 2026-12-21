import test from 'node:test';
import assert from 'node:assert/strict';
import {Memory} from '../web/memory.mjs';
import {localReply} from '../web/local-tools.mjs';
const create=()=>new Memory({getItem:()=>null,setItem(){throw Error('Should not write on its own')}});
test('explicit offline status and command guide without pretending to use an LLM',()=>{
  const m=create();
  assert.match(localReply('/ajuda',m),/sem IA generativa/);
  assert.match(localReply('Explique a física quântica',m),/só executa os comandos locais/);
  assert.match(localReply('/estado',m),/Geral.*apenas sessão/);
});
test('actual date and time from injected local clock',()=>{
  const m=create();
  const config={now:()=>new Date('2026-12-21T12:03:00Z'),timeZone:'America/Sao_Paulo'};
  assert.match(localReply('Que horas são?',m,config),/09:03/);
  assert.match(localReply('Que dia é hoje?',m,config),/21 de dezembro de 2026/);
});
test('mutations need precise explicit slash commands and keep note payload unchanged',()=>{
  const m=create();
  localReply('Crie uma nota com leite e pão',m);
  localReply('nota texto',m);
  assert.equal(m.notes.length,0);
  assert.match(localReply('/nota Café e pão.',m),/Nota criada/);
  assert.equal(m.notes[0].text,'Café e pão.');
  assert.match(localReply('/notas',m),/Café e pão\./);
  assert.match(localReply('/nota   ',m),/Informe/);
  assert.match(localReply('/nota '+ 'a'.repeat(601),m),/600/);
  assert.equal(m.notes.length,1);
});
test('new projects are isolated, made active, and listed accurately',()=>{
  const m=create();
  localReply('/nota privada geral',m);
  assert.match(localReply('/projeto Pesquisa',m),/Pesquisa criado e ativado/);
  assert.equal(m.currentProject.name,'Pesquisa');
  assert.doesNotMatch(localReply('/notas',m),/privada geral/);
  assert.match(localReply('/projetos',m),/Geral.*\[Ativo\] Pesquisa/s);
  assert.match(localReply('/projeto Pesquisa',m),/Não foi possível/);
  assert.equal(m.state.projects.length,2);
  assert.match(localReply('/projeto ' + 'a'.repeat(61),m),/60 caracteres/);
});
test('note listing bounded and honest about omitted content',()=>{
  const m=create();
  for(let i=0;i<6;i++)m.addNote('A'.repeat(220)+i);
  const answer=localReply('/notas',m);
  assert.ok(answer.length<1500);
  assert.match(answer,/cinco últimas/);
  assert.match(answer,/conteúdo completo em Memória/);
});
test('explicit spoken notes and project commands work without slash syntax',()=>{
 const m=create();
 assert.match(localReply('Crie projeto Estudos.',m),/Estudos criado/);
 assert.match(localReply('Anote revisar Libras amanhã.',m),/Nota criada/);
 assert.equal(m.notes[0].text,'revisar Libras amanhã.');
 assert.match(localReply('Ative projeto Geral.',m),/Geral ativado/);
 assert.equal(m.notes.length,0);
 assert.match(localReply('Ative projeto Estudos',m),/Estudos ativado/);
 assert.equal(m.notes.length,1);
});
