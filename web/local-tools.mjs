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
  'Defina frase de ativação scouting mode — associa uma frase ao projeto ativo.',
  'Defina estilo de projeto respostas breves — personaliza o tom do projeto.',
  '/estado — informar projeto e modo de memória',
  '/ajuda — consultar os comandos',
  'Você também pode dizer: que horas são, anote comprar material, crie projeto Estudos, ative projeto Estudos.'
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
// Exact, explicitly requested, reversible local operations only.
export function localCommand(input) {
 if(typeof input!=='string'||!input.trim())return null;
 const raw=input.trim(),cmd=normalized(raw).replace(/^tecno[, ]+/, '');
 const config=raw.match(/^(?:tecno[, ]+)?(?:defina|configure) (frase de ativa[çc][ãa]o|estilo de projeto)(?:\s+|:\s*)([\s\S]+)$/i);
 if(config)return {action:normalized(config[1]).startsWith('frase')?'activation':'style',content:config[2].trim().replace(/[.!?]+$/,'')};
 const slash=raw.match(/^\/(nota|projeto)(?:\s+([\s\S]+))?$/i);
 if(slash)return {action:slash[1].toLowerCase(),content:(slash[2]||'').trim()};
 const voice=raw.match(/^(?:tecno[, ]+)?(anote|crie (?:um )?projeto|ative (?:o )?projeto|selecione (?:o )?projeto)(?:\s+|:\s*)([\s\S]+)$/i);
 if(voice){
  const action=/^anote/i.test(voice[1])?'nota':/^crie/i.test(voice[1])?'projeto':'select';
  const content=voice[2].trim().replace(action==='nota'?/$^/:/[.!?]+$/,'');
  return {action,content};
 }
 const readOnly=['/ajuda','ajuda','comandos','o que voce pode fazer','/hora','hora','horario','que horas sao','qual a hora','que hora e','/data','data','hoje','que dia e hoje','qual e a data','qual a data','/projetos','projetos','listar projetos','meus projetos','/notas','notas','listar notas','minhas notas','/estado','estado','status'];
 return readOnly.includes(cmd)?{action:'read',content:cmd}:null;
}

export function localReply(input,memory,{now=()=>new Date(),timeZone}={}) {
  if(typeof input!=='string'||!input.trim())return HELP;
  const raw=input.trim();
  const cmd=normalized(raw).replace(/^tecno[, ]+/, '');
  // State mutations are deliberately limited to explicit commands, including spoken form.
  const mutation=localCommand(raw);
  if(mutation&&mutation.action!=='read'){
    const {action,content}=mutation;
    if(action==='activation'||action==='style'){
      try{
       if(action==='activation'){if(content.length>80)throw Error('A frase deve ter até 80 caracteres.');memory.setActivation(content);return 'Frase de ativação configurada para '+memory.currentProject.name+'.';}
       if(content.length>300)throw Error('O estilo deve ter até 300 caracteres.');memory.setProjectStyle(content);return 'Estilo configurado para '+memory.currentProject.name+'.';
      }catch(e){return 'Não foi possível configurar: '+e.message;}
    }
    if(action==='select'){
      const project=memory.state.projects.find(p=>normalized(p.name)===normalized(content));
      if(!project)return 'Projeto não encontrado. Diga listar projetos.';
      memory.selectProject(project.id);
      return 'Projeto '+memory.currentProject.name+' ativado.';
    }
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
  const activation=memory.matchActivation?.(raw);
  if(activation){memory.selectProject(activation);return 'Projeto '+memory.currentProject.name+' ativado pela frase configurada.';}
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
      return 'Este modo não usa IA generativa. Posso informar o horário e a data, criar notas ou organizar projetos. Diga ajuda para consultar comandos, ou prepare um motor de IA para perguntas gerais.';
  }
}
