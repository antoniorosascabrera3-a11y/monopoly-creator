// EMULADOR mínimo de GoTrue (el servicio de autenticación de Supabase). NO es GoTrue: cubre solo lo que usan la app y las Edge Functions
// (signInAnonymously, signUp/signIn con correo y contraseña, refresco de sesión, getUser, updateUser, signOut). Los usuarios se guardan en
// `auth.users` (PostgreSQL real) y los tokens son JWT HS256 con las mismas reclamaciones que Supabase, así que PostgREST (real) los valida
// y las políticas RLS de las migraciones (real) se ejecutan de verdad. No envía correos, no hay confirmación ni recuperación de contraseña.
import crypto from 'node:crypto';

const b64u = (x) => Buffer.from(x).toString('base64url');

export function signJwt(payload, secret) {
  const head = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64u(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}

/** Devuelve las reclamaciones si la firma y la caducidad son válidas; si no, null. */
export function verifyJwt(token, secret) {
  const parts = String(token ?? '').split('.');
  if (parts.length !== 3) return null;
  const good = crypto.createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest();
  let given; try { given = Buffer.from(parts[2], 'base64url'); } catch { return null; }
  if (given.length !== good.length || !crypto.timingSafeEqual(good, given)) return null;
  try {
    const p = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (typeof p.exp === 'number' && p.exp < Date.now() / 1000) return null;
    return p;
  } catch { return null; }
}

const hashPw = (pw) => { const salt = crypto.randomBytes(16); return `scrypt:${salt.toString('hex')}:${crypto.scryptSync(pw, salt, 32).toString('hex')}`; };
const checkPw = (pw, stored) => {
  const [kind, salt, hash] = String(stored ?? '').split(':'); if (kind !== 'scrypt') return false;
  const got = crypto.scryptSync(pw, Buffer.from(salt, 'hex'), 32); const want = Buffer.from(hash, 'hex');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
};
const err = (status, error_code, msg) => ({ status, body: { code: status, error_code, msg } });

export function createGoTrue({ pool, jwtSecret, issuer, ttl = 3600 }) {
  const refresh = new Map(); // refresh_token -> { userId, sessionId }  (solo en memoria: se pierde al reiniciar el gateway)

  const userJson = (u) => ({
    id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email ?? '', phone: '',
    email_confirmed_at: u.email_confirmed_at, confirmed_at: u.email_confirmed_at ?? u.created_at, last_sign_in_at: u.last_sign_in_at,
    app_metadata: u.raw_app_meta_data, user_metadata: u.raw_user_meta_data,
    identities: u.email ? [{ identity_id: u.id, id: u.id, user_id: u.id, identity_data: { email: u.email, sub: u.id }, provider: 'email', created_at: u.created_at, updated_at: u.updated_at }] : [],
    created_at: u.created_at, updated_at: u.updated_at, is_anonymous: !!u.is_anonymous,
  });

  async function session(u, sessionId = crypto.randomUUID()) {
    const now = Math.floor(Date.now() / 1000);
    const access_token = signJwt({
      aud: 'authenticated', exp: now + ttl, iat: now, iss: issuer, sub: u.id, email: u.email ?? '', phone: '',
      app_metadata: u.raw_app_meta_data, user_metadata: u.raw_user_meta_data, role: 'authenticated', aal: 'aal1',
      amr: [{ method: u.is_anonymous ? 'anonymous' : 'password', timestamp: now }], session_id: sessionId, is_anonymous: !!u.is_anonymous,
    }, jwtSecret);
    const refresh_token = crypto.randomBytes(9).toString('base64url').slice(0, 12);
    refresh.set(refresh_token, { userId: u.id, sessionId });
    return { access_token, token_type: 'bearer', expires_in: ttl, expires_at: now + ttl, refresh_token, user: userJson(u) };
  }
  const userById = async (id) => (await pool.query('select * from auth.users where id = $1 and deleted_at is null', [id])).rows[0];
  const bearerUser = async (headers) => {
    const tok = String(headers.authorization ?? '').replace(/^Bearer\s+/i, '');
    const claims = verifyJwt(tok, jwtSecret);
    if (!claims || !claims.sub) return { fail: err(401, 'bad_jwt', 'invalid JWT: unable to parse or verify signature, token is malformed or unverifiable') };
    const u = await userById(claims.sub);
    if (!u) return { fail: err(403, 'user_not_found', 'User from sub claim in JWT does not exist') };
    return { user: u, claims };
  };

  /** Atiende una petición de /auth/v1/<path>. Devuelve { status, body } (body = objeto JSON o null). */
  async function handle({ method, path, query, headers, body }) {
    const b = body && typeof body === 'object' ? body : {};
    if (method === 'GET' && (path === '/health' || path === '/settings')) {
      return { status: 200, body: path === '/health' ? { name: 'GoTrue (emulado)', description: 'Emulador mínimo para pruebas' } : { external: { email: true, anonymous_users: true }, disable_signup: false, mailer_autoconfirm: true, phone_autoconfirm: false } };
    }
    if (method === 'POST' && path === '/signup') {
      const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
      const data = b.data && typeof b.data === 'object' ? b.data : {};
      if (!email) { // sesión anónima
        const r = await pool.query(`insert into auth.users(aud, role, is_anonymous, raw_app_meta_data, raw_user_meta_data, last_sign_in_at) values ('authenticated','authenticated', true, '{"provider":"anonymous","providers":["anonymous"]}', $1, now()) returning *`, [JSON.stringify(data)]);
        return { status: 200, body: await session(r.rows[0]) };
      }
      if (typeof b.password !== 'string' || b.password.length < 6) return err(422, 'weak_password', 'Password should be at least 6 characters.');
      if ((await pool.query('select 1 from auth.users where lower(email) = $1', [email])).rowCount) return err(422, 'user_already_exists', 'User already registered');
      const r = await pool.query(`insert into auth.users(aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, last_sign_in_at) values ('authenticated','authenticated',$1,$2, now(), '{"provider":"email","providers":["email"]}', $3, now()) returning *`, [email, hashPw(b.password), JSON.stringify(data)]);
      return { status: 200, body: await session(r.rows[0]) };
    }
    if (method === 'POST' && path === '/token') {
      const grant = query.get('grant_type');
      if (grant === 'password') {
        const email = String(b.email ?? '').trim().toLowerCase();
        const u = (await pool.query('select * from auth.users where lower(email) = $1 and deleted_at is null', [email])).rows[0];
        if (!u || !checkPw(String(b.password ?? ''), u.encrypted_password)) return err(400, 'invalid_credentials', 'Invalid login credentials');
        await pool.query('update auth.users set last_sign_in_at = now() where id = $1', [u.id]);
        return { status: 200, body: await session(u) };
      }
      if (grant === 'refresh_token') {
        const old = refresh.get(String(b.refresh_token ?? ''));
        if (!old) return err(400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
        refresh.delete(b.refresh_token);
        const u = await userById(old.userId); if (!u) return err(400, 'user_not_found', 'User not found');
        return { status: 200, body: await session(u, old.sessionId) };
      }
      return err(400, 'validation_failed', 'unsupported_grant_type');
    }
    if (method === 'GET' && path === '/user') {
      const r = await bearerUser(headers); if (r.fail) return r.fail;
      return { status: 200, body: userJson(r.user) };
    }
    if (method === 'PUT' && path === '/user') {
      const r = await bearerUser(headers); if (r.fail) return r.fail;
      const sets = []; const vals = []; const add = (col, v) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
      if (typeof b.email === 'string' && b.email.trim()) {
        const email = b.email.trim().toLowerCase();
        if ((await pool.query('select 1 from auth.users where lower(email) = $1 and id <> $2', [email, r.user.id])).rowCount) return err(422, 'email_exists', 'A user with this email address has already been registered');
        add('email', email); add('email_confirmed_at', new Date()); add('is_anonymous', false); add('raw_app_meta_data', JSON.stringify({ provider: 'email', providers: ['email'] }));
      }
      if (typeof b.password === 'string') { if (b.password.length < 6) return err(422, 'weak_password', 'Password should be at least 6 characters.'); add('encrypted_password', hashPw(b.password)); }
      if (b.data && typeof b.data === 'object') add('raw_user_meta_data', JSON.stringify({ ...r.user.raw_user_meta_data, ...b.data }));
      if (sets.length) { vals.push(r.user.id); await pool.query(`update auth.users set ${sets.join(', ')}, updated_at = now() where id = $${vals.length}`, vals); }
      return { status: 200, body: userJson(await userById(r.user.id)) };
    }
    if (method === 'POST' && path === '/logout') {
      const r = await bearerUser(headers); if (r.fail) return r.fail;
      for (const [tok, v] of refresh) if (v.sessionId === r.claims.session_id) refresh.delete(tok);
      return { status: 204, body: null };
    }
    if (method === 'POST' && path === '/recover') return { status: 200, body: {} }; // no se envían correos
    return err(404, 'not_found', `Ruta no emulada: ${method} /auth/v1${path}`);
  }

  return { handle };
}
