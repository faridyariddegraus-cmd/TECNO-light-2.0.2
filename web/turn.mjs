// One conversation turn owns its output. Stop invalidates every late callback.
export class TurnController {
  constructor({engine,voice,makeMessages,onStatus=()=>{},onTranscript=()=>{},onReply=()=>{},onAnswer=()=>{},options=()=>({})}) {
    Object.assign(this,{engine,voice,makeMessages,onStatus,onTranscript,onReply,onAnswer,options});
    this.epoch=0; this.active=false; this.generating=false;
  }
  stop() {
    const generating=this.generating;
    this.epoch++; this.active=false; this.generating=false;
    try { this.voice.stop(); } catch {}
    // Voice-only and paused sessions must not interrupt a separately prepared motor.
    if(generating)try { this.engine.stop(); } catch {}
    this.onStatus('idle','Interrompido');
  }
  async run({text,continuous=false,transcribeOnly=false,voiceTest=false}={}) {
    if(this.active) return false;
    const token=++this.epoch;
    this.active=true;
    const current=()=>token===this.epoch;
    try {
      do {
        let input=text; text=undefined;
        if(input===undefined){
          this.onStatus('listening','Ouvindo');
          input=await this.voice.listen({...this.options(),onPartial:v=>{if(current())this.onTranscript(v)}});
        }
        if(!current())return false;
        input=String(input??'').trim();
        if(!input){this.onStatus('idle','Nenhuma fala detectada');return false}
        this.onTranscript(input);
        if(continuous&&!voiceTest&&!transcribeOnly&&/^(?:tecno[ ,]+)?(?:pare|parar|encerre a conversa|encerrar conversa)[.!?]*$/i.test(input)){
          this.onStatus('idle','Conversa encerrada por comando de voz.');
          return true;
        }
        if(transcribeOnly){this.onStatus('idle','Transcrição pronta. Toque em Enviar para usar o motor Apple.');return true}
        if(voiceTest){
          const answer='Teste de voz: ouvi você dizer '+input+'.';
          this.onReply(answer);
          this.onStatus('speaking','Reproduzindo o que foi reconhecido');
          await this.voice.speak(answer,this.options());
          if(!current())return false;
          this.onStatus('idle','Teste de escuta e síntese concluído. Confirme se ouviu a resposta.');
          return true;
        }
        if(!(this.engine.readyFor?.(input)??this.engine.ready)){this.onStatus('idle','Transcrição pronta. Prepare um modelo de IA para conversar.');return false}
        this.onStatus('thinking','Processando');
        const messages=this.makeMessages(input);
        this.generating=true;
        let answer;
        try { answer=await this.engine.generate(messages,{input}); }
        finally { if(current())this.generating=false; }
        if(!current())return false;
        if(typeof answer!=='string'||!answer.trim())throw Error('O modelo não retornou texto.');
        this.onReply(answer);
        if(!current())return false;
        let memoryError='';
        try { await this.onAnswer(input,answer); }
        catch(e){memoryError='Não foi possível salvar a memória: '+String(e?.message||e);}
        if(!current())return false;
        this.onStatus('speaking','Falando');
        try { await this.voice.speak(answer,this.options()); }
        catch(e){if(current())this.onStatus('error','Resposta disponível em texto. Voz: '+String(e?.message||e)+(memoryError?' · '+memoryError:''));return false}
        if(!current())return false;
        if(memoryError){this.onStatus('error','Resposta disponível. '+memoryError);return false;}
      } while(continuous&&current());
      if(current())this.onStatus('idle','Pronto');
      return current();
    } catch(e){if(current())this.onStatus('error',String(e?.message||e));return false}
    finally {if(current()){this.active=false;this.generating=false}}
  }
}
