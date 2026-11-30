/**
 * FitnessBuddy API + static assets.
 * Workout log is private: session cookie or legacy API_KEY, scoped per user.
 */
import { handleAuth, authenticateRequest, csrfOk, publicAuthConfig } from "./auth.js";

const MAX_ITEMS = 200;
const MAX_SETS = 50;
const MAX_NOTE = 2000;
const MAX_NAME = 200;
const ID_RE = /^[A-Za-z0-9._:-]{1,80}$/;

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extra,
    },
  });
}

function error(status, message) {
  return json({ error: message }, status);
}

async function sha256bytes(s) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s || "")));
}

async function safeEqual(a, b) {
  const [ha, hb] = await Promise.all([sha256bytes(a), sha256bytes(b)]);
  let out = 0;
  const n = Math.max(ha.length, hb.length);
  for (let i = 0; i < n; i++) out |= (ha[i] || 0) ^ (hb[i] || 0);
  return out === 0;
}

function extractKey(request) {
  const auth = request.headers.get("Authorization") || "";
  if (auth.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return (request.headers.get("X-API-Key") || "").trim();
}

async function authorized(request, env) {
  if (!env.API_KEY) return "missing-secret";
  const provided = extractKey(request);
  if (!provided) return "missing-key";
  const ok = await safeEqual(provided, env.API_KEY);
  return ok ? "ok" : "bad-key";
}

function dateFrom(iso, fallback) {
  const src = iso || fallback;
  if (!src) return new Date().toISOString().slice(0, 10);
  const d = new Date(src);
  if (Number.isNaN(d.getTime())) return String(src).slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function clampInt(v, min, max) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  const i = Math.round(n);
  if (i < min || i > max) return null;
  return i;
}

function cleanText(v, max) {
  if (v === null || v === undefined) return "";
  return String(v).trim().slice(0, max);
}

function normalizeWorkout(raw, { existingCreatedAt } = {}) {
  if (!raw || typeof raw !== "object") throw new Error("Ungültiger Eintrag");
  const id = cleanText(raw.id || crypto.randomUUID(), 80);
  if (!ID_RE.test(id)) throw new Error("Ungültige ID");
  const itemsIn = Array.isArray(raw.items) ? raw.items : [];
  if (itemsIn.length > MAX_ITEMS) throw new Error("Zu viele Übungen");
  const items = itemsIn.map((it, ei) => {
    const setsIn = Array.isArray(it.sets) ? it.sets : [];
    if (setsIn.length > MAX_SETS) throw new Error("Zu viele Sätze");
    return {
      n: Number.isFinite(Number(it.n)) ? Number(it.n) : null,
      sets: setsIn.map((st) => ({
        reps: cleanText(st.reps, 20),
        weight: cleanText(st.weight, 20),
        notes: cleanText(st.notes, MAX_NOTE),
        done: st.done === false ? false : true,
      })),
      _order: ei,
    };
  });
  const now = new Date().toISOString();
  return {
    id,
    name: cleanText(raw.name || "Training", MAX_NAME) || "Training",
    startedAt: cleanText(raw.startedAt, 40),
    finishedAt: cleanText(raw.finishedAt, 40),
    date: cleanText(raw.date, 10) || dateFrom(raw.finishedAt, raw.startedAt),
    notes: cleanText(raw.notes, MAX_NOTE),
    hrLow: clampInt(raw.hrLow ?? raw.hr_low, 30, 250),
    hrHigh: clampInt(raw.hrHigh ?? raw.hr_high, 30, 250),
    durationMin: clampInt(raw.durationMin ?? raw.duration_min, 1, 600),
    kind: cleanText(raw.kind, 20) || "",
    updatedAt: cleanText(raw.updatedAt || now, 40) || now,
    createdAt: existingCreatedAt || cleanText(raw.createdAt, 40) || now,
    items,
  };
}

function rowToWorkout(w, setRows) {
  const byEx = new Map();
  for (const s of setRows) {
    const order = s.exercise_order;
    if (!byEx.has(order)) byEx.set(order, { n: s.exercise_id, sets: [] });
    const item = byEx.get(order);
    item.sets[s.set_index] = {
      reps: s.reps || "",
      weight: s.weight || "",
      notes: s.notes || "",
      done: s.done !== 0,
    };
  }
  const items = [...byEx.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, v]) => ({ n: v.n, sets: v.sets.filter((x) => x) }));
  return {
    id: w.id,
    name: w.name,
    date: w.date,
    startedAt: w.started_at,
    finishedAt: w.finished_at,
    notes: w.notes || "",
    hrLow: w.hr_low,
    hrHigh: w.hr_high,
    durationMin: w.duration_min,
    kind: w.kind || "",
    updatedAt: w.updated_at,
    createdAt: w.created_at,
    items,
  };
}

async function loadWorkout(db, id, userId) {
  const w = await db.prepare("SELECT * FROM workouts WHERE id = ? AND user_id = ?").bind(id, userId).first();
  if (!w) return null;
  const sets = await db.prepare(
    "SELECT * FROM sets WHERE workout_id = ? ORDER BY exercise_order, set_index"
  ).bind(id).all();
  return rowToWorkout(w, sets.results || []);
}

async function loadAll(db, userId) {
  const ws = await db.prepare("SELECT * FROM workouts WHERE user_id = ? ORDER BY date DESC, finished_at DESC").bind(userId).all();
  const sets = await db.prepare(
    "SELECT * FROM sets ORDER BY workout_id, exercise_order, set_index"
  ).all();
  const byW = new Map();
  for (const s of sets.results || []) {
    if (!byW.has(s.workout_id)) byW.set(s.workout_id, []);
    byW.get(s.workout_id).push(s);
  }
  return (ws.results || []).map((w) => rowToWorkout(w, byW.get(w.id) || []));
}

async function upsertWorkout(db, workout, { replace, userId }) {
  const existing = await db.prepare("SELECT created_at, user_id FROM workouts WHERE id = ?").bind(workout.id).first();
  if (existing && existing.user_id && existing.user_id !== userId) {
    throw new Error("Ungültige ID");
  }
  const createdAt = existing?.created_at || workout.createdAt;
  const w = { ...workout, createdAt, userId };
  const stmts = [];
  stmts.push(
    db.prepare(
      `INSERT INTO workouts (id, user_id, name, date, started_at, finished_at, notes, hr_low, hr_high, duration_min, kind, updated_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name=excluded.name, date=excluded.date, started_at=excluded.started_at,
         finished_at=excluded.finished_at, notes=excluded.notes, hr_low=excluded.hr_low,
         hr_high=excluded.hr_high, duration_min=excluded.duration_min, kind=excluded.kind,
         updated_at=excluded.updated_at, user_id=excluded.user_id`
    ).bind(
      w.id, w.userId, w.name, w.date, w.startedAt || null, w.finishedAt || null,
      w.notes || null, w.hrLow, w.hrHigh, w.durationMin, w.kind || null, w.updatedAt, createdAt
    )
  );
  stmts.push(db.prepare("DELETE FROM sets WHERE workout_id = ?").bind(w.id));
  for (const item of w.items) {
    for (let si = 0; si < item.sets.length; si++) {
      const st = item.sets[si];
      stmts.push(
        db.prepare(
          `INSERT INTO sets (id, workout_id, exercise_id, exercise_order, set_index, reps, weight, notes, done)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          crypto.randomUUID(),
          w.id,
          item.n,
          item._order,
          si,
          st.reps || null,
          st.weight || null,
          st.notes || null,
          st.done ? 1 : 0
        )
      );
    }
  }
  await db.batch(stmts);
  return loadWorkout(db, w.id, userId);
}

function toCsv(workouts) {
  const header = [
    "date", "workout_id", "workout_name", "started_at", "finished_at",
    "exercise_id", "set_index", "reps", "weight", "set_notes",
    "workout_notes", "hr_low", "hr_high", "kind", "duration_min",
  ];
  const esc = (v) => {
    const s = v === null || v === undefined ? "" : String(v);
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const rows = [header.join(",")];
  for (const w of workouts) {
    const items = w.items || [];
    if (!items.length) {
      rows.push([
        w.date, w.id, w.name, w.startedAt, w.finishedAt,
        "", "", "", "", "", w.notes, w.hrLow, w.hrHigh, w.kind, w.durationMin,
      ].map(esc).join(","));
      continue;
    }
    for (const item of items) {
      (item.sets || []).forEach((st, si) => {
        rows.push([
          w.date, w.id, w.name, w.startedAt, w.finishedAt,
          item.n, si + 1, st.reps, st.weight, st.notes,
          w.notes, w.hrLow, w.hrHigh, w.kind, w.durationMin,
        ].map(esc).join(","));
      });
    }
  }
  return "\uFEFF" + rows.join("\r\n") + "\r\n";
}

async function readJson(request) {
  const text = await request.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { throw new Error("Ungültiges JSON"); }
}

async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();

  if (method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { "allow": "GET,POST,PUT,DELETE,OPTIONS" } });
  }

  if (path === "/api/health" && method === "GET") {
    const who = await authenticateRequest(request, env);
    return json({ ok: true, signedIn: !!(who && who.user), authType: who ? who.type : null, ...publicAuthConfig(env) });
  }

  const auth = await authenticateRequest(request, env);
  if (!auth || !auth.user) return error(401, "Nicht autorisiert");
  if (!(await csrfOk(request, auth))) return error(403, "Ungültige Anfrage (CSRF)");

  const db = env.DB;
  if (!db) return error(503, "Datenbank nicht gebunden");
  const userId = auth.user.id;

  if (path === "/api/workouts" && method === "GET") {
    return json({ workouts: await loadAll(db, userId) });
  }

  if (path === "/api/workouts" && method === "POST") {
    const body = await readJson(request);
    const w = normalizeWorkout(body);
    const saved = await upsertWorkout(db, w, { replace: true, userId });
    return json({ workout: saved }, 201);
  }

  const one = path.match(/^\/api\/workouts\/([^/]+)$/);
  if (one) {
    const id = decodeURIComponent(one[1]);
    if (!ID_RE.test(id)) return error(400, "Ungültige ID");
    if (method === "GET") {
      const w = await loadWorkout(db, id, userId);
      if (!w) return error(404, "Nicht gefunden");
      return json({ workout: w });
    }
    if (method === "PUT") {
      const body = await readJson(request);
      const existing = await db.prepare("SELECT created_at FROM workouts WHERE id = ? AND user_id = ?").bind(id, userId).first();
      if (!existing) return error(404, "Nicht gefunden");
      const w = normalizeWorkout({ ...body, id }, { existingCreatedAt: existing.created_at });
      const saved = await upsertWorkout(db, w, { replace: true, userId });
      return json({ workout: saved });
    }
    if (method === "DELETE") {
      const existing = await db.prepare("SELECT id FROM workouts WHERE id = ? AND user_id = ?").bind(id, userId).first();
      if (!existing) return error(404, "Nicht gefunden");
      await db.batch([
        db.prepare("DELETE FROM sets WHERE workout_id = ?").bind(id),
        db.prepare("DELETE FROM workouts WHERE id = ? AND user_id = ?").bind(id, userId),
      ]);
      return json({ deleted: id });
    }
  }

  if (path === "/api/export" && method === "GET") {
    const workouts = await loadAll(db, userId);
    const format = (url.searchParams.get("format") || "json").toLowerCase();
    if (format === "csv") {
      return new Response(toCsv(workouts), {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": "attachment; filename=\"fitnessbuddy-trainings.csv\"",
          "cache-control": "no-store",
        },
      });
    }
    return json({ exportedAt: new Date().toISOString(), workouts });
  }

  if (path === "/api/import" && method === "POST") {
    const body = await readJson(request);
    const list = Array.isArray(body) ? body : (body && body.workouts) || [];
    if (!Array.isArray(list) || list.length > 2000) return error(400, "Ungültiges Import-Format");
    const saved = [];
    for (const raw of list) {
      const w = normalizeWorkout(raw);
      saved.push(await upsertWorkout(db, w, { replace: true }));
    }
    return json({ imported: saved.length, workouts: saved });
  }

  return error(404, "Unbekannte API-Route");
}

function assetPath(pathname) {
  if (pathname === "/" || pathname === "") return "/index.html";
  if (pathname === "/ratgeber") return "/ratgeber/index.html";
  if (pathname.endsWith("/")) return pathname + "index.html";
  return pathname;
}

function assetMime(pathname) {
  const ext = pathname.split(".").pop().toLowerCase();
  return ({
    html: "text/html; charset=utf-8",
    js: "application/javascript; charset=utf-8",
    css: "text/css; charset=utf-8",
    json: "application/json",
    webmanifest: "application/manifest+json",
    xml: "application/xml",
    txt: "text/plain; charset=utf-8",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    svg: "image/svg+xml",
    mp4: "video/mp4",
  })[ext] || null;
}

async function serveAsset(env, url, request) {
  const mapped = assetPath(url.pathname);
  const target = mapped !== url.pathname ? new URL(mapped, url.origin) : request;
  const res = await env.ASSETS.fetch(target);
  const mime = assetMime(typeof target === "string" ? target : (target.pathname || mapped));
  if (mime && res.ok) {
    const headers = new Headers(res.headers);
    headers.set("Content-Type", mime);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }
  return res;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/auth" || url.pathname.startsWith("/auth/")) {
      try {
        return await handleAuth(request, env);
      } catch (err) {
        const msg = err && err.message ? err.message : "Serverfehler";
        const status = msg.startsWith("Ungültig") || msg.startsWith("Bitte") ? 400 : 500;
        return error(status, status === 500 ? "Serverfehler" : msg);
      }
    }
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      try {
        return await handleApi(request, env);
      } catch (err) {
        const msg = err && err.message ? err.message : "Serverfehler";
        const status = msg.startsWith("Ungültig") || msg.startsWith("Zu viele") ? 400 : 500;
        return error(status, status === 500 ? "Serverfehler" : msg);
      }
    }
    if (env.ASSETS) {
      return serveAsset(env, url, request);
    }
    return new Response("Not found", { status: 404 });
  },
};
