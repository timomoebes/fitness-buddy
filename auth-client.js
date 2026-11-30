/* FitnessBuddy – Anmeldung im Browser (Cookie-Session, Passkeys, Passwort) */
(function (global) {
  "use strict";

  const KEYS = { offer: "fb.authOffer", user: "fb.authUser" };
  let cachedUser = null;
  let config = { emailAuth: false, googleAuth: false, passkeyAuth: true, passwordAuth: true, inviteRequired: true };

  function csrfToken() {
    const m = document.cookie.match(/(?:^|; )fb_csrf=([^;]*)/);
    return m ? decodeURIComponent(m[1]) : "";
  }

  function mergeConfig(data) {
    if (!data) return config;
    config = {
      emailAuth: !!data.emailAuth,
      googleAuth: !!data.googleAuth,
      passkeyAuth: data.passkeyAuth !== false,
      passwordAuth: data.passwordAuth !== false,
      inviteRequired: data.inviteRequired !== false,
      rpID: data.rpID || config.rpID,
    };
    return config;
  }

  async function req(path, opts) {
    const headers = { "accept": "application/json", ...(opts && opts.headers) };
    if (opts && opts.body && !headers["content-type"]) headers["content-type"] = "application/json";
    const method = (opts && opts.method) || "GET";
    if (method !== "GET" && method !== "HEAD") {
      const t = csrfToken();
      if (t) headers["X-CSRF-Token"] = t;
    }
    const res = await fetch(path, { credentials: "include", ...opts, headers });
    const text = await res.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = { raw: text }; }
    if (!res.ok) {
      const err = new Error((body && body.error) || ("HTTP " + res.status));
      err.status = res.status;
      err.body = body;
      throw err;
    }
    return body;
  }

  async function loadConfig() {
    try {
      mergeConfig(await req("/auth/config"));
    } catch {
      try { mergeConfig(await req("/api/health")); } catch { /* offline */ }
    }
    return config;
  }

  async function me() {
    try {
      const data = await req("/auth/me");
      cachedUser = data.user || null;
      mergeConfig(data);
      try { localStorage.setItem(KEYS.user, JSON.stringify(cachedUser)); } catch {}
      return cachedUser;
    } catch (err) {
      cachedUser = null;
      try { localStorage.removeItem(KEYS.user); } catch {}
      if (err.status === 401) return null;
      throw err;
    }
  }

  function currentUser() { return cachedUser; }
  function signedIn() { return !!cachedUser; }
  function getConfig() { return config; }

  function setUser(user) {
    cachedUser = user || null;
    try {
      if (cachedUser) localStorage.setItem(KEYS.user, JSON.stringify(cachedUser));
      else localStorage.removeItem(KEYS.user);
    } catch {}
    return cachedUser;
  }

  function b64urlToBuf(s) {
    const pad = "=".repeat((4 - (s.length % 4)) % 4);
    const b64 = String(s).replace(/-/g, "+").replace(/_/g, "/") + pad;
    const bin = atob(b64);
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    return buf.buffer;
  }
  function bufToB64url(buf) {
    const arr = buf instanceof ArrayBuffer ? new Uint8Array(buf) : new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    let bin = "";
    for (const b of arr) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function credToJSON(cred) {
    if (!cred) return null;
    if (typeof cred.toJSON === "function") return cred.toJSON();
    const resp = cred.response;
    const out = {
      id: cred.id,
      rawId: bufToB64url(cred.rawId),
      type: cred.type,
      authenticatorAttachment: cred.authenticatorAttachment || undefined,
      clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {},
      response: {},
    };
    if (resp.clientDataJSON) out.response.clientDataJSON = bufToB64url(resp.clientDataJSON);
    if (resp.attestationObject) out.response.attestationObject = bufToB64url(resp.attestationObject);
    if (resp.authenticatorData) out.response.authenticatorData = bufToB64url(resp.authenticatorData);
    if (resp.signature) out.response.signature = bufToB64url(resp.signature);
    if (resp.userHandle) out.response.userHandle = bufToB64url(resp.userHandle);
    if (typeof resp.getTransports === "function") out.response.transports = resp.getTransports();
    return out;
  }

  function parseCreation(options) {
    if (global.PublicKeyCredential && typeof PublicKeyCredential.parseCreationOptionsFromJSON === "function") {
      return PublicKeyCredential.parseCreationOptionsFromJSON(options);
    }
    const o = { ...options, challenge: b64urlToBuf(options.challenge) };
    if (o.user && o.user.id && typeof o.user.id === "string") o.user = { ...o.user, id: b64urlToBuf(o.user.id) };
    if (o.excludeCredentials) {
      o.excludeCredentials = o.excludeCredentials.map((c) => ({ ...c, id: typeof c.id === "string" ? b64urlToBuf(c.id) : c.id }));
    }
    return o;
  }

  function parseRequest(options) {
    if (global.PublicKeyCredential && typeof PublicKeyCredential.parseRequestOptionsFromJSON === "function") {
      return PublicKeyCredential.parseRequestOptionsFromJSON(options);
    }
    const o = { ...options, challenge: b64urlToBuf(options.challenge) };
    if (o.allowCredentials) {
      o.allowCredentials = o.allowCredentials.map((c) => ({ ...c, id: typeof c.id === "string" ? b64urlToBuf(c.id) : c.id }));
    }
    return o;
  }

  async function registerPassword({ username, inviteCode, password }) {
    const data = await req("/auth/register", { method: "POST", body: JSON.stringify({ username, inviteCode, password }) });
    return setUser(data.user);
  }

  async function loginPassword({ username, password }) {
    const data = await req("/auth/password/login", { method: "POST", body: JSON.stringify({ username, password }) });
    return setUser(data.user);
  }

  async function changePassword({ current, next }) {
    return req("/auth/password/change", { method: "POST", body: JSON.stringify({ current, next }) });
  }

  async function registerWithPasskey({ username, inviteCode, password, name }) {
    const start = await req("/auth/passkey/register/options", {
      method: "POST",
      body: JSON.stringify({ username, inviteCode, password }),
    });
    const publicKey = parseCreation(start.options);
    const cred = await navigator.credentials.create({ publicKey });
    const data = await req("/auth/passkey/register/verify", {
      method: "POST",
      body: JSON.stringify({ challengeId: start.challengeId, response: credToJSON(cred), name: name || "Passkey" }),
    });
    if (data.user) setUser(data.user);
    return data;
  }

  async function addPasskey(name) {
    const start = await req("/auth/passkey/register/options", { method: "POST", body: JSON.stringify({}) });
    const publicKey = parseCreation(start.options);
    const cred = await navigator.credentials.create({ publicKey });
    return req("/auth/passkey/register/verify", {
      method: "POST",
      body: JSON.stringify({ challengeId: start.challengeId, response: credToJSON(cred), name: name || "Passkey" }),
    });
  }

  async function loginWithPasskey(username) {
    const start = await req("/auth/passkey/login/options", {
      method: "POST",
      body: JSON.stringify(username ? { username } : {}),
    });
    const publicKey = parseRequest(start.options);
    const cred = await navigator.credentials.get({ publicKey });
    const data = await req("/auth/passkey/login/verify", {
      method: "POST",
      body: JSON.stringify({ challengeId: start.challengeId, response: credToJSON(cred) }),
    });
    return setUser(data.user);
  }

  async function listPasskeys() {
    const data = await req("/auth/passkey/list");
    return data.passkeys || [];
  }

  async function deletePasskey(id) {
    return req("/auth/passkey/delete", { method: "POST", body: JSON.stringify({ id }) });
  }

  async function adminUsers() {
    const data = await req("/auth/admin/users");
    return data.users || [];
  }

  async function adminDisable(id, disabled) {
    return req("/auth/admin/users/disable", { method: "POST", body: JSON.stringify({ id, disabled }) });
  }

  async function adminInvite(code) {
    return req("/auth/admin/invite", { method: "POST", body: JSON.stringify({ code }) });
  }

  async function requestCode(email) {
    return req("/auth/email/request", { method: "POST", body: JSON.stringify({ email }) });
  }
  async function verifyCode(email, code) {
    const data = await req("/auth/email/verify", { method: "POST", body: JSON.stringify({ email, code }) });
    return setUser(data.user);
  }
  async function logout() {
    try { await req("/auth/logout", { method: "POST" }); } catch {}
    setUser(null);
  }
  async function deleteAccount() {
    await req("/auth/account", { method: "DELETE" });
    setUser(null);
  }

  function csrf() { return csrfToken(); }
  function passkeySupported() {
    return !!(global.PublicKeyCredential && navigator.credentials && navigator.credentials.create);
  }

  global.FBAuth = {
    loadConfig, me, currentUser, signedIn, getConfig,
    requestCode, verifyCode, logout, deleteAccount, csrf, req,
    registerPassword, loginPassword, changePassword,
    registerWithPasskey, addPasskey, loginWithPasskey, listPasskeys, deletePasskey,
    adminUsers, adminDisable, adminInvite, passkeySupported,
  };
})(window);
