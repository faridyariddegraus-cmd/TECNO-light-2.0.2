// Deterministic, local utilities. This is not an LLM and does not call services.
const normalized = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  .replace(/[?!.,]+$/g,'').replace(/\s+/g,' ').trim();
const HELP = [
  'Utilidades locais — sem IA generativa ou internet.',
  '/hora — horário do dispositivo',
  '/data — data do dispositivo',
  '/projetos — listar projetos',
  '/notas — consultar as notas do projeto ativo',
  '/nota texto — criar uma nota no projeto ativo',
  '/projeto nome — criar e ativar um projeto',
  '/estado — informar projeto e modo de memória',
  '/ajuda — consultar os comandos'
].join('\n');

function formatDate(now, kind, timeZone) {
  const value = typeof now === 'function' ? now() : now;
  const date=value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error('O horário do dispositivo não está disponível.');
  const options=kind==='time'?{hour:'2-digit',minute:'2-digit',hour12:false}:{dateStyle:'full'};
  if(timeZone)options.timeZone=timeZone;
  return new Intl.DateTimeFormat('pt-BR',options).format(date);
}
function projectList(memory) {
  const state=memory.state;
  const list=state.projects.map(p => (p.id===state.activeProjectId?'• [Ativo] ':'• ')+p.name);
  return 'Projetos locais ('+state.projects.length+'):\n'+list.join('\n');
}
function noteList(memory) {
  const notes=memory.notes;
  if(!notes.length)return 'O projeto ativo ainda não tem notas.';
  // Keep a compact, voice-friendly answer, rather than silently losing long history.
  const tail=notes.slice(-5);
  const result=tail.map((note,i)=>`• ${note.text.length>200?note.text.slice(0,200)+'…':note.text}`);
  return 'Notas do projeto '+memory.currentProject.name+' ('+notes.length+'):\n'+result.join('\n')+
    (notes.length>tail.length?'\nMostrando as cinco últimas. Abra Memória para consultar todas.':'')+
    (tail.some(n=>n.text.length>200)?'\nTextos longos resumidos por recorte. Veja o conteúdo completo em Memória.':'');
}
export function localReply(input,memory,{now=()=>new Date(),timeZone}={}) {
  if(typeof input!=='string'||!input.trim())return HELP;
  const raw=input.trim();
  const cmd=normalized(raw);
  // State mutations are deliberately limited to explicit slash commands.
  const mutation=raw.match(/^\/(nota|projeto)(?:\s+([\s\S]+))?$/i);
  if(mutation){
    const action=mutation[1].toLowerCase();
    const content=(mutation[2]||'').trim();
    if(!content)return action==='nota'?'Informe a nota: /nota texto':'Informe o nome: /projeto nome';
    if(action==='nota'&&content.length>600)return 'A nota deve ter até 600 caracteres. Divida o texto em partes.';
    if(action==='projeto'&&content.length>60)return 'O nome do projeto deve ter até 60 caracteres.';
    try {
      if(action==='nota'){
        memory.addNote(content);
        return 'Nota criada no projeto '+memory.currentProject.name+'.';
      }
      memory.addProject(content);
      return 'Projeto '+memory.currentProject.name+' criado e ativado.';
    }catch(error){
      return 'Não foi possível concluir: '+(error?.message||'erro local.');
    }
  }
  switch(cmd){
    case '/ajuda':case 'ajuda':case 'comandos':case 'o que voce pode fazer':return HELP;
    case '/hora':case 'hora':case 'horario':case 'que horas sao':case 'qual a hora':case 'que hora e':
      try{return 'Horário do dispositivo: '+formatDate(now,'time',timeZone)+'.';}catch(e){return e.message;}
    case '/data':case 'data':case 'hoje':case 'que dia e hoje':case 'qual e a data':case 'qual a data':
      try{return 'Hoje é '+formatDate(now,'date',timeZone)+'.';}catch(e){return e.message;}
    case '/projetos':case 'projetos':case 'listar projetos':case 'meus projetos':return projectList(memory);
    case '/notas':case 'notas':case 'listar notas':case 'minhas notas':return noteList(memory);
    case '/estado':case 'estado':case 'status':
      return 'Modo de utilidades locais (sem IA generativa). Projeto ativo: '+memory.currentProject.name+'. Memória: '+(memory.unlocked?'cofre aberto; gravação depende de salvamento protegido.':'apenas sessão.')+'';
    default:
      return 'Este modo não usa IA generativa: só executa os comandos locais disponíveis. Digite /ajuda para consultar os comandos ou escolha um motor de IA.';
  }
}
