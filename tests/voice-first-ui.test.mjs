import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
const css=readFileSync(new URL('../web/style.css',import.meta.url),'utf8');

test('voice-first interface presents real status and primary controls before secondary features',()=>{
  const primary=['orb','status','stop','listen','finish','transcript','send','reply','readReply'];
  const indexes=primary.map(id=>html.indexOf('id="'+id+'"'));
  assert.ok(indexes.every(i=>i>=0&&i<html.indexOf('id="settings"')));
  for(const id of ['stop','listen','finish','send','readReply']){
    assert.match(html,new RegExp('<button[^>]*id="'+id+'"[^>]*disabled'));
  }
  assert.match(html,/id="status"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(html,/id="listen"[^>]*aria-describedby="status"/);
});

test('HTML labels, links and ARIA references resolve to unique existing targets',()=>{
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
  assert.equal(new Set(ids).size,ids.length);
  for(const ref of html.matchAll(/\b(?:for|aria-describedby|aria-labelledby|href)="#?([^"]+)"/g)){
    if(ref[0].startsWith('href=')&&!ref[0].startsWith('href="#'))continue;
    for(const id of ref[1].split(' '))assert.ok(ids.includes(id),ref[0]);
  }
});

test('orb state indicators use explicit states and accommodate reduced motion',()=>{
  for(const state of ['listening','thinking','speaking','error','recovering'])assert.ok(css.includes('data-state="'+state+'"'));
  assert.match(css,/@media\(prefers-reduced-motion:reduce\)[\s\S]*?animation:none!important/);
  assert.match(css,/\[hidden\]\s*\{\s*display:none !important/);
  assert.match(css,/@media\(min-width:750px\)/);
  assert.match(css,/safe-area-inset-top/);
});
