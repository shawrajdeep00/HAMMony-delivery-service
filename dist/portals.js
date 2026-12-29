const $=q=>document.querySelector(q);
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const work=document.body.dataset.portal==='team';
const admin=()=>work&&new URLSearchParams(location.search).get('owner')==='1';
window.addEventListener('storage',e=>{if(e.key==='hammony-auth-change')location.reload()});
const main=$('main'),nav=$('nav');
let info, inviteToken='', destination='',refreshPage;
const roles={owner:'Owner',staff:'Hub staff',courier:'Courier',customer:'Customer'};
const linkTo=()=>work?'/team':'/app';
const showError=text=>{const el=$('#accountError');if(el)el.textContent=text};
async function account(body){
  const res=await fetch('/account',body?{method:'POST',referrerPolicy:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Account services are unavailable. Please try again later.');
  const result=await res.json();
  if(!res.ok)throw Error(result.error||'Unable to complete that action.');
  if(body&&['register','login','reset','recover','logout'].includes(body.action)){
    try{localStorage.setItem('hammony-auth-change',crypto.randomUUID())}catch{}
  }
  if(Object.hasOwn(result,'user'))info=result;
  return result;
}
async function submit(button,fn){
  if(button.disabled)return;
  button.disabled=true;showError('');
  try{await fn()}catch(err){showError(err.message)}finally{button.disabled=false}
}
function accountHeader(){
  const profile=$('#profile');
  profile.hidden=false;
  profile.innerHTML='<span class="ava">'+escape(info.user.name[0]?.toUpperCase())+'</span>'+roles[info.user.role];
  profile.onclick=()=>{
    const d=$('#workspaceDialog');
    d.innerHTML=`<div class="between"><h2>Account</h2><button class="light" id="dismissAccount">Close</button></div>
      <div class="tile"><h3>${escape(info.user.name)}</h3><p>${escape(info.user.email)}</p><small>${roles[info.user.role]}</small></div>
      ${info.user.role!=='customer'&&!info.user.practice?`<a class="btn fill" href="${work?'/app#orders':'/team'}">${work?'Customer portal':'Team portal'}</a>`:''}
      <button class="fill light" id="signout">Sign out of HAMMony</button><p class="warn" id="accountError" role="alert"></p>`;
    $('#dismissAccount').onclick=()=>d.close();
    $('#signout').onclick=e=>submit(e.currentTarget,async()=>{
      const path=work&&info.user.role==='owner'?'/team?owner=1':linkTo()+'?signedout=1';
      await account({action:'logout'});location.replace(path+'#login');
    });
    d.showModal();
  };
}
function authScreen(title,desc,content){
  nav.innerHTML=admin()?'<a href="/team#login">Team sign-in</a>':
    `<a href="${work?'/app#login':'/team'}">${work?'Customer sign-in':'Team portal'}</a>`;
  $('#refresh').hidden=$('#profile').hidden=true;
  main.innerHTML=`<section class="auth-shell"><div class="auth-photo ${work?'staff-image':''}"><div><p>HAMMony<span>.</span></p><h2>${work?'From the hub<br>to the doorstep.':'Your parcels,<br>in one place.'}</h2></div></div>
    <div class="auth-body"><h1>${title}</h1><p>${desc}</p>
    ${content}
    <p role="alert" class="warn" id="accountError"></p>
    </div></section>`;
}
const emailField='<label>Email address<input name="email" type="email" required maxlength="254" autocomplete="username"></label>';
function signForm(create,email='',notice=''){
  if(work&&!inviteToken)create=false;
  const title=inviteToken?(create?'Join the team':'Accept invitation'):admin()?'Administrator sign-in':create?'Create your account':work?'Team sign-in':'Welcome back';
  const desc=inviteToken?'Use the email address on your invitation.':admin()?'Use your HAMMony administrator email and password to manage dispatch and your team.':work?'For hub staff and couriers. New team members should open their invitation link.':create?'Save your parcels, arrange pickups and follow delivery updates.':'Sign in to compare couriers and manage your parcels.';
  authScreen(title,desc,`
    ${notice?`<p class="tile" role="status">${escape(notice)}</p>`:''}
    <form id="auth" class="space">
      ${create?'<label>Full name<input name="name" autocomplete="name" required maxlength="80"></label>':''}
      ${emailField}
      <label>Password<input type="password" name="password" autocomplete="${create?'new-password':'current-password'}" minlength="12" maxlength="128" required></label>
      ${create?'<small>Use at least 12 characters.</small>':''}
      <button class="fill primary">${create?'Create account':'Sign in'}</button>
    </form>
    ${create?'':'<button type="button" class="link space" id="forgot">Forgot password?</button>'}
    ${!work||inviteToken?`<p class="space">${create?'Already have an account?':'New to HAMMony?'} <button id="switch" class="link">${create?'Sign in':'Create account'}</button></p>`:''}
    ${info?.user?'<p><a class="link space" href="'+(info.user.role==='customer'?'/app':'/team')+'">Back to my workspace</a></p>':''}`);
  const field=$('#auth').elements.email;
  field.value=email;
  if($('#switch'))$('#switch').onclick=()=>signForm(!create,field.value);
  if($('#forgot'))$('#forgot').onclick=()=>forgotForm(field.value);
  async function enter(body){
    const res=await account(body);
    // Verify that this browser accepted the session before redirecting.
    const expected=res.user?.id,confirmed=await account();
    if(!expected||expected!==confirmed.user?.id)throw Error('Your browser did not retain the sign-in cookie. Allow cookies and retry.');
    const returning=!work&&new URLSearchParams(location.search).has('paid')||!work&&new URLSearchParams(location.search).has('cancel');
    const goTeam=!returning&&!!(work||inviteToken||['owner','courier','staff'].includes(confirmed.user.role));
    let next=goTeam?'/team':'/app';
    const query=new URLSearchParams(location.search);query.delete('signedout');
    if(!goTeam&&query.size)next+='?'+query;
    if(destination&&goTeam===work)next+=destination;
    const url=new URL(next,location.origin);
    if(url.pathname===location.pathname&&url.search===location.search){
      history.replaceState(null,'',next);location.reload();
    }else location.replace(next);
  }
  $('#auth').onsubmit=e=>{
    e.preventDefault();const f=e.currentTarget;
    submit(f.querySelector('button'),()=>enter({...Object.fromEntries(new FormData(f)),action:create?'register':'login',owner:admin()||undefined,token:inviteToken||undefined}));
  };
}
function forgotForm(email=''){
  if(admin() && !info?.mailAvailable) return backupForm(email);
  authScreen('Forgot password?', 'Enter the email address for your HAMMony account to request a single-use link.',`
    <form id="forgotForm" class="space">${emailField}
      <button class="fill primary">Email me a reset link</button>
    </form>
    ${admin()?'<button type="button" class="link space" id="backup">Use the code from my setup email</button>':''}
    <button id="backToLogin" class="link space">Back to sign-in</button>`);
  const f=$('#forgotForm');
  f.elements.email.value=email;
  f.elements.email.focus();
  if($('#backup'))$('#backup').onclick=()=>backupForm(f.elements.email.value);
  $('#backToLogin').onclick=()=>signForm(false,f.elements.email.value);
  f.onsubmit=e=>{
    e.preventDefault();
    const address=f.elements.email.value.trim();
    submit(f.querySelector('button'),async()=>{
      await account({action:'forgot',email:address});
      if(!f.isConnected)return;
      authScreen('Check your inbox', 'If an account exists for that email, a password reset link will arrive shortly. Check your spam folder too.',
        '<button id="backToLogin" class="primary fill">Back to sign-in</button>');
      $('#backToLogin').onclick=()=>signForm(false,address);
    });
  };
}
function backupForm(email=''){
  authScreen('Recover admin access', 'Enter the one-time code from your original HAMMony setup email. It works for 90 days after you set your first password.',`
    <form id="backupForm" class="space">${emailField}
      <label>Recovery code<input name="backup" type="password" maxlength="64" required autocomplete="off"></label>
      <label>New password<input type="password" name="password" minlength="12" maxlength="128" autocomplete="new-password" required></label>
      <label>Confirm password<input type="password" name="confirm" minlength="12" maxlength="128" autocomplete="new-password" required></label>
      <small>Use 12 to 128 characters.</small><button class="primary fill">Reset password</button>
    </form>
    <button id="backToLogin" class="link space">Back to sign-in</button>`);
  const f=$('#backupForm');
  f.elements.email.value=email;
  $('#backToLogin').onclick=()=>signForm(false,f.elements.email.value);
  f.onsubmit=e=>{
    e.preventDefault();
    const {email,backup,password,confirm}=f.elements;
    if(password.value!==confirm.value){showError('The passwords don’t match. Please confirm your new password.');return}
    submit(f.querySelector('button'),async()=>{
      await account({action:'recover',email:email.value,token:backup.value.toLowerCase().replace(/[-\s]/g,''),password:password.value});
      info=null;
      signForm(false,email.value,'Password saved. Sign in with your new password.');
    });
  };
}
function resetForm(token,setup){
  const valid=/^[a-f0-9]{64}$/i.test(token);
  if(!valid){
    authScreen('Invalid link','Open the full link from your email or request a new one.',
      '<button class="primary fill" id="retryReset">Request a reset link</button>');
    $('#retryReset').onclick=()=>forgotForm();
    return;
  }
  authScreen(setup?'Set your admin password':'Choose a new password',
    'Use 12 to 128 characters and a password you don’t use anywhere else.',`
    <form id="resetForm" class="space">
      <label>New password<input type="password" name="password" minlength="12" maxlength="128" autocomplete="new-password" required></label>
      <label>Confirm password<input type="password" name="confirm" minlength="12" maxlength="128" autocomplete="new-password" required></label>
      <button class="primary fill">${setup?'Set password':'Reset password'}</button>
    </form>
    <button class="link space" id="retryReset">Request a new link</button>`);
  $('#retryReset').onclick=()=>forgotForm();
  $('#resetForm').onsubmit=e=>{
    e.preventDefault();
    const f=e.currentTarget, password=f.elements.password.value;
    if(!password.trim()){showError('Enter a password with more than just spaces.');return}
    if(password!==f.elements.confirm.value){
      showError('The passwords don’t match. Please confirm your new password.');
      f.elements.confirm.focus();return;
    }
    submit(f.querySelector('button'),async()=>{
      const result=await account({action:'reset',token,password});
      token='';
      info=null;
      history.replaceState(null,'',result.owner?'/team?owner=1#login':linkTo()+'#login');
      signForm(false,'','Password saved. Sign in with your new password.');
      $('#auth').elements.email.focus();
    });
  };
}
export async function gate(reload){
  refreshPage=reload;
  const hash=location.hash;
  // Keep the secret only in this form's event handler. Never persist it in
  // storage or forward it through sign-in and navigation.
  if(/^#(setup|reset)=/.test(hash)){
    history.replaceState(null,'',admin()?'/team?owner=1':linkTo());
    inviteToken=destination='';
    resetForm(hash.slice(7),hash.startsWith('#setup='));
    return false;
  }
  if(hash==='#forgot'){
    history.replaceState(null,'',admin()?'/team?owner=1':linkTo());
    await account();
    forgotForm();return false;
  }
  await account();
  if(admin()){
    if(info.user?.role!=='owner'||hash==='#login'){signForm(false);return false}
    history.replaceState(null,'','/team');
  }
  if(hash.startsWith('#invite=')){
    inviteToken=hash.slice(8);
    history.replaceState(null,'','/team');
    signForm(true);return false;
  }
  if(!info.user||hash==='#register'||hash==='#login'){
    if(!['#register','#login'].includes(hash))destination=hash;
    signForm(hash==='#register');return false;
  }
  if(!work&&info.user.practice&&info.user.role==='courier'){location.replace('/team');return false}
  accountHeader();
  if(work&&info.user.role==='customer'){
    main.innerHTML=`<section class="card narrow"><h1>Team access required</h1><p>Use your staff or courier invitation, or sign in with a team account.</p><a class="btn primary fill" href="/app">My parcels</a><button id="switchTeam" class="link space">Sign in with a different account</button></section>`;
    $('#switchTeam').onclick=()=>signForm(false);return false;
  }
  // The token-bearing flow uses no-referrer. The authenticated map needs
  // an origin referrer for its public tile service.
  document.querySelector('meta[name="referrer"]').content='strict-origin-when-cross-origin';
  $('#refresh').hidden=false;
  return true;
}
export function teamPage(){
  main.innerHTML=`<h1>Team access</h1><p>Invite a colleague with their own sign-in. Only you can manage roles.</p>
    <div class="layout"><section class="card"><h2>Invite a team member</h2>
      <form class="space" id="invite"><label>Work email<input type="email" required name="email" maxlength="254"></label>
        <label class="space">Role<select name="role"><option value="courier">Courier</option><option value="staff">Hub staff</option></select></label>
        <small id="roleNote">Only assigned pickups and delivery stops.</small>
        <button class="primary fill">Create invitation link</button></form>
      <div id="inviteResult"></div><p class="warn" id="accountError" role="alert"></p></section>
      <section class="card"><h2>People</h2><div class="line"><strong>${escape(info.user.email)}</strong><small>Owner · Full access</small></div>
      ${info.team.map((entry,i)=>`<div class="line"><h3>${escape(entry.email)}</h3><small>${roles[entry.role]} · ${entry.status==='invited'?'Invitation expires '+new Date(entry.expires).toLocaleString('en-GB'):entry.status}</small>
      <div class="row">${entry.status!=='active'?`<button class="link" data-renew="${i}">Replace link</button>`:''}
      <button class="link" data-revoke="${i}">${entry.status==='active'?'Remove access':'Cancel invitation'}</button></div></div>`).join('')}</section></div>`;
  $('#invite').elements.role.onchange=e=>$('#roleNote').textContent=e.target.value==='staff'?'Manage pickup requests, sorting, routes and delivery density.':'Only assigned pickups and delivery stops.';
  async function invite(email,role){
    const result=await account({action:'invite',email,role});
    teamPage();
    $('#inviteResult').innerHTML=`<div class="tile"><h3>Invitation ready</h3><p>Send this one-use link privately to ${escape(email)}. It expires in 48 hours.</p><label>Invitation link<input readonly id="inviteUrl" value="${escape(result.inviteUrl)}"></label><button class="link" id="copyInvite">Copy link</button></div>`;
    $('#copyInvite').onclick=async e=>{try{await navigator.clipboard.writeText(result.inviteUrl);$('#copyInvite').textContent='Copied'}catch{$('#inviteUrl').select()}};
  }
  $('#invite').onsubmit=e=>{e.preventDefault();const f=e.currentTarget;submit(f.querySelector('button'),()=>invite(f.elements.email.value,f.elements.role.value))};
  main.querySelectorAll('[data-renew]').forEach(btn=>btn.onclick=()=>{const member=info.team[btn.dataset.renew];submit(btn,()=>invite(member.email,member.role))});
  main.querySelectorAll('[data-revoke]').forEach(btn=>btn.onclick=()=>{
    const member=info.team[btn.dataset.revoke];
    const d=$('#workspaceDialog');
    d.innerHTML=`<h2>${member.status==='active'?'Revoke team access?':'Cancel this invitation?'}</h2><p>${escape(member.email)}</p><p>Any assigned stops will return to the hub operator.</p><div class="row space"><button id="revokeNow">Confirm</button><button id="keep" class="light">Keep access</button></div>`;
    $('#keep').onclick=()=>d.close();
    $('#revokeNow').onclick=e=>submit(e.currentTarget,async()=>{d.close();await account({action:'revoke',id:member.id});await refreshPage()});d.showModal();
  });
}
