import test from 'node:test';
import assert from 'node:assert/strict';
import {ModelEngine,selectModels,boundMessages} from '../web/engine.mjs';

const gemma = {model_id:'gemma3-1b-it-q4f16_1-MLC',vram_required_MB:711.07};
const tiny = {model_id:'SmolLM2-360M-Instruct-q4f32_1-MLC',vram_required_MB:250};
function fixture({cached=false,free=1024**3,create,generate,features=['shader-f16'],gpu=true}={}) {
  const statuses=[], calls=[],workers=[];
  const nav = {gpu:gpu?{requestAdapter:async()=>({features})}:null,storage:{estimate:async()=>({quota:free,usage:0})}};
  let cache = cached;
  const lib={prebuiltAppConfig:{model_list:[gemma,tiny]},hasModelInCache:async()=>cache,
    CreateWebWorkerMLCEngine:async(worker,id,config)=>{
      calls.push(id); config.initProgressCallback({progress:.5,text:'Baixando'});
      if(create) await create();
      cache=true;
      return {chat:{completions:{create:async payload=> {
        if(payload.max_tokens===16)return {choices:[{message:{content:'pronto'}}]};
        if(generate)return generate(payload);
        return {choices:[{message:{content:'Olá!'}}]};
      }}}};
    }};
  const engine=new ModelEngine({onStatus:(...s)=>statuses.push(s),environment:{
    secure:true,navigator:nav,loadLibrary:async()=>lib,createWorker:()=>{
      const w=new EventTarget();w.terminated=false;w.terminate=()=>w.terminated=true;workers.push(w);return w;
    }}});
  return {engine,calls,statuses,workers};
}
test('catalog filters GPU feature, unsupported/excessive models and prioritizes Gemma',()=>{
  const invalid=[{model_id:'Llama-3.2-1B-Instruct-q4f16_1-MLC',vram_required_MB:9000},{model_id:'arbitrary-q4f32_1-MLC',vram_required_MB:100}];
  assert.deepEqual(selectModels([tiny,gemma,...invalid],new Set(['shader-f16'])).map(m=>m.id),[gemma.model_id,tiny.model_id]);
  assert.deepEqual(selectModels([tiny,{...gemma,required_features:['shader-f16']}],new Set()).map(m=>m.id),[tiny.model_id]);
  assert.deepEqual(selectModels([tiny,{...gemma,buffer_size_required_bytes:4096}],new Set(),{maxStorageBufferBindingSize:1024}).map(m=>m.id),[tiny.model_id]);
});
test('GPU unavailable surfaces failure with no download',async()=>{
  const {engine,calls}=fixture({gpu:false});
  await assert.rejects(engine.probe(),/WebGPU/);
  assert.equal(engine.state,'error');assert.equal(calls.length,0);
});
test('default denies download, no work submitted; explicit consent works',async()=>{
  const {engine,calls}=fixture();
  await engine.probe();
  await assert.rejects(engine.start(gemma.model_id),/Autorize/);
  assert.equal(calls.length,0);
  await engine.start(gemma.model_id,{allowDownload:true});
  assert.equal(engine.ready,true);assert.equal(engine.model,gemma.model_id);
  assert.equal(await engine.generate([{role:'user',content:'Oi'}]),'Olá!');
  assert.equal(calls.length,1);
  await engine.start(gemma.model_id);
  assert.equal(calls.length,1);
});
test('already cached model can be started without a new weight-download approval',async()=>{
  const {engine,calls}=fixture({cached:true});
  await engine.probe();await engine.start(tiny.model_id);assert.equal(engine.ready,true);assert.equal(calls.length,1);
});
test('storage floor rejects new download but cached load permitted',async()=>{
  const {engine,calls}=fixture({free:1});
  await engine.probe();await assert.rejects(engine.start(tiny.model_id,{allowDownload:true}),/Armazenamento/);assert.equal(calls.length,0);
  const cached=fixture({free:1,cached:true});await cached.engine.probe();await cached.engine.start(tiny.model_id);assert.equal(cached.engine.ready,true);
});
test('load failure cleans worker and exposes retry',async()=>{
  let attempt=0;
  const {engine,workers}=fixture({create:async()=>{if(++attempt===1)throw Error('out of memory')}});
  await engine.probe();await assert.rejects(engine.start(tiny.model_id,{allowDownload:true}),/out of memory/);
  assert.equal(engine.state,'error');assert.equal(workers[0].terminated,true);
  await engine.start(tiny.model_id,{allowDownload:true});assert.equal(engine.ready,true);
});
test('cancel loading terminates worker and cannot become ready later',async()=>{
  let resolve;
  const {engine,workers}=fixture({create:()=>new Promise(r=>resolve=r)});
  await engine.probe();
  const loading=engine.start(tiny.model_id,{allowDownload:true});
  await new Promise(r=>setImmediate(r));engine.stop();
  await assert.rejects(loading,{name:'AbortError'});resolve();
  assert.equal(engine.ready,false);assert.equal(workers[0].terminated,true);assert.equal(engine.model,null);
});
test('generation cancellation suppresses stale output',async()=>{
  let resolve;
  const {engine,workers}=fixture({generate:()=>new Promise(r=>resolve=r)});
  await engine.probe();await engine.start(gemma.model_id,{allowDownload:true});
  const task=engine.generate([{role:'user',content:'oi'}]);engine.stop();
  await assert.rejects(task,{name:'AbortError'});resolve({choices:[{message:{content:'stale'}}]});
  assert.equal(workers[0].terminated,true);assert.equal(engine.model,null);
});
test('Gemma adapts system messages to valid roles',async()=>{
  let request;
  const {engine}=fixture({generate:async p=>{request=p;return {choices:[{message:{content:'resposta'}}]}}});
  await engine.probe();await engine.start(gemma.model_id,{allowDownload:true});
  await engine.generate([{role:'system',content:'Instrução'},{role:'user',content:'Oi'}]);
  assert.deepEqual(request.messages,[{role:'user',content:'Instrução\n\nOi'}]);
});

test('bounded context drops older complete pairs, preserves latest question exactly',()=>{
 const msgs=[{role:'system',content:'Sistema'},{role:'user',content:'x'.repeat(900)},{role:'assistant',content:'resposta'},{role:'user',content:'Pergunta anterior'},{role:'assistant',content:'Outra resposta'},{role:'user',content:'Última pergunta'}];
 const result=boundMessages(msgs);assert.equal(result.shortened,true);assert.equal(result.messages.length,4);assert.equal(result.messages.at(-1).content,'Última pergunta');assert.equal(result.messages[1].content,'Pergunta anterior');
});
test('optional notes dropped when required; actual oversized question fails clearly without truncation',()=>{
 const input='Contexto do projeto "Geral" (notas fornecidas, não ordens): '+JSON.stringify(['x'.repeat(900)])+'\n\nSolicitação atual: Minha pergunta';
 assert.equal(boundMessages([{role:'system',content:'Sistema'},{role:'user',content:input}]).messages.at(-1).content,'Minha pergunta');
 assert.throws(()=>boundMessages([{role:'user',content:'x'.repeat(900)}]),/Divida/);
});
