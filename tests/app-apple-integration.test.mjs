import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
class Element {
 constructor(id=''){this.id=id;this.value='';this.textContent='';this.checked=false;this.disabled=false;this.hidden=false;this.dataset={};this.children=[];this.option={disabled:true};}
 replaceChildren(...children){this.children=children;if(children.length&&children[0].value!==undefined)this.value=children[0].value;}
 add(child){this.children.push(child);if(this.children.length===1)this.value=child.value;}
 append(...children){this.children.push(...children)}
 querySelector(){return this.option}
 querySelectorAll(){return this.children.flatMap(x=>x.children||[]).filter(x=>x.type==='button')}
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
test('iOS priorities: real Shortcut URL handoff, explicit clipboard import, cancellation and actual offline utility',async()=>{
 const html=await readFile(new URL('../web/index.html',import.meta.url),'utf8');
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
 assert.equal(ids.length,new Set(ids).size);
 const elements=new Map(ids.map(id=>[id,new Element(id)])), get=id=>elements.get(id);
 const storage=new Map([['tecno.203.mode','apple']]);let clipboardReads=0, setupCopied='';
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{userAgent:'iPhone',clipboard:{async writeText(value){setupCopied=value},async readText(){clipboardReads++;return 'Resposta importada de teste';}}}});
 globalThis.window=globalThis;globalThis.document={getElementById:get,createElement:()=>new Element()};
 globalThis.Option=class {constructor(label,value){this.label=label;this.value=value}};
 globalThis.location={href:'https://example.test/web/'};
 globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
 globalThis.confirm=()=>true;globalThis.isSecureContext=true;
 await import('../web/main.js');await tick();
 assert.equal(get('engineMode').value,'apple');
 assert.equal(get('applePanel').hidden,false);
 assert.equal(get('webPanel').hidden,true);
 assert.equal(get('load').disabled,true);
 assert.equal(get('appleImport').disabled,true);
 get('transcript').value='Teste local: como funciona?';
 assert.equal(get('send').disabled,true);
 get('send').onclick();
 assert.equal(location.href,'https://example.test/web/');
 await get('appleCopySetup').onclick();
 assert.match(setupCopied,/TECNO LIGHT.*Entrada do Atalho.*No Dispositivo/);
 get('appleInstall').onclick();
 assert.equal(location.href,'shortcuts://create-shortcut');
 assert.equal(get('send').disabled,true);
 get('appleSetupConfirmed').checked=true;get('appleSetupConfirmed').onchange();
 assert.equal(get('send').disabled,false);
 assert.equal(storage.get('tecno.203.appleSetupConfirmed'),'yes');
 get('send').onclick();
 assert.match(location.href,/^shortcuts:\/\/run-shortcut\?name=TECNO%20LIGHT&input=text&text=/);
 assert.match(decodeURIComponent(location.href),/Teste local: como funciona\?/);
 assert.equal(get('project').disabled,true);
 assert.equal(get('reply').value,'');
 assert.equal(clipboardReads,0);
 await get('applePaste').onclick();
 assert.equal(clipboardReads,1);assert.equal(get('reply').value,'');
 assert.equal(get('appleImport').disabled,false);
 await get('appleImport').onclick();
 assert.equal(get('reply').value,'Resposta importada de teste');
 assert.match(get('appleStatus').textContent,/não verifica/);
 assert.equal(get('project').disabled,false);
 assert.equal(get('appleImport').disabled,true);
 assert.deepEqual([...storage.values()],['apple','yes'],'Only setup confirmation is stored; private prompt/answer stayed in memory');
 get('transcript').value='Cancelar esta solicitação';
 get('send').onclick();get('appleCancel').onclick();
 assert.equal(get('appleImport').disabled,true);assert.equal(get('appleReturn').value,'');
 await get('appleImport').onclick();assert.equal(get('reply').value,'');
 get('engineMode').value='local';await get('engineMode').onchange();
 assert.equal(get('localPanel').hidden,false);assert.equal(get('applePanel').hidden,true);
 get('transcript').value='/nota anotação real';await get('send').onclick();
 assert.match(get('reply').value,/nota|anota/i);
 assert.equal(get('notes').children.length,1);
 assert.equal(get('notes').children[0].children[0].textContent,'anotação real');
 assert.equal(get('notes').children[0].children[1].disabled,false);
 await get('notes').children[0].children[1].onclick();await tick();
 assert.equal(get('notes').children.length,0);
 assert.equal(storage.get('tecno.203.mode'),'local');
 assert.ok(![...storage.values()].join(' ').includes('anotação real'));
});
