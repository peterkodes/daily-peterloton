'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const status = message => { $('status').textContent = message; };
  if (!window.supabase?.createClient) { status('Unable to load the reader service. Please reload.'); return; }
  const returnArticle = new URLSearchParams(location.search).get('return_article') || '';
  const validArticle = /^[a-z0-9-]{1,180}$/.test(returnArticle);
  const redirectTo = location.origin + '/account' + (validArticle?'?return_article='+encodeURIComponent(returnArticle):'');
  const returnPath = validArticle ? '/?kodes_action=comment#article-'+returnArticle : null;
  const returnLink = document.querySelector('#member .primary-link');
  if(returnLink&&validArticle){returnLink.href=returnPath;returnLink.textContent='Voltar à notícia e comentar';}
  let recovering = new URLSearchParams(location.hash.slice(1)).get('type') === 'recovery';
  const initialError = new URLSearchParams(location.hash.slice(1)).get('error') || new URLSearchParams(location.search).get('error');
  const client = window.supabase.createClient('https://jyjrgdoeuzlvvpkymqsu.supabase.co', 'sb_publishable_suBMv7WnrejReyIswL19jw_ipsMz5Gr');
  let mode = 'login', currentUser = null, busy = false, revision = 0;
  let awaitingConfirmation = false, confirmationEmail = '';
  const confirmationMessage = 'Check your email to activate your account.';
  function showConfirmation(email) {
    awaitingConfirmation = true; confirmationEmail = email;
    $('confirmation-email').textContent = email;
    $('resend-status').textContent = '';
    show('confirmation'); status(confirmationMessage);
  }
  const activity = document.createElement('section');activity.className='card';activity.hidden=true;
  const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
  const activityTitle=el('h2','My Activity');const metrics=el('p');const admin=el('a','Administration Center');admin.href='/admin';admin.hidden=true;
  const refresh=el('button','Refresh activity');refresh.type='button';
  const feedback=el('p');feedback.setAttribute('role','status');
  const commentsList=el('div');const likesList=el('div');
  activity.append(activityTitle,admin,metrics,refresh,feedback,el('h2','My comments & replies'),commentsList,el('h2','My Likes'),likesList);$('member').after(activity);
  let activityRequest=0;
  function articleLink(article){const link=el('a',article?.title||'Article unavailable');if(article?.slug&&/^[a-z0-9-]+$/.test(article.slug))link.href='/#article-'+article.slug;return link;}
  function clearActivity(){activityRequest++;activity.hidden=true;admin.hidden=true;metrics.textContent='';feedback.textContent='';commentsList.replaceChildren();likesList.replaceChildren();}
  function show(panel) { ['guest','member','recovery','confirmation'].forEach(id => { $(id).hidden = id !== panel; }); if(panel!=='member')clearActivity(); }
  async function loadActivity(user,v){
    const req=++activityRequest,uid=user.id;
    const valid=()=>req===activityRequest&&v===revision&&currentUser?.id===uid&&!recovering;
    activity.hidden=false;admin.hidden=true;metrics.textContent='';commentsList.replaceChildren();likesList.replaceChildren();feedback.textContent='Loading your activity…';refresh.disabled=true;
    try {
      const [role,comments,likes]=await Promise.all([
        client.from('user_roles').select('role').eq('user_id',uid).maybeSingle(),
        client.from('comments').select('id,content,status,created_at,parent_id,articles(title,slug)',{count:'exact'}).eq('user_id',uid).order('created_at',{ascending:false}).limit(100),
        client.from('reactions').select('article_id,created_at,articles(title,slug)',{count:'exact'}).eq('user_id',uid).order('created_at',{ascending:false}).limit(100)
      ]);
      if(!valid())return;
      admin.hidden=Boolean(role.error)||!['admin','moderator'].includes(role.data?.role);
      metrics.textContent=`Comments & replies: ${comments.error?'—':comments.count??comments.data.length} · Liked articles: ${likes.error?'—':likes.count??likes.data.length}`;
      if(comments.error)commentsList.append(el('p','Could not load your comments.'));
      else if(!comments.data.length)commentsList.append(el('p','No comments yet.'));
      else for(const c of comments.data){const card=el('article');card.style.cssText='border-top:1px solid var(--line);padding:12px 0;overflow-wrap:anywhere';card.append(articleLink(c.articles),el('small',`${c.parent_id?'Reply':'Comment'} · ${c.status} · ${new Date(c.created_at).toLocaleString()}`),el('p',c.content));commentsList.append(card);}
      if(likes.error)likesList.append(el('p','Could not load your likes.'));
      else if(!likes.data.length)likesList.append(el('p','No liked articles yet.'));
      else for(const l of likes.data){const card=el('p');card.append(articleLink(l.articles),el('small',new Date(l.created_at).toLocaleString()));likesList.append(card);}
      feedback.textContent=(role.error||comments.error||likes.error)?'Some activity could not be loaded. Refresh to try again.':'Showing up to 100 recent entries per list.';
    }catch(e){if(valid())feedback.textContent='Unable to load activity. Refresh to try again.';}
    finally{if(valid())refresh.disabled=false;}
  }
  refresh.onclick=()=>{if(currentUser&&!recovering)loadActivity(currentUser,revision);};
  function setMode(next) {
    mode = next;
    const signup = next === 'register', reset = next === 'reset';
    $('name-label').hidden = !signup; $('name').disabled = !signup; $('name').required = signup;
    $('password-label').hidden = reset; $('password').disabled = reset; $('password').required = !reset;
    $('password').autocomplete = signup ? 'new-password' : 'current-password';
    $('password').minLength = signup ? 10 : 1;
    $('password').value = '';
    $('signup-note').hidden = !signup;
    $('form-title').textContent = signup ? 'Create your account' : reset ? 'Reset your password' : 'Sign in';
    $('submit').textContent = signup ? 'Create account' : reset ? 'Send reset link' : 'Sign in';
  }
  function errorMessage(error) {
    const code = error?.code || '';
    if (code === 'email_address_not_authorized') return 'Email delivery is restricted during the pilot. Contact the site administrator.';
    if (code === 'email_not_confirmed') return 'Please confirm your email before signing in.';
    if (code === 'invalid_credentials') return 'Email or password is incorrect.';
    if (code === 'over_email_send_rate_limit' || error?.status === 429) return 'Too many requests. Please try again later.';
    if (code === 'weak_password') return 'Choose a stronger password.';
    return 'Unable to complete this request. Please try again or contact the site administrator.';
  }
  async function run(action) {
    if (busy) return;
    busy = true;
    const buttons = [...document.querySelectorAll('button')]; buttons.forEach(b => b.disabled = true);
    try { await action(); } catch (error) { status(errorMessage(error)); }
    finally { busy = false; buttons.forEach(b => b.disabled = false); }
  }
  // Only resume a same-origin, allowlisted article after server-verified login
  // and a saved profile. Never navigate during password recovery.
  function resumeArticle(user, version) {
    if (!returnPath || recovering || version!==revision || currentUser?.id!==user.id) return false;
    if (!user.email_confirmed_at) { status('Confirme seu e-mail antes de voltar à notícia.'); return false; }
    status('Conta verificada. Voltando à notícia para comentar…');
    location.replace(returnPath);
    return true;
  }
  async function loadProfile(user, version) {
    let result = await client.from('profiles').select('display_name').eq('id', user.id).maybeSingle();
    if (version !== revision) return;
    if (result.error) { status('Signed in, but your profile could not be loaded. Please try again.'); return; }
    const name = typeof user.user_metadata?.display_name === 'string' ? user.user_metadata.display_name.trim().slice(0,80) : '';
    if (!result.data && name.length >= 2) {
      const inserted = await client.from('profiles').insert({id:user.id,display_name:name});
      if (version !== revision) return;
      if (inserted.error && inserted.error.code !== '23505') { $('profile-name').value = name; $('member-name').textContent = name; $('profile-settings').open = true; status('You are signed in. Your display name could not be saved automatically. You can retry in your account settings.'); return; }
      result = await client.from('profiles').select('display_name').eq('id',user.id).maybeSingle();
      if (version !== revision) return;
      if (result.error) { status('Signed in, but your profile could not be loaded.'); return; }
    }
    $('profile-name').value = result.data?.display_name || name;
    $('member-name').textContent = result.data?.display_name || name;
    $('profile-settings').open = !result.data && !name;
    status(result.data ? 'Account active. You can continue reading.' : 'You are signed in. You can set your public display name in account settings.');
    return Boolean(result.data?.display_name?.trim());
  }
  async function renderSession(session) {
    const version = ++revision; clearActivity();
    if (!session) { currentUser = null; recovering = false; show(awaitingConfirmation ? 'confirmation' : 'guest'); if (initialError && !awaitingConfirmation) status('The email link is invalid or expired. Request a new link.'); return; }
    const {data,error} = await client.auth.getUser();
    if (version !== revision) return;
    if (error || !data.user || data.user.id!==session.user?.id) { currentUser = null; show('guest'); status('Could not verify your session. Please sign in again.'); return; }
    currentUser = data.user;
    awaitingConfirmation = false; confirmationEmail = '';
    if (recovering) { show('recovery'); status('Choose a new password.'); return; }
    $('member-email').textContent = currentUser.email || '';
    $('member-name').textContent = '';
    $('profile-name').value = '';
    $('profile-settings').open = false;
    const verifiedUser=currentUser;
    show('member'); const profileReady=await loadProfile(verifiedUser, version);
    if(version===revision && currentUser?.id===verifiedUser.id){
      if(profileReady && resumeArticle(verifiedUser,version))return;
      await loadActivity(verifiedUser,version);
    }
  }
  $('choose-login').onclick = () => { setMode('login'); status('Enter your email and password.'); };
  $('choose-register').onclick = () => { setMode('register'); status('Create an independent reader account.'); };
  $('choose-reset').onclick = () => { setMode('reset'); status('Enter the email associated with your account.'); };
  $('auth-form').onsubmit = event => {
    event.preventDefault();
    run(async () => {
      const email = $('email').value.trim(), password = $('password').value, name = $('name').value.trim();
      if (mode === 'register') {
        if (name.length < 2 || name.length > 80) { status('Choose a display name between 2 and 80 characters.'); return; }
        const {data,error} = await client.auth.signUp({email,password,options:{emailRedirectTo:redirectTo,data:{display_name:name}}});
        $('password').value = '';
        if (error) throw error;
        if (data.session) await renderSession(data.session); else { showConfirmation(email); }
      } else if (mode === 'reset') {
        const {error} = await client.auth.resetPasswordForEmail(email,{redirectTo});
        if (error) throw error;
        status('If an account exists and email delivery is available, a reset link will be sent.');
      } else {
        const {data,error} = await client.auth.signInWithPassword({email,password});
        $('password').value = '';
        if (error) throw error;
        await renderSession(data.session);
      }
    });
  };
  $('confirmation-login').onclick = () => { awaitingConfirmation = false; confirmationEmail = ''; setMode('login'); show('guest'); status('Enter your email and password.'); };
  $('resend-confirmation').onclick = () => run(async () => {
    if (!awaitingConfirmation || !confirmationEmail) return;
    const {error} = await client.auth.resend({type:'signup',email:confirmationEmail,options:{emailRedirectTo:redirectTo}});
    if (error) { $('resend-status').textContent = errorMessage(error); return; }
    $('resend-status').textContent = 'Confirmation requested again. Check your email.';
  });
  $('profile-form').onsubmit = event => { event.preventDefault(); run(async () => {
    if (!currentUser) return;
    const name = $('profile-name').value.trim();
    if (name.length < 2 || name.length > 80) {status('Choose a name between 2 and 80 characters.');return;}
    const id = currentUser.id, v = revision;
    const found = await client.from('profiles').select('id').eq('id',id).maybeSingle();
    if (found.error) throw found.error;
    const result = found.data ? await client.from('profiles').update({display_name:name}).eq('id',id).select('id').single() : await client.from('profiles').insert({id,display_name:name});
    if (result.error) throw result.error;
    if (currentUser?.id !== id || v!==revision) return;
    $('member-name').textContent = name; $('profile-settings').open = false;
    status('Display name updated.');
    resumeArticle(currentUser,v);
  }); };
  function logout() { run(async () => { const {error} = await client.auth.signOut(); if (error) throw error; currentUser=null; recovering=false; ++revision; setMode('login'); show('guest'); status('Signed out.'); }); }
  $('logout').onclick = logout; $('cancel-recovery').onclick = logout;
  $('recovery-form').onsubmit = event => { event.preventDefault(); run(async () => {
    if (!currentUser || !recovering) return;
    const {error} = await client.auth.updateUser({password:$('new-password').value});
    $('new-password').value=''; if (error) throw error;
    const signout = await client.auth.signOut(); if (signout.error) throw signout.error;
    recovering=false;currentUser=null;++revision;setMode('login');show('guest');status('Password updated. Sign in with your new password.');
  }); };
  setMode('login');
  client.auth.onAuthStateChange((event,session) => {
    if (event === 'PASSWORD_RECOVERY') recovering = true;
    if (event === 'SIGNED_OUT') { recovering = false; awaitingConfirmation = false; confirmationEmail = ''; }
    // Avoid awaiting another Supabase call from inside the auth callback.
    if (['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT','PASSWORD_RECOVERY'].includes(event)) setTimeout(() => {
      if (!session) { if (!busy && !initialError && !awaitingConfirmation) status('Sign in or create an account.'); }
      renderSession(session).catch(() => status('Could not load your account. Please reload.'));
    },0);
  });
})();

