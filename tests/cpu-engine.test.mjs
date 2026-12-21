import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {CpuEngine} from '../web/cpu-engine.mjs';
import {HybridEngine} from '../web/hybrid-engine.mjs';
import {CPU_MODELS,markerURL,modelIsCached} from '../web/cpu-catalog.mjs';
const base='https://tecno.example/web/index.html',model=CPU_MODELS[0];
const weight='https://huggingface.co/example/model_quantized.onnx';
const config='https://huggingface.co/example/config.json';
function setup({known=false,complete=true,workerMode='normal',storageCapacity=1e9}={}){
  const map=new Map();
  if(known){
    map.set(markerURL(model.id,base),{json:async()=>[weight,config]});
    map.set(weight,{});
    if(complete)map.set(config,{});
  }
  const cache={open:async()=>({match:async key=>map.get(key)})};
  const workers=[],sent=[],states=[];
  class FakeWorker extends EventTarget{
    terminate(){this.terminated=true;}
    postMessage(message){
      sent.push(message);
      if(workerMode==='never'||(workerMode==='delayGenerate'&&message.type==='generate'))return;
      queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data:{id:message.id,type:'result',value:message.type==='start'?{tested:workerMode!=='untested'}:'Resposta local'} })));
    }
  }
  const engine=new CpuEngine({environment:{
    navigator:{storage:{estimate:async()=>({quota:storageCapacity,usage:0})}},
    supported:()=>true,secure:true,base,cache,
    createWorker:()=>{const worker=new FakeWorker();workers.push(worker);return worker;}
  },onStatus:(state,detail)=>states.push({state,detail})});
  return {engine,workers,sent,states,cache,map};
}
test('CPU detection does not start a worker or download; missing weights require explicit approval',async()=>{
  const {engine,workers,sent}=setup();
  const models=await engine.probe();
  assert.equal(models.length,2);assert.equal(models[0].cached,false);
  assert.equal(models[0].downloadMB,137);
  assert.equal(workers.length,0);
  await assert.rejects(engine.start(model.id,{allowDownload:false}),/Autorize/);
  assert.deepEqual(sent,[]);assert.equal(workers.length,0);assert.equal(engine.ready,false);
});
test('partial cache is not considered verified and cannot auto-download',async()=>{
  const {engine,cache}=setup({known:true,complete:false});
  assert.equal(await modelIsCached(cache,model.id,base),false);
  await engine.probe();
  await assert.rejects(engine.start(model.id),/Autorize/);
});
test('complete cache starts with explicit cache-only message and local generation',async()=>{
  const {engine,workers,sent}=setup({known:true});
  assert.equal((await engine.probe())[0].cached,true);
  await engine.start(model.id,{allowDownload:false});
  assert.equal(engine.ready,true);assert.equal(engine.model,model.id);
  assert.equal(sent[0].allowDownload,false);
  assert.equal(await engine.generate([{role:'user',content:'Olá'}]),'Resposta local');
  assert.equal(sent[1].type,'generate');
  await engine.unload();
  assert.equal(engine.ready,false);assert.equal(workers[0].terminated,true);
});
test('explicit approval propagates, but worker still must confirm a real inference',async()=>{
  const {engine,sent,workers}=setup({workerMode:'untested'});
  await engine.probe();
  await assert.rejects(engine.start(model.id,{allowDownload:true}),/inferência real/);
  assert.equal(sent[0].allowDownload,true);
  assert.equal(engine.ready,false);assert.equal(workers[0].terminated,true);
});
test('CPU storage constraint prevents a model start before download',async()=>{
  const {engine,workers}=setup({storageCapacity:100e6});
  await engine.probe();
  await assert.rejects(engine.start(model.id,{allowDownload:true}),/Armazenamento insuficiente/);
  assert.equal(workers.length,0);
});
test('stop while querying cache prevents subsequent worker and download',async()=>{
  const {engine,workers}=setup();
  await engine.probe();
  const result=engine.start(model.id,{allowDownload:true});
  engine.stop();
  await assert.rejects(result,{name:'AbortError'});
  assert.equal(workers.length,0);assert.equal(engine.state,'idle');
});
test('stop while worker is loading: terminates worker and rejects pending request',async()=>{
  const {engine,workers}=setup({workerMode:'never'});
  await engine.probe();
  const result=engine.start(model.id,{allowDownload:true});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(workers.length,1);
  engine.stop();
  await assert.rejects(result,{name:'AbortError'});
  assert.equal(workers[0].terminated,true);assert.equal(engine.ready,false);
});
test('stop while generating: suppresses stale response, terminates worker',async()=>{
  const {engine,workers,sent}=setup({workerMode:'delayGenerate'});
  await engine.probe();
  await engine.start(model.id,{allowDownload:true});
  const task=engine.generate([{role:'user',content:'Olá'}]);
  engine.stop();
  workers[0].dispatchEvent(new MessageEvent('message',{data:{id:sent.at(-1).id,type:'result',value:'Atrasada'}}));
  await assert.rejects(task,{name:'AbortError'});
  assert.equal(engine.ready,false);assert.equal(workers[0].terminated,true);
});
test('hybrid engine exposes CPU if GPU probe fails, routes only deliberately selected model',async()=>{
  const events=[];
  function backend(name,options,fail=false){
    return {ready:false,model:null,async probe(){if(fail)throw new Error('no WebGPU');return [{id:name,backend:name}];},
      async start(id,opts){events.push([name,id,opts]);this.ready=true;this.model=id;options.onStatus('ready','ok');return id;},
      async generate(){return name;},async unload(){this.ready=false;options.onStatus('idle','ok');},
      stop(){this.ready=false;options.onStatus('idle','ok');}};
  }
  const engine=new HybridEngine({makeGPU:opts=>backend('gpu',opts,true),makeCPU:opts=>backend('cpu',opts)});
  assert.deepEqual((await engine.probe()).map(m=>m.id),['cpu']);
  assert.deepEqual(events,[]);
  await engine.start('cpu',{allowDownload:true});
  assert.equal(engine.ready,true);assert.equal(await engine.generate([{role:'user',content:'teste'}]),'cpu');
  assert.deepEqual(events,[['cpu','cpu',{allowDownload:true}]]);
  await engine.unload();assert.equal(engine.ready,false);
});
test('CPU worker explicitly selects WASM, q8 config, cache-only mode and pinned CDN; no remote inference API',async()=>{
  const source=await readFile(new URL('../web/cpu-worker.mjs',import.meta.url),'utf8');
  assert.match(source,/transformers@3\.8\.1/);
  assert.match(source,/device:'wasm'/);
  assert.match(source,/local_files_only:!input.allowDownload/);
  assert.match(source,/if\(!initializing\)throw/);
  assert.doesNotMatch(source,/api[-.]inference|chat\/completions|api[_-]?key/i);
  assert.ok(CPU_MODELS.every(m=>/^[a-f0-9]{40}$/.test(m.revision)));
});
