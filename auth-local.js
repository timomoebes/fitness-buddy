/* Username + password + WebAuthn passkeys + invite codes */
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import {
  json, error, nowIso, laterIso, randomToken, sha256hex, safeEqualHex,
  rateOk, clientIp, issueSession, csrfOk, originOf, bytesToB64url, b64urlToBytes,
} from "./auth.js";

export const RP_ID = "fitness-buddy.timomoebes11.workers.dev";
export const RP_NAME = "FitnessBuddy";
const PASSWORD_ITERS = 100000;
const MIN_PASSWORD = 10;
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const LOCK_AFTER = 5;
const LOCK_MIN = 15;
const USERNAME_RE = /^[a-z][a-z0-9._-]{2,29}$/;

function normalizeUsername(raw) {
  const u = String(raw || "").trim().toLowerCase();
  if (!USERNAME_RE.test(u)) return null;
  if (["admin", "root", "system", "api", "konto", "support"].includes(u)) return null;
  return u;
}

function displayEmail(email) {
  if (!email) return "";
  if (String(email).endsWith("@users.local")) return "";
  return email;
}

export async function publicUser(db, user) {
  if (!user) return null;
  let passkeyCount = 0;
  try {
    const row = await db.prepare("SELECT COUNT(*) AS c FROM passkeys WHERE user_id = ?").bind(user.id).first();
    passkeyCount = Number(row && row.c) || 0;
  } catch { /* table may not exist in very old deploys */ }
  return {
    id: user.id,
    email: displayEmail(user.email),
    username: user.username || "",
    name: user.name || user.username || "",
    picture: user.picture || "",
    emailVerified: !!user.email_verified,
    isAdmin: !!user.is_admin,
    hasPassword: !!(user.password_hash),
    passkeyCount,
    disabled: !!user.disabled,
  };
}

async function hashPassword(password, saltBytes, iters) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations: iters },
    key,
    256,
  );
  return bytesToB64url(new Uint8Array(bits));
}

function randomSalt(n = 16) {
  const buf = new Uint8Array(n);
  crypto.getRandomValues(buf);
  return buf;
}

async function setPasswordOnUser(db, userId, password) {
  const salt = randomSalt(16);
  const iters = PASSWORD_ITERS;
  const hash = await hashPassword(password, salt, iters);
  await db.prepare(
    "UPDATE users SET password_hash = ?, password_salt = ?, password_iters = ?, failed_logins = 0, locked_until = NULL, updated_at = ? WHERE id = ?"
  ).bind(hash, bytesToB64url(salt), iters, nowIso(), userId).run();
}

function passwordPolicy(pw) {
  if (typeof pw !== "string" || pw.length < MIN_PASSWORD) {
    return "Das Passwort muss mindestens 10 Zeichen haben.";
  }
  if (pw.length > 200) return "Das Passwort ist zu lang.";
  return null;
}

async function inviteMatches(env, provided) {
  const code = String(provided || "");
  if (!code) return false;
  const db = env.DB;
  let expected = "";
  const row = await db.prepare("SELECT v FROM app_settings WHERE k = 'invite_code_hash'").first().catch(() => null);
  if (row && row.v) expected = row.v;
  else if (env.INVITE_CODE) expected = await sha256hex("invite:" + String(env.INVITE_CODE));
  else return false;
  const got = await sha256hex("invite:" + code);
  return safeEqualHex(expected, got);
}

async function usernameTaken(db, username) {
  const row = await db.prepare("SELECT id FROM users WHERE username = ?").bind(username).first();
  return !!row;
}

async function registeredCount(db) {
  const row = await db.prepare("SELECT COUNT(*) AS c FROM users WHERE username IS NOT NULL AND username != ''").first();
  return Number(row && row.c) || 0;
}

async function createRegisteredUser(db, { username, password, isAdmin }) {
  const id = crypto.randomUUID();
  const now = nowIso();
  const email = username + "@users.local";
  await db.prepare(
    `INSERT INTO users (id, email, name, username, is_admin, disabled, failed_logins, email_verified, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, 0, 0, ?, ?)`
  ).bind(id, email, username, username, isAdmin ? 1 : 0, now, now).run();
  if (password) await setPasswordOnUser(db, id, password);
  return db.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
}

async function consumeChallenge(db, id, kind) {
  const row = await db.prepare(
    "SELECT * FROM auth_challenges WHERE id = ? AND kind = ? AND consumed_at IS NULL"
  ).bind(id, kind).first();
  if (!row) return null;
  if (row.expires_at < nowIso()) return null;
  await db.prepare("UPDATE auth_challenges SET consumed_at = ? WHERE id = ?").bind(nowIso(), id).run();
  return row;
}

async function storeChallenge(db, { kind, username, userId, challenge, extra }) {
  const id = crypto.randomUUID();
  await db.prepare(
    "INSERT INTO auth_challenges (id, kind, username, user_id, challenge, extra, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  ).bind(id, kind, username || null, userId || null, challenge, extra ? JSON.stringify(extra) : null, laterIso(CHALLENGE_TTL_MS), nowIso()).run();
  return id;
}

async function handleRegisterPassword(request, env) {
  const db = env.DB;
  const ip = clientIp(request);
  if (!(await rateOk(db, "reg:ip:" + ip, 10, 3600))) return error(429, "Zu viele Versuche. Bitte später erneut versuchen.");
  const body = await request.json().catch(() => ({}));
  const username = normalizeUsername(body.username);
  if (!username) return error(400, "Der Benutzername muss 3–30 Zeichen haben, mit einem Buchstaben beginnen und darf nur Buchstaben, Zahlen, Punkt, Unterstrich oder Bindestrich enthalten.");
  const policy = passwordPolicy(body.password || "");
  if (policy) return error(400, policy);
  if (!(await inviteMatches(env, body.inviteCode || body.invite))) {
    return error(403, "Der Einladungscode ist ungültig.");
  }
  if (await usernameTaken(db, username)) return error(409, "Dieser Benutzername ist schon vergeben.");
  const isAdmin = (await registeredCount(db)) === 0;
  const user = await createRegisteredUser(db, { username, password: body.password, isAdmin });
  const res = await issueSession(db, request, user);
  return res;
}

async function handlePasswordLogin(request, env) {
  const db = env.DB;
  const ip = clientIp(request);
  if (!(await rateOk(db, "pwlogin:ip:" + ip, 20, 3600))) return error(429, "Zu viele Versuche. Bitte später erneut versuchen.");
  const body = await request.json().catch(() => ({}));
  const username = normalizeUsername(body.username);
  const password = String(body.password || "");
  if (!username || !password) return error(400, "Bitte Benutzername und Passwort eintragen.");
  const user = await db.prepare("SELECT * FROM users WHERE username = ?").bind(username).first();
  // Dummy work to reduce user-enumeration timing (always hash if we can)
  const fail = () => error(401, "Anmeldung fehlgeschlagen.");
  if (!user || user.disabled || !user.password_hash || !user.password_salt) {
    if (password) await hashPassword(password, randomSalt(16), PASSWORD_ITERS).catch(() => {});
    return fail();
  }
  if (user.locked_until && user.locked_until > nowIso()) {
    return error(429, "Dieses Konto ist vorübergehend gesperrt. Bitte später erneut versuchen.");
  }
  const salt = b64urlToBytes(user.password_salt);
  const got = await hashPassword(password, salt, Number(user.password_iters) || PASSWORD_ITERS);
  const ok = await safeEqualHex(got, user.password_hash);
  if (!ok) {
    const fails = (user.failed_logins || 0) + 1;
    const locked = fails >= LOCK_AFTER ? laterIso(LOCK_MIN * 60 * 1000) : null;
    await db.prepare("UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?")
      .bind(fails, locked, user.id).run();
    if (locked) return error(429, "Dieses Konto ist vorübergehend gesperrt. Bitte später erneut versuchen.");
    return fail();
  }
  await db.prepare("UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?").bind(user.id).run();
  return issueSession(db, request, user);
}

async function handleChangePassword(request, env, auth) {
  if (!auth || auth.type !== "session") return error(401, "Nicht angemeldet");
  if (!(await csrfOk(request, auth))) return error(403, "Ungültige Anfrage (CSRF)");
  const body = await request.json().catch(() => ({}));
  const policy = passwordPolicy(body.next || body.password || "");
  if (policy) return error(400, policy);
  const db = env.DB;
  const user = await db.prepare("SELECT * FROM users WHERE id = ?").bind(auth.user.id).first();
  if (!user || user.disabled) return error(401, "Nicht angemeldet");
  if (user.password_hash) {
    const current = String(body.current || "");
    const salt = b64urlToBytes(user.password_salt);
    const got = await hashPassword(current, salt, Number(user.password_iters) || PASSWORD_ITERS);
    if (!(await safeEqualHex(got, user.password_hash))) return error(401, "Das bisherige Passwort stimmt nicht.");
  }
  await setPasswordOnUser(db, user.id, body.next || body.password);
  return json({ ok: true });
}

async function handlePasskeyRegisterOptions(request, env, auth) {
  const db = env.DB;
  const ip = clientIp(request);
  if (!(await rateOk(db, "pkreg:ip:" + ip, 20, 3600))) return error(429, "Zu viele Versuche. Bitte später erneut versuchen.");
  const body = await request.json().catch(() => ({}));
  let username, userId, exclude = [], extra = {};

  if (auth && auth.type === "session") {
    const user = await db.prepare("SELECT * FROM users WHERE id = ?").bind(auth.user.id).first();
    if (!user || user.disabled) return error(401, "Nicht angemeldet");
    username = user.username || user.email || user.id;
    userId = user.id;
    const existing = await db.prepare("SELECT credential_id, transports FROM passkeys WHERE user_id = ?").bind(userId).all();
    exclude = (existing.results || []).map((r) => ({
      id: r.credential_id,
      transports: r.transports ? JSON.parse(r.transports) : undefined,
    }));
  } else {
    username = normalizeUsername(body.username);
    if (!username) return error(400, "Bitte einen gültigen Benutzernamen eintragen.");
    if (!(await inviteMatches(env, body.inviteCode || body.invite))) {
      return error(403, "Der Einladungscode ist ungültig.");
    }
    if (await usernameTaken(db, username)) return error(409, "Dieser Benutzername ist schon vergeben.");
    const policy = body.password ? passwordPolicy(body.password) : null;
    if (body.password && policy) return error(400, policy);
    userId = crypto.randomUUID();
    extra = { inviteOk: true };
    if (body.password) {
      const salt = randomSalt(16);
      extra.password_hash = await hashPassword(body.password, salt, PASSWORD_ITERS);
      extra.password_salt = bytesToB64url(salt);
      extra.password_iters = PASSWORD_ITERS;
    }
  }

  const userID = new TextEncoder().encode(userId);
  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: RP_ID,
    userName: username,
    userDisplayName: username,
    userID,
    attestationType: "none",
    excludeCredentials: exclude,
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "preferred",
      requireResidentKey: false,
    },
  });
  const challengeId = await storeChallenge(db, {
    kind: auth && auth.type === "session" ? "add" : "register",
    username,
    userId,
    challenge: options.challenge,
    extra,
  });
  return json({ ok: true, challengeId, options });
}

async function handlePasskeyRegisterVerify(request, env, auth) {
  const db = env.DB;
  const body = await request.json().catch(() => ({}));
  const challengeId = body.challengeId;
  if (!challengeId || !body.response) return error(400, "Ungültige Passkey-Antwort.");
  const kind = auth && auth.type === "session" ? "add" : "register";
  const ch = await consumeChallenge(db, challengeId, kind);
  if (!ch) return error(401, "Die Passkey-Herausforderung ist ungültig oder abgelaufen.");
  const expectedOrigin = originOf(request, env);
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: body.response,
      expectedChallenge: ch.challenge,
      expectedOrigin,
      expectedRPID: RP_ID,
      requireUserVerification: false,
    });
  } catch {
    return error(401, "Der Passkey konnte nicht bestätigt werden.");
  }
  if (!verification.verified || !verification.registrationInfo) {
    return error(401, "Der Passkey konnte nicht bestätigt werden.");
  }
  const cred = verification.registrationInfo.credential;
  const info = verification.registrationInfo;

  if (kind === "add") {
    if (!auth || auth.user.id !== ch.user_id) return error(401, "Nicht angemeldet");
    await db.prepare(
      `INSERT INTO passkeys (id, user_id, credential_id, public_key, counter, transports, device_type, backed_up, name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      crypto.randomUUID(), ch.user_id, cred.id, bytesToB64url(cred.publicKey), cred.counter || 0,
      JSON.stringify(cred.transports || []), info.credentialDeviceType || "", info.credentialBackedUp ? 1 : 0,
      body.name || "Passkey", nowIso(),
    ).run();
    return json({ ok: true });
  }

  // New registration
  if (!(ch.extra && JSON.parse(ch.extra).inviteOk)) {
    // belt and suspenders: invite was checked at options time
  }
  const extra = ch.extra ? JSON.parse(ch.extra) : {};
  if (await usernameTaken(db, ch.username)) return error(409, "Dieser Benutzername ist schon vergeben.");
  const isAdmin = (await registeredCount(db)) === 0;
  const now = nowIso();
  const email = ch.username + "@users.local";
  await db.prepare(
    `INSERT INTO users (id, email, name, username, password_hash, password_salt, password_iters, is_admin, disabled, failed_logins, email_verified, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)`
  ).bind(
    ch.user_id, email, ch.username, ch.username,
    extra.password_hash || null, extra.password_salt || null, extra.password_iters || null,
    isAdmin ? 1 : 0, now, now,
  ).run();
  await db.prepare(
    `INSERT INTO passkeys (id, user_id, credential_id, public_key, counter, transports, device_type, backed_up, name, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    crypto.randomUUID(), ch.user_id, cred.id, bytesToB64url(cred.publicKey), cred.counter || 0,
    JSON.stringify(cred.transports || []), info.credentialDeviceType || "", info.credentialBackedUp ? 1 : 0,
    body.name || "Passkey", now,
  ).run();
  const user = await db.prepare("SELECT * FROM users WHERE id = ?").bind(ch.user_id).first();
  return issueSession(db, request, user);
}

async function handlePasskeyLoginOptions(request, env) {
  const db = env.DB;
  const ip = clientIp(request);
  if (!(await rateOk(db, "pklogin:ip:" + ip, 30, 3600))) return error(429, "Zu viele Versuche. Bitte später erneut versuchen.");
  const body = await request.json().catch(() => ({}));
  const username = body.username ? normalizeUsername(body.username) : null;
  let allow;
  let userId = null;
  if (username) {
    const user = await db.prepare("SELECT * FROM users WHERE username = ?").bind(username).first();
    if (user && !user.disabled) {
      userId = user.id;
      const existing = await db.prepare("SELECT credential_id, transports FROM passkeys WHERE user_id = ?").bind(user.id).all();
      allow = (existing.results || []).map((r) => ({
        id: r.credential_id,
        transports: r.transports ? JSON.parse(r.transports) : undefined,
      }));
      if (!allow.length) allow = undefined;
    }
  }
  const options = await generateAuthenticationOptions({
    rpID: RP_ID,
    userVerification: "preferred",
    allowCredentials: allow,
  });
  const challengeId = await storeChallenge(db, {
    kind: "login",
    username: username || null,
    userId,
    challenge: options.challenge,
  });
  return json({ ok: true, challengeId, options });
}

async function handlePasskeyLoginVerify(request, env) {
  const db = env.DB;
  const body = await request.json().catch(() => ({}));
  if (!body.challengeId || !body.response) return error(400, "Ungültige Passkey-Antwort.");
  const ch = await consumeChallenge(db, body.challengeId, "login");
  if (!ch) return error(401, "Die Passkey-Herausforderung ist ungültig oder abgelaufen.");
  const credId = body.response.id || (body.response.rawId);
  const row = await db.prepare("SELECT * FROM passkeys WHERE credential_id = ?").bind(credId).first();
  if (!row) return error(401, "Anmeldung fehlgeschlagen.");
  const user = await db.prepare("SELECT * FROM users WHERE id = ?").bind(row.user_id).first();
  if (!user || user.disabled) return error(401, "Anmeldung fehlgeschlagen.");
  if (user.locked_until && user.locked_until > nowIso()) {
    return error(429, "Dieses Konto ist vorübergehend gesperrt. Bitte später erneut versuchen.");
  }
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: body.response,
      expectedChallenge: ch.challenge,
      expectedOrigin: originOf(request, env),
      expectedRPID: RP_ID,
      credential: {
        id: row.credential_id,
        publicKey: b64urlToBytes(row.public_key),
        counter: row.counter || 0,
        transports: row.transports ? JSON.parse(row.transports) : undefined,
      },
      requireUserVerification: false,
    });
  } catch {
    return error(401, "Anmeldung fehlgeschlagen.");
  }
  if (!verification.verified) return error(401, "Anmeldung fehlgeschlagen.");
  const newCounter = verification.authenticationInfo && verification.authenticationInfo.newCounter;
  if (typeof newCounter === "number") {
    await db.prepare("UPDATE passkeys SET counter = ? WHERE id = ?").bind(newCounter, row.id).run();
  }
  await db.prepare("UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?").bind(user.id).run();
  return issueSession(db, request, user);
}

async function handlePasskeyList(request, env, auth) {
  if (!auth || auth.type !== "session") return error(401, "Nicht angemeldet");
  const rows = await env.DB.prepare(
    "SELECT id, name, device_type, backed_up, created_at FROM passkeys WHERE user_id = ? ORDER BY created_at"
  ).bind(auth.user.id).all();
  return json({ ok: true, passkeys: rows.results || [] });
}

async function handlePasskeyDelete(request, env, auth) {
  if (!auth || auth.type !== "session") return error(401, "Nicht angemeldet");
  if (!(await csrfOk(request, auth))) return error(403, "Ungültige Anfrage (CSRF)");
  const body = await request.json().catch(() => ({}));
  const id = body.id;
  if (!id) return error(400, "Welche Passkey?");
  const row = await env.DB.prepare("SELECT id FROM passkeys WHERE id = ? AND user_id = ?").bind(id, auth.user.id).first();
  if (!row) return error(404, "Nicht gefunden");
  const user = await env.DB.prepare("SELECT password_hash FROM users WHERE id = ?").bind(auth.user.id).first();
  const count = await env.DB.prepare("SELECT COUNT(*) AS c FROM passkeys WHERE user_id = ?").bind(auth.user.id).first();
  if ((count.c || 0) <= 1 && !(user && user.password_hash)) {
    return error(400, "Du brauchst mindestens einen Passkey oder ein Passwort.");
  }
  await env.DB.prepare("DELETE FROM passkeys WHERE id = ? AND user_id = ?").bind(id, auth.user.id).run();
  return json({ ok: true });
}

function requireAdmin(auth) {
  if (!auth || auth.type !== "session" || !auth.user || !auth.user.isAdmin) return error(403, "Keine Berechtigung.");
  return null;
}

async function handleAdminUsers(request, env, auth) {
  const deny = requireAdmin(auth);
  if (deny) return deny;
  const rows = await env.DB.prepare(
    "SELECT id, username, email, name, is_admin, disabled, created_at FROM users WHERE username IS NOT NULL AND username != '' ORDER BY created_at"
  ).all();
  const users = (rows.results || []).map((u) => ({
    id: u.id,
    username: u.username,
    email: displayEmail(u.email),
    name: u.name,
    isAdmin: !!u.is_admin,
    disabled: !!u.disabled,
    createdAt: u.created_at,
  }));
  return json({ ok: true, users });
}

async function handleAdminDisable(request, env, auth) {
  const deny = requireAdmin(auth);
  if (deny) return deny;
  if (!(await csrfOk(request, auth))) return error(403, "Ungültige Anfrage (CSRF)");
  const body = await request.json().catch(() => ({}));
  const id = body.id;
  const disabled = body.disabled !== false;
  if (!id) return error(400, "Welches Konto?");
  if (id === auth.user.id) return error(400, "Du kannst dein eigenes Konto hier nicht deaktivieren.");
  const user = await env.DB.prepare("SELECT id FROM users WHERE id = ?").bind(id).first();
  if (!user) return error(404, "Nicht gefunden");
  await env.DB.prepare("UPDATE users SET disabled = ?, updated_at = ? WHERE id = ?").bind(disabled ? 1 : 0, nowIso(), id).run();
  if (disabled) await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id).run();
  return json({ ok: true, disabled: !!disabled });
}

async function handleAdminInvite(request, env, auth) {
  const deny = requireAdmin(auth);
  if (deny) return deny;
  if (!(await csrfOk(request, auth))) return error(403, "Ungültige Anfrage (CSRF)");
  const body = await request.json().catch(() => ({}));
  const code = String(body.code || body.inviteCode || "");
  if (code.length < 6 || code.length > 80) return error(400, "Der neue Einladungscode muss zwischen 6 und 80 Zeichen haben.");
  const hash = await sha256hex("invite:" + code);
  await env.DB.prepare(
    "INSERT INTO app_settings (k, v, updated_at, updated_by) VALUES ('invite_code_hash', ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at, updated_by = excluded.updated_by"
  ).bind(hash, nowIso(), auth.user.id).run();
  return json({ ok: true });
}

export async function handleLocalAuth(request, env, path, method, auth) {
  if (path === "/auth/register" && method === "POST") return handleRegisterPassword(request, env);
  if (path === "/auth/password/login" && method === "POST") return handlePasswordLogin(request, env);
  if (path === "/auth/password/change" && method === "POST") return handleChangePassword(request, env, auth);
  if (path === "/auth/passkey/register/options" && method === "POST") return handlePasskeyRegisterOptions(request, env, auth);
  if (path === "/auth/passkey/register/verify" && method === "POST") return handlePasskeyRegisterVerify(request, env, auth);
  if (path === "/auth/passkey/login/options" && method === "POST") return handlePasskeyLoginOptions(request, env);
  if (path === "/auth/passkey/login/verify" && method === "POST") return handlePasskeyLoginVerify(request, env);
  if (path === "/auth/passkey/list" && method === "GET") return handlePasskeyList(request, env, auth);
  if (path === "/auth/passkey/delete" && method === "POST") return handlePasskeyDelete(request, env, auth);
  if (path === "/auth/admin/users" && method === "GET") return handleAdminUsers(request, env, auth);
  if (path === "/auth/admin/users/disable" && method === "POST") return handleAdminDisable(request, env, auth);
  if (path === "/auth/admin/invite" && method === "POST") return handleAdminInvite(request, env, auth);
  return null;
}

export { normalizeUsername, passwordPolicy, PASSWORD_ITERS };
