// Only HAMMony passwords authenticate users. Owner enrollment requires a
// private setup token, and team grants require their own invitation.
const encoder = new TextEncoder();
const cookieName = 'hammony_session';
const sessionTTL = 12 * 60 * 60 * 1000;
const inviteTTL = 48 * 60 * 60 * 1000;
const intToHex = bytes => Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
const random = () => intToHex(crypto.getRandomValues(new Uint8Array(32)));
const digest = async text => intToHex(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
const decode = hex => Uint8Array.from(hex.match(/../g), part => parseInt(part, 16));

class AccountError extends Error {
  constructor(msg, status = 400) { super(msg); this.status = status; }
}

const normalize = value => String(value || '').trim().toLowerCase();
function emailAddress(value) {
  const email = normalize(value);
  if (typeof value !== 'string' || email.length > 254 || !/^[^\s<>"@,;]+@[^\s<>"@,;]+\.[^\s<>"@,;]+$/.test(email)) {
    throw new AccountError('Enter a valid email address.');
  }
  return email;
}

async function passwordKey(password, salt) {
  // Workers caps PBKDF2 at 100k iterations per deriveBits call. Chain three
  // separately salted SHA-512 rounds; the stored verifier is not a session key.
  let material = encoder.encode(password);
  for (let i = 0; i < 3; i++) {
    const key = await crypto.subtle.importKey('raw', material, 'PBKDF2', false, ['deriveBits']);
    material = await crypto.subtle.deriveBits({
      name:'PBKDF2', hash:'SHA-512', salt:encoder.encode(salt + ':' + i), iterations:100000
    }, key, 256);
  }
  return crypto.subtle.importKey('raw', material, {name:'HMAC', hash:'SHA-256'}, false, ['sign','verify']);
}
const verifier = encoder.encode('HAMMony/password-check/v1');

function sessionCookie(request) {
  return request.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1) || '';
}
function setCookie(request, value) {
  const url = new URL(request.url);
  const local = url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  return cookieName+'='+value+'; Path=/; Max-Age='+(value ? sessionTTL/1000 : 0)+'; HttpOnly; SameSite=Lax'+(local ? '' : '; Secure');
}
function send(data, status=200, cookie) {
  const headers = {'Cache-Control':'private, no-store', 'Vary':'Cookie', 'X-Content-Type-Options':'nosniff'};
  if (cookie) headers['Set-Cookie'] = cookie;
  return Response.json(data, {status, headers});
}
async function authInfo(db, user, email, name, role, local) {
  const operator = role === 'owner' || role === 'staff';
  const couriers = operator ? (await db.prepare("SELECT email FROM app_team WHERE role='courier' AND accepted_by IS NOT NULL ORDER BY email").all()).results.map(r=>r.email) : [];
  return { user, name, email, local, role, operator, courier:role==='courier', couriers };
}

export async function identity(request, env) {
  const token = sessionCookie(request);
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const row = await env.DB.prepare(`SELECT s.account_id, s.grant_id, a.email, a.display_name, a.is_owner, t.role
    FROM app_sessions s JOIN app_accounts a ON s.account_id = a.id AND s.kind = 'local' AND s.credential_salt = a.password_salt
    LEFT JOIN app_team t ON s.grant_id = t.id AND a.id = t.accepted_by
    WHERE s.session_hash = ? AND s.expires > ?`).bind(await digest(token), Date.now()).first();
  if (!row) return null;
  if (!row.email || (row.grant_id && !row.role)) return null;
  if (row.is_owner) {
    if (row.email !== normalize(env.OPERATOR_EMAIL)) return null;
    return authInfo(env.DB,row.account_id,row.email,row.display_name,'owner',true);
  }
  // Only previously provisioned account IDs qualify. A form field, email,
  // invite or public registration can never opt into the test workspace.
  if (row.account_id === env.PRACTICE_CUSTOMER_ID || row.account_id === env.PRACTICE_COURIER_ID) {
    const role = row.account_id === env.PRACTICE_COURIER_ID ? 'courier' : 'customer';
    const auth = await authInfo(env.DB, row.account_id, row.email, row.display_name, role, true);
    return {...auth, practice:true, practiceSender:env.PRACTICE_CUSTOMER_ID, practiceDriver:env.PRACTICE_COURIER_ID};
  }
  return authInfo(env.DB, row.account_id, row.email, row.display_name, row.role || 'customer', true);
}

async function accountView(db, who) {
  const view = { user: who ? {id:who.user, email:who.email, name:who.name, role:who.role, local:who.local, practice:!!who.practice} : null,
    team:[] };
  if (who?.role === 'owner') {
    const rows = await db.prepare('SELECT id,email,role,created,expires,accepted_by FROM app_team ORDER BY created DESC').all();
    view.team = rows.results.map(({accepted_by, ...entry}) => ({
      ...entry, status:accepted_by ? 'active' : entry.expires <= Date.now() ? 'expired' : 'invited'
    }));
  }
  return view;
}

async function throttle(db, scope, limit, now) {
  const bucket = await digest(scope);
  const row = await db.prepare(`INSERT INTO app_login_limits (bucket, attempts, expires) VALUES (?,1,?)
    ON CONFLICT(bucket) DO UPDATE SET
      attempts = CASE WHEN expires <= ? THEN 1 ELSE attempts + 1 END,
      expires = CASE WHEN expires <= ? THEN excluded.expires ELSE expires END
    RETURNING attempts`).bind(bucket,now+900000,now,now).first();
  if (row.attempts > limit) throw new AccountError('Too many attempts. Try again in 15 minutes.', 429);
  return bucket;
}
async function readAccountBody(request) {
  if (request.headers.get('origin') !== new URL(request.url).origin ||
      !['same-origin','none',null].includes(request.headers.get('sec-fetch-site'))) {
    throw new AccountError('Use this site to manage your account.',403);
  }
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new AccountError('Expected JSON.',415);
  }
  const reader = request.body?.getReader();
  if (!reader) throw new AccountError('Missing account details.');
  const decoder = new TextDecoder();
  let total=0, text='';
  while (true) {
    const {value,done} = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > 8192) { await reader.cancel(); throw new AccountError('Request too large.',413); }
    text += decoder.decode(value,{stream:true});
  }
  try { return JSON.parse(text+decoder.decode()); }
  catch { throw new AccountError('Invalid account details.'); }
}

// Issuing a token always replaces the current browser session. Only hashes of
// the random session and invitation tokens are stored in D1.
async function startSession(request, env, id, salt, grantId=null, extra=[]) {
  const db = env.DB;
  const token = random();
  const now = Date.now();
  const previous = await digest(sessionCookie(request));
  await db.batch([
    ...extra,
    db.prepare('DELETE FROM app_sessions WHERE session_hash = ? OR expires <= ? OR credential_salt IS NULL').bind(previous, now),
    db.prepare('DELETE FROM app_login_limits WHERE expires <= ?').bind(now),
    db.prepare("INSERT INTO app_sessions(session_hash, account_id, visitor, grant_id, kind, expires, credential_salt) VALUES(?,?,'',?,'local',?,?)")
      .bind(await digest(token),id,grantId,now + sessionTTL,salt)
  ]);
  const headers = new Headers(request.headers);
  headers.set('cookie',cookieName + '=' + token);
  const auth = await identity(new Request(request.url,{headers}), env);
  if (!auth) throw new AccountError('Access changed. Sign in again.',409);
  return send(await accountView(db,auth),200,setCookie(request,token));
}

async function passwordSession(request, env, body) {
  const db = env.DB;
  const creating = body.action === 'register';
  const email = emailAddress(body.email);
  const now = Date.now();
  const password = body.password;
  if (typeof password !== 'string' || password.length < 12 || password.length > 128 || !password.trim()) {
    throw new AccountError('Use a password of 12 to 128 characters.');
  }
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (creating && (!name || name.length>80 || /[<>\u0000-\u001f\u007f]/.test(name))) {
    throw new AccountError('Enter your name, up to 80 characters.');
  }
  // Do not trust caller-supplied forwarding headers. On local/offline hosts
  // without a Cloudflare IP, the per-email bucket still applies.
  const source = request.headers.get('cf-connecting-ip');
  if (source) await throttle(db, 'visitor:'+source, 60, now);
  const bucket = await throttle(db, 'login:'+email, 8, now);
  const reserved = email === normalize(env.OPERATOR_EMAIL);
  if (reserved && (creating || body.token)) throw new AccountError('Cannot register this email. Try signing in instead.',409);

  let invite;
  if (body.token) {
    if (typeof body.token !== 'string' || !/^[a-f0-9]{64}$/.test(body.token)) {
      throw new AccountError('Invalid invitation.',403);
    }
    const tokenHash = await digest(body.token);
    invite = await db.prepare('SELECT id,invite_hash FROM app_team WHERE invite_hash=? AND email=? AND accepted_by IS NULL AND expires>?')
      .bind(tokenHash,email,now).first();
    if (!invite) throw new AccountError('Invitation expired, already used or for a different email.',403);
  }
  const existing = await db.prepare('SELECT id,password_salt,password_hash,is_owner FROM app_accounts WHERE email=?').bind(email).first();
  const salt = creating ? random() : existing?.password_salt || random();
  const key = await passwordKey(password, salt);
  const id = creating ? 'customer:' + crypto.randomUUID() : existing?.id;
  if (creating) {
    if (existing) throw new AccountError('Cannot register this email. Try signing in instead.',409);
    const hash = intToHex(await crypto.subtle.sign('HMAC', key, verifier));
    const inserted = await db.prepare('INSERT OR IGNORE INTO app_accounts(id,email,display_name,password_salt,password_hash,created) VALUES(?,?,?,?,?,?)')
      .bind(id,email,name,salt,hash,now).run();
    if (!inserted.meta.changes) throw new AccountError('Cannot register this email. Try signing in instead.',409);
  } else {
    const ok = await crypto.subtle.verify('HMAC',key,decode(existing?.password_hash || '0'.repeat(64)),verifier);
    if (!ok || !id || !!existing.is_owner !== reserved || (body.owner && !existing.is_owner))
      throw new AccountError('Incorrect email or password.',401);
  }

  if (invite) {
    // POSTs racing for the same invitation cannot both consume it. A revoked
    // grant is checked on every subsequent request, even with an active cookie.
    const accepted = await db.prepare(`UPDATE app_team SET accepted_by=?,invite_hash=NULL
      WHERE id=? AND email=? AND invite_hash=? AND accepted_by IS NULL AND expires>?`)
      .bind(id,invite.id,email,invite.invite_hash,Date.now()).run();
    if (!accepted.meta.changes) throw new AccountError('Invitation is no longer available.',409);
  }
  const grant = await db.prepare('SELECT id FROM app_team WHERE accepted_by=?').bind(id).first();
  const extra = [db.prepare('DELETE FROM app_login_limits WHERE bucket=?').bind(bucket)];
  if (invite) extra.push(db.prepare("DELETE FROM app_sessions WHERE account_id=? AND kind='local'").bind(id));
  return startSession(request,env,id,salt,grant?.id || null,extra);
}

async function manageTeam(request, env, body) {
  const owner = await identity(request,env);
  if (owner?.role !== 'owner') throw new AccountError('Only the site owner can manage access.',403);
  const db = env.DB;
  let inviteUrl;
  if (body.action === 'invite') {
    const email = emailAddress(body.email);
    if (email === owner.email || !['staff','courier'].includes(body.role)) throw new AccountError('Choose a team member and role.');
    const practice = await db.prepare('SELECT id FROM app_accounts WHERE email=? AND id IN (?,?)')
      .bind(email,env.PRACTICE_CUSTOMER_ID || null,env.PRACTICE_COURIER_ID || null).first();
    if (practice) throw new AccountError('Use a separate work email for live dispatch.');
    const now = Date.now();
    const token = random();
    // Reissuing an invitation invalidates the previous link immediately.
    const saved = await db.prepare(`INSERT INTO app_team(id,email,role,invite_hash,created,expires)
      VALUES (?,?,?,?,?,?) ON CONFLICT(email) DO UPDATE SET
      id=excluded.id,role=excluded.role,invite_hash=excluded.invite_hash,created=excluded.created,expires=excluded.expires
      WHERE accepted_by IS NULL`).bind(crypto.randomUUID(),email,body.role,await digest(token),now,now+inviteTTL).run();
    if (!saved.meta.changes) throw new AccountError('Revoke the current role before changing it.',409);
    inviteUrl = new URL('/team#invite='+token,request.url).href;
  } else {
    if (typeof body.id !== 'string' || !body.id || body.id.length>64) throw new AccountError('Choose a team member.');
    const revoked = await db.batch([
      db.prepare(`UPDATE orders SET assigned_to = NULL, revision = revision + 1
        WHERE assigned_to = (SELECT email FROM app_team WHERE id=? AND role='courier' AND accepted_by IS NOT NULL)`).bind(body.id),
      db.prepare('DELETE FROM app_sessions WHERE grant_id=?').bind(body.id),
      db.prepare('DELETE FROM app_team WHERE id=?').bind(body.id)
    ]);
    if (!revoked[2].meta.changes) throw new AccountError('Access has already changed.',409);
  }
  return send({ ...await accountView(db,owner), inviteUrl });
}

const recoveryError = 'This link is invalid, expired or already used. Request a new link.';
const mailUnavailable = 'Email delivery is unavailable. Please contact the HAMMony team for help.';
const resetTTL = 30 * 60 * 1000;

function mailReady(env) {
  return Boolean(env.RESEND_API_KEY && env.MAIL_FROM && env.PUBLIC_ORIGIN &&
    /^https:\/\/[a-z\d.-]+$/i.test(env.PUBLIC_ORIGIN));
}
async function deliver(env, to, subject, text) {
  const result = await fetch('https://api.resend.com/emails',{
    method:'POST', redirect:'error', signal:AbortSignal.timeout(10000),
    headers:{Authorization:'Bearer '+env.RESEND_API_KEY, 'Content-Type':'application/json'},
    body:JSON.stringify({from:env.MAIL_FROM,to:[to],subject,text})
  });
  if (!result.ok) throw new AccountError(mailUnavailable,503);
}

async function issueReset(env,email) {
  const db = env.DB;
  const user = await db.prepare(`SELECT a.id,a.password_salt,a.is_owner,t.role FROM app_accounts a
    LEFT JOIN app_team t ON t.accepted_by=a.id WHERE a.email=?`).bind(email).first();
  if (!user || !!user.is_owner !== (email === normalize(env.OPERATOR_EMAIL)) ||
      user.id === env.PRACTICE_CUSTOMER_ID || user.id === env.PRACTICE_COURIER_ID) return;
  const token = random(), hash = await digest(token), now = Date.now();
  await db.batch([
    db.prepare('DELETE FROM app_password_resets WHERE expires<=?').bind(now),
    db.prepare('INSERT INTO app_password_resets(token_hash,account_id,credential_salt,expires) VALUES (?,?,?,?)')
      .bind(hash,user.id,user.password_salt,now+resetTTL)
  ]);
  const page = user.is_owner ? '/team?owner=1' : user.role ? '/team' : '/app';
  const url = env.PUBLIC_ORIGIN+page+'#reset='+token;
  try {
    await deliver(env,email,'Reset your HAMMony password',
      'Use this link within 30 minutes to choose a new password. It works once.\n\n'+url+
      '\n\nIf you did not request this, ignore this email. Your password has not changed. Never forward this link.');
  } catch {
    await db.prepare('DELETE FROM app_password_resets WHERE token_hash=?').bind(hash).run();
    throw new AccountError(mailUnavailable,503);
  }
}

async function forgotPassword(request,env,body,ctx) {
  const email = emailAddress(body.email);
  if (!mailReady(env)) throw new AccountError(mailUnavailable,503);
  const now=Date.now(), source=request.headers.get('cf-connecting-ip');
  if (source) await throttle(env.DB,'forgot-source:'+source,15,now);
  await throttle(env.DB,'forgot-email:'+email,3,now);
  // Don't leak registration or mail provider timing through the public form.
  const delivery = issueReset(env,email);
  if (ctx?.waitUntil) ctx.waitUntil(delivery.catch(()=>console.error('Password reset delivery failed.')));
  else await delivery;
  return send({ok:true});
}

async function resetPassword(request,env,body,ctx) {
  const db=env.DB;
  const {token,password}=body;
  const backup = body.action==='recover';
  const source=request.headers.get('cf-connecting-ip');
  if (source) await throttle(db,'reset-source:'+source,30,Date.now());
  if (typeof token!=='string' || !(backup ? /^[a-f0-9]{32}$/ : /^[a-f0-9]{64}$/).test(token))
    throw new AccountError(backup ? 'Check the recovery code in the setup email.' : recoveryError,400);
  if (typeof password!=='string' || password.length<12 || password.length>128 || !password.trim())
    throw new AccountError('Use a password of 12 to 128 characters.');
  const hash=await digest(token);
  const initial = !backup && env.OWNER_SETUP_HASH && hash===env.OWNER_SETUP_HASH && Number(env.OWNER_SETUP_UNTIL)>Date.now();
  const table = backup ? 'app_owner_backup' : 'app_password_resets';
  const field = backup ? 'code_hash' : 'token_hash';
  const reset = initial ? null : await db.prepare(`SELECT a.id,a.email,a.is_owner,a.password_salt
    FROM ${table} r JOIN app_accounts a ON a.id=r.account_id AND a.password_salt=r.credential_salt
    WHERE r.${field}=? AND r.expires>?`).bind(hash,Date.now()).first();
  if (backup && (!reset?.is_owner || normalize(body.email)!==reset.email))
    throw new AccountError('The recovery code or email is incorrect, expired or already used.');
  if (!initial && !reset) throw new AccountError(recoveryError);
  const ownerEmail = normalize(env.OPERATOR_EMAIL);
  const email = initial ? emailAddress(ownerEmail) : reset.email;
  const owner = Boolean(initial || reset.is_owner);
  if (owner !== (email===ownerEmail)) throw new AccountError(recoveryError);
  const salt=random();
  const key=await passwordKey(password,salt);
  const verifierHash=intToHex(await crypto.subtle.sign('HMAC',key,verifier));
  const loginBucket=await digest('login:'+email);
  if (initial) {
    // No HTTP action can choose the owner email or upgrade an existing account.
    // The unique owner index also protects against concurrent setup requests.
    if (!(Number(env.OWNER_SETUP_UNTIL)>Date.now())) throw new AccountError(recoveryError);
    const ownerId='owner:'+crypto.randomUUID();
    const create=db.prepare(`INSERT OR IGNORE INTO app_accounts
      (id,email,display_name,password_salt,password_hash,created,is_owner)
      VALUES(?,?,'HAMMony Admin',?,?,?,1)`).bind(ownerId,email,salt,verifierHash,Date.now());
    const statements=[create];
    if (/^[a-f0-9]{64}$/.test(env.OWNER_BACKUP_HASH || '')) {
      statements.push(db.prepare(`INSERT INTO app_owner_backup(account_id,code_hash,credential_salt,expires)
        SELECT id,?,password_salt,? FROM app_accounts WHERE id=? AND is_owner=1`)
        .bind(env.OWNER_BACKUP_HASH,Date.now()+90*86400000,ownerId));
    }
    const [result]=await db.batch(statements);
    if (!result.meta.changes) throw new AccountError(recoveryError);
    await db.prepare('DELETE FROM app_login_limits WHERE bucket=?').bind(loginBucket).run();
  } else {
    // Changing the credential invalidates every earlier session and reset link,
    // including logins that were still being verified concurrently.
    const results=await db.batch([
      db.prepare(`UPDATE app_accounts SET password_salt=?, password_hash=? WHERE id=? AND password_salt=?
        AND EXISTS(SELECT 1 FROM ${table} WHERE ${field}=? AND account_id=? AND expires>?)`)
        .bind(salt,verifierHash,reset.id,reset.password_salt,hash,reset.id,Date.now()),
      db.prepare('DELETE FROM app_sessions WHERE account_id=? AND EXISTS(SELECT 1 FROM app_accounts WHERE id=? AND password_salt=?)')
        .bind(reset.id,reset.id,salt),
      db.prepare('DELETE FROM app_password_resets WHERE account_id=? AND credential_salt=? AND EXISTS(SELECT 1 FROM app_accounts WHERE id=? AND password_salt=?)')
        .bind(reset.id,reset.password_salt,reset.id,salt),
      db.prepare('DELETE FROM app_owner_backup WHERE account_id=? AND credential_salt=? AND EXISTS(SELECT 1 FROM app_accounts WHERE id=? AND password_salt=?)')
        .bind(reset.id,reset.password_salt,reset.id,salt),
      db.prepare('DELETE FROM app_login_limits WHERE bucket=? AND EXISTS(SELECT 1 FROM app_accounts WHERE id=? AND password_salt=?)')
        .bind(loginBucket,reset.id,salt)
    ]);
    if (!results[0].meta.changes) throw new AccountError(recoveryError);
  }
  if (mailReady(env)) {
    const notify=deliver(env,email,'Your HAMMony password was set',
      'Your password has been set. If you did not make this change, contact the HAMMony team immediately.')
      .catch(()=>console.error('Password confirmation delivery failed.'));
    if (ctx?.waitUntil) ctx.waitUntil(notify); else await notify;
  }
  return send({ok:true,owner},200,setCookie(request,''));
}

export async function account(request, env, ctx) {
  try {
    if (request.method === 'GET') return send({...await accountView(env.DB,await identity(request,env)),mailAvailable:mailReady(env)});
    if (request.method !== 'POST') throw new AccountError('Method not allowed.',405);
    const body = await readAccountBody(request);
    switch (body?.action) {
      case 'register':
      case 'login': return await passwordSession(request,env,body);
      case 'forgot': return await forgotPassword(request,env,body,ctx);
      case 'recover':
      case 'reset': return await resetPassword(request,env,body,ctx);
      case 'logout':
        await env.DB.prepare('DELETE FROM app_sessions WHERE session_hash=?')
          .bind(await digest(sessionCookie(request))).run();
        return send(await accountView(env.DB,null),200,setCookie(request,''));
      case 'invite':
      case 'revoke': return await manageTeam(request,env,body);
      default: throw new AccountError('Unknown account action.');
    }
  } catch (error) {
    if (error instanceof AccountError) return send({error:error.message},error.status);
    return send({error:'Account service unavailable. Please try again.'},503);
  }
}
