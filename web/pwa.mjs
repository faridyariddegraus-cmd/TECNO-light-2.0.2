// Registration and diagnostics only. Never cache or request model downloads here.
export async function registerPWA({onStatus = () => {}} = {}) {
  const report = message => { try { onStatus(message); } catch {} };
  if (!globalThis.isSecureContext || !globalThis.navigator?.serviceWorker) {
    report('Instalação offline indisponível neste navegador/contexto.');
    return null;
  }
  const sw = navigator.serviceWorker;
  let registration;
  try {
    registration = await sw.register(new URL('./sw.js', import.meta.url), {
      scope: new URL('./', import.meta.url).href, updateViaCache: 'none'
    });
  } catch (error) {
    report('Não foi possível preparar a interface offline: ' + (error?.message || 'erro desconhecido'));
    return null;
  }
  function status() {
    if (registration.waiting) {
      report('Atualização pronta. Feche as janelas do TECNO e reabra para aplicar.');
    } else if (registration.installing) {
      report('Preparando a interface para uso offline…');
    } else if (sw.controller && registration.active) {
      report('Interface offline preparada. Modelo e voz precisam de validação separada.');
    } else if (registration.active) {
      report('Interface offline preparada. Reabra a página para ativá-la.');
    } else {
      report('Aguardando ativação da interface offline.');
    }
  }
  function monitor(worker) {
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'redundant' && !registration.waiting) {
        report('A instalação/atualização offline falhou. A interface anterior pode continuar em uso.');
      } else {
        status();
      }
    });
  }
  registration.addEventListener('updatefound', () => { monitor(registration.installing); status(); });
  sw.addEventListener('controllerchange', status);
  monitor(registration.installing);
  status();
  return registration;
}
