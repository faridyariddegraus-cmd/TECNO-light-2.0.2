import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync, existsSync} from 'node:fs';
import vm from 'node:vm';

const read = name => readFileSync(new URL('../web/' + name, import.meta.url));
const sw = read('sw.js').toString('utf8');
const assets = ['index.html', 'index.html?v=2.1.0-dev.1', 'style.css', 'style.css?v=2.1.0-dev.1', 'main.js', 'main.js?v=2.1.0-dev.1', 'engine.mjs', 'hybrid-engine.mjs', 'hybrid-engine.mjs?v=2.1.0-dev.1', 'cpu-engine.mjs', 'cpu-engine.mjs?v=2.1.0-dev.1', 'cpu-catalog.mjs', 'cpu-catalog.mjs?v=2.1.0-dev.1', 'cpu-worker.mjs', 'cpu-worker.mjs?v=2.1.0-dev.1', 'model-worker.mjs', 'voice.mjs', 'voice.mjs?v=2.1.0-dev.1', 'orion.mjs', 'orion.mjs?v=2.1.0-dev.1', 'orion-worker.mjs', 'orion-worker.mjs?v=2.1.0-dev.1',
  'memory.mjs', 'memory.mjs?v=2.1.0-dev.1', 'vault.mjs', 'turn.mjs', 'turn.mjs?v=2.1.0-dev.1', 'apple-shortcut.mjs', 'apple-shortcut.mjs?v=2.1.0-dev.1', 'local-tools.mjs', 'local-tools.mjs?v=2.1.0-dev.1', 'pwa.mjs', 'maestrus.mjs', 'maestrus.mjs?v=2.1.0-dev.1', 'essential-voice.mjs', 'essential-voice.mjs?v=2.1.0-dev.1', 'recovery.mjs', 'recovery.mjs?v=2.1.0-dev.1', 'manifest.webmanifest',
  'icon.svg', 'icon-192.png', 'icon-512.png'];

test('manifest uses installable relative subpath and actual icon dimensions', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  const scope = 'https://example.test/TECNO-light-2.0.2/web/';
  for (const key of ['id','scope']) {
    assert.equal(new URL(manifest[key],scope).href,scope);
  }
  assert.equal(new URL(manifest.start_url,scope).href,scope+'index.html?v=2.1.0-dev.1');
  assert.equal(manifest.display,'standalone');
  for (const dimension of [192,512]) {
    const icon=manifest.icons.find(i => i.sizes===dimension+'x'+dimension);
    assert.equal(icon.type,'image/png');
    const png=read(icon.src);
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16),dimension);
    assert.equal(png.readUInt32BE(20),dimension);
  }
  assert.match(read('icon.svg').toString(), /<svg\b/);
});
test('all shell assets exist and the page advertises the manifest', () => {
  for (const file of assets) assert.ok(existsSync(new URL('../web/'+file, import.meta.url)), file);
  const html=read('index.html').toString();
  assert.match(html,/src="\.\/main\.js\?v=2\.1\.0-dev\.1"/);
  assert.match(html,/rel=["']manifest["'][^>]*href=["']\.\/manifest\.webmanifest["']/i);
  assert.match(html,/rel=["']apple-touch-icon["'][^>]*href=["']\.\/icon-192\.png["']/i);
});

function harness({failAsset,seed=[]}={}) {
  const scope='https://example.test/TECNO-light-2.0.2/web/';
  const prefix='tecno-light-202-shell:'+scope+':';
  const events=new Map();
  const data=new Map(seed.map(k=>[k,new Map()]));
  const precached=[], network=[];
  let claims=0;
  const caches={
    async open(key) {
      if (!data.has(key)) data.set(key,new Map());
      const cache=data.get(key);
      return {
        async addAll(requests) {
          if (failAsset && requests.some(r=>r.url.endsWith(failAsset))) throw Error('asset missing');
          for (const req of requests) {
            precached.push(req);
            cache.set(req.url, `cached ${req.url}`);
          }
        },
        async match(url){return cache.get(url);}
      };
    },
    async keys(){return [...data.keys()]},
    async delete(key){return data.delete(key)}
  };
  vm.runInNewContext(sw,{
    self:{
      registration:{scope},
      clients:{async claim(){claims++}},
      addEventListener(type,fn){events.set(type,fn)}
    },
    caches, Request, URL,
    fetch:async req=>{network.push(req);return 'network '+req.url}
  });
  return {
    scope, prefix, data, precached, network, claims:()=>claims,
    async lifecycle(type){let promise;events.get(type)({waitUntil(p){promise=p}});return await promise},
    async request(path,{mode='same-origin',method='GET',headers={}}={}){
      let response;
      events.get('fetch')({
        request:{url:new URL(path,scope).href,mode,method,headers:new Headers(headers)},
        respondWith(p){response=p}
      });
      return await response
    }
  };
}
test('install atomically caches only known public files without credentials',async()=>{
  const w=harness();
  await w.lifecycle('install');
  assert.deepEqual(w.precached.map(r=>r.url).sort(),assets.map(f=>w.scope+f).sort());
  for(const req of w.precached){
    assert.equal(req.credentials,'omit');
    assert.equal(req.mode,'same-origin');
    assert.equal(req.redirect,'error');
    assert.equal(req.cache,'reload');
  }
  assert.equal(await w.request('./',{mode:'navigate'}),'cached '+w.scope+'index.html');
  assert.equal(await w.request('index.html',{mode:'navigate'}),'cached '+w.scope+'index.html');
  assert.equal(await w.request('index.html?v=2.1.0-dev.1',{mode:'navigate'}),'cached '+w.scope+'index.html?v=2.1.0-dev.1');
  assert.equal(await w.request('main.js'),'cached '+w.scope+'main.js');
  for(const name of assets.filter(n=>n.includes('?v='))) assert.equal(await w.request(name),'cached '+w.scope+name);
});
test('never intercept external model, user data, arbitrary queries, non-GET or auth',async()=>{
  const w=harness();
  await w.lifecycle('install');
  for(const path of ['https://huggingface.co/model.bin','model.bin','private.json','main.js?secret=abc','../index.html']) {
    assert.equal(await w.request(path),undefined,path);
  }
  assert.equal(await w.request('private',{mode:'navigate'}),undefined);
  assert.equal(await w.request('main.js',{method:'POST'}),undefined);
  assert.equal(await w.request('main.js',{headers:{authorization:'Bearer test'}}),undefined);
  assert.equal(await w.request('main.js',{headers:{range:'bytes=0-10'}}),undefined);
  assert.equal(w.network.length,0);
});
test('activation removes old app cache only within exact namespace and scope',async()=>{
  const base='https://example.test/TECNO-light-2.0.2/web/';
  const old='tecno-light-202-shell:'+base+':old';
  const different='tecno-light-202-shell:https://example.test/another/web/:old';
  const oldApp='tecno-light-shell:'+base+':old';
  const w=harness({seed:[old,different,oldApp]});
  await w.lifecycle('install');
  await w.lifecycle('activate');
  assert.ok(!w.data.has(old));
  assert.ok(w.data.has(different));
  assert.ok(w.data.has(oldApp));
  assert.equal(w.claims(),1);
});
test('failed install removes incomplete cache and preserves previous version',async()=>{
  const old='tecno-light-202-shell:https://example.test/TECNO-light-2.0.2/web/:old';
  const w=harness({seed:[old],failAsset:'main.js'});
  await assert.rejects(w.lifecycle('install'),/asset missing/);
  assert.deepEqual([...w.data.keys()],[old]);
  assert.equal(w.claims(),0);
});
test('eviction recovery retrieves known asset without credentials and does not cache it',async()=>{
  const w=harness();
  await w.lifecycle('install');
  const cache=[...w.data.values()][0];
  const url=w.scope+'style.css';
  cache.delete(url);
  assert.equal(await w.request('style.css'),'network '+url);
  assert.equal(w.network[0].credentials,'omit');
  assert.equal(cache.has(url),false);
});

test('registration reports only shell readiness and does not force pending updates',async()=>{
  const {registerPWA}=await import('../web/pwa.mjs');
  const descriptors={
    navigator:Object.getOwnPropertyDescriptor(globalThis,'navigator'),
    isSecureContext:Object.getOwnPropertyDescriptor(globalThis,'isSecureContext')
  };
  const report=[];
  let registerArgs;
  const registration=new EventTarget();
  registration.waiting={state:'installed'};
  registration.active={state:'activated'};
  const serviceWorker=Object.assign(new EventTarget(),{
    controller:{state:'activated'},
    async register(...args){registerArgs=args;return registration}
  });
  try {
    Object.defineProperty(globalThis,'navigator',{value:{serviceWorker},configurable:true});
    Object.defineProperty(globalThis,'isSecureContext',{value:true,configurable:true});
    assert.equal(await registerPWA({onStatus:m=>report.push(m)}),registration);
    assert.match(registerArgs[0].href,/\/web\/sw\.js$/);
    assert.match(registerArgs[1].scope,/\/web\/$/);
    assert.equal(registerArgs[1].updateViaCache,'none');
    assert.match(report.at(-1),/Atualização pronta/);
    registration.waiting=null;
    serviceWorker.dispatchEvent(new Event('controllerchange'));
    assert.match(report.at(-1),/Modelo e voz precisam de validação separada/);
  } finally {
    for(const [key,descriptor] of Object.entries(descriptors)){
      if(descriptor) Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  }
});
