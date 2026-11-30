/* FitnessBuddy – API-Sync, Offline-Warteschlange, Export/Import */
(function (global) {
  "use strict";

  const KEYS = {
    apiKey: "fb.apiKey",
    queue: "fb.syncQueue",
    deleted: "fb.deletedIds",
    lastSync: "fb.lastSync",
    status: "fb.syncStatus",
  };

  const API = "/api";

  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }
  function save(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function getApiKey() {
    return (localStorage.getItem(KEYS.apiKey) || "").trim();
  }
  function setApiKey(key) {
    const v = (key || "").trim();
    if (v) localStorage.setItem(KEYS.apiKey, v);
    else localStorage.removeItem(KEYS.apiKey);
  }
  function hasApiKey() { return !!getApiKey(); }
  function signedIn() { return !!(window.FBAuth && window.FBAuth.signedIn()); }
  function canSync() { return (hasApiKey() || signedIn()) && typeof navigator !== "undefined"; }

  function queue() { return load(KEYS.queue, []); }
  function setQueue(q) { save(KEYS.queue, q); }
  function deletedIds() { return new Set(load(KEYS.deleted, [])); }
  function setDeleted(s) { save(KEYS.deleted, [...s]); }

  function enqueue(op) {
    const q = queue().filter((x) => !(x.id === op.id && x.type === op.type));
    // a later upsert replaces an earlier upsert; a delete cancels prior upserts
    if (op.type === "upsert") {
      setQueue(q.filter((x) => !(x.id === op.id && x.type === "delete")).concat([op]));
    } else if (op.type === "delete") {
      setQueue(q.filter((x) => x.id !== op.id).concat([op]));
    }
  }

  function headers() {
    const h = { "content-type": "application/json" };
    const key = getApiKey();
    if (key) h["authorization"] = "Bearer " + key;
    const csrf = window.FBAuth && window.FBAuth.csrf && window.FBAuth.csrf();
    if (csrf) h["X-CSRF-Token"] = csrf;
    return h;
  }

  async function api(path, opts) {
    const res = await fetch(API + path, {
      credentials: "include",
      ...opts,
      headers: { ...headers(), ...(opts && opts.headers) },
    });
    const text = await res.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = { raw: text }; }
    if (!res.ok) {
      const err = new Error((body && body.error) || ("HTTP " + res.status));
      err.status = res.status;
      throw err;
    }
    return body;
  }

  async function flush() {
    if (!canSync() || !navigator.onLine) return { flushed: 0, skipped: true };
    const q = queue();
    const keep = [];
    let flushed = 0;
    let lastError = null;
    for (let i = 0; i < q.length; i++) {
      const op = q[i];
      try {
        if (op.type === "upsert") {
          await api("/workouts", { method: "POST", body: JSON.stringify(op.workout) });
        } else if (op.type === "delete") {
          await api("/workouts/" + encodeURIComponent(op.id), { method: "DELETE" }).catch((e) => {
            if (e.status !== 404) throw e;
          });
        }
        flushed += 1;
      } catch (err) {
        lastError = err;
        keep.push(...q.slice(i));
        break;
      }
    }
    setQueue(keep);
    return { flushed, pending: keep.length, error: lastError ? lastError.message : null };
  }

  function queueUpsert(workout) {
    enqueue({ type: "upsert", id: workout.id, workout, at: new Date().toISOString() });
  }
  function queueDelete(id) {
    const del = deletedIds();
    del.add(id);
    setDeleted(del);
    enqueue({ type: "delete", id, at: new Date().toISOString() });
  }

  function mergeRemote(localSessions, remoteWorkouts) {
    const del = deletedIds();
    const byId = new Map();
    for (const s of localSessions) byId.set(s.id, s);
    for (const r of remoteWorkouts) {
      if (del.has(r.id)) continue;
      const local = byId.get(r.id);
      if (!local) {
        byId.set(r.id, r);
        continue;
      }
      const lt = Date.parse(local.updatedAt || local.finishedAt || local.startedAt || 0) || 0;
      const rt = Date.parse(r.updatedAt || r.finishedAt || r.startedAt || 0) || 0;
      if (rt >= lt) byId.set(r.id, { ...local, ...r });
    }
    return [...byId.values()];
  }

  async function pull() {
    if (!canSync() || !navigator.onLine) return { pulled: 0, skipped: true };
    const data = await api("/workouts", { method: "GET" });
    const workouts = (data && data.workouts) || [];
    localStorage.setItem(KEYS.lastSync, new Date().toISOString());
    return { pulled: workouts.length, workouts };
  }

  async function testKey(key) {
    const prev = getApiKey();
    if (key) setApiKey(key);
    try {
      await api("/health", { method: "GET" });
      return { ok: true };
    } catch (err) {
      if (key && !prev) setApiKey("");
      else if (key) setApiKey(prev);
      return { ok: false, error: err.message, status: err.status };
    }
  }

  function sessionsToCsv(sessions, names) {
    const header = [
      "date", "workout_id", "workout_name", "started_at", "finished_at",
      "exercise_id", "exercise_name", "set_index", "reps", "weight", "set_notes",
      "workout_notes", "hr_low", "hr_high", "kind", "duration_min",
    ];
    const esc = (v) => {
      const s = v === null || v === undefined ? "" : String(v);
      if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    };
    const rows = [header.join(",")];
    for (const w of sessions) {
      const date = (w.date || (w.finishedAt || w.startedAt || "").slice(0, 10));
      const items = w.items || [];
      if (!items.length) {
        rows.push([date, w.id, w.name, w.startedAt, w.finishedAt, "", "", "", "", "", "", w.notes, w.hrLow, w.hrHigh, w.kind, w.durationMin].map(esc).join(","));
        continue;
      }
      for (const item of items) {
        const exName = names && names[item.n] ? names[item.n] : "";
        (item.sets || []).forEach((st, si) => {
          rows.push([
            date, w.id, w.name, w.startedAt, w.finishedAt,
            item.n, exName, si + 1, st.reps, st.weight, st.notes,
            w.notes, w.hrLow, w.hrHigh, w.kind, w.durationMin,
          ].map(esc).join(","));
        });
      }
    }
    return "\uFEFF" + rows.join("\r\n") + "\r\n";
  }

  function parseCsv(text) {
    const raw = text.replace(/^\uFEFF/, "");
    const lines = [];
    let cur = "", inQ = false;
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i];
      if (inQ) {
        if (c === '"' && raw[i + 1] === '"') { cur += '"'; i++; }
        else if (c === '"') inQ = false;
        else cur += c;
      } else if (c === '"') inQ = true;
      else if (c === "\n") { lines.push(cur); cur = ""; }
      else if (c !== "\r") cur += c;
    }
    if (cur) lines.push(cur);
    if (!lines.length) return [];
    const split = (line) => {
      const out = []; let cell = "", q = false;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (q) {
          if (c === '"' && line[i + 1] === '"') { cell += '"'; i++; }
          else if (c === '"') q = false;
          else cell += c;
        } else if (c === '"') q = true;
        else if (c === ",") { out.push(cell); cell = ""; }
        else cell += c;
      }
      out.push(cell);
      return out;
    };
    const header = split(lines[0]).map((h) => h.trim().toLowerCase());
    const idx = (name) => header.indexOf(name);
    const iDate = idx("date"), iId = idx("workout_id"), iName = idx("workout_name");
    const iStart = idx("started_at"), iFin = idx("finished_at");
    const iEx = idx("exercise_id"), iSet = idx("set_index");
    const iReps = idx("reps"), iW = idx("weight"), iSN = idx("set_notes");
    const iWN = idx("workout_notes"), iLo = idx("hr_low"), iHi = idx("hr_high");
    const iKind = idx("kind"), iDur = idx("duration_min");
    if (iId < 0) throw new Error("CSV ohne workout_id");
    const byId = new Map();
    for (const line of lines.slice(1)) {
      if (!line.trim()) continue;
      const cols = split(line);
      const id = cols[iId];
      if (!id) continue;
      if (!byId.has(id)) {
        byId.set(id, {
          id,
          name: iName >= 0 ? cols[iName] : "Training",
          date: iDate >= 0 ? cols[iDate] : "",
          startedAt: iStart >= 0 ? cols[iStart] : "",
          finishedAt: iFin >= 0 ? cols[iFin] : "",
          notes: iWN >= 0 ? cols[iWN] : "",
          hrLow: iLo >= 0 && cols[iLo] ? Number(cols[iLo]) : null,
          hrHigh: iHi >= 0 && cols[iHi] ? Number(cols[iHi]) : null,
          kind: iKind >= 0 ? cols[iKind] : "",
          durationMin: iDur >= 0 && cols[iDur] ? Number(cols[iDur]) : null,
          items: [],
        });
      }
      const w = byId.get(id);
      const exId = iEx >= 0 && cols[iEx] !== "" ? Number(cols[iEx]) : null;
      if (exId === null || Number.isNaN(exId)) continue;
      let item = w.items.find((it) => it.n === exId);
      if (!item) { item = { n: exId, sets: [] }; w.items.push(item); }
      item.sets.push({
        reps: iReps >= 0 ? cols[iReps] : "",
        weight: iW >= 0 ? cols[iW] : "",
        notes: iSN >= 0 ? cols[iSN] : "",
        done: true,
      });
    }
    return [...byId.values()];
  }

  function download(filename, text, mime) {
    const blob = new Blob([text], { type: mime });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function lastSyncLabel() {
    const iso = localStorage.getItem(KEYS.lastSync);
    if (!iso) return "Noch nicht synchronisiert";
    try {
      return "Zuletzt: " + new Intl.DateTimeFormat("de-DE", {
        timeZone: "Asia/Nicosia",
        day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
      }).format(new Date(iso));
    } catch { return iso; }
  }

  function pendingCount() { return queue().length; }

  global.FBSync = {
    getApiKey, setApiKey, hasApiKey, canSync, signedIn,
    queueUpsert, queueDelete, flush, pull, mergeRemote, testKey,
    sessionsToCsv, parseCsv, download, lastSyncLabel, pendingCount,
    deletedIds,
  };
})(window);
/* fb-v2-mime */
