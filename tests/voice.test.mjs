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
