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
  async run({text,continuous=false,transcribeOnly=false}={}) {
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
        if(transcribeOnly){this.onStatus('idle','Transcrição pronta. Toque em Enviar para usar o motor Apple.');return true}
        if(!this.engine.ready){this.onStatus('idle','Transcrição pronta. Autorize e inicialize um modelo para responder.');return false}
        this.onStatus('thinking','Processando');
        const messages=this.makeMessages(input);
        this.generating=true;
        let answer;
        try { answer=await this.engine.generate(messages); }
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
