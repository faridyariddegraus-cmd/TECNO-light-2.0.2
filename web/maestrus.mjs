// MAESTRUS LIGHT: a single, explicit N0/N1 routing path for voice AND text.
// It does not simulate missing N2/N3/N4 engines or grant tools to profiles.
import {localCommand,localReply} from './local-tools.mjs?v=2.0.9';
import {buildMessages,routeAgent,AGENTS} from './memory.mjs?v=2.0.9';
export class MaestrusLight{
 constructor({engine,memory,getMode,getAgent=()=>memory.state.selectedAgent,mobileSafe=false,onRoute=()=>{}}){
  Object.assign(this,{engine,memory,getMode,getAgent,mobileSafe,onRoute});
 }
 get ready(){return this.getMode()==='local'||this.getMode()==='web'&&this.engine.ready}
 readyFor(input){const mode=this.getMode();return mode!=='apple'&&(!!localCommand(input)||this.ready||this.mobileSafe&&mode==='web')}
 makeMessages(input){
  return this.getMode()==='web'&&this.engine.ready&&!localCommand(input)?
   buildMessages(input,this.memory.state,{agentId:this.getAgent()}):[{role:'user',content:input}];
 }
 async generate(messages,{input}={}){
  const raw=String(input??messages.at(-1)?.content??'').trim(),mode=this.getMode();
  if(mode==='apple')throw Error('O fluxo manual de Atalhos não é um motor direto.');
  if(localCommand(raw)){
   this.onRoute({level:'N0',label:'Comando local · sem IA generativa'});
   return localReply(raw,this.memory);
  }
  if(mode==='web'&&this.engine.ready){
   const agentId=routeAgent(raw,this.getAgent()),profile=AGENTS.find(a=>a.id===agentId);
   this.onRoute({level:'N1',agentId,label:'Modelo local'+(profile?.special?' · perfil consultivo '+agentId:'')});
   return this.engine.generate(messages);
  }
  if(mode==='local'||this.mobileSafe&&mode==='web'){
   this.onRoute({level:'N0',label:'IA generativa ainda indisponível · utilidades locais'});
   return localReply(raw,this.memory);
  }
  throw Error('Prepare um modelo de IA antes de conversar.');
 }
 stop(){if(this.getMode()==='web')this.engine.stop();}
}
