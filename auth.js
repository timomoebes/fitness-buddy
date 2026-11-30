/* FitnessBuddy auth: email OTP/magic link, Google OIDC, cookie sessions, passkeys, passwords */
import { handleLocalAuth, publicUser } from "./auth-local.js";
const SESSION_DAYS = 30;
const CODE_TTL_MIN = 10;
const CODE_MAX_ATTEMPTS = 5;
const LINK_TTL_MIN = 20;
const OAUTH_TTL_MIN = 10;
const SESSION_COOKIE = "fb_session";
const CSRF_COOKIE = "fb_csrf";
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;

export function publicAuthConfig(env) {
  return {
    emailAuth: emailConfigured(env),
    googleAuth: googleConfigured(env),
    appleAuth: false,
    passkeyAuth: true,
    passwordAuth: true,
    inviteRequired: true,
    rpID: "fitness-buddy.timomoebes11.workers.dev",
  };
}

export function emailConfigured(env) {
  return !!(env.RESEND_API_KEY || env.EMAIL || env.SEND_EMAIL);
}

export function googleConfigured(env) {
  return !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

function nowIso() { return new Date().toISOString(); }
function laterIso(ms) { return new Date(Date.now() + ms).toISOString(); }

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}
function error(status, message, headers) {
  return json({ error: message }, status, headers);
}

function originOf(request, env) {
  return (env.PUBLIC_ORIGIN || "https://fitness-buddy.timomoebes11.workers.dev").replace(/\/$/, "");
}

function isAllowedOrigin(request, env) {
  const origin = request.headers.get("Origin") || "";
  const referer = request.headers.get("Referer") || "";
  const allowed = originOf(request, env);
  if (origin) return origin === allowed;
  if (referer) return referer.startsWith(allowed + "/") || referer === allowed + "/";
  // same-origin navigations (magic link, OAuth callback) have no Origin
  return true;
}

async function sha256hex(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function bytesToB64url(bytes) {
  let bin = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (const b of arr) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function randomToken(bytes = 32) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return bytesToB64url(buf);
}

function randomDigits(n = 6) {
  const buf = new Uint8Array(n);
  crypto.getRandomValues(buf);
  let s = "";
  for (const b of buf) s += String(b % 10);
  return s;
}

function cookie(name, value, { maxAge, httpOnly }) {
  const parts = [
    `${name}=${value}`,
    "Path=/",
    "Secure",
    "SameSite=Lax",
  ];
  if (httpOnly) parts.push("HttpOnly");
  if (maxAge === 0) parts.push("Max-Age=0");
  else if (maxAge) parts.push("Max-Age=" + maxAge);
  return parts.join("; ");
}

function parseCookies(request) {
  const raw = request.headers.get("Cookie") || "";
  const out = {};
  raw.split(";").forEach((part) => {
    const i = part.indexOf("=");
    if (i < 0) return;
    out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  });
  return out;
}

function clientIp(request) {
  return request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "";
}

async function rateOk(db, key, max, windowSec) {
  const now = Math.floor(Date.now() / 1000);
  const row = await db.prepare("SELECT window_start, count FROM rate_limits WHERE k = ?").bind(key).first();
  if (!row || now - row.window_start >= windowSec) {
    await db.prepare("INSERT INTO rate_limits (k, window_start, count) VALUES (?, ?, 1) ON CONFLICT(k) DO UPDATE SET window_start = excluded.window_start, count = 1")
      .bind(key, now).run();
    return true;
  }
  if (row.count >= max) return false;
  await db.prepare("UPDATE rate_limits SET count = count + 1 WHERE k = ?").bind(key).run();
  return true;
}

async function safeEqualHex(a, b) {
  const x = String(a || "");
  const y = String(b || "");
  const enc = new TextEncoder();
  const ha = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(x)));
  const hb = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(y)));
  let out = 0;
  for (let i = 0; i < ha.length; i++) out |= ha[i] ^ hb[i];
  return out === 0 && x.length === y.length;
}

export async function authenticateRequest(request, env) {
  const db = env.DB;
  const cookies = parseCookies(request);
  const raw = cookies[SESSION_COOKIE];
  if (raw && db) {
    const hash = await sha256hex(raw);
    const row = await db.prepare(
      `SELECT s.id AS sid, s.expires_at, s.csrf_hash, u.id, u.email, u.name, u.picture, u.email_verified,
              u.username, u.is_admin, u.disabled, u.password_hash
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    ).bind(hash).first();
    if (row && row.expires_at >= nowIso() && !row.disabled) {
      const email = row.email && !String(row.email).endsWith("@users.local") ? row.email : "";
      return {
        type: "session",
        user: {
          id: row.id, email, name: row.name, picture: row.picture, emailVerified: !!row.email_verified,
          username: row.username || "", isAdmin: !!row.is_admin, hasPassword: !!row.password_hash,
        },
        sessionId: row.sid,
        csrfHash: row.csrf_hash,
      };
    }
  }

  if (env.API_KEY) {
    const auth = request.headers.get("Authorization") || "";
    const provided = auth.toLowerCase().startsWith("bearer ")
      ? auth.slice(7).trim()
      : (request.headers.get("X-API-Key") || "").trim();
    if (provided) {
      const a = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(provided)));
      const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(env.API_KEY)));
      let diff = 0;
      for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
      if (diff === 0) {
        const owner = await ensureOwnerUser(env);
        return { type: "apikey", user: owner };
      }
    }
  }
  return null;
}

export async function csrfOk(request, auth) {
  if (!auth || auth.type !== "session") return true;
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;
  const header = request.headers.get("X-CSRF-Token") || "";
  if (!header || !auth.csrfHash) return false;
  const h = await sha256hex(header);
  return safeEqualHex(h, auth.csrfHash);
}

async function ensureOwnerUser(env) {
  const email = String(env.OWNER_EMAIL || "timomoebes11@gmail.com").trim().toLowerCase();
  const db = env.DB;
  let user = await db.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
  if (!user) {
    const id = crypto.randomUUID();
    const now = nowIso();
    await db.prepare(
      "INSERT INTO users (id, email, name, picture, email_verified, created_at, updated_at) VALUES (?, ?, ?, NULL, 1, ?, ?)"
    ).bind(id, email, "Timo", now, now).run();
    await db.prepare(
      "INSERT OR IGNORE INTO identities (id, user_id, provider, provider_subject, created_at) VALUES (?, ?, 'email', ?, ?)"
    ).bind(crypto.randomUUID(), id, email, now).run();
    await db.prepare("UPDATE workouts SET user_id = ? WHERE user_id IS NULL").bind(id).run();
    user = await db.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
  }
  return { id: user.id, email: user.email, name: user.name, picture: user.picture, emailVerified: !!user.email_verified };
}

async function findOrCreateUser(db, { email, name, picture, verified, provider, subject }) {
  email = String(email).trim().toLowerCase();
  const now = nowIso();
  let user = await db.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
  if (!user) {
    const id = crypto.randomUUID();
    await db.prepare(
      "INSERT INTO users (id, email, name, picture, email_verified, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).bind(id, email, name || "", picture || null, verified ? 1 : 0, now, now).run();
    user = await db.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
  } else if (name || picture || verified) {
    await db.prepare(
      "UPDATE users SET name = COALESCE(NULLIF(?, ''), name), picture = COALESCE(?, picture), email_verified = MAX(email_verified, ?), updated_at = ? WHERE id = ?"
    ).bind(name || "", picture || null, verified ? 1 : 0, now, user.id).run();
  }
  if (provider && subject) {
    await db.prepare(
      "INSERT OR IGNORE INTO identities (id, user_id, provider, provider_subject, created_at) VALUES (?, ?, ?, ?, ?)"
    ).bind(crypto.randomUUID(), user.id, provider, subject, now).run();
  }
  return user;
}

async function issueSession(db, request, user, extraHeaders) {
  const raw = randomToken(32);
  const csrf = randomToken(24);
  const tokenHash = await sha256hex(raw);
  const csrfHash = await sha256hex(csrf);
  const now = nowIso();
  const expires = laterIso(SESSION_DAYS * 86400 * 1000);
  const ua = (request.headers.get("User-Agent") || "").slice(0, 180);
  await db.prepare(
    "INSERT INTO sessions (id, user_id, token_hash, csrf_hash, expires_at, created_at, rotated_at, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  ).bind(crypto.randomUUID(), user.id, tokenHash, csrfHash, expires, now, now, ua).run();
  const headers = {
    "Set-Cookie": [
      // can't set two Set-Cookie via object easily; caller uses append
    ],
    ...extraHeaders,
  };
  const email = user.email && !String(user.email).endsWith("@users.local") ? user.email : "";
  const res = json({
    ok: true,
    user: {
      id: user.id,
      email,
      username: user.username || "",
      name: user.name || user.username || "",
      picture: user.picture || "",
      emailVerified: !!user.email_verified,
      isAdmin: !!user.is_admin,
      hasPassword: !!(user.password_hash),
    },
  }, 200);
  const maxAge = SESSION_DAYS * 86400;
  res.headers.append("Set-Cookie", cookie(SESSION_COOKIE, raw, { maxAge, httpOnly: true }));
  res.headers.append("Set-Cookie", cookie(CSRF_COOKIE, csrf, { maxAge, httpOnly: false }));
  return res;
}

function clearSessionResponse(body, status = 200) {
  const res = json(body, status);
  res.headers.append("Set-Cookie", cookie(SESSION_COOKIE, "", { maxAge: 0, httpOnly: true }));
  res.headers.append("Set-Cookie", cookie(CSRF_COOKIE, "", { maxAge: 0, httpOnly: false }));
  return res;
}

async function sendLoginEmail(env, { to, code, link }) {
  const subject = "Dein FitnessBuddy-Anmeldecode: " + code;
  const text = `Dein Anmeldecode lautet ${code} und ist ${CODE_TTL_MIN} Minuten gültig.\n\nOder öffne diesen Link:\n${link}\n\nWenn du das nicht warst, ignoriere diese Mail.`;
  const html = `<p>Dein Anmeldecode lautet <strong style="font-size:1.2em">${code}</strong> und ist ${CODE_TTL_MIN} Minuten gültig.</p><p><a href="${link}">Per Link anmelden</a></p><p>Wenn du das nicht warst, ignoriere diese Mail.</p>`;

  if (env.RESEND_API_KEY) {
    const from = env.EMAIL_FROM || "FitnessBuddy <onboarding@resend.dev>";
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + env.RESEND_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, html, text }),
    });
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      throw new Error("E-Mail-Versand fehlgeschlagen");
    }
    return "resend";
  }

  // Cloudflare Email Service binding, if later onboarded
  const binding = env.EMAIL || env.SEND_EMAIL;
  if (binding && typeof binding.send === "function") {
    await binding.send({
      from: { email: (env.EMAIL_FROM || "noreply@localhost").replace(/.*<|>/g, "") , name: "FitnessBuddy" },
      to: [{ email: to }],
      subject,
      text,
      html,
    });
    return "cloudflare";
  }
  throw new Error("E-Mail-Versand ist noch nicht eingerichtet");
}

function normalizeEmail(raw) {
  const email = String(raw || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return null;
  return email;
}

async function handleEmailRequest(request, env) {
  if (!emailConfigured(env)) {
    return error(503, "E-Mail-Anmeldung ist noch nicht eingerichtet. Bitte zuerst einen Versanddienst hinterlegen.");
  }
  const body = await request.json().catch(() => ({}));
  const email = normalizeEmail(body.email);
  // Always-ish generic response, but invalid email can be called out
  if (!email) return error(400, "Bitte eine gültige E-Mail-Adresse eintragen.");
  const db = env.DB;
  const ip = clientIp(request);
  if (!(await rateOk(db, "email:ip:" + ip, 10, 3600))) return error(429, "Zu viele Versuche. Bitte später erneut versuchen.");
  if (!(await rateOk(db, "email:addr:" + email, 5, 15 * 60))) return error(429, "Zu viele Codes für diese Adresse. Bitte später erneut versuchen.");

  const code = randomDigits(6);
  const linkToken = randomToken(32);
  const codeHash = await sha256hex("code:" + email + ":" + code);
  const linkHash = await sha256hex("link:" + linkToken);
  const now = nowIso();
  await db.prepare(
    "INSERT INTO email_codes (id, email, code_hash, purpose, expires_at, attempts, created_at) VALUES (?, ?, ?, 'login', ?, 0, ?)"
  ).bind(crypto.randomUUID(), email, codeHash, laterIso(CODE_TTL_MIN * 60 * 1000), now).run();
  await db.prepare(
    "INSERT INTO email_codes (id, email, code_hash, purpose, expires_at, attempts, created_at) VALUES (?, ?, ?, 'link', ?, 0, ?)"
  ).bind(crypto.randomUUID(), email, linkHash, laterIso(LINK_TTL_MIN * 60 * 1000), now).run();

  const link = originOf(request, env) + "/auth/email/callback?token=" + encodeURIComponent(linkToken);
  try {
    await sendLoginEmail(env, { to: email, code, link });
  } catch {
    return error(503, "Die E-Mail konnte gerade nicht gesendet werden. Bitte später erneut versuchen.");
  }
  return json({ ok: true, message: "Wenn die Adresse angenommen wird, ist unterwegs ein Code." });
}

async function consumeCode(db, email, code) {
  const hash = await sha256hex("code:" + email + ":" + String(code || "").trim());
  const row = await db.prepare(
    "SELECT * FROM email_codes WHERE email = ? AND purpose = 'login' AND consumed_at IS NULL AND expires_at >= ? ORDER BY created_at DESC LIMIT 1"
  ).bind(email, nowIso()).first();
  if (!row) return { ok: false, reason: "invalid" };
  if (row.attempts >= CODE_MAX_ATTEMPTS) return { ok: false, reason: "locked" };
  const match = await safeEqualHex(row.code_hash, hash);
  if (!match) {
    await db.prepare("UPDATE email_codes SET attempts = attempts + 1 WHERE id = ?").bind(row.id).run();
    return { ok: false, reason: "invalid" };
  }
  await db.prepare("UPDATE email_codes SET consumed_at = ? WHERE id = ?").bind(nowIso(), row.id).run();
  return { ok: true, email: row.email };
}

async function consumeLink(db, token) {
  const hash = await sha256hex("link:" + token);
  const row = await db.prepare(
    "SELECT * FROM email_codes WHERE purpose = 'link' AND consumed_at IS NULL AND expires_at >= ? ORDER BY created_at DESC"
  ).bind(nowIso()).all();
  const list = (row && row.results) || [];
  for (const r of list) {
    if (await safeEqualHex(r.code_hash, hash)) {
      await db.prepare("UPDATE email_codes SET consumed_at = ? WHERE id = ?").bind(nowIso(), r.id).run();
      return { ok: true, email: r.email };
    }
  }
  return { ok: false };
}

async function handleEmailVerify(request, env) {
  const body = await request.json().catch(() => ({}));
  const email = normalizeEmail(body.email);
  const code = String(body.code || "").replace(/\s/g, "");
  if (!email || !/^\d{6}$/.test(code)) return error(400, "Bitte E-Mail und den 6-stelligen Code eintragen.");
  const db = env.DB;
  const ip = clientIp(request);
  if (!(await rateOk(db, "verify:ip:" + ip, 20, 3600))) return error(429, "Zu viele Versuche. Bitte später erneut versuchen.");
  const result = await consumeCode(db, email, code);
  if (!result.ok) {
    if (result.reason === "locked") return error(429, "Dieser Code ist gesperrt. Bitte einen neuen anfordern.");
    return error(401, "Code ungültig oder abgelaufen.");
  }
  const user = await findOrCreateUser(db, { email, verified: true, provider: "email", subject: email });
  return issueSession(db, request, user);
}

async function handleEmailCallback(request, env) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") || "";
  const origin = originOf(request, env);
  if (!token) return Response.redirect(origin + "/#/konto?err=link", 302);
  const result = await consumeLink(env.DB, token);
  if (!result.ok) return Response.redirect(origin + "/#/konto?err=link", 302);
  const user = await findOrCreateUser(env.DB, { email: result.email, verified: true, provider: "email", subject: result.email });
  const res = await issueSession(env.DB, request, user);
  return redirectWithCookies(res, origin + "/#/konto?ok=1");
}

function redirectWithCookies(sessionRes, location) {
  const out = new Response(null, { status: 302, headers: { Location: location, "cache-control": "no-store" } });
  for (const c of sessionRes.headers.getSetCookie ? sessionRes.headers.getSetCookie() : []) {
    out.headers.append("Set-Cookie", c);
  }
  // fallback if getSetCookie missing
  if (!out.headers.has("Set-Cookie")) {
    const c = sessionRes.headers.get("Set-Cookie");
    if (c) out.headers.append("Set-Cookie", c);
  }
  return out;
}

async function handleGoogleStart(request, env) {
  if (!googleConfigured(env)) {
    return error(503, "Die Google-Anmeldung ist noch nicht eingerichtet.");
  }
  const verifier = randomToken(32);
  const state = randomToken(24);
  const nonce = randomToken(24);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = bytesToB64url(new Uint8Array(digest));
  await env.DB.prepare(
    "INSERT INTO oauth_states (state, code_verifier, nonce, expires_at, created_at) VALUES (?, ?, ?, ?, ?)"
  ).bind(state, verifier, nonce, laterIso(OAUTH_TTL_MIN * 60 * 1000), nowIso()).run();

  const redirectUri = originOf(request, env) + "/auth/google/callback";
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return Response.redirect("https://accounts.google.com/o/oauth2/v2/auth?" + params.toString(), 302);
}

function b64urlToBytes(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function verifyGoogleIdToken(idToken, { clientId, nonce }) {
  const parts = String(idToken || "").split(".");
  if (parts.length !== 3) throw new Error("token");
  const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
  const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
  if (payload.iss !== "https://accounts.google.com" && payload.iss !== "accounts.google.com") throw new Error("iss");
  if (payload.aud !== clientId) throw new Error("aud");
  if (!payload.exp || payload.exp * 1000 < Date.now() - 30000) throw new Error("exp");
  if (nonce && payload.nonce !== nonce) throw new Error("nonce");
  const jwks = await fetch("https://www.googleapis.com/oauth2/v3/certs").then((r) => r.json());
  const jwk = (jwks.keys || []).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("kid");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlToBytes(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!ok) throw new Error("sig");
  return payload;
}

async function handleGoogleCallback(request, env) {
  const origin = originOf(request, env);
  const url = new URL(request.url);
  const err = url.searchParams.get("error");
  if (err) return Response.redirect(origin + "/#/konto?err=google", 302);
  const code = url.searchParams.get("code") || "";
  const state = url.searchParams.get("state") || "";
  if (!code || !state) return Response.redirect(origin + "/#/konto?err=google", 302);
  const row = await env.DB.prepare("SELECT * FROM oauth_states WHERE state = ?").bind(state).first();
  if (!row || row.expires_at < nowIso()) return Response.redirect(origin + "/#/konto?err=google", 302);
  await env.DB.prepare("DELETE FROM oauth_states WHERE state = ?").bind(state).run();

  const redirectUri = origin + "/auth/google/callback";
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      code,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
      code_verifier: row.code_verifier,
    }),
  });
  if (!tokenRes.ok) return Response.redirect(origin + "/#/konto?err=google", 302);
  const tokens = await tokenRes.json();
  let payload;
  try {
    payload = await verifyGoogleIdToken(tokens.id_token, { clientId: env.GOOGLE_CLIENT_ID, nonce: row.nonce });
  } catch {
    return Response.redirect(origin + "/#/konto?err=google", 302);
  }
  const email = String(payload.email || "").toLowerCase();
  if (!email) return Response.redirect(origin + "/#/konto?err=google", 302);
  const user = await findOrCreateUser(env.DB, {
    email,
    name: payload.name || "",
    picture: payload.picture || "",
    verified: payload.email_verified !== false,
    provider: "google",
    subject: payload.sub,
  });
  const sessionRes = await issueSession(env.DB, request, user);
  return redirectWithCookies(sessionRes, origin + "/#/konto?ok=1");
}

async function handleMe(request, env, auth) {
  if (!auth) return error(401, "Nicht angemeldet");
  let user = auth.user;
  if (auth.type === "session") {
    const row = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(auth.user.id).first();
    if (row && !row.disabled) user = await publicUser(env.DB, row);
  }
  return json({
    ok: true,
    user,
    authType: auth.type,
    ...publicAuthConfig(env),
  });
}

async function handleLogout(request, env, auth) {
  if (auth && auth.type === "session" && auth.sessionId) {
    await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(auth.sessionId).run();
  }
  return clearSessionResponse({ ok: true });
}

async function handleDeleteAccount(request, env, auth) {
  if (!auth || auth.type !== "session") return error(401, "Nicht angemeldet");
  const csrf = await csrfOk(request, auth);
  if (!csrf) return error(403, "Ungültige Anfrage (CSRF)");
  const uid = auth.user.id;
  const db = env.DB;
  const ids = await db.prepare("SELECT id FROM workouts WHERE user_id = ?").bind(uid).all();
  const stmts = [];
  for (const w of (ids.results || [])) {
    stmts.push(db.prepare("DELETE FROM sets WHERE workout_id = ?").bind(w.id));
    stmts.push(db.prepare("DELETE FROM workouts WHERE id = ?").bind(w.id));
  }
  stmts.push(db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(uid));
  stmts.push(db.prepare("DELETE FROM identities WHERE user_id = ?").bind(uid));
  stmts.push(db.prepare("DELETE FROM passkeys WHERE user_id = ?").bind(uid));
  stmts.push(db.prepare("DELETE FROM auth_challenges WHERE user_id = ?").bind(uid));
  stmts.push(db.prepare("DELETE FROM users WHERE id = ?").bind(uid));
  if (stmts.length) await db.batch(stmts);
  return clearSessionResponse({ ok: true, deleted: true });
}

export async function handleAuth(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();

  if (method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { allow: "GET,POST,OPTIONS", "cache-control": "no-store" } });
  }
  if (method === "POST" && !isAllowedOrigin(request, env) && path !== "/auth/email/callback") {
    return error(403, "Ungültige Herkunft");
  }

  if (path === "/auth/config" && method === "GET") {
    return json({ ok: true, ...publicAuthConfig(env) });
  }
  if (path === "/auth/email/request" && method === "POST") return handleEmailRequest(request, env);
  if (path === "/auth/email/verify" && method === "POST") return handleEmailVerify(request, env);
  if (path === "/auth/email/callback" && method === "GET") return handleEmailCallback(request, env);
  if (path === "/auth/google" && method === "GET") return handleGoogleStart(request, env);
  if (path === "/auth/google/callback" && method === "GET") return handleGoogleCallback(request, env);

  const auth = await authenticateRequest(request, env);
  const local = await handleLocalAuth(request, env, path, method, auth);
  if (local) return local;
  if (path === "/auth/me" && method === "GET") return handleMe(request, env, auth);
  if (path === "/auth/logout" && (method === "POST" || method === "GET")) return handleLogout(request, env, auth);
  if (path === "/auth/account" && method === "DELETE") return handleDeleteAccount(request, env, auth);

  return error(404, "Unbekannte Auth-Route");
}

export {
  isAllowedOrigin, sha256hex, nowIso, laterIso, json, error, originOf,
  bytesToB64url, b64urlToBytes, randomToken, clientIp, rateOk, safeEqualHex, issueSession,
};
