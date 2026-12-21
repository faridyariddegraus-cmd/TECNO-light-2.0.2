import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CPU_CACHE,CPU_MODELS,inspectCpuCache,markerURL} from '../web/cpu-catalog.mjs';
import {CpuEngine} from '../web/cpu-engine.mjs';
import {HybridEngine} from '../web/hybrid-engine.mjs';
import {ModelEngine} from '../web/engine.mjs';
const model=CPU_MODELS[0],base='https://test.example/web/index.html';
const weight=`https://huggingface.co/${model.repository}/resolve/${model.revision}/onnx/model_quantized.onnx`;
const config=`https://huggingface.co/${model.repository}/resolve/${model.revision}/config.json`;
function storage(keys=[]){
  const map=new Map(keys.map(key=>[key,{}]));
  return {map,open:async name=>{assert.equal(name,CPU_CACHE);return {match:async key=>map.get(key),keys:async()=>[...map.keys()].map(url=>({url}))};}};
}
function cpuFixture(cache,{tested=true}={}){
  const requests=[];
  class FakeWorker extends EventTarget{
    terminate(){}
    postMessage(input){requests.push(input);queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data:{id:input.id,type:'result',value:{tested}}})));}
  }
  const cpu=new CpuEngine({environment:{supported:()=>true,secure:true,cache,base,createWorker:()=>new FakeWorker()}});
  return {cpu,requests};
}
test('CPU recovery recognizes only own exact pinned weight; partial cache is not verified',async()=>{
  const cache=storage([weight,config]);
  assert.equal(await inspectCpuCache(cache,model.id,base),'recoverable');
  assert.equal(await inspectCpuCache(cache,CPU_MODELS[1].id,base),'missing');
  const unrelated=storage([weight.replace(model.revision,'main'),weight.replace('huggingface.co','example.net')]);
  assert.equal(await inspectCpuCache(unrelated,model.id,base),'missing');
  cache.map.set(markerURL(model.id,base),{json:async()=>[weight,config]});
  assert.equal(await inspectCpuCache(cache,model.id,base),'verified');
});
test('interrupted CPU download can be tested locally without new model downloads',async()=>{
  const {cpu,requests}=cpuFixture(storage([weight,config]));
  const models=await cpu.probe();
  assert.equal(models[0].cached,false);assert.equal(models[0].recoverable,true);
  await cpu.start(model.id,{tryIncompleteCache:true,allowDownload:false});
  assert.equal(requests[0].allowDownload,false);assert.equal(cpu.ready,true);
  await cpu.unload();
});
test('partial cache never becomes ready without positive inference test',async()=>{
  const {cpu}=cpuFixture(storage([weight]),{tested:false});
  await cpu.probe();await assert.rejects(cpu.start(model.id,{tryIncompleteCache:true}),/inferência real/);
  assert.equal(cpu.ready,false);
});
test('hybrid recovery never silently replaces a requested unsupported Gemma',async()=>{
  const starts=[];
  const engine=new HybridEngine({mobileSafe:true,makeGPU:()=>({}),makeCPU:()=>({ready:false,async probe(){return [{...model,cached:false,recoverable:true}];},async start(id,opts){starts.push({id,opts});return id;}})});
  await assert.rejects(engine.recoverCached('gemma3-1b-it-q4f16_1-MLC'),/perfil protegido/);
  assert.equal(starts.length,0);
  assert.equal(await engine.recoverCached(model.id),model.id);
  assert.deepEqual(starts,[{id:model.id,opts:{allowDownload:false,tryIncompleteCache:true}}]);
});
test('GPU start communicates default-deny model-fetch policy even if download is allowed but cache exists',async()=>{
  const requests=[];const id='gemma3-1b-it-q4f16_1-MLC';const worker=new EventTarget();worker.terminate=()=>{};worker.postMessage=m=>requests.push(m);
  const engine=new ModelEngine({environment:{secure:true,navigator:{gpu:{requestAdapter:async()=>({features:[]})}},loadLibrary:async()=>({prebuiltAppConfig:{model_list:[{model_id:id,vram_required_MB:700}]},hasModelInCache:async()=>true,CreateWebWorkerMLCEngine:async()=>({chat:{completions:{create:async()=>({choices:[{message:{content:'pronto'}}]})}}})}),createWorker:()=>worker}});
  await engine.probe();await engine.start(id,{allowDownload:true});
  assert.deepEqual(requests,[{type:'tecno-cache-policy',allowDownload:false}]);
  assert.equal(engine.ready,true);
});
