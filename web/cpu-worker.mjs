// CPU/WASM inference worker. The runtime/model URLs are fixed; no chat inference API.
import {getCpuModel,CPU_CACHE,markerURL} from './cpu-catalog.mjs?v=2.1.0-dev.1';
let active=null, generator=null;
const reply=(id,type,fields={})=>self.postMessage({id,type,...fields});
const runtimeURL='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';

function clean(output) {
  const text=output?.[0]?.generated_text;
  if(Array.isArray(text)){
    const message=text.at(-1);
    if(message?.role!=='assistant'||typeof message.content!=='string')throw new Error('O modelo não retornou mensagem do assistente.');
    return message.content.trim();
  }
  if(typeof text==='string')return text.trim();
  throw new Error('Formato de saída do modelo CPU não reconhecido.');
}

// Track model files actually accessed; cache checks do not read the weight data itself.
async function setup(input,id) {
  const model=getCpuModel(input.modelId);
  if(!model||typeof input.allowDownload!=='boolean')throw new Error('Modelo CPU inválido.');
  reply(id,'progress',{text:'Preparando biblioteca de inferência local.'});
  const {env,pipeline}=await import(runtimeURL);
  env.allowLocalModels=false;env.useBrowserCache=false;env.useFS=false;env.useFSCache=false;
  env.useCustomCache=true;
  const cache=await caches.open(CPU_CACHE);
  const accessed=new Set();
  const absolute=key=>new URL(typeof key==='string'?key:key.url,self.location.href).href;
  env.customCache={
    async match(key){const result=await cache.match(key);if(result)accessed.add(absolute(key));return result;},
    async put(key,response){try{await cache.put(key,response);accessed.add(absolute(key));}catch{}}
  };
  env.backends.onnx.wasm.numThreads=1;
  env.backends.onnx.wasm.proxy=false;
  // Single thread supports normal HTTPS hosting without requiring
  // cross-origin isolation. A cache-only start uses the official local_files_only option
  // and blocks fetch outside the pinned runtime CDN, even if an asset was evicted.
  const fetchOriginal=self.fetch.bind(self);
  let initializing=true;
  self.fetch=(resource,init)=>{
    const url=new URL(typeof resource==='string'||resource instanceof URL?resource:resource.url,self.location.href);
    if(!initializing)throw new Error('Rede não permitida durante a inferência CPU.');
    if(!input.allowDownload&&url.host!=='cdn.jsdelivr.net')throw new Error('Arquivos fora do cache; autorize a instalação.');
    return fetchOriginal(resource,init);
  };
  generator=await pipeline('text-generation',model.repository,{
    revision:model.revision,dtype:model.dtype,device:'wasm',
    local_files_only:!input.allowDownload,
    progress_callback:p=>{
      // Raw provider metadata might include public asset paths; report only generic stages.
      const progress=Number.isFinite(p?.progress)?p.progress/100:null;
      reply(id,'progress',{progress,text:p?.status==='progress'?'Baixando arquivos do modelo CPU…':'Preparando modelo CPU…'});
    }
  });
  initializing=false;
  reply(id,'progress',{text:'Verificando uma inferência real no dispositivo.'});
  const test=clean(await generator([{role:'user',content:'Reply with one word: ready.'}],{
    max_new_tokens:8,do_sample:false
  }));
  if(!test)throw new Error('O teste de inferência CPU retornou vazio.');
  // A complete manifest is a fast, positive cache indicator; never mark downloaded just by
  // seeing a progress callback. The subsequent startup still verifies inference with cache-only mode.
  if([...accessed].some(key=>/\.onnx(?:\?|$)/i.test(key))){
    try{await cache.put(markerURL(model.id,self.location.href),new Response(JSON.stringify([...accessed]),{headers:{'Content-Type':'application/json'}}));}catch{}
  }
  return {tested:true};
}
self.addEventListener('message',async event=>{
  const input=event.data,id=input?.id;
  if(!Number.isInteger(id))return;
  if(active!==null){reply(id,'error',{message:'O worker CPU está ocupado.'});return;}
  active=id;
  try{
    if(input.type==='start'&&!generator){reply(id,'result',{value:await setup(input,id)});}
    else if(input.type==='generate'&&generator){
      if(!Array.isArray(input.messages)||!input.messages.length||input.messages.some(m=>!['system','user','assistant'].includes(m.role)||typeof m.content!=='string'))throw new Error('Entrada inválida.');
      const output=await generator(input.messages,{max_new_tokens:input.conservative?48:96,do_sample:false});
      const text=clean(output);
      if(!text)throw new Error('O modelo CPU não gerou texto.');
      reply(id,'result',{value:text});
    }else throw new Error('Operação CPU não reconhecida.');
  }catch(error){reply(id,'error',{message:String(error?.message||error).slice(0,300)});}
  finally{active=null;}
});
