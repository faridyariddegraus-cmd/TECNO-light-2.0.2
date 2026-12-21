import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRecovery,initialMobileMode} from '../web/recovery.mjs';
import {HybridEngine} from '../web/hybrid-engine.mjs';
const storage=new Map(),adapter={setItem(k,v){storage.set(k,v)},getItem:k=>storage.get(k),removeItem:k=>storage.delete(k)};
test('recovery stores only stage and timestamp and restores protected mode after interruption',()=>{
  const r=createRecovery({storage:adapter,now:()=>1000});
  r.stage('speaking');
  assert.deepEqual(JSON.parse([...storage.values()][0]),{stage:'speaking',at:1000});
  assert.equal(createRecovery({storage:adapter,now:()=>1200}).recover(),'speaking');
  assert.equal(r.recover(),null,'record consumed once');
  assert.equal(initialMobileMode({saved:'web',firstVisit:false,recovered:'speaking'}),'local');
  assert.equal(initialMobileMode({saved:'web',firstVisit:true}),'local');
  assert.equal(initialMobileMode({saved:'apple',firstVisit:true}),'apple');
  assert.equal(initialMobileMode({saved:'web',firstVisit:false}),'web');
});
test('graceful exit clears marker, stale or malformed markers do not prevent normal boot',()=>{
  const r=createRecovery({storage:adapter,now:()=>1000});
  r.stage('thinking');r.clear();assert.equal(r.recover(),null);
  r.stage('model');
  assert.equal(createRecovery({storage:adapter,now:()=>86401001}).recover(),null);
  r.stage('invalid');assert.equal(storage.size,0);
  assert.equal(createRecovery({enabled:true}).recover(),null);
});
test('mobile policy never probes GPU and accepts only the smallest candidate',async()=>{
  let gpuProbes=0, starts=0;
  const model={id:'cpu-smollm2-135m-q8',backend:'cpu',cached:false};
  const engine=new HybridEngine({mobileSafe:true,
    makeGPU:()=>({probe(){gpuProbes++;throw Error('GPU not allowed')},unload(){}}),
    makeCPU:opts=>({ready:false,async probe(){return [model,{id:'cpu-qwen2.5-0.5b-q8',backend:'cpu',cached:true}]},
      async start(id){assert.equal(id,model.id);assert.equal(opts.conservative,true);starts++;return id;},unload(){}})});
  assert.deepEqual(await engine.probe(),[model]);assert.equal(gpuProbes,0);
  await assert.rejects(engine.start('cpu-qwen2.5-0.5b-q8'),/Selecione/);
  await engine.start(model.id);assert.equal(starts,1);
});
