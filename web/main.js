import {ModelEngine} from './engine.mjs';
import {Voice} from './voice.mjs';
import {Memory, AGENTS, buildMessages} from './memory.mjs';
import {TurnController} from './turn.mjs';
import {registerPWA} from './pwa.mjs';
const $=id=>document.getElementById(id);
const get=key=>{try{return localStorage.getItem('tecno.203.'+key)}catch{return null}};
const put=(key,value)=>{try{localStorage.setItem('tecno.203.'+key,value);return true}catch{return false}};
const set=(id,value)=>{if($(id))$(id).textContent=value};
const enable=(id,value)=>{if($(id))$(id).disabled=!value};
function status(state,message){set('status',message);if($('orb'))$('orb').dataset.state=state}
const memory=new Memory();
const voice=new Voice({onStatus:()=>queueMicrotask(updateButtons)});
const engine=new ModelEngine({
 onStatus:(state,detail)=>{
  set('engineInfo',typeof detail==='string'?detail:state);
  if(!turn?.active)status(state,typeof detail==='string'?detail:state);
  updateButtons();
 },
 onProgress:p=>set('progress',p.text||Math.round((p.progress||0)*100)+'%')
});
let models=[], changing=false, memoryBusy=false, turn;
function options(){return {allowNetwork:!!$('allowNetwork').checked,voiceURI:$('voice').value,rate:Number($('rate').value)}}
function updateButtons(){
 const active=!!turn?.active, loading=changing||['loading','probing','stopping'].includes(engine.state);
 enable('load',!active&&!loading&&models.length>0&&!engine.ready);
 enable('engine',!active&&!loading&&!engine.ready);
 enable('modelCancel',loading||engine.ready);
 enable('send',!active&&!loading&&!memoryBusy);
 enable('listen',!active&&!loading&&!memoryBusy&&voice.diagnostics().recognition);
 enable('stop',active||voice.speaking||voice.listening);
 enable('finish',active&&voice.listening);
 enable('preview',!active);
 enable('readReply',!active&&!!$('reply').value);
 enable('agent',!active&&!memoryBusy);enable('project',!active&&!memoryBusy);
 enable('addProject',!active&&!memoryBusy);enable('lock',!active&&!memoryBusy);enable('unlock',!active&&!memoryBusy&&!memory.unlocked);enable('clear',!active&&!memoryBusy);enable('addNote',!active&&!memoryBusy);for(const el of $('notes')?.querySelectorAll?.('button')||[])el.disabled=active||memoryBusy;
}
turn=new TurnController({engine,voice,options,
 makeMessages:input=>buildMessages(input,memory,{agentId:$('agent').value}),
 onStatus:(s,m)=>{status(s,m);queueMicrotask(updateButtons)},
 onTranscript:text=>$('transcript').value=text,
 onReply:text=>{$('reply').value=text;updateButtons()},
 onAnswer:async (user,answer)=>{memory.addTurn(user,answer);await memory.save();renderMemory()}
});
function run(o){if(memoryBusy)return;voice.stop();const p=turn.run(o);updateButtons();p.finally(updateButtons)}
function showError(e){status('error',String(e?.message||e));updateButtons()}
function renderVoices(){
 const selected=$('voice').value||get('voice');
 const voices=voice.listVoices().filter(v=>v.localService||$('allowNetwork').checked);
 $('voice').replaceChildren(new Option('Automática (português)',''));
 for(const v of voices)$('voice').add(new Option(v.name+' · '+v.lang+(v.localService?' · local':' · pode usar rede'),v.voiceURI));
 if(voices.some(v=>v.voiceURI===selected))$('voice').value=selected;
 const d=voice.diagnostics();
 set('voiceStatus','Reconhecimento: '+(d.recognition?'detectado':'indisponível')+' · Vozes locais: '+d.localVoices.length);
 set('audioInfo','Síntese: '+(d.synthesis?'detectada':'indisponível')+' · Reconhecimento local: '+(d.localRecognition?'detectado, sujeito à disponibilidade do idioma':'não confirmado'));
}
voice.onVoicesChanged(renderVoices);
$('allowNetwork').checked=false;
$('allowNetwork').onchange=()=>{renderVoices();set('voiceStatus',$('allowNetwork').checked?'Você autorizou o navegador a usar reconhecimento/síntese pela rede nesta sessão.':'Modo de voz local obrigatório.')};
$('voice').onchange=()=>put('voice',$('voice').value);
$('rate').value=get('rate')||'1';
$('rate').oninput=()=>{set('rateLabel',$('rate').value);put('rate',$('rate').value)};
$('autoload').checked=get('autoload')!=='no';
$('autoload').onchange=()=>put('autoload',$('autoload').checked?'yes':'no');
async function preview(text){if(turn.active)return;try{await voice.speak(text,options());set('audioResult','Síntese concluída. Confirme se ouviu a voz.')}catch(e){set('audioResult','Falha de voz: '+e.message)}}
$('preview').onclick=()=>preview('Olá. Sou o TECNO LIGHT. Este é o teste independente da minha voz.');
$('speechTest').onclick=$('preview').onclick;
$('readReply').onclick=()=>preview($('reply').value);
$('toneTest').onclick=async()=>{let ctx;try{const C=window.AudioContext||window.webkitAudioContext;ctx=new C();await ctx.resume();const o=ctx.createOscillator(),g=ctx.createGain();o.connect(g);g.connect(ctx.destination);g.gain.value=.08;o.frequency.value=440;o.start();o.stop(ctx.currentTime+.35);o.onended=()=>ctx.close();set('audioResult','Tom enviado. Confirme se ouviu.')}catch(e){set('audioResult','Falha: '+e.message);ctx?.close().catch(()=>{})}};
$('listen').onclick=()=>run({continuous:true});
$('send').onclick=()=>run({text:$('transcript').value});
$('finish').onclick=()=>voice.finishListening();
$('stop').onclick=()=>{turn.stop();updateButtons()};
function renderMemory(){
 $('agent').replaceChildren(...AGENTS.map(a=>new Option(a.label,a.id)));
 $('agent').value=memory.state.selectedAgent;
 const a=AGENTS.find(a=>a.id===$('agent').value);
 set('agentInfo',a?.description||'');
 $('project').replaceChildren(...memory.state.projects.map(p=>new Option(p.name,p.id)));
 $('project').value=memory.state.activeProjectId;
 $('notes').replaceChildren(...memory.notes.map(n=>{const li=document.createElement('div');const content=document.createElement('span');content.textContent=n.text;const remove=document.createElement('button');remove.type='button';remove.textContent='Excluir';remove.disabled=!!turn?.active||memoryBusy;remove.onclick=()=>changeMemory(()=>memory.removeNote(n.id));li.append(content,remove);return li}));
 set('memoryStatus',memory.unlocked?'Cofre desbloqueado; alterações salvas localmente.':memory.existingVault?'Cofre bloqueado; dados novos apenas nesta sessão.':'Memória de sessão; ative o cofre para persistir.');
 updateButtons();
}
async function changeMemory(fn){if(turn.active||memoryBusy)return;memoryBusy=true;updateButtons();try{fn();await memory.save();renderMemory()}catch(e){showError(e)}finally{memoryBusy=false;updateButtons()}}
$('agent').onchange=()=>changeMemory(()=>memory.setAgent($('agent').value));
$('project').onchange=()=>changeMemory(()=>{memory.selectProject($('project').value);$('reply').value='';$('transcript').value=''});
$('addProject').onclick=()=>changeMemory(()=>{memory.addProject($('newProject').value);$('newProject').value='';$('reply').value='';$('transcript').value=''});
$('addNote').onclick=()=>changeMemory(()=>{memory.addNote($('note').value);$('note').value=''});
$('clear').onclick=()=>{if(confirm('Apagar o histórico deste projeto?'))changeMemory(()=>{memory.clearHistory();$('reply').value='';$('transcript').value=''})};
$('unlock').onclick=async()=>{if(turn.active||memoryBusy)return;if(memory.existingVault&&!confirm('Abrir o cofre substituirá a memória temporária desta sessão. Continuar?'))return;memoryBusy=true;updateButtons();try{await memory.unlock($('passphrase').value);$('transcript').value='';$('reply').value='';renderMemory()}catch(e){showError(e)}finally{$('passphrase').value='';memoryBusy=false;updateButtons()}};
$('lock').onclick=()=>{if(turn.active||memoryBusy)return;memory.lock();$('passphrase').value='';$('reply').value='';$('transcript').value='';$('note').value='';renderMemory()};
async function probe(){
 changing=true;updateButtons();
 try{models=await engine.probe();$('engine').replaceChildren(...models.map(m=>new Option(m.label+(m.estimatedMB?' · ~'+m.estimatedMB+' MB VRAM':''),m.id)));
  if(!models.length){$('engine').replaceChildren(new Option('Nenhum modelo compatível',''));set('engineInfo','Nenhum modelo compatível confirmado.');return}
  const last=get('approvedModel');if(models.some(m=>m.id===last))$('engine').value=last;
  set('engineInfo','Escolha um modelo. A estimativa indica memória de GPU, não tamanho de download. O primeiro download pode ser grande.');
 }catch(e){models=[];$('engine').replaceChildren(new Option('Nenhum modelo disponível',''));set('engineInfo',e.message);showError(e)}finally{changing=false;updateButtons()}
}
async function load(auto=false){
 if(changing||engine.ready)return;
 const id=$('engine').value;if(!models.some(m=>m.id===id))return;
 if(auto&&(get('approvedModel')!==id||get('autoload')!=='yes'))return;
 let allowDownload=false;
 if(!auto){if(!confirm('Autorizar download dos arquivos deste modelo? Pode consumir bastante armazenamento e dados. Use Wi-Fi.'))return;allowDownload=true;put('approvedModel',id);put('autoload',$('autoload').checked?'yes':'no')}
 // On later visits only restore a cached model; never silently download again after eviction.
 changing=true;updateButtons();
 try{await engine.start(id,{allowDownload});status('idle','Modelo pronto: '+id);set('progress','Inicialização concluída.');}
 catch(e){set('progress',e.message);showError(e)}
 finally{changing=false;updateButtons()}
}
$('load').onclick=()=>load(false);
$('engine').onchange=()=>set('progress','Seleção alterada. Autorize o download para iniciar.');
$('modelCancel').onclick=async()=>{turn.stop();try{await engine.unload();status('idle','Modelo descarregado.')}catch(e){showError(e)}finally{changing=false;updateButtons()}};
$('refresh').onclick=()=>{if(!turn.active&&!engine.ready)probe();renderVoices();diagnose()};
if($('installSpeech'))$('installSpeech').onclick=async()=>{if(!confirm('Autorizar download do pacote de reconhecimento de fala em português, se disponível?'))return;try{const ok=await voice.installLocalRecognition();set('audioResult',ok?'Pacote instalado. Faça um teste de fala.':'O navegador não confirmou a instalação.');renderVoices()}catch(e){set('audioResult',e.message)}};
function diagnose(){const apple=/iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);set('nativeStatus',apple?'Dispositivo Apple identificado; IA nativa não acessível pela web.':'IA nativa não verificada nesta versão web.');set('nativeDetails','WebGPU: '+(navigator.gpu?'API detectada (não equivale a GPU compatível)':'indisponível')+' · Versão 2.0.3');}
$('nativeRefresh').onclick=diagnose;
renderVoices();renderMemory();diagnose();updateButtons();
registerPWA({onStatus:m=>set('installInfo',m)}).catch(()=>{});
probe().then(()=>{if($('autoload').checked&&get('approvedModel')===$('engine').value)load(true)});
