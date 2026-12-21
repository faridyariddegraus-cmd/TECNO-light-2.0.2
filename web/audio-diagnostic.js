// Independent audio diagnostic: works even if the Gemma module fails.
const el=id=>document.getElementById(id);
const report=msg=>{el('audioResult').textContent=msg;};
let ctx=null;
el('toneTest').addEventListener('click',async()=>{
 try{
  const AudioContext=window.AudioContext||window.webkitAudioContext;
  if(!AudioContext)throw Error('Web Audio indisponível');
  ctx=ctx||new AudioContext();
  await ctx.resume();
  const oscillator=ctx.createOscillator(),gain=ctx.createGain();
  oscillator.type='sine';oscillator.frequency.value=440;
  gain.gain.setValueAtTime(0.0001,ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.12,ctx.currentTime+0.05);
  gain.gain.exponentialRampToValueAtTime(0.0001,ctx.currentTime+0.45);
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start();oscillator.stop(ctx.currentTime+0.5);
  report('Tom de teste enviado ao áudio. Se não ouviu, verifique volume e saída de som do iPhone.');
 }catch(e){report('Falha no tom: '+e.message);}
});
el('speechTest').addEventListener('click',()=>{
 const synth=window.speechSynthesis;
 if(!synth||!window.SpeechSynthesisUtterance){report('Síntese de fala não suportada neste navegador.');return;}
 try{
  synth.cancel();
  const utterance=new SpeechSynthesisUtterance('Olá. Este é o teste de voz do TECNO LIGHT.');
  utterance.lang='pt-BR';utterance.rate=1;
  const selected=Number(el('voice').value);
  const voice=synth.getVoices()[selected];
  if(voice)utterance.voice=voice;
  utterance.onstart=()=>report('A reprodução de fala foi iniciada pelo navegador.');
  utterance.onend=()=>report('A reprodução de fala terminou. Você conseguiu ouvir?');
  utterance.onerror=e=>report('Falha de síntese: '+(e.error||'erro desconhecido'));
  synth.speak(utterance);
  report('Solicitação de fala enviada ao navegador; aguardando início...');
 }catch(e){report('Exceção de fala: '+e.message);}
});
el('audioInfo').textContent='SpeechSynthesis: '+(!!window.speechSynthesis?'presente':'ausente')+' · Web Audio: '+(!!(window.AudioContext||window.webkitAudioContext)?'presente':'ausente');
