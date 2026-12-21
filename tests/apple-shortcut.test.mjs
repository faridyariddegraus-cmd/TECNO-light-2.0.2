import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AppleShortcutBridge, buildShortcutURL, isIOS, SHORTCUT_NAME, APPLE_SHORTCUT_ID} from '../web/apple-shortcut.mjs';

const messages = [{role:'system',content:'Você é TECNO LIGHT.'},{role:'user',content:'Olá, fale sobre ciência & matemática + 1? # 🧪'}];

test('Apple bridge builds only the official app URL scheme, including accurate URL encoding', () => {
  const url = new URL(buildShortcutURL(messages));
  assert.equal(APPLE_SHORTCUT_ID,'apple-shortcut');
  assert.equal(url.protocol,'shortcuts:');
  assert.equal(url.hostname,'run-shortcut');
  assert.equal(url.searchParams.get('name'),SHORTCUT_NAME);
  assert.equal(url.searchParams.get('input'),'text');
  assert.match(url.searchParams.get('text'),/Olá, fale sobre ciência & matemática \+ 1\? # 🧪/);
  assert.match(url.searchParams.get('text'),/Você é TECNO LIGHT/);
  assert.equal(url.searchParams.has('x-success'),false);
  assert.equal(url.searchParams.has('x-error'),false);
  assert.equal(url.searchParams.has('x-cancel'),false);
});

test('bounded URL retains current request, instructions and complete recent conversation pairs', () => {
  const content='a'.repeat(3000);
  const url = new URL(buildShortcutURL([
    {role:'system',content:'Perfil'},
    {role:'user',content:'pergunta antiga '+content},{role:'assistant',content:'resposta antiga '+content},
    {role:'user',content:'pergunta recente '+content},{role:'assistant',content:'resposta recente '+content},
    {role:'user',content:'nova pergunta'}
  ]));
  const prompt=url.searchParams.get('text');
  assert.ok(url.href.length<=8192);
  assert.match(prompt,/Perfil/);
  assert.match(prompt,/nova pergunta/);
  assert.match(prompt,/pergunta recente/);
  assert.match(prompt,/resposta recente/);
  assert.doesNotMatch(prompt,/pergunta antiga/);
  assert.doesNotMatch(prompt,/resposta antiga/);
});

test('invalid roles, empty text, long current request and malformed Unicode are refused', () => {
  assert.throws(()=>buildShortcutURL([]));
  assert.throws(()=>buildShortcutURL([{role:'assistant',content:'oi'}]),/terminar/);
  assert.throws(()=>buildShortcutURL([{role:'unknown',content:'oi'}]),/inválido/);
  assert.throws(()=>buildShortcutURL([{role:'user',content:'  '}]),/inválido/);
  assert.throws(()=>buildShortcutURL([{role:'user',content:'á'.repeat(2000)}]),/longo demais/);
  assert.throws(()=>buildShortcutURL([{role:'user',content:'\ud800'}]),/caracteres inválidos/);
});

test('phone and tablet UA detection does not certify model or shortcut readiness', () => {
  assert.equal(isIOS({userAgent:'Mozilla iPhone'}),true);
  assert.equal(isIOS({userAgent:'Mozilla iPad'}),true);
  assert.equal(isIOS({userAgent:'Mozilla Macintosh',maxTouchPoints:5}),true);
  assert.equal(isIOS({userAgent:'Mozilla Macintosh',maxTouchPoints:0}),false);
  assert.equal(isIOS({userAgent:'Mozilla Android',maxTouchPoints:5}),false);
  assert.equal(isIOS(null),false);
});

test('the bridge only records one pending turn in RAM and consumes it once', () => {
  const bridge=new AppleShortcutBridge({now:()=>1000,ttlMs:1000});
  const metadata={projectId:'p1',input:'oi'};
  const launched=bridge.begin(messages,metadata);
  assert.equal(launched.expiresAt,2000);
  assert.equal(launched.url,buildShortcutURL(messages));
  metadata.input='mutated';
  bridge.pending.metadata.input='mutated getter';
  assert.deepEqual(bridge.pending,{expiresAt:2000,metadata:{projectId:'p1',input:'oi'}});
  assert.throws(()=>bridge.begin(messages,metadata),/pendente/);
  assert.throws(()=>bridge.complete('   '),/válida/);
  assert.ok(bridge.pending);
  assert.deepEqual(bridge.complete('  uma resposta  '),{response:'uma resposta',metadata:{projectId:'p1',input:'oi'}});
  assert.equal(bridge.pending,null);
  assert.throws(()=>bridge.complete('resposta repetida'),/Não há solicitação/);
});

test('cancel, expiry and a malformed request never leave a consumable turn', () => {
  let now=10;
  const bridge=new AppleShortcutBridge({now:()=>now,ttlMs:5});
  bridge.begin(messages);
  assert.equal(bridge.cancel(),true);
  assert.equal(bridge.cancel(),false);
  assert.throws(()=>bridge.complete('resultado'),/Não há solicitação/);
  bridge.begin(messages);
  now=15;
  assert.equal(bridge.pending,null);
  assert.throws(()=>bridge.complete('resultado antigo'),/prazo expirou/);
  assert.throws(()=>bridge.begin(messages,{bad:()=>{}}),/Metadados/);
  assert.equal(bridge.pending,null);
  assert.throws(()=>bridge.begin(undefined));
  assert.equal(bridge.pending,null);
});
