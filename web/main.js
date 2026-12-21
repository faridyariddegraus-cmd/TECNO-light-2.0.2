const $=id=>document.getElementById(id);
const status=message=>{$('status').textContent=message;$('orb').classList.toggle('active',/Ouvindo|Falando/.test(message));};
const engines=[
{id:'apple',name:'Apple Foundation Models (app iOS)',available:false,reason:'Não acessível pelo navegador; exige aplicativo nativo e dispositivo compatível.'},
{id:'local',name:'Modelo local embarcado',available:false,reason:'Nenhum modelo generativo foi instalado neste protótipo.'},
{id:'api',name:'APIs externas (desativadas)',available:false,reason:'Desativadas por decisão do usuário; nenhuma chave necessária.'}
];
for(const engine of engines){const option=document.createElement('option');option.value=engine.id;option.textContent=engine.name+' — indisponível';option.disabled=!engine.available;$('engine').append(option);}
$('engineInfo').textContent='Nenhuma IA generativa ativa neste protótipo. A detecção nativa será implementada no aplicativo.';
let voices=[];const synth=window.speechSynthesis;
function loadVoices(){voices=synth?.getVoices()||[];$('voice').replaceChildren();if(!voices.length){const opt=new Option('Nenhuma voz detectada','');$('voice').add(opt);return;}const preferred=localStorage.getItem('tecno.voice');voices.forEach((v,i)=>{const opt=new Option(v.name+' · '+v.lang,String(i));$('voice').add(opt);});const match=voices.findIndex(v=>v.voiceURI===preferred);const pt=voices.findIndex(v=>v.lang.toLowerCase().startsWith('pt'));$('voice').value=String(match>=0?match:pt>=0?pt:0);}
loadVoices();if(synth)synth.onvoiceschanged=loadVoices;
$('voice').onchange=()=>{const v=voices[Number($('voice').value)];if(v)localStorage.setItem('tecno.voice',v.voiceURI);};
$('rate').oninput=()=>{$('rateLabel').value=Number($('rate').value).toFixed(1);};
function speak(text){if(!synth){status('Síntese de voz indisponível');return;}synth.cancel();const u=new SpeechSynthesisUtterance(text);u.voice=voices[Number($('voice').value)]||null;u.lang=u.voice?.lang||'pt-BR';u.rate=Number($('rate').value);u.onstart=()=>status('Falando');u.onend=()=>status('Pronto');u.onerror=()=>status('Falha na síntese vocal');synth.speak(u);}
$('preview').onclick=()=>speak('Olá. Sou o TECNO LIGHT. Esta é uma demonstração da voz selecionada.');
const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
let recognition=null;
$('listen').disabled=!SpeechRecognition;
if(!SpeechRecognition)status('Reconhecimento de fala não disponível neste navegador');
$('listen').onclick=()=>{if(!SpeechRecognition)return;synth?.cancel();if(recognition){recognition.stop();recognition=null;}const r=new SpeechRecognition();recognition=r;r.lang='pt-BR';r.continuous=true;r.interimResults=true;r.onstart=()=>status('Ouvindo');r.onresult=e=>{let s='';for(let i=0;i<e.results.length;i++)s+=e.results[i][0].transcript+' ';$('transcript').value=s.trim();};r.onerror=e=>status('Erro de reconhecimento: '+e.error);r.onend=()=>{if(recognition===r){recognition=null;status('Escuta encerrada');}};try{r.start();}catch(e){status('Não foi possível iniciar a escuta');}};
$('stop').onclick=()=>{recognition?.stop();recognition=null;synth?.cancel();status('Interrompido');};
