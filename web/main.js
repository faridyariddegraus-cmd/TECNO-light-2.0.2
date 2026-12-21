const $=id=>document.getElementById(id);
const status=m=>{$('status').textContent=m;$('orb').classList.toggle('active',/Ouvindo|Falando|Pensando/.test(m));};
const speech=window.speechSynthesis;
const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
let voices=[], recognition=null, llm=null, busy=false, continuous=false, history=[];
let webllm=null, modelIDs=[];
const loadButton=$('load');
const setProgress=m=>$('progress').textContent=m;
const autoloadKey='tecno.gemma.autoload';
$('autoload').checked=localStorage.getItem(autoloadKey)==='yes';
$('autoload').onchange=()=>localStorage.setItem(autoloadKey,$('autoload').checked?'yes':'no');
function loadVoices(){
 voices=speech?.getVoices()||[];const prev=localStorage.getItem('tecno.voice');$('voice').replaceChildren();
 if(!voices.length){$('voice').add(new Option('Nenhuma voz detectada',''));return;}
 voices.forEach((v,i)=>$('voice').add(new Option(v.name+' · '+v.lang,String(i))));
 const selected=voices.findIndex(v=>v.voiceURI===prev),pt=voices.findIndex(v=>v.lang.toLowerCase().startsWith('pt'));
 $('voice').value=String(selected>=0?selected:pt>=0?pt:0);
}
loadVoices();if(speech)speech.onvoiceschanged=loadVoices;
$('voice').onchange=()=>{const v=voices[Number($('voice').value)];if(v)localStorage.setItem('tecno.voice',v.voiceURI)};
$('rate').oninput=()=>$('rateLabel').value=Number($('rate').value).toFixed(1);
function say(text,thenListen=false){
 if(!speech){status('Resposta pronta, mas síntese de voz indisponível');return;}
 speech.cancel();const utterance=new SpeechSynthesisUtterance(text);
 utterance.voice=voices[Number($('voice').value)]||null;utterance.lang=utterance.voice?.lang||'pt-BR';utterance.rate=Number($('rate').value);
 utterance.onstart=()=>status('Falando');
 utterance.onend=()=>{status('Pronto');if(thenListen&&continuous)startListening()};
 utterance.onerror=()=>status('Falha ao reproduzir voz');
 speech.speak(utterance);
}
$('preview').onclick=()=>say('Olá, sou o TECNO LIGHT. Esta é a voz escolhida.');
function stopRecognition(){if(recognition){const old=recognition;recognition=null;try{old.stop()}catch{}}}
function startListening(){
 if(!SpeechRecognition){status('Reconhecimento de voz indisponível');return;}
 if(busy||!llm){status('Inicie Gemma antes de conversar');return;}
 stopRecognition();speech?.cancel();
 const r=new SpeechRecognition();recognition=r;r.lang='pt-BR';r.interimResults=true;r.continuous=false;
 let finalText='';
 r.onstart=()=>status('Ouvindo');
 r.onresult=e=>{let interim='';for(let i=0;i<e.results.length;i++){if(e.results[i].isFinal)finalText+=e.results[i][0].transcript+' ';else interim+=e.results[i][0].transcript;} $('transcript').value=(finalText+interim).trim();};
 r.onerror=e=>{if(recognition===r){recognition=null;status('Falha na escuta: '+e.error)}};
 r.onend=()=>{if(recognition!==r)return;recognition=null;if(finalText.trim())generate(finalText.trim());else status('Nenhuma fala detectada')};
 try{r.start()}catch(e){status('Falha ao iniciar microfone: '+e.message)}
}
$('listen').disabled=!SpeechRecognition;
$('listen').onclick=()=>{continuous=true;startListening()};
$('send').onclick=()=>{continuous=false;stopRecognition();generate($('transcript').value.trim())};
$('stop').onclick=()=>{continuous=false;stopRecognition();speech?.cancel();if(llm?.interruptGenerate)llm.interruptGenerate();status('Interrompido')};
async function generate(input){
 if(!input||busy)return;
 if(!llm){status('Gemma ainda não foi iniciado');return;}
 busy=true;status('Pensando');$('reply').value='';
 const messages=[{role:'system',content:'Você é TECNO LIGHT, um assistente pessoal que responde em português brasileiro com clareza, naturalidade e frases adequadas para fala. Nunca invente ações, acessos ou informações.'},...history.slice(-8),{role:'user',content:input}];
 try{
  const result=await llm.chat.completions.create({messages,temperature:0.65,max_tokens:220});
  const answer=result.choices?.[0]?.message?.content?.trim()||'Não consegui formular uma resposta.';
  $('reply').value=answer;history.push({role:'user',content:input},{role:'assistant',content:answer});
  say(answer,true);
 }catch(e){status('Erro de geração: '+e.message);continuous=false}
 finally{busy=false}
}
async function prepare(){
 if(!navigator.gpu){status('WebGPU indisponível neste navegador');$('engineInfo').textContent='Este dispositivo/navegador não pode executar o Gemma com este motor web. Use um navegador com WebGPU ou um aplicativo nativo.';loadButton.disabled=true;return;}
 try{
  status('Consultando modelos locais compatíveis');
  webllm=await import('https://esm.sh/@mlc-ai/web-llm@0.2.80');
  modelIDs=webllm.prebuiltAppConfig.model_list.map(m=>m.model_id).filter(Boolean);
  $('engine').replaceChildren();
  if(!modelIDs.length)throw Error('Nenhum modelo pré-configurado foi encontrado.');
  modelIDs.forEach(id=>$('engine').add(new Option(id,id)));
  const saved=localStorage.getItem('tecno.gemma.model');const light=modelIDs.find(id=>/qwen.*0[.,_-]?5b|smollm.*(135m|360m)|phi.*mini|gemma.*(1b|2b)/i.test(id))||modelIDs[0];$('engine').value=modelIDs.includes(saved)?saved:light;
  $('engineInfo').textContent='Modelos locais gratuitos do catálogo WebLLM, incluindo alternativas ao Gemma. A execução depende de WebGPU e memória; selecione um modelo menor se necessário.';
  status('Gemma disponível para inicialização');
  if($('autoload').checked)await startGemma();
 }catch(e){status('Falha ao preparar Gemma');$('engineInfo').textContent=e.message;loadButton.disabled=true}
}
async function startGemma(){
 if(!webllm||busy||llm)return;
 busy=true;loadButton.disabled=true;status('Carregando Gemma');
 const model=$('engine').value;localStorage.setItem('tecno.gemma.model',model);
 try{
  llm=await webllm.CreateMLCEngine(model,{initProgressCallback:p=>{setProgress(p.text||Math.round((p.progress||0)*100)+'%');}});
  status('Gemma pronto para conversar');setProgress('Modelo carregado com sucesso. Respostas geradas no dispositivo.');
 }catch(e){llm=null;status('Gemma não pôde iniciar');setProgress(e.message);loadButton.disabled=false}
 finally{busy=false}
}
loadButton.onclick=startGemma;
prepare();
