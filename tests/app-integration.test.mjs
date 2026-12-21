import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
class Element {
 constructor(id=''){this.id=id;this.value='';this.textContent='';this.checked=false;this.disabled=false;this.dataset={};this.children=[];}
 replaceChildren(...children){this.children=children;if(children.length&&children[0].value!==undefined)this.value=children[0].value;}
 add(child){this.children.push(child);if(this.children.length===1)this.value=child.value;}
 append(...children){this.children.push(...children);}
}
test('application boot without GPU, local project, note, agent and voice fallback',async()=>{
 const html=await readFile(new URL('../web/index.html',import.meta.url),'utf8');
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
 assert.equal(new Set(ids).size,ids.length);
 const elements=new Map(ids.map(id=>[id,new Element(id)]));
 const get=id=>elements.get(id);
 const storage=new Map();
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{userAgent:'Test browser'}});
 globalThis.window=globalThis;globalThis.document={getElementById:get,createElement:()=>new Element()};
 globalThis.Option=class {constructor(label,value){this.label=label;this.value=value}};
 globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
 globalThis.confirm=()=>true;globalThis.isSecureContext=true;
 await import('../web/main.js');
 await new Promise(resolve=>setTimeout(resolve,10));
 assert.match(get('engineInfo').textContent,/WebGPU/);
 assert.equal(get('load').disabled,true);
 assert.equal(get('agent').children.length,12);
 assert.equal(get('project').children.length,1);
 get('newProject').value='Pesquisa';await get('addProject').onclick();
 await new Promise(resolve=>setTimeout(resolve,5));
 assert.equal(get('project').children.length,2);
 get('note').value='Nota de teste';await get('addNote').onclick();await new Promise(resolve=>setTimeout(resolve,5));
 assert.equal(get('notes').children.length,1);
 assert.equal(get('notes').children[0].children[0].textContent,'Nota de teste');
 get('transcript').value='Olá';get('send').onclick();await new Promise(resolve=>setTimeout(resolve,5));
 assert.match(get('status').textContent,/modelo/);
 assert.equal(get('reply').value,'');
 await get('preview').onclick();assert.match(get('audioResult').textContent,/Falha de voz/);
 assert.equal(storage.size,0);
});
