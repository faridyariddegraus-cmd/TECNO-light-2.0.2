// One conversation turn owns its output. Stop invalidates every late callback.
export class TurnController {
  constructor({engine,voice,makeMessages,onStatus=()=>{},onTranscript=()=>{},onReply=()=>{},onAnswer=()=>{},options=()=>({})}) {
    Object.assign(this,{engine,voice,makeMessages,onStatus,onTranscript,onReply,onAnswer,options});
    this.epoch=0; this.active=false;
  }
  stop() {
    this.epoch++; this.active=false;
    try { this.voice.stop(); } catch {}
    try { this.engine.stop(); } catch {}
    this.onStatus('idle','Interrompido');
  }
  async run({text,continuous=false}={}) {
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
        if(!this.engine.ready){this.onStatus('idle','Transcrição pronta. Autorize e inicialize um modelo para responder.');return false}
        this.onStatus('thinking','Processando');
        const answer=await this.engine.generate(this.makeMessages(input));
        if(!current())return false;
        if(typeof answer!=='string'||!answer.trim())throw Error('O modelo não retornou texto.');
        this.onReply(answer);
        try { await this.onAnswer(input,answer); }
        catch(e){if(current())this.onStatus('error','Resposta pronta; não foi possível salvar a memória: '+e.message);}
        if(!current())return false;
        this.onStatus('speaking','Falando');
        try { await this.voice.speak(answer,this.options()); }
        catch(e){if(current())this.onStatus('error','Resposta disponível em texto. Voz: '+e.message);return false}
      } while(continuous&&current());
      if(current())this.onStatus('idle','Pronto');
      return current();
    } catch(e){if(current())this.onStatus('error',String(e?.message||e));return false}
    finally {if(current())this.active=false}
  }
}
