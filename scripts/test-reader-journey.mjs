// Real Chromium / actual portal script; simulated Supabase API and popup only.
// All network requests in this context are intercepted; no hosted identities.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {chromium} from 'playwright';
const portal='https://vivamidia.com.br',kodes='https://app.kodes.com.br';
const script=fs.readFileSync(new URL('../reader-comments.js',import.meta.url),'utf8');
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}: {})});
try{
 const context=await browser.newContext();
 const accountHTML=fs.readFileSync(new URL('../account.html',import.meta.url),'utf8');
 const accountScript=fs.readFileSync(new URL('../reader-auth.js',import.meta.url),'utf8');
 let accountHasProfile=true,accountAlreadySignedIn=false,accountConfirmed=true;
 const accountFixture=()=>`
 const u={id:'synthetic-alpha',email:'reader@example.invalid',email_confirmed_at:${accountConfirmed?"'2026-01-01T00:00:00Z'":"null"},user_metadata:{}};
 let signed=${accountAlreadySignedIn},hasProfile=${accountHasProfile};
 const session=()=>({user:u,access_token:'synthetic'});
 const result=data=>({data,error:null});
 const api={auth:{
 onAuthStateChange(cb){cb('INITIAL_SESSION',signed?session():null);},
 async signInWithPassword(){signed=true;return result({session:session()});},
 async getUser(){return result({user:signed?u:null});}
 },from(table){
 const q={select(){return q;},eq(){return q;},order(){return q;},limit(){return Promise.resolve(result([]));},
 maybeSingle(){return Promise.resolve(result(table==='profiles'&&hasProfile?{id:u.id,display_name:'Reader Alpha'}:null));},
 insert(){hasProfile=true;return Promise.resolve(result(null));}};
 return q;
 }};
 window.supabase={createClient:()=>api};
 `;
 let initialLinked=false,initialGrant=false,missingArticle=false,threadOffline=false;
 const styles=Array.from(fs.readFileSync(new URL('../index.html',import.meta.url),'utf8').matchAll(/<style\b[^>]*>[\s\S]*?<\/style>/gi),m=>m[0]).join('');
 const html=()=>`<!doctype html><meta charset="utf-8"><title>Synthetic portal</title>
 <meta name="viewport" content="width=device-width, initial-scale=1.0">
 ${styles}<style>article{min-height:180px}button{margin:4px}</style>
 <header class="kodes-site-nav"><span id="reader-state"></span><a id="reader-account"></a><button id="reader-logout">Sair</button><button id="kodes-reader-status"></button></header>
 <article data-article-slug="alpha" id="article-alpha"><h2>Primeira notícia</h2></article>
 <article data-article-slug="beta" id="article-beta"><h2>Segunda notícia</h2></article>
 <script>
 let uid='synthetic-alpha',linked=${initialLinked},grant=${initialGrant}?{level:2,expires_at:new Date(Date.now()+120000).toISOString()}:null,listener;
 let missing=${missingArticle},threadDown=${threadOffline};
 const log=[],session=()=>({user:{id:uid},access_token:'synthetic-session-'+uid});
 const identity=()=>({reader_id:uid,linked,level:linked?2:1,can_comment:linked,
   identity:linked?{name:'Reader Alpha',kodes_id:'KODES-2026-ABC123'}:null});
 const result=data=>({data,error:null});
 const api={
  auth:{onAuthStateChange(cb){listener=cb;cb('INITIAL_SESSION',session());},
   async getUser(){return result({user:{id:uid}});},async getSession(){return result({session:session()});},
   async signOut(){listener('SIGNED_OUT',null);return result(null);}},
  from(table){let filters={};const q={select(){return q;},eq(k,v){filters[k]=v;return q;},or(){return q;},order(){return q;},limit(){return q;},range(){return Promise.resolve(result([]));},
   maybeSingle(){return Promise.resolve(result(table==='profiles'?{display_name:uid}:table==='articles'?(missing?null:{id:filters.slug,comments_enabled:true}):table==='kodes_comment_grants'?grant:table==='kodes_comment_moderation_settings'?{approval_mode:'manual'}:null));},
   insert(payload){log.push({insert:payload});return Promise.resolve(result(null));},
   then(ok,fail){return Promise.resolve(table==='comments'&&threadDown?{data:null,error:'thread offline'}:result([])).then(ok,fail);}};return q;},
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
 window.fixture={log,registerArticle(){missing=false;},switchReader(){uid='synthetic-beta';linked=false;grant=null;listener('SIGNED_IN',session());}};
 window.supabase={createClient:()=>api};
 </script><script src="/reader-comments.js"></script>`;
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin===portal&&url.pathname==='/account')return route.fulfill({contentType:'text/html',body:accountHTML});
  if(url.origin===portal&&url.pathname==='/reader-auth.js')return route.fulfill({contentType:'application/javascript',body:accountScript});
  if(url.hostname==='cdn.jsdelivr.net')return route.fulfill({contentType:'application/javascript',body:accountFixture()});
  if(url.origin===portal&&url.pathname==='/reader-comments.js')return route.fulfill({contentType:'application/javascript',body:script});
  if(url.origin===portal&&url.pathname==='/')return route.fulfill({contentType:'text/html',body:html()});
  if(url.origin===kodes&&url.pathname==='/connect/viva')return route.fulfill({contentType:'text/html',body:`<!doctype html><title>Synthetic Kodes popup</title><script>window.messages=[];addEventListener('message',e=>{if(e.origin==='https://vivamidia.com.br')messages.push(e.data);});</script>`});
  return route.abort();
 });
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const waitForOriginal=async()=>{try{await page.waitForFunction(()=>document.activeElement?.closest('article')?.id==='article-alpha'&&document.activeElement?.tagName==='TEXTAREA',{},{timeout:10000});}catch(e){console.error('Synthetic focus diagnosis',await page.evaluate(()=>({active:document.activeElement?.tagName,article:document.activeElement?.closest('article')?.id,formHidden:document.querySelector('#article-alpha form')?.hidden,open:document.querySelector('#article-alpha details')?.open,identity:document.getElementById('kodes-reader-status')?.textContent,calls:window.fixture.log})),errors);throw e;}};
 await page.goto(portal+'/');
 await page.waitForFunction(()=>document.getElementById('reader-state').textContent.includes('synthetic-alpha')||document.getElementById('reader-state').textContent.includes('Reader Alpha'));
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
 // Existing grant without a verified link/identity never creates a misleading badge or editor.
 initialGrant=true;initialLinked=false;
 await page.reload();await page.waitForFunction(()=>window.fixture.log.some(x=>x.action==='identity_status'));
 assert.equal(await page.locator('#kodes-reader-status').getAttribute('aria-label'),'Entrar com Kodes-ID');
 assert.equal(await a.locator('form').isHidden(),true);
 // New article missing in DB: explicit status, no silent scroll or false editor.
 initialLinked=true;missingArticle=true;
 await page.reload();await page.waitForFunction(()=>document.getElementById('kodes-reader-status').textContent.includes('KODES-2026-ABC123'));
 await a.getByRole('button',{name:'Comentar com Kodes-ID',exact:true}).click();
 await a.getByText('Esta publicação ainda não está registrada no serviço de comentários.',{exact:false}).waitFor();
 assert.equal(await a.locator('form').isHidden(),true);
 await page.evaluate(()=>window.fixture.registerArticle());
 await a.getByRole('button',{name:'Atualizar comentários',exact:true}).click();
 await waitForOriginal();
 assert.equal(await a.locator('form').isVisible(),true);
 // Canonical signer and prototype-style badge; real form sends to the intended article.
 assert.match(await a.locator('.viva-kodes-compose-signature').innerText(),/Reader Alpha[\s\S]*KODES-2026-ABC123/);
 await a.locator('textarea').fill('Synthetic comment, not transmitted');
 await a.getByRole('button',{name:'Publicar',exact:true}).click();
 await page.waitForFunction(()=>window.fixture.log.some(x=>x.insert));
 assert.equal(await page.evaluate(()=>window.fixture.log.find(x=>x.insert).insert.article_id),'alpha');
 // Thread list failure must not conceal already authorized composer.
 missingArticle=false;threadOffline=true;
 await page.setViewportSize({width:390,height:844});
 await page.reload();await page.waitForFunction(()=>document.getElementById('kodes-reader-status').textContent.includes('KODES-2026-ABC123'));
 await a.getByRole('button',{name:'Comentar com Kodes-ID',exact:true}).click();
 await waitForOriginal();
 await a.getByText('Não foi possível carregar os comentários.',{exact:false}).waitFor();
 assert.equal(await a.locator('form').isVisible(),true);
 const dimensions=await a.locator('form').evaluate(e=>({width:e.getBoundingClientRect().width,scroll:e.scrollWidth}));
 assert.ok(dimensions.scroll<=dimensions.width+2,'mobile composer overflows');
 await page.locator('#kodes-reader-status').click();
 await page.locator('.viva-kodes-credential-card').waitFor();
 const card=page.locator('.viva-kodes-credential-card');
 assert.match(await card.innerText(),/KODES-2026-ABC123/);
 assert.match(await card.innerText(),/kodes›[\s\S]*Identidade vinculada[\s\S]*CREDENCIAIS POR ÁREA[\s\S]*Nenhum nível por domínio[\s\S]*Autorização de participação/);
 assert.doesNotMatch(await card.innerText(),/● Verificada|Emitido em|Válido até/);
 const cardSize=await card.evaluate(e=>({width:e.getBoundingClientRect().width,scroll:e.scrollWidth}));
 assert.ok(cardSize.scroll<=cardSize.width+2,'mobile identity card overflows');
 // Real account page -> verified sign-in -> original article -> editor.
 initialLinked=true;initialGrant=false;threadOffline=false;
 await page.goto(portal+'/account?return_article=alpha');
 await page.locator('#guest').waitFor();
 await page.locator('#email').fill('reader@example.invalid');
 await page.locator('#password').fill('synthetic-only-password');
 await page.locator('#submit').click();
 await page.waitForURL(portal+'/#article-alpha');
 await waitForOriginal();
 assert.equal(await page.evaluate(()=>window.fixture.log.filter(x=>x.action==='refresh_linked').length),1);
 assert.equal(context.pages().length,1,'no automatic cross-origin popup');
 assert.equal(await b.locator('details').evaluate(e=>e.open),false);
 // Unlinked identity: open the original discussion and offer a deliberate continuation.
 initialLinked=false;
 await page.goto(portal+'/?kodes_action=comment#article-beta');
 await page.waitForURL(portal+'/#article-beta');
 await b.getByRole('button',{name:'Entrar com Kodes-ID',exact:true}).waitFor();
 await page.waitForFunction(()=>document.activeElement?.closest('article')?.id==='article-beta'&&document.activeElement?.textContent==='Entrar com Kodes-ID');
 assert.equal(await b.locator('form').isHidden(),true);
 assert.equal(context.pages().length,1);
 // Already valid grant is reused, including mobile.
 initialLinked=true;initialGrant=true;
 await page.goto(portal+'/?kodes_action=comment#article-alpha');
 await page.waitForURL(portal+'/#article-alpha');
 await waitForOriginal();
 assert.equal(await page.evaluate(()=>window.fixture.log.filter(x=>x.action==='refresh_linked').length),0);
 // Ordinary account page and invalid return target do not redirect.
 accountAlreadySignedIn=true;
 await page.goto(portal+'/account');
 await page.locator('#member').waitFor();
 await page.waitForFunction(()=>document.getElementById('status').textContent.includes('Account active'));
 assert.equal(new URL(page.url()).pathname,'/account');
 await page.goto(portal+'/account?return_article=%2F%2Fevil.invalid');
 await page.waitForFunction(()=>document.getElementById('status').textContent.includes('Account active'));
 assert.equal(new URL(page.url()).pathname,'/account');
 // Email verification and saved profile are independently required.
 accountConfirmed=false;
 await page.goto(portal+'/account?return_article=alpha');
 await page.waitForFunction(()=>document.getElementById('status').textContent.includes('Confirme seu e-mail'));
 assert.equal(new URL(page.url()).pathname,'/account');
 accountConfirmed=true;accountHasProfile=false;
 await page.goto(portal+'/account?return_article=alpha');
 await page.waitForFunction(()=>document.getElementById('profile-settings').open);
 await page.locator('#profile-name').fill('Reader Alpha');
 await page.locator('#profile-form button').click();
 await page.waitForURL(portal+'/#article-alpha');
 await waitForOriginal();
 accountHasProfile=true;
 await page.goto(portal+'/account?return_article=alpha#type=recovery');
 await page.locator('#recovery').waitFor();
 assert.equal(new URL(page.url()).pathname,'/account');
 assert.deepEqual(errors,[]);
 console.log('Viva Chromium passed: popup proof and ACK, original article focus, persistent recognized identity, no second popup account switch isolation, unregistered article, canonical badge, synthetic submit, mobile layout, failed thread resilience, verified account-login resume, no unsolicited popup, invalid target, confirmation/profile requirements and recovery isolation (synthetic API).');
}finally{await browser.close();}

