import test from 'node:test';
import assert from 'node:assert/strict';
import {Memory, AGENTS, routeAgent, buildMessages} from '../web/memory.mjs';
import {VAULT_KEY} from '../web/vault.mjs';
const password='frase de teste extensa 2026';
function storage(){const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};}

test('session default does not persist data; clones isolate state',async()=>{
  const store=storage(),m=new Memory(store);
  m.addTurn('mensagem privada','resposta');m.addNote('nota privada');
  assert.equal(await m.save(),false);assert.equal(store.getItem(VAULT_KEY),null);assert.equal(m.unlocked,false);
  const copy=m.state;copy.projects[0].history=[];assert.equal(m.history.length,2);
  m.lock();assert.equal(m.history.length,0);
});
test('project isolation, agent choice, bounded history, notes',()=>{
  const m=new Memory(storage());m.addNote('apenas Geral');m.addTurn('pergunta geral','resposta geral');
  const id=m.addProject('Estudo');assert.equal(m.currentProject.id,id);assert.deepEqual(m.history,[]);
  m.addNote('nota do estudo');m.setAgent('LINGUS');
  for(let i=0;i<25;i++)m.addTurn(`u${i}`,`a${i}`);
  assert.equal(m.history.length,40);assert.equal(m.history[0].content,'u5');
  const messages=buildMessages('pergunta',m);assert.match(messages[0].content,/LINGUS/);
  assert.match(messages.at(-1).content,/nota do estudo/);assert.doesNotMatch(JSON.stringify(messages),/apenas Geral|pergunta geral/);
  m.selectProject('general');assert.equal(m.history.length,2);assert.equal(m.notes[0].text,'apenas Geral');
  const note=m.notes[0];assert.equal(m.removeNote(note.id),true);assert.equal(m.notes.length,0);
  assert.throws(()=>m.selectProject('x'));assert.throws(()=>m.setAgent('x'));
});
test('explicit specialist routing and no automatic special agent selection',()=>{
  assert.equal(AGENTS.length,12);assert.equal(routeAgent('tecnologia'),'MAESTRUS');
  assert.equal(routeAgent('/agente CONTROL explicar'),'CONTROL');
  assert.equal(routeAgent('/agente INVALID explicar'),'MAESTRUS');
  const m=new Memory(storage());assert.equal(buildMessages('/agente LINGUS bom dia',m).at(-1).content,'bom dia');
  assert.match(buildMessages('/agente LINGUS bom dia',m)[0].content,/LINGUS/);
});
test('encrypted vault opt-in, round-trip, wrong phrase and lock',async()=>{
  const store=storage(),m=new Memory(store);m.addNote('segredo do teste');await m.unlock(password);assert.equal(m.existingVault,true);
  m.addTurn('pergunta privada','resposta privada');assert.equal(await m.save(),true);
  const raw=store.getItem(VAULT_KEY);assert.doesNotMatch(raw,/segredo|pergunta privada|frase de teste/);
  assert.ok(JSON.parse(raw).ciphertext);m.lock();assert.equal(m.unlocked,false);assert.equal(m.notes.length,0);
  const next=new Memory(store);await assert.rejects(next.unlock('senha incorreta longa'),/incorreta|corrompido/);assert.equal(store.getItem(VAULT_KEY),raw);
  await next.unlock(password);assert.equal(next.notes[0].text,'segredo do teste');assert.equal(next.history[1].content,'resposta privada');
});
test('stale vault cannot overwrite another session and queued saves preserve order',async()=>{
  const store=storage(),a=new Memory(store),b=new Memory(store);await a.unlock(password);await b.unlock(password);
  a.addNote('primeira');const one=a.save();a.addNote('segunda');const two=a.save();await Promise.all([one,two]);
  b.addNote('conflito');await assert.rejects(b.save(),/outra sessão/);
  const c=new Memory(store);await c.unlock(password);assert.deepEqual(c.notes.map(n=>n.text),['primeira','segunda']);
});
test('corrupt envelope fails closed without replacing it',async()=>{
  const store=storage();store.setItem(VAULT_KEY,'{"v":1}');const m=new Memory(store);m.addNote('apenas sessão');
  await assert.rejects(m.unlock(password));assert.equal(store.getItem(VAULT_KEY),'{"v":1}');assert.equal(m.unlocked,false);assert.equal(m.notes[0].text,'apenas sessão');
});
