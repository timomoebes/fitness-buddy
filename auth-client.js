/* FitnessBuddy – Anmeldung im Browser (Cookie-Session) */
(function (global) {
  "use strict";

  const KEYS = { offer: "fb.authOffer", user: "fb.authUser" };
  let cachedUser = null;
  let config = { emailAuth: false, googleAuth: false };

  function csrfToken() {
    const m = document.cookie.match(/(?:^|; )fb_csrf=([^;]*)/);
    return m ? decodeURIComponent(m[1]) : "";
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
      const data = await req("/auth/config");
      config = { emailAuth: !!data.emailAuth, googleAuth: !!data.googleAuth };
    } catch {
      try {
        const h = await req("/api/health");
        config = { emailAuth: !!h.emailAuth, googleAuth: !!h.googleAuth };
      } catch { /* offline */ }
    }
    return config;
  }

  async function me() {
    try {
      const data = await req("/auth/me");
      cachedUser = data.user || null;
      if (data.emailAuth != null) config = { emailAuth: !!data.emailAuth, googleAuth: !!data.googleAuth };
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

  async function requestCode(email) {
    return req("/auth/email/request", { method: "POST", body: JSON.stringify({ email }) });
  }
  async function verifyCode(email, code) {
    const data = await req("/auth/email/verify", { method: "POST", body: JSON.stringify({ email, code }) });
    cachedUser = data.user || null;
    return cachedUser;
  }
  async function logout() {
    try { await req("/auth/logout", { method: "POST" }); } catch {}
    cachedUser = null;
    try { localStorage.removeItem(KEYS.user); } catch {}
  }
  async function deleteAccount() {
    await req("/auth/account", { method: "DELETE" });
    cachedUser = null;
    try { localStorage.removeItem(KEYS.user); } catch {}
  }

  function csrf() { return csrfToken(); }

  global.FBAuth = {
    loadConfig, me, currentUser, signedIn, getConfig,
    requestCode, verifyCode, logout, deleteAccount, csrf, req,
  };
})(window);
