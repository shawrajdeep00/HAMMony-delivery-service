const $ = (q) => document.querySelector(q);
const escape = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const work = document.body.dataset.portal === 'team';
window.addEventListener('storage', (e) => {
  if (e.key === 'hammony-auth-change') location.reload();
});
const main = $('main'),
  nav = $('nav');
let info,
  inviteToken = '',
  destination = '',
  refreshPage;
const roles = { owner: 'Owner', staff: 'Hub staff', courier: 'Courier', customer: 'Customer' };
const linkTo = () => (work ? '/team' : '/app');
const showError = (text) => {
  const el = $('#accountError');
  if (el) el.textContent = text;
};
async function account(body) {
  const res = await fetch(
    '/account',
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : { cache: 'no-store' },
  );
  if (!res.headers.get('content-type')?.includes('application/json'))
    throw Error('Sign-in is unavailable. Please reload this page.');
  const result = await res.json();
  if (!res.ok) throw Error(result.error || 'Unable to complete that action.');
  if (body && ['register', 'login', 'sites', 'logout'].includes(body.action)) {
    try {
      localStorage.setItem('hammony-auth-change', crypto.randomUUID());
    } catch {}
  }
  info = result;
  return result;
}
async function submit(button, fn) {
  if (button.disabled) return;
  button.disabled = true;
  showError('');
  try {
    await fn();
  } catch (err) {
    showError(err.message);
  } finally {
    button.disabled = false;
  }
}
function accountHeader() {
  const profile = $('#profile');
  profile.hidden = false;
  profile.innerHTML =
    '<span class="ava">' + escape(info.user.name[0]?.toUpperCase()) + '</span>' + roles[info.user.role];
  profile.onclick = () => {
    const d = $('#workspaceDialog');
    d.innerHTML = `<div class="between"><h2>Account</h2><button class="light" id="dismissAccount">Close</button></div>
      <div class="tile"><h3>${escape(info.user.name)}</h3><p>${escape(info.user.email)}</p><small>${roles[info.user.role]}</small></div>
      ${info.user.role !== 'customer' ? `<a class="btn fill" href="${work ? '/app#orders' : '/team'}">${work ? 'Customer portal' : 'Team portal'}</a>` : ''}
      <button class="fill light" id="signout">Sign out of HAMMony</button><p class="warn" id="accountError" role="alert"></p>`;
    $('#dismissAccount').onclick = () => d.close();
    $('#signout').onclick = (e) =>
      submit(e.currentTarget, async () => {
        await account({ action: 'logout' });
        location.replace(linkTo() + '?signedout=1#login');
      });
    d.showModal();
  };
}
function signForm(create) {
  if (work && !inviteToken) create = false;
  nav.innerHTML = `<a href="${work ? '/app#login' : '/team'}">${work ? 'Customer sign-in' : 'Team portal'}</a>`;
  $('#refresh').hidden = $('#profile').hidden = true;
  const title = inviteToken
    ? create
      ? 'Join the team'
      : 'Accept invitation'
    : create
      ? 'Create your account'
      : work
        ? 'Team sign-in'
        : 'Welcome back';
  const desc = inviteToken
    ? 'Use the email address on your invitation.'
    : work
      ? 'For hub staff, couriers and the owner. New team members should open their invitation link.'
      : create
        ? 'Save your parcels, arrange pickups and follow delivery updates.'
        : 'Sign in to compare couriers and manage your parcels.';
  main.innerHTML = `<section class="auth-shell"><div class="auth-photo ${work ? 'staff-image' : ''}"><div><p>HAMMony<span>.</span></p><h2>${work ? 'From the hub<br>to the doorstep.' : 'Your parcels,<br>in one place.'}</h2></div></div>
    <div class="auth-body"><h1>${title}</h1><p>${desc}</p>
    <form id="auth" class="space">
      ${create ? '<label>Full name<input name="name" autocomplete="name" required maxlength="80"></label>' : ''}
      <label>Email address<input name="email" type="email" required maxlength="254" autocomplete="email"></label>
      <label>Password<input type="password" name="password" autocomplete="${create ? 'new-password' : 'current-password'}" minlength="12" maxlength="128" required></label>
      ${create ? '<small>Use at least 12 characters.</small>' : ''}
      <button class="fill primary">${create ? 'Create account' : 'Sign in'}</button>
    </form>
    <p role="alert" class="warn" id="accountError"></p>
    ${!work || inviteToken ? `<p class="space">${create ? 'Already have an account?' : 'New to HAMMony?'} <button id="switch" class="link">${create ? 'Sign in' : 'Create account'}</button></p>` : ''}
    ${info.sitesAvailable && !inviteToken ? '<button id="sites" class="light fill">Continue with ChatGPT</button>' : ''}
    ${info.user ? '<a class="link space" href="' + (info.user.role === 'customer' ? '/app' : '/team') + '">Back to my workspace</a>' : ''}
    </div></section>`;
  if ($('#switch')) $('#switch').onclick = () => signForm(!create);
  async function enter(body) {
    const res = await account(body);
    // Verify that this browser accepted the session before redirecting.
    const expected = res.user?.id,
      confirmed = await account();
    if (!expected || expected !== confirmed.user?.id)
      throw Error('Your browser did not retain the sign-in cookie. Allow cookies and retry.');
    const returning =
      (!work && new URLSearchParams(location.search).has('paid')) ||
      (!work && new URLSearchParams(location.search).has('cancel'));
    const goTeam =
      !returning &&
      !!(work || inviteToken || confirmed.user.role === 'courier' || confirmed.user.role === 'staff');
    let next = goTeam ? '/team' : '/app';
    const query = new URLSearchParams(location.search);
    query.delete('signedout');
    if (!goTeam && query.size) next += '?' + query;
    if (destination && goTeam === work) next += destination;
    const url = new URL(next, location.origin);
    if (url.pathname === location.pathname && url.search === location.search) {
      history.replaceState(null, '', next);
      location.reload();
    } else location.replace(next);
  }
  $('#auth').onsubmit = (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    submit(f.querySelector('button'), () =>
      enter({
        ...Object.fromEntries(new FormData(f)),
        action: create ? 'register' : 'login',
        token: inviteToken || undefined,
      }),
    );
  };
  if ($('#sites'))
    $('#sites').onclick = (e) => submit(e.currentTarget, () => enter({ action: 'sites' }));
}
export async function gate(reload) {
  refreshPage = reload;
  await account();
  const hash = location.hash;
  if (hash.startsWith('#invite=')) {
    inviteToken = hash.slice(8);
    history.replaceState(null, '', '/team');
    signForm(true);
    return false;
  }
  if (!info.user || hash === '#register' || hash === '#login') {
    if (!['#register', '#login'].includes(hash)) destination = hash;
    signForm(hash === '#register');
    return false;
  }
  accountHeader();
  if (work && info.user.role === 'customer') {
    main.innerHTML = `<section class="card narrow"><h1>Team access required</h1><p>Use your staff or courier invitation, or sign in with a team account.</p><a class="btn primary fill" href="/app">My parcels</a><button id="switchTeam" class="link space">Sign in with a different account</button></section>`;
    $('#switchTeam').onclick = () => signForm(false);
    return false;
  }
  $('#refresh').hidden = false;
  return true;
}
export function teamPage() {
  main.innerHTML = `<h1>Team access</h1><p>Invite a colleague with their own sign-in. Only you can manage roles.</p>
    <div class="layout"><section class="card"><h2>Invite a team member</h2>
      <form class="space" id="invite"><label>Work email<input type="email" required name="email" maxlength="254"></label>
        <label class="space">Role<select name="role"><option value="courier">Courier</option><option value="staff">Hub staff</option></select></label>
        <small id="roleNote">Only assigned pickups and delivery stops.</small>
        <button class="primary fill">Create invitation link</button></form>
      <div id="inviteResult"></div><p class="warn" id="accountError" role="alert"></p></section>
      <section class="card"><h2>People</h2><div class="line"><strong>${escape(info.user.email)}</strong><small>Owner · Full access</small></div>
      ${info.team
        .map(
          (
            entry,
            i,
          ) => `<div class="line"><h3>${escape(entry.email)}</h3><small>${roles[entry.role]} · ${entry.status === 'invited' ? 'Invitation expires ' + new Date(entry.expires).toLocaleString('en-GB') : entry.status}</small>
      <div class="row">${entry.status !== 'active' ? `<button class="link" data-renew="${i}">Replace link</button>` : ''}
      <button class="link" data-revoke="${i}">${entry.status === 'active' ? 'Remove access' : 'Cancel invitation'}</button></div></div>`,
        )
        .join('')}</section></div>`;
  $('#invite').elements.role.onchange = (e) =>
    ($('#roleNote').textContent =
      e.target.value === 'staff'
        ? 'Manage pickup requests, sorting, routes and delivery density.'
        : 'Only assigned pickups and delivery stops.');
  async function invite(email, role) {
    const result = await account({ action: 'invite', email, role });
    teamPage();
    $('#inviteResult').innerHTML =
      `<div class="tile"><h3>Invitation ready</h3><p>Send this one-use link privately to ${escape(email)}. It expires in 48 hours.</p><label>Invitation link<input readonly id="inviteUrl" value="${escape(result.inviteUrl)}"></label><button class="link" id="copyInvite">Copy link</button></div>`;
    $('#copyInvite').onclick = async (e) => {
      try {
        await navigator.clipboard.writeText(result.inviteUrl);
        $('#copyInvite').textContent = 'Copied';
      } catch {
        $('#inviteUrl').select();
      }
    };
  }
  $('#invite').onsubmit = (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    submit(f.querySelector('button'), () => invite(f.elements.email.value, f.elements.role.value));
  };
  main.querySelectorAll('[data-renew]').forEach(
    (btn) =>
      (btn.onclick = () => {
        const member = info.team[btn.dataset.renew];
        submit(btn, () => invite(member.email, member.role));
      }),
  );
  main.querySelectorAll('[data-revoke]').forEach(
    (btn) =>
      (btn.onclick = () => {
        const member = info.team[btn.dataset.revoke];
        const d = $('#workspaceDialog');
        d.innerHTML = `<h2>${member.status === 'active' ? 'Revoke team access?' : 'Cancel this invitation?'}</h2><p>${escape(member.email)}</p><p>Any assigned stops will return to the hub operator.</p><div class="row space"><button id="revokeNow">Confirm</button><button id="keep" class="light">Keep access</button></div>`;
        $('#keep').onclick = () => d.close();
        $('#revokeNow').onclick = (e) =>
          submit(e.currentTarget, async () => {
            d.close();
            await account({ action: 'revoke', id: member.id });
            await refreshPage();
          });
        d.showModal();
      }),
  );
}
