import {HybridEngine as ModelEngine} from './hybrid-engine.mjs?v=2.1.0-dev.1';
import {Voice} from './voice.mjs?v=2.1.0-dev.1';
import {OrionVoice,ORION_URI} from './orion.mjs?v=2.1.0-dev.1';
import {Memory, AGENTS, buildMessages} from './memory.mjs?v=2.1.0-dev.1';
import {TurnController} from './turn.mjs?v=2.1.0-dev.1';
import {AppleShortcutBridge,isIOS,SHORTCUT_CREATE_URL,SHORTCUT_SETUP_PROMPT} from './apple-shortcut.mjs?v=2.1.0-dev.1';
import {MaestrusLight} from './maestrus.mjs?v=2.1.0-dev.1';
import {registerPWA} from './pwa.mjs';
import {createRecovery,initialMobileMode} from './recovery.mjs?v=2.1.0-dev.1';
import {EssentialVoice,ESSENTIAL_URI,setAudioSession} from './essential-voice.mjs?v=2.1.0-dev.1';

const $=id=>document.getElementById(id);
const get=key=>{try{return localStorage.getItem('tecno.203.'+key)}catch{return null}};
const put=(key,value)=>{try{localStorage.setItem('tecno.203.'+key,value);return true}catch{return false}};
const set=(id,value)=>{if($(id))$(id).textContent=value};
const enable=(id,value)=>{if($(id))$(id).disabled=!value};
const hide=(id,value)=>{if($(id))$(id).hidden=value};
function status(state,message){set('status',message);if($('orb'))$('orb').dataset.state=state}
function showError(e){status('error',String(e?.message||e));updateButtons()}
const ios=isIOS();
let recoveryStorage;
try{recoveryStorage=window.sessionStorage}catch{}
const recovery=createRecovery({storage:recoveryStorage,enabled:ios});
const previousStage=recovery.recover();
const firstMobileVisit=ios&&get('mobile209Seen')!=='yes';
if(firstMobileVisit&&get('mode')!=='apple')put('mobile209Seen','yes');
if(ios&&$('orb'))$('orb').dataset.mobileSafe='true';
function mobileNotice(message){if(ios){hide('mobileNotice',false);set('mobileNotice',message)}}
let shortcutConfirmed=get('appleSetupConfirmed')==='yes';
const memory=new Memory(), apple=new AppleShortcutBridge();
let mode='web', models=[], changing=false, memoryBusy=false, turn, pendingTimer, packageBusy=false, voicePreparing=false;
const voice=new Voice({transitionDelayMs:ios?450:0,onStatus:()=>queueMicrotask(updateButtons)});
let generatedURL=null,mediaPlaying=false,keepMedia=false;
function clearGeneratedAudio(){
 const node=$('localAudio');
 if(node){try{node.pause?.();node.removeAttribute?.('src');node.load?.()}catch{}node.hidden=true;}
 if(generatedURL){try{URL.revokeObjectURL(generatedURL)}catch{}generatedURL=null;}
 mediaPlaying=false;
}
function exposeWav(wav){
  clearGeneratedAudio();
  if($('localAudio')&&URL.createObjectURL){
   generatedURL=URL.createObjectURL(wav);$('localAudio').src=generatedURL;$('localAudio').hidden=false;
  }
}
const essential=new EssentialVoice({onStatus:message=>{set('voiceStatus',message);queueMicrotask(updateButtons)},onAudio:exposeWav});
// 2.1: the old mobile release forced synthetic speech even when natural voices existed.
let preferredVoice=get('voice')??'';
if(preferredVoice===ESSENTIAL_URI&&get('naturalVoiceMigration')!=='yes'){preferredVoice='';put('voice','');put('naturalVoiceMigration','yes')}
const orion=new OrionVoice({onStatus:message=>{set('orionStatus',message);queueMicrotask(updateButtons)},onAudio:exposeWav});
const audio={
 get listening(){return voice.listening},
 get speaking(){return voice.speaking||orion.speaking||essential.speaking||mediaPlaying},
 listen:o=>{if(ios)setAudioSession(window,'play-and-record');return voice.listen(o)},
 speak:async(text,o)=>{
  if(ios)setAudioSession(window,'playback');
  if(o.voiceURI===ESSENTIAL_URI){
   if(!essential.ready){
    if(get('essentialApproved')!=='yes')throw Error('Autorize a instalação da voz local em Conversar ou Ouvir resposta.');
    await essential.prepare({allowDownload:true});
   }
   return essential.speak(text,o);
  }
  if(o.voiceURI!==ORION_URI)return voice.speak(text,o);
  try{return await orion.speak(text)}
  catch(e){
   if(e.name==='AbortError')throw e;
   const fallback={...o,voiceURI:''};
   if(!voice.canSpeak(fallback))throw e;
   set('orionStatus','ORIÓN neural falhou; tentando a voz do sistema autorizada. '+e.message);
   return voice.speak(text,fallback);
  }
 },
 stop:()=>{voice.stop();orion.stop();essential.stop();if(!keepMedia){try{$('localAudio')?.pause?.()}catch{}mediaPlaying=false}}
};
const engine=new ModelEngine({
 mobileSafe:ios,
 onStatus:(state,detail)=>{
  set('engineInfo',typeof detail==='string'?detail:state);
  if(mode==='web'&&!turn?.active&&!voicePreparing)status(state,typeof detail==='string'?detail:state);
  updateButtons();
 },
 onProgress:p=>set('progress',p.text||((p.progress==null?'Aguardando…':Math.round(p.progress*100)+'%')))
});
const activeEngine=new MaestrusLight({engine,memory,getMode:()=>mode,getAgent:()=>$('agent').value,mobileSafe:ios,onRoute:r=>set('routeInfo',r.level+' · '+r.label)});
function options(){return {allowNetwork:!!$('allowNetwork').checked,voiceURI:$('voice').value,rate:Number($('rate').value)}}
function blocked(){return !!turn?.active||memoryBusy||!!apple.pending||orion.busy||orion.speaking||essential.busy||essential.speaking||voicePreparing}
function updateButtons(){
 const pending=!!apple.pending, active=!!turn?.active, locked=active||memoryBusy||pending||orion.busy||orion.speaking||essential.busy||essential.speaking||voicePreparing;
 const loading=changing||['loading','probing','stopping'].includes(engine.state);
 const audioBusy=audio.speaking||audio.listening||orion.busy||essential.busy, d=voice.diagnostics();
 const hasSynthesis=d.synthesis||orion.ready||essential.supported;
 const canListen=voice.canListen(options());
 const canInterrupt=!ios&&active&&voice.speaking&&!voicePreparing&&!orion.speaking;
 enable('engineMode',!locked&&!loading&&!audioBusy);
 enable('load',mode==='web'&&!locked&&!loading&&models.length>0&&!engine.ready);
 enable('engine',mode==='web'&&!locked&&!loading&&!engine.ready&&models.length>0);
 enable('modelCancel',mode==='web'&&!active&&(loading||engine.ready));
 enable('autoload',!ios&&mode==='web'&&!loading);
 enable('send',!locked&&!orion.busy&&!orion.speaking&&(mode!=='web'||!loading)&&(mode!=='apple'||shortcutConfirmed));
 const needsModel=mode==='apple'||(!ios&&mode==='web'&&!engine.ready);
 set('listenLabel',canInterrupt?'Interromper e falar':needsModel?'Preparar IA':'Conversar');
 enable('listen',canInterrupt||(!locked&&!audioBusy&&!loading&&(needsModel||d.recognition)));
 enable('voiceCheck',!locked&&!audioBusy&&!loading&&d.recognition);
 hide('mobileAI',!ios||mode==='apple'||engine.ready);
 enable('mobileAI',ios&&mode!=='apple'&&!engine.ready&&!locked&&!audioBusy&&!loading);
 if(!active&&!voicePreparing)set('quickStatus',needsModel?(mode==='apple'?'Atalhos fica como alternativa manual. Prepare a IA local direta neste aparelho.':'Prepare o modelo uma vez; depois converse sem sair do TECNO.'):'Toque em Conversar uma vez. O TECNO processa, fala e tenta voltar à escuta automaticamente.');
 enable('stop',active||audio.speaking||audio.listening||pending||voicePreparing||essential.busy||orion.busy);
 enable('finish',active&&voice.listening);
 enable('preview',!locked&&!audioBusy&&hasSynthesis);
 enable('speechTest',!locked&&!audioBusy&&hasSynthesis);
 enable('toneTest',!active&&!audioBusy&&!pending&&!!(window.AudioContext||window.webkitAudioContext));
 enable('readReply',!locked&&!audioBusy&&!!$('reply').value&&hasSynthesis);
 enable('voice',!locked&&!audioBusy&&(essential.supported||orion.ready||voice.listVoices().some(v=>v.localService||$('allowNetwork').checked)));
 enable('rate',!locked&&!audioBusy&&(d.synthesis||essential.supported)&&$('voice').value!==ORION_URI);
 enable('orionInstall',!locked&&!audioBusy&&!loading&&orion.supported&&(!ios||mode==='local'));
 enable('allowNetwork',!memoryBusy&&!pending);
 enable('agent',(mode==='web'&&engine.ready||mode==='apple')&&!locked);
 enable('project',!locked);
 enable('addProject',!locked);enable('lock',!locked);enable('unlock',!locked&&!memory.unlocked);enable('clear',!locked);enable('addNote',!locked);
 for(const el of $('notes')?.querySelectorAll?.('button')||[])el.disabled=locked;
 enable('appleInstall',mode==='apple'&&!locked&&!audioBusy);
 enable('appleCopySetup',mode==='apple'&&!locked&&!audioBusy&&typeof navigator.clipboard?.writeText==='function');
 enable('appleSetupConfirmed',mode==='apple'&&!locked&&!audioBusy);
 enable('applePaste',mode==='apple'&&pending&&!memoryBusy&&typeof navigator.clipboard?.readText==='function');
 enable('appleImport',mode==='apple'&&pending&&!memoryBusy&&!!$('appleReturn').value.trim());
 enable('appleCancel',mode==='apple'&&pending&&!memoryBusy);
 enable('appleReturn',mode==='apple'&&pending&&!memoryBusy);
 enable('refresh',mode==='web'&&!locked&&!loading&&!engine.ready);
 enable('nativeRefresh',!active);
 enable('installSpeech',!locked&&!audioBusy&&!packageBusy&&voice.canInstallLocalRecognition());
 if($('transcript'))$('transcript').readOnly=active||pending||memoryBusy;
}
turn=new TurnController({engine:activeEngine,voice:audio,options,
 makeMessages:input=>activeEngine.makeMessages(input),
 onStatus:(s,m)=>{recovery.stage(s);status(s,m);queueMicrotask(updateButtons)},
 onTranscript:text=>$('transcript').value=text,
 onReply:text=>{clearGeneratedAudio();$('reply').value=text;updateButtons()},
 onAnswer:async(user,answer)=>{memoryBusy=true;updateButtons();try{memory.addTurn(user,answer);await memory.save();renderMemory()}finally{memoryBusy=false;updateButtons()}}
});
function run(o){if(blocked())return;if($('voice').value===ORION_URI)orion.unlock();audio.stop();const p=turn.run(o);updateButtons();return p.finally(()=>{recovery.clear();updateButtons()})}
function clearPending(reason='Espera cancelada no TECNO. O Atalho pode continuar no iOS.'){
 apple.cancel();clearTimeout(pendingTimer);$('appleReturn').value='';set('appleStatus',reason);status('idle',reason);updateButtons();
}
function startApple(input){
 if(mode!=='apple'||!ios||blocked())return;
 if(!shortcutConfirmed){$('appleHelp').open=true;set('appleStatus','Crie e confirme o atalho TECNO LIGHT antes de enviar.');status('idle','Atalho ainda não confirmado.');return}
 input=String(input??'').trim();if(!input){status('idle','Escreva ou transcreva uma pergunta.');return}
 voice.stop();$('reply').value='';$('appleReturn').value='';
 try{
  const {url,expiresAt}=apple.begin(buildMessages(input,memory,{agentId:$('agent').value}),{projectId:memory.state.activeProjectId,input,agentId:$('agent').value});
  if($('appleHelp'))$('appleHelp').open=false;
  const hint='Atalho solicitado. Se o iOS disser que não existe, cancele a espera, desmarque a confirmação e crie o atalho. Caso contrário, retorne aqui e importe a resposta copiada.';
  set('appleStatus',hint);status('thinking',hint);updateButtons();
  pendingTimer=setTimeout(()=>clearPending('A espera expirou. Envie outra pergunta.'),Math.max(0,expiresAt-Date.now()));
  // Explicit Send gesture, custom iOS URL only; no text forwarded to a web endpoint.
  window.location.href=url;
 }catch(e){apple.cancel();clearTimeout(pendingTimer);set('appleStatus',e.message);showError(e)}
}
async function importApple(){
 if(mode!=='apple'||memoryBusy||!apple.pending)return;
 const pending=apple.pending;
 if(pending.metadata.projectId!==memory.state.activeProjectId){clearPending('O projeto mudou. Envie a pergunta novamente.');return}
 try{
  const {response,metadata}=apple.complete($('appleReturn').value);
  clearTimeout(pendingTimer);$('appleReturn').value='';$('reply').value=response;
  memoryBusy=true;updateButtons();
  const message='Resposta importada. O TECNO não verifica a origem do texto nem o motor do Atalho.';
  set('appleStatus',message);status('idle',message);
  try{memory.addTurn(metadata.input,response,metadata.projectId);await memory.save();renderMemory()}
  catch(e){set('memoryStatus','Resposta exibida, mas a memória não foi salva: '+e.message);showError(e)}
 }catch(e){set('appleStatus',e.message);showError(e)}
 finally{memoryBusy=false;updateButtons()}
}
function setShortcutConfirmed(value){
 shortcutConfirmed=!!value;$('appleSetupConfirmed').checked=shortcutConfirmed;
 put('appleSetupConfirmed',shortcutConfirmed?'yes':'no');
 const message=shortcutConfirmed?'Configuração confirmada por você. Envie uma pergunta de teste.':'Crie o atalho TECNO LIGHT antes de enviar.';
 set('appleStatus',message);status('idle',message);updateButtons();
}
$('appleSetupPrompt').value=SHORTCUT_SETUP_PROMPT;
$('appleSetupConfirmed').checked=shortcutConfirmed;
$('appleSetupConfirmed').onchange=()=>{if(mode==='apple'&&!blocked())setShortcutConfirmed($('appleSetupConfirmed').checked)};
$('appleCopySetup').onclick=async()=>{
 if(mode!=='apple'||blocked())return;
 try{await navigator.clipboard.writeText(SHORTCUT_SETUP_PROMPT);set('appleStatus','Descrição copiada. Toque em Criar novo atalho e cole no editor de criação com Apple Intelligence, se disponível.')}
 catch(e){set('appleStatus','Não foi possível copiar automaticamente. Selecione e copie manualmente a descrição acima.')}
};
$('appleInstall').onclick=()=>{if(mode!=='apple'||blocked())return;setShortcutConfirmed(false);set('appleStatus','Abrindo o editor de criação. Cole a descrição ou adicione as ações manualmente. Salve como TECNO LIGHT.');try{window.location.href=SHORTCUT_CREATE_URL}catch(e){set('appleStatus','Abra Atalhos e toque em + para criar. '+e.message)}};
$('appleReturn').oninput=updateButtons;
$('applePaste').onclick=async()=>{
 if(!apple.pending||memoryBusy)return;
 const before=apple.pending.expiresAt;
 try{const value=await navigator.clipboard.readText();if(!apple.pending||apple.pending.expiresAt!==before)return;$('appleReturn').value=value;set('appleStatus','Confira o texto copiado e toque em Importar resposta.');}
 catch(e){set('appleStatus','O iOS não permitiu a leitura. Toque na caixa e cole manualmente.');}
 finally{updateButtons()}
};
$('appleImport').onclick=importApple;
$('appleCancel').onclick=()=>clearPending();
let voiceIntent=0;
function authorizeVoiceNetwork(){
 if($('allowNetwork').checked)return true;
 if(!confirm('Permitir os serviços de escuta e voz do navegador quando os recursos locais não estiverem disponíveis? O sistema pode enviar áudio e texto pela internet. A escolha será lembrada neste aparelho e pode ser desativada em Inteligência e voz. Não ativa uma API externa de IA generativa.'))return false;
 $('allowNetwork').checked=true;put('voiceNetworkApproved','yes');renderVoices();return true;
}
function authorizeEssential(){
 if(get('essentialApproved')==='yes')return true;
 if(!essential.supported)return false;
 if(!confirm('Instalar VOX Essencial em português brasileiro? São cerca de 3,3 MB de arquivos gratuitos, com síntese no seu aparelho. Se o cache for apagado, o TECNO poderá baixar os arquivos novamente ao conversar. Nenhuma resposta será enviada a um serviço de voz.'))return false;
 put('essentialApproved','yes');return true;
}
function canTalk(o){return o.voiceURI===ESSENTIAL_URI?essential.supported:o.voiceURI===ORION_URI?orion.ready:voice.canSpeak(o)}
function voicePermission(){
 voice.refreshVoices();renderVoices();
 const current=options();
 if(voice.canListen(current)&&canTalk(current))return true;
 if(!voice.canListen(current)&&!current.allowNetwork&&voice.diagnostics().recognition){
  if(!authorizeVoiceNetwork())return false;
 }
 if(!voice.canListen(options()))return false;
 if(!canTalk(options())){
  if(orion.ready){$('voice').value=ORION_URI;return true;}
  status('error','Nenhuma voz natural autorizada disponível. Escolha uma voz em Configurações; a voz sintética é uma alternativa manual.');
  return false;
 }
 return true;
}
async function beginConversation(test=false){
 if(blocked()||audio.speaking||audio.listening)return;
 if(!voicePermission()){
  $('settings').open=true;status('error','Voz indisponível com as permissões atuais. Autorize o serviço de voz do navegador ou use uma voz local disponível.');return;
 }
 const token=++voiceIntent;
 recovery.stage(test?'voice-test':'preparing');
 try{
  if($('voice').value===ESSENTIAL_URI){
   if(!authorizeEssential()){status('idle','Instalação da voz local não autorizada.');return;}
   // unlock() must run before download, inference or any delayed speech.
   essential.unlock();
   voicePreparing=true;status('speaking','Preparando voz local — aguarde o aviso sonoro.');updateButtons();
   await essential.prepare({allowDownload:true});
   if(token!==voiceIntent)return;
   if(!essential.primed)await essential.speak('Pronto. Pode falar.',options());
   voicePreparing=false;
  }else if($('voice').value===ORION_URI){await orion.unlock()}
  else if(!voice.isPrimed(options())){
   voicePreparing=true;status('speaking','Preparando a voz — aguarde o aviso sonoro.');updateButtons();
   if(ios)setAudioSession(window,'playback');await voice.prime(options());voicePreparing=false;
  }
  if(token!==voiceIntent)return;
  updateButtons();
  return run(test?{voiceTest:true}:{continuous:true});
 }catch(e){
  if(token===voiceIntent&&e.name!=='AbortError'){showError(e);set('voiceStatus','Não foi possível iniciar a voz: '+e.message+'. Teste uma voz disponível ou toque novamente.')}
 }finally{if(token===voiceIntent){voicePreparing=false;if(!turn.active)recovery.clear();updateButtons()}}
}
async function quickStart(){
 if(turn.active&&voice.speaking&&!voicePreparing&&!orion.speaking){turn.stop();return beginConversation(false)}
 if(blocked()||changing)return;
 if(mode==='apple'){
  if(!confirm('Usar o motor local do próprio TECNO, sem abrir Atalhos? A primeira configuração pode exigir download.'))return;
  await changeMode('web');return;
 }
 if(!ios&&mode==='web'&&!engine.ready){
  if(!models.length){await probe();if(!models.length){$('settings').open=true;return}}
  await load(false);
  return;
 }
 return beginConversation(false);
}
$('listen').onclick=quickStart;
$('mobileAI').onclick=async()=>{
 if(!ios||mode==='apple'||blocked()||changing||audio.listening||audio.speaking||engine.ready)return;
 if(mode==='local')await changeMode('web');
 else if(!models.length)await probe();
 if(mode==='web'&&!engine.ready)await load(false);
};
$('voiceCheck').onclick=async()=>{
 if(blocked()||audio.speaking||audio.listening||changing)return;
 // The independent iPhone test never keeps a neural model resident
 // while exercising the microphone and system TTS.
 if(ios){
   changing=true;updateButtons();
   try{
     if(engine.ready)await engine.unload();
     if(orion.ready||orion.lib)orion.release();
     renderVoices();
   }catch(e){showError(e);return}
   finally{changing=false;updateButtons()}
 }
 return beginConversation(true);
};
$('send').onclick=()=>{
 if(mode==='apple')return startApple($('transcript').value);
 if(blocked()||changing)return;
 if($('voice').value===ESSENTIAL_URI&&authorizeEssential())essential.unlock();
 return run({text:$('transcript').value});
};
$('finish').onclick=()=>voice.finishListening();
$('stop').onclick=()=>{voiceIntent++;voicePreparing=false;recovery.clear();if(apple.pending)clearPending();else turn.stop();orion.stop();updateButtons()};
function pauseVoiceOnBackground(){
 const wasPreparing=voicePreparing;voiceIntent++;voicePreparing=false;
 // Do not cancel a pending Shortcuts round-trip when the browser is backgrounded.
 if(turn.active||audio.speaking||audio.listening||essential.busy||orion.busy||wasPreparing){turn.stop();recovery.clear();updateButtons()}
}
document.addEventListener?.('visibilitychange',()=>{if(document.hidden){pauseVoiceOnBackground()}else{voice.refreshVoices();updateButtons();renderVoices()}});
window.addEventListener?.('pagehide',pauseVoiceOnBackground);

function renderVoices(){
 const selected=preferredVoice;
 const voices=voice.listVoices().filter(v=>v.localService||$('allowNetwork').checked);
 $('voice').replaceChildren(new Option('Automática · português, preferência masculina',''));
 if(essential.supported)$('voice').add(new Option('VOX Essencial · português brasileiro (voz sintética local)',ESSENTIAL_URI));
 for(const v of voices)$('voice').add(new Option(v.name+' · '+v.lang+(v.localService?' · local':' · pode usar rede'),v.voiceURI));
 if(orion.ready)$('voice').add(new Option('ORIÓN · Piper Faber (experimental)',ORION_URI));
 if(voices.some(v=>v.voiceURI===selected)||(orion.ready&&selected===ORION_URI)||(essential.supported&&selected===ESSENTIAL_URI))$('voice').value=selected;
 else {$('voice').value=''}
 const d=voice.diagnostics();
 set('voiceStatus',(!d.recognition?'Reconhecimento indisponível. Digite sua mensagem.':!d.localRecognition&&!$('allowNetwork').checked?'A escuta poderá precisar da autorização do serviço de voz do aparelho.':'Reconhecimento detectado; o teste confirma escuta e fala.')+' · '+($('voice').value===ESSENTIAL_URI?'VOX Essencial, síntese independente do Safari.':'Vozes locais pt: '+d.localVoices.length));
 set('audioInfo','VOX Essencial: '+(essential.ready?'preparado':essential.supported?'disponível para instalação':'indisponível')+' · Síntese do sistema: '+(d.synthesis?'detectada':'indisponível')+' · Reconhecimento local: '+(d.localRecognition?'API detectada, idioma não confirmado':'não confirmado')+' · Pacote de idioma: '+(voice.canInstallLocalRecognition()?'instalação oferecida':'não suportado'));
 updateButtons();
}
voice.onVoicesChanged(renderVoices);
$('allowNetwork').checked=get('voiceNetworkApproved')==='yes';
$('allowNetwork').onchange=()=>{put('voiceNetworkApproved',$('allowNetwork').checked?'yes':'no');if(!$('allowNetwork').checked&&(turn.active||voice.speaking||voice.listening))turn.stop();renderVoices();if($('allowNetwork').checked)set('voiceStatus','Você autorizou serviços de voz do navegador que podem usar internet. Pode revogar a qualquer momento.')};
$('voice').onchange=()=>{preferredVoice=$('voice').value;put('voice',preferredVoice);put('naturalVoiceMigration','yes');updateButtons()};
$('rate').value=get('rate')||'1';
set('rateLabel',$('rate').value);
$('rate').oninput=()=>{set('rateLabel',$('rate').value);put('rate',$('rate').value)};
$('autoload').checked=!ios&&get('autoload')!=='no';
$('autoload').onchange=()=>put('autoload',$('autoload').checked?'yes':'no');
async function preview(text){
 if(blocked()||audio.speaking||audio.listening)return;
 if($('voice').value===ESSENTIAL_URI){if(!authorizeEssential())return;essential.unlock();}
 else if($('voice').value!==ORION_URI&&!voice.canSpeak(options())){
  if(!voice.diagnostics().synthesis||!authorizeVoiceNetwork()||!voice.canSpeak(options())){
   set('audioResult','Falha de voz: nenhuma síntese autorizada disponível.');return;
  }
 }
 try{recovery.stage('speaking');if(ios)setAudioSession(window,'playback');status('speaking','Reproduzindo voz');if($('voice').value===ORION_URI)orion.unlock();const p=audio.speak(text,options());updateButtons();await p;set('audioResult','Síntese concluída. Confirme se ouviu a voz.');status('idle','Teste de voz concluído; confirme se ouviu.')}
 catch(e){if(e.name!=='AbortError'){set('audioResult','Falha de voz: '+e.message);showError(e)}}
 finally{recovery.clear();updateButtons()}
}
$('orionInstall').onclick=async()=>{
 if(blocked()||audio.speaking||audio.listening||changing||!orion.supported||(ios&&mode!=='local'))return;
 recovery.stage('orion');updateButtons();
 try{
  try{await orion.prepare({allowDownload:false})}
  catch(e){if(e.name==='AbortError')return;if(!confirm('ORIÓN não pôde ser recuperado do cache. Autorizar o download da voz Piper Faber (cerca de 63 MB de pesos, além do runtime)? Prefira Wi-Fi.'))return;await orion.prepare({allowDownload:true})}
  put('orionApproved','yes');renderVoices();$('voice').value=ORION_URI;preferredVoice=ORION_URI;put('voice',ORION_URI);set('audioResult','ORIÓN preparado. Toque em Ouvir amostra de voz para verificar a reprodução.')}
 catch(e){set('audioResult','ORIÓN indisponível: '+e.message)}
 finally{recovery.clear();renderVoices();updateButtons()}
};
$('preview').onclick=()=>preview('Olá. Sou o TECNO LIGHT. Este é o teste independente da voz.');
$('speechTest').onclick=$('preview').onclick;
$('readReply').onclick=()=>preview($('reply').value);
if($('localAudio')){
 $('localAudio').onplay=()=>{
  keepMedia=true;
  try{if(turn.active)turn.stop();else audio.stop()}finally{keepMedia=false}
  mediaPlaying=true;if(ios)setAudioSession(window,'playback');status('speaking','Reproduzindo o áudio local da resposta.');updateButtons();
 };
 const ended=()=>{if(!mediaPlaying)return;mediaPlaying=false;status('idle','Reprodução encerrada. Toque em Conversar para retomar.');updateButtons()};
 $('localAudio').onended=ended;$('localAudio').onpause=ended;
}
$('toneTest').onclick=async()=>{let ctx;if(blocked()||voice.speaking||voice.listening)return;try{const C=window.AudioContext||window.webkitAudioContext;if(ios)setAudioSession(window,'playback');ctx=new C();await ctx.resume();const o=ctx.createOscillator(),g=ctx.createGain();o.connect(g);g.connect(ctx.destination);g.gain.value=.08;o.frequency.value=440;o.start();o.stop(ctx.currentTime+.35);o.onended=()=>ctx.close();set('audioResult','Tom enviado. Confirme se ouviu.')}catch(e){set('audioResult','Falha: '+e.message);ctx?.close().catch(()=>{})}};
$('installSpeech').onclick=async()=>{
 if(blocked()||packageBusy||!voice.canInstallLocalRecognition())return;
 if(!confirm('Autorizar download do pacote de reconhecimento de fala em português, se disponível?'))return;
 packageBusy=true;updateButtons();
 try{const ok=await voice.installLocalRecognition();set('audioResult',ok?'Pacote confirmado. Faça um teste de fala.':'O navegador não confirmou a instalação.');renderVoices()}
 catch(e){set('audioResult',e.message)}finally{packageBusy=false;updateButtons()}
};

function renderMemory(){
 $('agent').replaceChildren(...AGENTS.map(a=>new Option(a.label,a.id)));
 $('agent').value=memory.state.selectedAgent;
 const a=AGENTS.find(a=>a.id===$('agent').value);
 set('agentInfo',mode==='local'||mode==='web'&&!engine.ready?'Perfis consultivos disponíveis somente com um motor de IA preparado.':(a?.description||'')+' · Perfil consultivo; não executa ferramentas.');
 $('project').replaceChildren(...memory.state.projects.map(p=>new Option(p.name,p.id)));
 $('project').value=memory.state.activeProjectId;
 $('notes').replaceChildren(...memory.notes.map(n=>{const li=document.createElement('div');const content=document.createElement('span');content.textContent=n.text;const remove=document.createElement('button');remove.type='button';remove.textContent='Excluir';remove.onclick=()=>changeMemory(()=>memory.removeNote(n.id));li.append(content,remove);return li}));
 set('memoryStatus',memory.unlocked?'Cofre desbloqueado; memória local criptografada ao salvar.':memory.existingVault?'Cofre bloqueado; dados novos apenas nesta sessão.':'Memória de sessão; ative o cofre para persistir.');
 updateButtons();
}
async function changeMemory(fn){
 if(blocked())return;memoryBusy=true;updateButtons();
 try{fn();await memory.save();renderMemory()}catch(e){showError(e);set('memoryStatus','Alteração não confirmada em armazenamento: '+e.message)}
 finally{memoryBusy=false;updateButtons()}
}
$('agent').onchange=()=>changeMemory(()=>memory.setAgent($('agent').value));
$('project').onchange=()=>changeMemory(()=>{memory.selectProject($('project').value);clearGeneratedAudio();$('reply').value='';$('transcript').value=''});
$('addProject').onclick=()=>changeMemory(()=>{memory.addProject($('newProject').value);clearGeneratedAudio();$('newProject').value='';$('reply').value='';$('transcript').value=''});
$('addNote').onclick=()=>changeMemory(()=>{memory.addNote($('note').value);$('note').value=''});
$('clear').onclick=()=>{if(!blocked()&&confirm('Apagar o histórico deste projeto?'))changeMemory(()=>{memory.clearHistory();clearGeneratedAudio();$('reply').value='';$('transcript').value=''})};
$('unlock').onclick=async()=>{
 if(blocked())return;
 if(memory.existingVault&&!confirm('Abrir o cofre substituirá a memória temporária desta sessão. Continuar?'))return;
 memoryBusy=true;updateButtons();
 try{await memory.unlock($('passphrase').value);clearGeneratedAudio();$('transcript').value='';$('reply').value='';renderMemory()}catch(e){showError(e)}
 finally{$('passphrase').value='';memoryBusy=false;updateButtons()}
};
$('lock').onclick=()=>{
 if(blocked())return;if(!memory.unlocked&&!confirm('Descartar a memória temporária desta sessão?'))return;
 memory.lock();clearGeneratedAudio();$('passphrase').value='';$('reply').value='';$('transcript').value='';$('note').value='';$('appleReturn').value='';renderMemory()
};

async function probe(){
 if(changing||mode!=='web'||engine.ready)return;
 changing=true;updateButtons();
 try{models=await engine.probe();$('engine').replaceChildren(...models.map(m=>new Option(m.label+(m.cached?' · em cache':m.recoverable?' · cache a verificar':'')+(m.estimatedMB?' · ~'+m.estimatedMB+' MB VRAM':''),m.id)));
  if(!models.length){$('engine').replaceChildren(new Option('Nenhum modelo compatível',''));set('engineInfo','Nenhum modelo compatível confirmado.');return}
  const last=get('approvedModel');if(models.some(m=>m.id===last))$('engine').value=last;
  set('engineInfo',ios?'Proteção do iPhone: somente o menor motor CPU experimental, sem carga automática. Português não validado. Autorize a instalação apenas após testar a voz.':'CPU funciona sem WebGPU; a qualidade e velocidade variam. Para GPU, a estimativa é memória de vídeo. O primeiro download deve ser autorizado; prefira Wi-Fi.');
 }catch(e){models=[];$('engine').replaceChildren(new Option('Nenhum modelo disponível',''));set('engineInfo',e.message);showError(e);set('progress','Nenhum modelo confirmado? O teste de voz e as utilidades locais funcionam sem modelo.')}
 finally{changing=false;updateButtons()}
}
async function load(auto=false){
 if(mode!=='web'||changing||engine.ready||blocked())return;
 const id=$('engine').value;if(!models.some(m=>m.id===id))return;
 if(auto&&(ios||get('approvedModel')!==id||get('autoload')!=='yes'))return;
 let allowDownload=false;
 if(!auto){const m=models.find(m=>m.id===id);if(!confirm('Autorizar a instalação local de '+m.label+'? '+(m.downloadMB?'Pesos principais: aproximadamente '+m.downloadMB+' MB, além do runtime. ':'O download pode ser grande. ')+'Use Wi-Fi. O TECNO testa a geração antes de liberar a conversa.'))return;allowDownload=true;put('approvedModel',id);put('autoload',$('autoload').checked?'yes':'no')}
 changing=true;updateButtons();recovery.stage('model');
 try{if(ios&&(orion.ready||orion.lib)){orion.release();renderVoices()}await engine.start(id,{allowDownload});status('idle','Modelo pronto: '+id);set('progress','Inicialização concluída.')}
 catch(e){set('progress',e.message);showError(e)}
 finally{recovery.clear();changing=false;updateButtons()}
}
$('load').onclick=()=>load(false);
$('engine').onchange=()=>set('progress','Seleção alterada. Autorize o download para iniciar.');
$('modelCancel').onclick=async()=>{try{await engine.unload();status('idle','Modelo descarregado.')}catch(e){showError(e)}finally{updateButtons()}};
$('refresh').onclick=()=>{if(mode==='web'&&!blocked())probe();voice.refreshVoices();renderVoices();diagnose()};
function diagnose(){
 set('nativeStatus',ios?'iOS identificado. Atalhos podem usar o modelo local se configurados; a web não verifica sua disponibilidade.':'iOS não identificado nesta sessão.');
 set('nativeDetails','WebGPU: '+(navigator.gpu?'API detectada (compatibilidade não confirmada)':'indisponível')+' · Versão 2.1.0-dev.1');
}
$('nativeRefresh').onclick=diagnose;
async function changeMode(next,{persist=true}={}){
 if(blocked()||changing||audio.speaking||audio.listening){$('engineMode').value=mode;return}
 if(!['web','apple','local'].includes(next)||(next==='apple'&&!ios)){next='local'}
 if(mode==='web'&&next!=='web'&&engine.ready)await engine.unload();
 if(ios&&next==='web'&&(orion.ready||orion.lib)){orion.release();renderVoices()}
 mode=next;$('engineMode').value=mode;if(persist)put('mode',mode);
 hide('applePanel',mode!=='apple');hide('webPanel',mode!=='web');hide('localPanel',mode!=='local');
 set('send',mode==='apple'?'Enviar ao Atalhos':'Enviar');
 set('appleModeNotice',mode==='apple'?'O modo Apple web exige abrir Atalhos e retorno manual. Para permanecer no TECNO, escolha modelo no navegador, se compatível, ou utilidades locais.':mode==='local'?'Comandos locais determinísticos, sem modelo de IA ou download.':'Motor local direto: modelos de CPU ou WebGPU, conforme disponibilidade e autorização.');
 set('routeInfo',mode==='apple'?'Atalhos: retorno manual':mode==='local'?'N0 · utilidades locais':'Modelo local: aguardando preparação');
 status('idle',mode==='apple'?(shortcutConfirmed?'Atalho confirmado por você. Envie uma pergunta.':'Modo Apple: crie e confirme o atalho TECNO LIGHT.'):mode==='local'?'Utilidades locais prontas. Digite /ajuda.':'Verificando motor web.');
 renderMemory();updateButtons();
 if(mode==='web'){
  await probe();
  if(!previousStage&&mode==='web'&&get('autoload')!=='no'&&models.some(m=>(!get('approvedModel')||m.id===get('approvedModel'))&&(m.cached||m.recoverable))&&typeof engine.recoverCached==='function'){
   changing=true;updateButtons();recovery.stage('model');
   try{const recovered=await engine.recoverCached(get('approvedModel'));if(recovered&&engine.ready){status('idle','Modelo local recuperado e testado.');set('progress','Cache reutilizado sem download.');}}
   catch(e){set('progress','Não foi possível recuperar sem download: '+e.message)}
   finally{recovery.clear();changing=false;updateButtons()}
  }
 }
}
$('engineMode').onchange=()=>changeMode($('engineMode').value);
const appleOption=$('engineMode')?.querySelector?.('option[value="apple"]');if(appleOption)appleOption.disabled=!ios;
renderVoices();renderMemory();diagnose();updateButtons();
voice.localRecognitionAvailability().then(renderVoices).catch(()=>{});
registerPWA({onStatus:m=>set('installInfo',m)}).catch(()=>{});
const saved=get('mode');
const initial=ios?initialMobileMode({saved,firstVisit:firstMobileVisit,recovered:previousStage}):['web','local'].includes(saved)?saved:'web';
changeMode(initial,{persist:ios&&initial==='local'&&(firstMobileVisit||!!previousStage)});
if(ios){
 const stageNames={preparing:'preparação da voz',listening:'escuta',thinking:'geração da resposta',speaking:'reprodução da voz',model:'carregamento da IA',orion:'carregamento do ORIÓN','voice-test':'teste de voz'};
 mobileNotice(previousStage?'A sessão anterior foi interrompida em '+stageNames[previousStage]+'. Reiniciado sem modelos pesados.':initial==='local'?'Modo protegido no iPhone: utilidades locais, com escolha de voz. Prepare a IA experimental no botão abaixo.':'Modo protegido no iPhone: IA sob demanda; ORIÓN não é carregado junto da IA.');
}
if(!ios&&get('orionApproved')==='yes'&&orion.supported){
 const p=orion.prepare({allowDownload:false});updateButtons();
 p.then(()=>{renderVoices();if(get('voice')===ORION_URI){$('voice').value=ORION_URI;preferredVoice=ORION_URI}}).catch(()=>{}).finally(updateButtons);
}else if(ios&&orion.supported){set('orionStatus','ORIÓN sob demanda no modo Utilidades locais: não carrega ao abrir nem simultaneamente à IA.')}else if(!orion.supported){set('orionStatus','ORIÓN neural: armazenamento OPFS ou áudio indisponível neste navegador.');}

