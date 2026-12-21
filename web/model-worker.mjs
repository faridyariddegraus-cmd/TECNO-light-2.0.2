// Run computation outside UI thread. Pinned runtime, no API keys or remote inference.
import { WebWorkerMLCEngineHandler } from 'https://esm.sh/@mlc-ai/web-llm@0.2.89?bundle';
const handler = new WebWorkerMLCEngineHandler();
// Policy messages precede the engine's initialization messages. The fixed ESM
// runtime is a separate dependency; no model fetch through worker fetch is
// allowed on a cache-only start, even if a previously verified file vanished.
const nativeFetch=self.fetch.bind(self);
let allowDownload=false, policySet=false;
self.fetch=(resource,options)=>{
  if(!allowDownload)throw new Error('Cache local incompleto; não foi autorizado novo download do modelo.');
  return nativeFetch(resource,options);
};
self.onmessage = event => {
  if(event.data?.type==='tecno-cache-policy'){
    if(!policySet){allowDownload=event.data.allowDownload===true;policySet=true;}
    return;
  }
  handler.onmessage(event);
};
