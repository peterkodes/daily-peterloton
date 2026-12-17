// Real Chromium / actual portal script; simulated Supabase API and popup only.
// All network requests in this context are intercepted; no hosted identities.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {chromium} from 'playwright';
const portal='https://vivamidia.com.br',kodes='https://app.kodes.com.br';
const script=fs.readFileSync(new URL('../reader-comments.js',import.meta.url),'utf8');
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext();
 let initialLinked=false;
 const html=()=>`<!doctype html><meta charset="utf-8"><title>Synthetic portal</title>
 <style>article{min-height:180px}button{margin:4px}</style>
 <header><span id="reader-state"></span><a id="reader-account"></a><button id="reader-logout">Sair</button><button id="kodes-reader-status"></button></header>
 <article data-article-slug="alpha" id="article-alpha"><h2>Primeira notícia</h2></article>
 <article data-article-slug="beta" id="article-beta"><h2>Segunda notícia</h2></article>
 <script>
 let uid='synthetic-alpha',linked=${initialLinked},grant=null,listener;
 const log=[],session=()=>({user:{id:uid},access_token:'synthetic-session-'+uid});
 const identity=()=>({reader_id:uid,linked,level:linked?2:1,can_comment:linked,
   identity:linked?{name:'Reader Alpha',kodes_id:'KODES-2026-ABC123'}:null});
 const result=data=>({data,error:null});
 const api={
  auth:{onAuthStateChange(cb){listener=cb;cb('INITIAL_SESSION',session());},
   async getUser(){return result({user:{id:uid}});},async getSession(){return result({session:session()});},
   async signOut(){listener('SIGNED_OUT',null);return result(null);}},
  from(table){let filters={};const q={select(){return q;},eq(k,v){filters[k]=v;return q;},or(){return q;},order(){return q;},limit(){return q;},range(){return Promise.resolve(result([]));},
   maybeSingle(){return Promise.resolve(result(table==='profiles'?{display_name:uid}:table==='articles'?{id:filters.slug,comments_enabled:true}:table==='kodes_comment_grants'?grant:table==='kodes_comment_moderation_settings'?{approval_mode:'manual'}:null));},
   then(ok,fail){return Promise.resolve(result([])).then(ok,fail);}};return q;},
  functions:{async invoke(name,{body}){
   log.push({...body});
   if(name!=='kodes-comment-grant'||body.expected_viva_user_id!==uid)return {data:null,error:'wrong account'};
   if(body.action==='identity_status')return result(identity());
   if(body.action==='refresh_linked'&&linked||body.ticket==='T'.repeat(43)){
    linked=true;grant={level:2,expires_at:new Date(Date.now()+120000).toISOString()};
    return result({reader_id:uid,authorized:true,...grant});
   }
   return {data:null,error:'bad ticket'};
  }}
 };
 window.fixture={log,switchReader(){uid='synthetic-beta';linked=false;grant=null;listener('SIGNED_IN',session());}};
 window.supabase={createClient:()=>api};
 </script><script src="/reader-comments.js"></script>`;
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin===portal&&url.pathname==='/reader-comments.js')return route.fulfill({contentType:'application/javascript',body:script});
  if(url.origin===portal&&url.pathname==='/')return route.fulfill({contentType:'text/html',body:html()});
  if(url.origin===kodes&&url.pathname==='/connect/viva')return route.fulfill({contentType:'text/html',body:`<!doctype html><title>Synthetic Kodes popup</title><script>window.messages=[];addEventListener('message',e=>{if(e.origin==='https://vivamidia.com.br')messages.push(e.data);});</script>`});
  return route.abort();
 });
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const waitForOriginal=async()=>{try{await page.waitForFunction(()=>document.activeElement?.closest('article')?.id==='article-alpha'&&document.activeElement?.tagName==='TEXTAREA',{},{timeout:10000});}catch(e){console.error('Synthetic focus diagnosis',await page.evaluate(()=>({active:document.activeElement?.tagName,article:document.activeElement?.closest('article')?.id,formHidden:document.querySelector('#article-alpha form')?.hidden,open:document.querySelector('#article-alpha details')?.open,identity:document.getElementById('kodes-reader-status')?.textContent,calls:window.fixture.log})),errors);throw e;}};
 await page.goto(portal+'/');
 await page.waitForFunction(()=>document.getElementById('reader-state').textContent.includes('synthetic-alpha'));
 await page.waitForFunction(()=>window.fixture.log.some(x=>x.action==='identity_status'));
 const a=page.locator('#article-alpha'),b=page.locator('#article-beta');
 const [popup]=await Promise.all([page.waitForEvent('popup'),a.getByRole('button',{name:'Comentar com Kodes-ID',exact:true}).click()]);
 await popup.waitForLoadState();
 const state=new URL(popup.url()).searchParams.get('state');
 assert.match(state,/^[a-f0-9]{48}$/);
 const request='11111111-2222-4333-8444-555555555555';
 const send=(type,fields={})=>popup.evaluate(({type,state,fields,portal})=>{
  opener.postMessage({type,state,...fields},portal);
 },{type,state,fields,portal});
 await send('kodes:vortice:reader-request');
 await popup.waitForFunction(()=>messages.some(x=>x.type==='kodes:vortice:reader-proof'));
 assert.equal(await popup.evaluate(()=>messages.find(x=>x.type==='kodes:vortice:reader-proof').access_token),'synthetic-session-synthetic-alpha');
 // An invalid nonce must not be redeemed.
 await send('kodes:vortice:ticket',{state:'invalid',ticket:'T'.repeat(43),request});
 // A second article opened during the existing popup must not steal return focus.
 await b.getByRole('button',{name:'Comentar com Kodes-ID',exact:true}).click();
 await send('kodes:vortice:ticket',{ticket:'T'.repeat(43),request});
 await popup.waitForFunction(()=>messages.some(x=>x.type==='kodes:vortice:ack'&&x.accepted===true));
 assert.equal(await popup.evaluate(()=>messages.find(x=>x.type==='kodes:vortice:ack').request),request);
 await popup.close();await page.bringToFront();
 await waitForOriginal();
 assert.match(await page.locator('#kodes-reader-status').innerText(),/KODES-2026-ABC123/);
 assert.equal(await page.evaluate(()=>window.fixture.log.filter(x=>x.ticket).length),1);
 // New page load: the server fixture recognizes the same linked identity.
 initialLinked=true;
 await page.reload();
 await page.waitForFunction(()=>document.getElementById('kodes-reader-status').textContent.includes('KODES-2026-ABC123'));
 await a.getByRole('button',{name:'Comentar com Kodes-ID',exact:true}).click();
 await waitForOriginal();
 assert.equal(await page.evaluate(()=>window.fixture.log.filter(x=>x.action==='refresh_linked').length),1);
 assert.equal(context.pages().length,1,'recognized identity renews without a second popup');
 await page.evaluate(()=>window.fixture.switchReader());
 await page.waitForFunction(()=>document.getElementById('reader-state').textContent.includes('synthetic-beta'));
 assert.doesNotMatch(await page.locator('#kodes-reader-status').innerText(),/KODES-2026-ABC123/);
 assert.equal(await a.locator('form').isHidden(),true);
 assert.deepEqual(errors,[]);
 console.log('Viva Chromium passed: popup proof and ACK, original article focus, persistent recognized identity, no second popup and account switch isolation (synthetic API).');
}finally{await browser.close();}
