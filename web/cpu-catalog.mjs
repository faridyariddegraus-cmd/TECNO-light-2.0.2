// Reviewed ONNX weights. All downloads require explicit user approval.
// Size figures are the main q8 ONNX file, not total download or peak RAM.
export const CPU_MODELS = Object.freeze([
  Object.freeze({
    id: 'cpu-smollm2-135m-q8', label: 'SmolLM2 135M · CPU · ~137 MB · inglês prioritário',
    repository: 'HuggingFaceTB/SmolLM2-135M-Instruct', revision: 'a91318be21aeaf0879874faa161dcb40c68847e9',
    downloadMB: 137, backend: 'cpu', dtype: 'q8', language: 'English-first; Português não validado',
    license: 'Apache-2.0'
  }),
  Object.freeze({
    id: 'cpu-qwen2.5-0.5b-q8', label: 'Qwen2.5 0.5B · CPU · ~512 MB · multilíngue',
    repository: 'onnx-community/Qwen2.5-0.5B-Instruct', revision: '516c8d04add8a80c5228f32102b57953b8d421a9',
    downloadMB: 512, backend: 'cpu', dtype: 'q8', language: 'Multilíngue, inclui português',
    license: 'Apache-2.0 (modelo de origem)'
  })
]);
export const CPU_CACHE = 'tecno-light-207-cpu-models-v1';
export function getCpuModel(id) { return CPU_MODELS.find(model => model.id === id); }
export function markerURL(id, base = globalThis.location?.href) {
  return new URL('./__tecno_cpu_verified__/' + encodeURIComponent(id), base).href;
}
export async function modelIsCached(storage,id,base) {
  if (!storage || !getCpuModel(id)) return false;
  try {
    const cache = await storage.open(CPU_CACHE);
    const marker = await cache.match(markerURL(id,base));
    if (!marker) return false;
    const keys = await marker.json();
    if (!Array.isArray(keys) || !keys.some(key => typeof key==='string' && /\.onnx(?:\?|$)/i.test(key))) return false;
    for (const key of keys) {
      if (typeof key !== 'string' || (!await cache.match(key))) return false;
    }
    return true;
  } catch { return false; }
}


// A completed marker is written only after inference. A previous interrupted
// installation may nevertheless have usable weights in the original cache.
// Inspect only our own cache and this exact pinned model revision; never scan
// other origins/applications or treat the existence of a weight as readiness.
export async function inspectCpuCache(storage,id,base) {
  if (await modelIsCached(storage,id,base)) return 'verified';
  const model=getCpuModel(id);
  if (!storage || !model) return 'missing';
  try {
    const cache=await storage.open(CPU_CACHE);
    if (typeof cache.keys!=='function') return 'unknown';
    const prefix=`/${model.repository}/resolve/${model.revision}/`;
    const keys=await cache.keys();
    const weightFound=keys.some(key=>{
      try {
        const url=new URL(typeof key==='string'?key:key.url);
        return url.protocol==='https:'&&url.hostname==='huggingface.co'&&url.pathname.startsWith(prefix)&&/\.onnx$/i.test(url.pathname);
      } catch { return false; }
    });
    return weightFound?'recoverable':'missing';
  } catch { return 'unknown'; }
}
