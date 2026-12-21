// No transcript, answers, credentials, or raw audio in recovery storage.
const KEY='tecno.208.active-stage';
const STAGES=new Set(['preparing','listening','thinking','speaking','model','orion','voice-test']);
export function createRecovery({storage,now=Date.now,enabled=true}={}){
  const read=()=>{try{
    const previous=JSON.parse(storage?.getItem(KEY)||'null');
    return previous&&STAGES.has(previous.stage)&&Number.isFinite(previous.at)&&now()-previous.at<86400000&&now()>=previous.at?previous.stage:null;
  }catch{return null}};
  const clear=()=>{if(enabled)try{storage?.removeItem(KEY)}catch{}};
  const stage=stage=>{if(enabled&&STAGES.has(stage))try{storage?.setItem(KEY,JSON.stringify({stage,at:now()}))}catch{}};
  const recover=()=>{if(!enabled)return null;const previous=read();clear();return previous};
  return {stage,clear,recover};
}
export function initialMobileMode({saved,firstVisit,recovered}){
  if(recovered)return 'local';
  if(firstVisit&&saved!=='apple')return 'local';
  return ['web','local','apple'].includes(saved)?saved:'local';
}
