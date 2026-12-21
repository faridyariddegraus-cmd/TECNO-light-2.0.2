import test from 'node:test';
import assert from 'node:assert/strict';
import {Voice} from '../web/voice.mjs';

function mock({local = true, voices = true} = {}) {
  const instances = [], utterances = [], calls = [];
  class Recognition {
    constructor() {
      if (local) this.processLocally = false;
      instances.push(this);
    }
    start() { calls.push('recognition-start'); this.onstart?.(); }
    stop() { calls.push('recognition-stop'); this.onend?.(); }
    abort() { calls.push('recognition-abort'); this.onend?.(); }
    static available(options) {
      assert.deepEqual(options, {langs: ['pt-BR'], processLocally: true});
      return Promise.resolve('downloadable');
    }
    static install(options) {
      assert.deepEqual(options, {langs: ['pt-BR'], processLocally: true});
      return Promise.resolve(true);
    }
  }
  class Utterance { constructor(text) { this.text = text; } }
  const list = voices ? [
    {voiceURI: 'remote', name: 'Remote pt', lang: 'pt-BR', localService: false, default: true},
    {voiceURI: 'en', name: 'English', lang: 'en-US', localService: true},
    {voiceURI: 'pt', name: 'Português', lang: 'pt-BR', localService: true}
  ] : [];
  const synth = {
    getVoices: () => list,
    speak: utterance => { utterances.push(utterance); },
    cancel: () => { calls.push('speech-cancel'); },
  };
  const env = {SpeechRecognition: Recognition, SpeechSynthesisUtterance: Utterance, speechSynthesis: synth};
  return {env, instances, utterances, calls};
}
function result(text, isFinal = false) {
  return Object.assign([{transcript: text}], {isFinal});
}

test('diagnostics clearly distinguish local speech support and local Portuguese voices', async () => {
  const {env} = mock();
  const voice = new Voice({env});
  assert.deepEqual(voice.diagnostics(), {
    recognition: true, synthesis: true, localRecognition: true,
    localVoices: [{voiceURI: 'pt', name: 'Português', lang: 'pt-BR', localService: true, default: false}],
  });
  assert.equal(await voice.localRecognitionAvailability(), 'downloadable');
  assert.equal(await voice.installLocalRecognition(), true);
});

test('offline recognition requests local explicitly, and repeated results never duplicate text', async () => {
  const {env, instances} = mock();
  const voice = new Voice({env});
  const partial = [];
  const promise = voice.listen({onPartial: text => partial.push(text)});
  const target = instances.at(-1);
  assert.equal(target.processLocally, true);
  target.onresult({results: [result('Olá', true), result('como')]});
  target.onresult({results: [result('Olá', true), result('tudo bem?', true)]});
  assert.equal(voice.finishListening(), true);
  assert.equal(await promise, 'Olá tudo bem?');
  assert.deepEqual(partial, ['Olá como', 'Olá tudo bem?']);
});

test('recognition remote fallback is explicitly opt-in; offline refusal does not start microphone', async () => {
  const {env, instances, calls} = mock({local: false});
  const voice = new Voice({env});
  await assert.rejects(voice.listen(), {code: 'local-unavailable'});
  assert.ok(!calls.includes('recognition-start'));
  const promise = voice.listen({allowNetwork: true});
  const target = instances.at(-1);
  target.onresult({results: [result('Olá mundo', true)]});
  target.onend();
  assert.equal(await promise, 'Olá mundo');
});

test('recognition never promotes interim data to final content', async () => {
  const {env, instances} = mock();
  const voice = new Voice({env});
  const p = voice.listen();
  const target = instances.at(-1);
  target.onresult({results: [result('inacabado')]});
  target.onend();
  await assert.rejects(p, {code: 'no-speech'});
});

test('synthesis is independent of model and uses local verified Portuguese voice by default', async () => {
  const {env, utterances} = mock();
  const statuses = [];
  const voice = new Voice({env, onStatus: s => statuses.push(s)});
  const p = voice.speak('Teste', {rate: 99});
  const utterance = utterances.at(-1);
  assert.equal(utterance.voice.voiceURI, 'pt');
  assert.equal(utterance.rate, 1.3);
  utterance.onstart();
  utterance.onend();
  await p;
  assert.deepEqual(statuses, ['Preparando reprodução','Falando','Pronto']);
  await assert.rejects(voice.speak('Não remoto', {voiceURI: 'remote'}), {code: 'voice-unavailable'});
  const remote = voice.speak('Com autorização', {voiceURI: 'remote', allowNetwork: true});
  assert.equal(utterances.at(-1).voice.voiceURI, 'remote');
  utterances.at(-1).onstart();
  utterances.at(-1).onend();
  await remote;
});

test('offline synthesis does not guess a potentially remote default when there are no known local voices', async () => {
  const {env, utterances} = mock({voices: false});
  const voice = new Voice({env});
  await assert.rejects(voice.speak('Teste'), {code: 'local-unavailable'});
  assert.equal(utterances.length, 0);
});

test('stale speech and recognition callbacks cannot complete a later operation', async () => {
  const {env, instances, utterances} = mock();
  const voice = new Voice({env});
  const p1 = voice.listen();
  const old = instances.at(-1);
  const oldEnd = old.onend;
  const p2 = voice.speak('Teste');
  await assert.rejects(p1, {name: 'AbortError'});
  oldEnd(); // Simulate already queued event handler before stop.
  assert.equal(voice.speaking, true);
  const utterance = utterances.at(-1);
  const staleEnd = utterance.onend;
  voice.stop();
  await assert.rejects(p2, {name: 'AbortError'});
  const p3 = voice.listen();
  staleEnd();
  assert.equal(voice.listening, true);
  instances.at(-1).onresult({results: [result('Pronto', true)]});
  instances.at(-1).onend();
  assert.equal(await p3, 'Pronto');
});

test('synthesis reports explicit browser errors and times out silent engines', async () => {
  const {env, utterances, calls} = mock();
  const voice = new Voice({env, startTimeoutMs: 20, utteranceTimeoutMs: 100});
  const p1 = voice.speak('Teste');
  utterances.at(-1).onerror({error: 'not-allowed'});
  await assert.rejects(p1, {code: 'not-allowed'});
  await assert.rejects(voice.speak('Não iniciou'), {code: 'timeout'});
  assert.ok(calls.includes('speech-cancel'));
});

test('unsupported browser rejects without starting or pretending to speak', async () => {
  const voice = new Voice({env: {}});
  await assert.rejects(voice.listen(), {code: 'unsupported'});
  await assert.rejects(voice.speak('Teste'), {code: 'unsupported'});
});

test('voice operation lifecycle announces start and cancellation for button state', async () => {
  const {env}=mock();const state=[];
  const voice=new Voice({env,onStatus:()=>state.push([voice.listening,voice.speaking])});
  const p=voice.listen();assert.equal(voice.listening,true);voice.stop();await assert.rejects(p,{name:'AbortError'});
  assert.deepEqual(state,[[true,false],[true,false],[false,false]]);
  const q=voice.speak('Teste');assert.equal(voice.speaking,true);voice.stop();await assert.rejects(q,{name:'AbortError'});
  assert.deepEqual(state.slice(-2),[[false,true],[false,false]]);
});
test('language package button capability tracks actual install API',()=>{
  const {env}=mock();const voice=new Voice({env});assert.equal(voice.canInstallLocalRecognition(),true);
  env.SpeechRecognition.install=undefined;assert.equal(voice.canInstallLocalRecognition(),false);
});

test('default Safari voice is only attempted with verified user consent; prime speaks from direct call', async () => {
  const {env, utterances} = mock({local: false, voices: false});
  const voice = new Voice({env});
  assert.equal(voice.canSpeak(), false);
  assert.equal(voice.canListen(), false);
  await assert.rejects(voice.prime(), {code: 'local-unavailable'});
  assert.equal(utterances.length, 0);
  const options = {allowNetwork: true};
  assert.equal(voice.canSpeak(options), true);
  assert.equal(voice.canListen(options), true);
  const promise = voice.prime(options);
  assert.equal(utterances.length, 1, 'speak must be called synchronously, while click gesture is active');
  assert.equal(utterances[0].lang, 'pt-BR');
  assert.equal(utterances[0].voice, undefined);
  assert.equal(voice.isPrimed(options), false);
  utterances[0].onstart();
  utterances[0].onend();
  assert.equal(await promise, true);
  assert.equal(voice.isPrimed(options), true);
  assert.equal(await voice.prime(options), true);
  assert.equal(utterances.length, 1, 'do not repeat prompt for the same voice during a verified session');
  assert.equal(voice.isPrimed({allowNetwork: false}), false);
});

test('false instantaneous end event cannot mark a voice as heard or unlock success', async () => {
  const {env, utterances} = mock();
  const voice = new Voice({env});
  const p = voice.prime();
  utterances.at(-1).onend({elapsedTime: 0});
  await assert.rejects(p, {code: 'unconfirmed'});
  assert.equal(voice.isPrimed(), false);
  const second = voice.prime();
  utterances.at(-1).onend({elapsedTime: 1.1});
  assert.equal(await second, true);
  assert.equal(voice.isPrimed(), true);
});

test('long responses are spoken in short sequential chunks; stop cancels the entire reply', async () => {
  const {env, utterances} = mock();
  const voice = new Voice({env});
  const text = ('Este é um teste de resposta extensa para verificar sua continuidade. ').repeat(10).trim();
  const p = voice.speak(text);
  let i = 0;
  while (voice.speaking) {
    const utterance = utterances[i++];
    assert.ok(utterance, 'each next chunk starts only after previous completion');
    assert.ok(Array.from(utterance.text).length <= 220);
    utterance.onstart();
    utterance.onend();
  }
  await p;
  assert.ok(utterances.length > 1);
  assert.equal(utterances.map(u => u.text).join(' '), text);
  const interrupted = voice.speak(text);
  const first = utterances.at(-1);
  first.onstart();
  first.onend();
  voice.stop();
  await assert.rejects(interrupted, {name: 'AbortError'});
  assert.equal(voice.speaking, false);
});

test('a verified installed local recognition pack is preferred even when network is authorized', async () => {
  const {env, instances} = mock();
  const voice = new Voice({env});
  assert.equal(await voice.installLocalRecognition(), true);
  const p = voice.listen({allowNetwork: true});
  const target = instances.at(-1);
  assert.equal(target.processLocally, true);
  target.onresult({results: [result('Confirmado', true)]});
  target.onend();
  assert.equal(await p, 'Confirmado');
});

test('final result automatically closes the recognition turn if browser waits indefinitely', async () => {
  const {env, instances, calls} = mock();
  const voice = new Voice({env, finalDelayMs: 5});
  const p = voice.listen();
  instances.at(-1).onresult({results: [result('Envio automático', true)]});
  assert.equal(await p, 'Envio automático');
  assert.ok(calls.includes('recognition-stop'));
});

test('iPhone handoff waits after native completion, without aborting ended capture',async()=>{
  const {env,instances,calls,utterances}=mock();
  const voice=new Voice({env,transitionDelayMs:20});
  const p=voice.listen();
  const capture=instances.at(-1);
  capture.onresult({results:[result('Olá',true)]});
  capture.onend();
  assert.equal(voice.listening,true,'ownership retained during audio-session release');
  assert.equal(utterances.length,0);
  assert.equal(await p,'Olá');
  assert.equal(voice.listening,false);
  assert.ok(!calls.includes('recognition-abort'));
  const spoken=voice.speak('Teste');
  const u=utterances.at(-1),duplicate=u.onend;
  u.onstart();u.onend();duplicate();
  assert.equal(voice.speaking,true,'no immediate re-entry from native callback');
  await spoken;assert.equal(voice.speaking,false);
  assert.equal(utterances.length,1);
});
test('cancel during iPhone audio-session handoff does not abort an ended recognizer',async()=>{
  const {env,instances,calls}=mock();
  const voice=new Voice({env,transitionDelayMs:20});
  const p=voice.listen();
  instances.at(-1).onresult({results:[result('Olá',true)]});
  instances.at(-1).onend();voice.stop();
  await assert.rejects(p,{name:'AbortError'});
  assert.ok(!calls.includes('recognition-abort'));
});
test('repeated UI diagnostics do not allocate native recognition or enumerate voices repeatedly',()=>{
  const {env,instances}=mock();
  let reads=0;const original=env.speechSynthesis.getVoices;
  env.speechSynthesis.getVoices=()=>{reads++;return original()};
  const voice=new Voice({env});
  for(let i=0;i<100;i++){voice.diagnostics();voice.canListen();voice.canSpeak();voice.listVoices();}
  assert.equal(instances.length,1);assert.equal(reads,1);
  voice.refreshVoices();assert.equal(reads,2);
});
