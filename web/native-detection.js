const statusEl=document.getElementById('nativeStatus');
const detailsEl=document.getElementById('nativeDetails');
function diagnose(){
 const ua=navigator.userAgent||'';
 const appleMobile=/iPhone|iPad|iPod/.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const appleDesktop=/Macintosh|Mac OS X/.test(ua)&&!appleMobile;
 const webgpu=!!navigator.gpu;
 const webSpeech=!!(window.SpeechRecognition||window.webkitSpeechRecognition);
 const nativeBridge=window.webkit?.messageHandlers?.tecnoNativeModel;
 let platform=appleMobile?'iPhone/iPad detectado':appleDesktop?'Mac detectado':'Plataforma não identificada como Apple';
 let state=nativeBridge?'Ponte de aplicativo nativo detectada (disponibilidade ainda não confirmada)':appleMobile||appleDesktop?'Dispositivo Apple identificado; disponibilidade da IA nativa desconhecida':'Não foi detectado um dispositivo Apple';
 statusEl.textContent=state;
 detailsEl.textContent=platform+' · WebGPU: '+(webgpu?'presente':'ausente')+' · Reconhecimento de fala web: '+(webSpeech?'presente':'ausente')+'. O navegador não pode consultar SystemLanguageModel da Apple diretamente. Apenas um aplicativo Swift nativo pode verificar se o modelo está instalado, habilitado e pronto.';
}
document.getElementById('nativeRefresh').addEventListener('click',diagnose);
diagnose();
