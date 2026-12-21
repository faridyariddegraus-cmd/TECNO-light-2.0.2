// Isolate the third-party TTS runtime from the UI and its project memory.
import {ORION_RUNTIME,ORION_MODEL} from './orion.mjs?v=2.1.0-dev.1';
let runtime;
const library=()=>runtime??=import(ORION_RUNTIME);
self.onmessage=async({data})=>{
 const {id,method,args=[]}=data??{};
 if(!Number.isInteger(id)||!['stored','download','predict'].includes(method))return;
 try{
  const lib=await library();
  if(typeof lib[method]!=='function')throw Error('Runtime ORIÓN incompatível.');
  let result;
  if(method==='stored')result=await lib.stored();
  else if(method==='download'){
   if(args[0]!==ORION_MODEL)throw Error('Modelo não autorizado.');
   await lib.download(ORION_MODEL,p=>self.postMessage({id,progress:{loaded:Number(p?.loaded),total:Number(p?.total)}}));
   result=true;
  }else{
   if(args[0]?.voiceId!==ORION_MODEL||typeof args[0]?.text!=='string'||args[0].text.length>2200)throw Error('Entrada de voz inválida.');
   result=await lib.predict(args[0]);
  }
  self.postMessage({id,result});
 }catch(e){self.postMessage({id,error:String(e?.message||e).slice(0,300)})}
};
