/* FitnessBuddy – mobile-first PWA; localStorage cache + optional API sync */
(() => {
  "use strict";

  const DATA = window.FITNESS_DATA;
  const EX = DATA.exercises;
  const BY_N = Object.fromEntries(EX.map((e) => [e.n, e]));
  const GROUP_LABEL = Object.fromEntries(DATA.groups.map((g) => [g.id, g.label]));

  const KEYS = {
    favs: "fb.favorites",
    sessions: "fb.sessions",
    draft: "fb.draft",
    timer: "fb.timerSecs",
    zone2Goal: "fb.zone2Goal",
  };

  const ICONS = {
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
    train: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 7h2v10H6zM16 7h2v10h-2zM8 10h8M8 14h8M4 9H2v6h2M20 9h2v6h-2"/></svg>',
    hist: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="6" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="18" r="1.2" fill="currentColor"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4z"/><path d="M8 17h11M9 4v13"/></svg>',
    back: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M15 5l-7 7 7 7"/></svg>',
    heart: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20s-7-4.4-9.5-8.2C.2 8.6 1.6 5 5.2 5c2 0 3.3 1 3.8 2 0.5-1 1.8-2 3.8-2 3.6 0 5 3.6 2.7 6.8C19 15.6 12 20 12 20z"/></svg>',
    heartOn: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 20s-7-4.4-9.5-8.2C.2 8.6 1.6 5 5.2 5c2 0 3.3 1 3.8 2 0.5-1 1.8-2 3.8-2 3.6 0 5 3.6 2.7 6.8C19 15.6 12 20 12 20z"/></svg>',
    play: '<svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5l12 7-12 7V5z"/></svg>',
    chev: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 6l6 6-6 6"/></svg>',
  };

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
  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    ));
  }
  function $(sel, root = document) { return root.querySelector(sel); }
  function uid() { return "s-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  const state = {
    favs: new Set(load(KEYS.favs, [])),
    sessions: load(KEYS.sessions, []),
    draft: load(KEYS.draft, null),
    query: "",
    group: "alle",
    equip: [],
    bench: [],
    levels: [],
    sheet: null,
    toastTimer: null,
    rest: {
      open: false,
      remaining: 0,
      total: load(KEYS.timer, 90),
      handle: null,
    },
  };

  function persistFavs() { save(KEYS.favs, [...state.favs]); }
  function persistDraft() { save(KEYS.draft, state.draft); }
  function persistSessions() { save(KEYS.sessions, state.sessions); }

  function toggleFav(n, ev) {
    if (ev) ev.stopPropagation();
    n = Number(n);
    if (state.favs.has(n)) state.favs.delete(n);
    else state.favs.add(n);
    persistFavs();
    render();
  }

  function parseHash() {
    const raw = (location.hash || "#/uebungen").replace(/^#/, "");
    const parts = raw.split("/").filter(Boolean);
    const page = parts[0] || "uebungen";
    return { page, parts };
  }

  function go(path) {
    if (!path.startsWith("#")) path = "#/" + path.replace(/^\//, "");
    if (location.hash === path) render();
    else location.hash = path;
  }

  function matches(ex) {
    if (state.group === "favs" && !state.favs.has(ex.n)) return false;
    if (state.group !== "alle" && state.group !== "favs" && ex.group !== state.group) return false;
    if (state.equip.length && !state.equip.some((t) => ex.equip.includes(t))) return false;
    if (state.bench.length && !state.bench.some((t) => ex.benchTags.includes(t))) return false;
    if (state.levels.length && !state.levels.includes(ex.level)) return false;
    const q = state.query.trim().toLowerCase();
    if (q) {
      const hay = `${ex.name} ${ex.gear} ${ex.bench} ${ex.muscles} ${ex.cue} ${ex.level}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  function thumb(ex) {
    return `thumbs/${encodeURIComponent(ex.yt)}.jpg`;
  }

  function filterActive() {
    return state.equip.length + state.bench.length + state.levels.length > 0;
  }

  function topbar(title, { back, sub, actions } = {}) {
    const left = back
      ? `<button class="icon-btn" id="btn-back" aria-label="Zurück">${ICONS.back}</button>`
      : "";
    return `<header class="topbar">
      <div class="topbar-row">
        ${left}
        <div class="title">
          <h1>${esc(title)}</h1>
          ${sub ? `<div class="sub">${esc(sub)}</div>` : ""}
        </div>
        ${actions || ""}
      </div>
    </header>`;
  }

  function nav(active) {
    const items = [
      ["uebungen", "Übungen", ICONS.list],
      ["training", "Training", ICONS.train],
      ["ratgeber", "Ratgeber", ICONS.book],
      ["verlauf", "Verlauf", ICONS.hist],
      ["mehr", "Mehr", ICONS.more],
    ];
    return `<nav class="nav">${items.map(([id, label, icon]) =>
      `<button type="button" data-nav="${id}" class="${id === active ? "on" : ""}">${icon}<span>${label}</span></button>`
    ).join("")}</nav>`;
  }

  function heartBtn(n) {
    const on = state.favs.has(n);
    return `<button class="heart ${on ? "on" : ""}" data-fav="${n}" aria-label="${on ? "Favorit entfernen" : "Zu Favoriten"}">${on ? ICONS.heartOn : ICONS.heart}</button>`;
  }

  function exCard(ex) {
    return `<article class="ex-card" data-open="${ex.n}" role="button" tabindex="0">
      <img class="thumb" src="${thumb(ex)}" alt="" width="92" height="68" loading="lazy">
      <div class="meta">
        <h3>${esc(ex.name)}</h3>
        <p><span class="pill level-${esc(ex.level)}">${esc(ex.level)}</span> ${esc(GROUP_LABEL[ex.group])} · ${esc(ex.gear)}</p>
      </div>
      ${heartBtn(ex.n)}
    </article>`;
  }

  function catalogView({ favoritesOnly } = {}) {
    if (favoritesOnly) state.group = "favs";
    else if (state.group === "favs") state.group = "alle";
    const list = EX.filter(matches);
    const chips = [{ id: "alle", label: "Alle" }, { id: "favs", label: "Favoriten" }, ...DATA.groups]
      .map((g) => `<button type="button" class="chip ${state.group === g.id ? "on" : ""}" data-group="${g.id}">${esc(g.label)}</button>`)
      .join("");
    const title = favoritesOnly ? "Favoriten" : "Übungen";
    const sub = favoritesOnly
      ? `${state.favs.size} gespeichert`
      : "100 Übungen für dein Home-Gym";
    return `${topbar(title, { sub, back: favoritesOnly })}
      <div class="view" id="view">
        <div class="search">
          <input id="q" type="search" placeholder="Name, Muskel, Gerät…" value="${esc(state.query)}" enterkeyhint="search">
          <button type="button" class="filter-btn ${filterActive() ? "active" : ""}" id="open-filters">Filter${filterActive() ? " · an" : ""}</button>
        </div>
        <div class="chips" id="groups">${chips}</div>
        <div class="count-line">${list.length} Übung${list.length === 1 ? "" : "en"}</div>
        <div class="card-list">
          ${list.length ? list.map(exCard).join("") : `<div class="empty"><h2>Nichts gefunden</h2><p>Suche oder Filter zurücksetzen.</p><button class="btn" id="reset-filters">Zurücksetzen</button></div>`}
        </div>
      </div>
      ${nav("uebungen")}`;
  }

  function detailView(n) {
    const ex = BY_N[n];
    if (!ex) return catalogView();
    const favOn = state.favs.has(ex.n);
    return `${topbar(ex.name, {
      back: true,
      actions: heartBtn(ex.n),
    })}
    <div class="view detail" id="view">
      <a class="hero" href="${esc(ex.video)}" target="_blank" rel="noopener noreferrer">
        <img src="${thumb(ex)}" alt="Demo: ${esc(ex.name)}">
        <div class="play">
          <span class="play-btn" aria-hidden="true">${ICONS.play}</span>
          <span class="src">YouTube · ${esc(ex.source)}</span>
        </div>
      </a>
      <div class="tagrow">
        <span class="pill level-${esc(ex.level)}">${esc(ex.level)}</span>
        <span class="pill">${esc(GROUP_LABEL[ex.group])}</span>
      </div>
      <div class="cue">${esc(ex.cue)}</div>
      <dl class="kv">
        <div class="kv-row"><dt>Gerät</dt><dd>${esc(ex.gear)}</dd></div>
        <div class="kv-row"><dt>Bank</dt><dd>${esc(ex.bench)}</dd></div>
        <div class="kv-row"><dt>Zielmuskeln</dt><dd>${esc(ex.muscles)}</dd></div>
      </dl>
      <div class="actions">
        <button class="btn" data-fav="${ex.n}">${favOn ? "Favorit entfernen" : "Favorit"}</button>
        <button class="btn primary" id="add-to-wo" data-add="${ex.n}">Zum Training</button>
      </div>
      <p class="note">Das Demovideo öffnet YouTube und braucht eine Verbindung. Vorschaubild und Anleitung funktionieren auch offline. Links wurden am 29. November 2026 per oEmbed geprüft.</p>
    </div>
    ${nav("uebungen")}`;
  }

  function trainingHub() {
    const d = state.draft;
    const draftCard = d && d.items && d.items.length
      ? `<div class="panel">
          <h2>Training offen</h2>
          <p>${esc(d.name || "Freies Training")} · ${d.items.length} Übung${d.items.length === 1 ? "" : "en"}</p>
          <div class="row-end">
            <button class="btn" id="discard-draft">Verwerfen</button>
            <button class="btn primary" id="continue-draft">Fortsetzen</button>
          </div>
        </div>`
      : `<div class="panel">
          <h2>Neues Training</h2>
          <p>Leeres Protokoll starten oder eine der Vorlagen nutzen.</p>
          <div class="row-end">
            <span></span>
            <button class="btn primary" id="start-empty">Loslegen</button>
          </div>
        </div>`;

    const templates = DATA.templates.map((t) => `
      <div class="panel">
        <h2>${esc(t.name)}</h2>
        <p>${esc(t.subtitle)} · ${t.items.length} Übungen</p>
        <p style="margin-top:8px">${esc(t.notes)}</p>
        <div class="row-end">
          <span class="muted">${t.items.map((i) => BY_N[i.n]?.name.split(",")[0]).slice(0, 3).join(" · ")}…</span>
          <button class="btn primary" data-template="${t.id}">Starten</button>
        </div>
      </div>`).join("");

    const V = window.FBV2;
    const today = V ? V.civilDate(new Date()) : new Date().toISOString().slice(0, 10);
    const last = V && V.lastStrength(state.sessions);
    const hint = V && V.deloadHint(state.sessions, today);
    const streak = V ? V.consistencyStreak(state.sessions, today, 2) : 0;
    const week = V ? V.weekDays(state.sessions, today) : { count: 0 };
    const z2 = V ? V.zone2MinutesInWeek(state.sessions, today) : { minutes: 0 };
    const goal = zone2Goal();
    const lastBtn = last
      ? `<div class="panel">
          <h2>Nochmal das letzte Training</h2>
          <p>${esc(last.name || "Training")} · ${esc(formatWhen(last.finishedAt || last.startedAt))}</p>
          <div class="row-end">
            <button class="btn" id="repeat-last">1:1 wiederholen</button>
            <button class="btn primary" id="repeat-last-plus">Mit Steigerung</button>
          </div>
        </div>`
      : "";
    const hintHtml = hint ? `<p class="hint ${esc(hint.level)}">${esc(hint.text)}</p>` : "";
    const stats = `<div class="stat-row">
        <div class="stat-card"><strong>${streak}</strong><span>Wochen-Serie (mind. 2 Einheiten)</span></div>
        <div class="stat-card"><strong>${week.count}</strong><span>Einheiten diese Woche</span></div>
      </div>
      <div class="panel">
        <h2>Zone 2 diese Woche</h2>
        ${V ? V.ringSvg(z2.minutes / goal, z2.minutes + " min", "Ziel " + goal + " min") : ""}
        <div class="row-end">
          <span class="muted">${Math.max(0, goal - z2.minutes)} min offen</span>
          <button class="btn" data-go="#/zone2">Zone 2 loggen</button>
        </div>
      </div>`;

    return `${topbar("Training", { sub: "Vorlagen und Protokoll" })}
      <div class="view" id="view">
        ${draftCard}
        ${hintHtml}
        ${stats}
        ${lastBtn}
        <div class="mini-actions">
          <button class="btn primary full" data-go="#/generator">Training erzeugen</button>
          <button class="btn full" data-go="#/fortschritt">Fortschritt &amp; Rekorde</button>
        </div>
        <p class="count-line">3-Tage-Split</p>
        ${templates}
        <button class="btn full" id="open-timer">Pausen-Timer</button>
        <p class="note">Sätze, Wiederholungen und Gewicht bleiben auf diesem Gerät gespeichert. Der Pausen-Timer startet automatisch, sobald du einen Satz abhakst.</p>
      </div>
      ${nav("training")}`;
  }

  function draftView() {
    if (!state.draft) {
      state.draft = newDraft("Freies Training", []);
      persistDraft();
    }
    const d = state.draft;
    const V = window.FBV2;
    const blocks = d.items.map((item, idx) => {
      const ex = BY_N[item.n];
      const prev = V && V.lastForExercise(state.sessions, item.n, d.id);
      const sug = prev && V.suggestProgression(prev.item);
      const rows = (item.sets || []).map((s, si) => `
        <tr>
          <td>${si + 1}</td>
          <td><input type="text" inputmode="numeric" data-set="${idx}-${si}-reps" value="${esc(s.reps)}" placeholder="12" aria-label="Wiederholungen"></td>
          <td><input type="text" inputmode="decimal" data-set="${idx}-${si}-weight" value="${esc(s.weight)}" placeholder="kg" aria-label="Gewicht"></td>
          <td><input class="set-check" type="checkbox" data-set="${idx}-${si}-done" ${s.done ? "checked" : ""} aria-label="Satz erledigt"></td>
        </tr>`).join("");
      const sugHtml = sug ? `<div class="sug"><strong>Vorschlag:</strong> ${esc(sug.text)}
        <div class="row-end" style="margin-top:8px"><button class="btn" data-apply-sug="${idx}">Übernehmen</button></div></div>` : "";
      return `<section class="wo-ex">
        <div class="head">
          <div>
            <h3>${esc(ex ? ex.name : "Übung " + item.n)}</h3>
            <p class="muted">${ex ? esc(ex.gear) : ""}</p>
          </div>
          <button class="icon-btn" data-remove-ex="${idx}" aria-label="Übung entfernen">×</button>
        </div>
        ${sugHtml}
        <table class="set-table">
          <thead><tr><th>#</th><th>Wdh.</th><th>Gewicht</th><th>OK</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <button class="btn" data-add-set="${idx}">+ Satz</button>
        <button class="btn ghost" data-open="${item.n}">Details</button>
      </section>`;
    }).join("");

    const speechOk = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
    const voiceBar = `<div class="voice-bar" id="voice-bar">
        <button class="btn" id="voice-log"${speechOk ? "" : " disabled"}>Satz sprechen</button>
        <span class="status" id="voice-status">${speechOk ? "z. B. „12 Wiederholungen 15 Kilo“" : "Spracheingabe auf diesem Gerät nicht verfügbar"}</span>
      </div>`;

    return `${topbar("Aktives Training", { back: true })}
      <div class="view" id="view">
        <input class="name-input" id="wo-name" value="${esc(d.name || "Freies Training")}" aria-label="Trainingsname">
        ${voiceBar}
        ${d.items.length ? blocks : `<div class="empty"><h2>Noch keine Übungen</h2><p>Füge Übungen aus dem Katalog hinzu.</p></div>`}
        <button class="btn full" id="add-ex">+ Übung hinzufügen</button>
        <label class="field-label" for="wo-notes">Notiz (optional)</label>
        <textarea class="name-input note-input" id="wo-notes" rows="2" placeholder="z. B. Form, Stimmung">${esc(d.notes || "")}</textarea>
        <p class="field-label">Pulsbereich (optional)</p>
        <div class="hr-row">
          <input id="wo-hr-low" type="text" inputmode="numeric" value="${esc(d.hrLow ?? "")}" placeholder="122" aria-label="Puls von">
          <span class="muted">–</span>
          <input id="wo-hr-high" type="text" inputmode="numeric" value="${esc(d.hrHigh ?? "")}" placeholder="140" aria-label="Puls bis">
          <span class="muted">bpm</span>
        </div>
        <div class="actions" style="margin-top:16px">
          <button class="btn" id="open-timer">Pause</button>
          <button class="btn primary" id="save-wo" ${d.items.length ? "" : "disabled"}>Speichern</button>
        </div>
      </div>
      ${nav("training")}`;
  }

  function historyList() {
    const list = [...state.sessions].sort((a, b) => (b.finishedAt || b.startedAt || "").localeCompare(a.startedAt || ""));
    const items = list.length
      ? list.map((s) => {
          const when = formatWhen(s.finishedAt || s.startedAt);
          const n = s.items?.length || 0;
          const z2 = s.kind === "zone2" || (window.FBV2 && window.FBV2.isZone2(s));
          const extra = z2 ? ` · ${esc(String(s.durationMin || "?"))} min Zone 2` : ` · ${n} Übung${n === 1 ? "" : "en"}`;
          const badge = z2 ? `<span class="kind-badge">Zone 2</span>` : "";
          return `<button type="button" class="hist-item" data-session="${esc(s.id)}">
            <strong>${esc(s.name || "Training")}${badge}</strong>
            <span class="meta">${esc(when)}${extra}</span>
          </button>`;
        }).join("")
      : `<div class="empty"><h2>Noch kein Verlauf</h2><p>Wenn du ein Training speicherst, erscheint es hier.</p></div>`;
    const V = window.FBV2;
    const today = V ? V.civilDate(new Date()) : "";
    const streak = V ? V.consistencyStreak(state.sessions, today, 2) : 0;
    const sub = (streak ? streak + " Wochen in Folge · " : "") + syncSub();
    return `${topbar("Verlauf", { sub })}
      <div class="view" id="view">${items}</div>
      ${nav("verlauf")}`;
  }

  function historyDetail(id) {
    const s = state.sessions.find((x) => x.id === id);
    if (!s) return historyList();
    const blocks = (s.items || []).map((item) => {
      const ex = BY_N[item.n];
      const sets = (item.sets || []).map((st, i) =>
        `<li>${i + 1}. ${esc(st.reps || "–")} Wdh.${st.weight ? " · " + esc(st.weight) + " kg" : ""}${st.done ? "" : " (offen)"}</li>`
      ).join("");
      return `<div class="panel">
        <h2>${esc(ex ? ex.name : "Übung " + item.n)}</h2>
        <ul style="margin:8px 0 0; padding-left:18px; color:var(--text-dim)">${sets || "<li>Keine Sätze</li>"}</ul>
      </div>`;
    }).join("");
    const hr = (s.hrLow || s.hrHigh)
      ? `<p class="note">Pulsbereich: ${esc(s.hrLow || "?")}–${esc(s.hrHigh || "?")} bpm</p>`
      : "";
    const notes = s.notes ? `<div class="panel"><h2>Notiz</h2><p>${esc(s.notes)}</p></div>` : "";
    const z2 = (s.kind === "zone2" || (window.FBV2 && window.FBV2.isZone2(s)))
      ? `<div class="panel"><h2>Zone 2</h2><p>${esc(String(s.durationMin || "?"))} Minuten</p></div>`
      : "";
    const previous = state.sessions.filter((x) => x.id !== s.id);
    const prs = window.FBV2 ? window.FBV2.newRecordsIn(s, previous) : [];
    const prHtml = prs.length
      ? `<p class="hint">${prs.map((p) => {
          const ex = BY_N[p.n];
          return "Rekord: " + esc(ex ? ex.name.split(",")[0] : "Übung") + " " + esc(p.text);
        }).join(" · ")}</p>`
      : "";
    const repeatBtn = (s.items || []).length
      ? `<button class="btn primary" id="repeat-session" data-repeat="${esc(s.id)}">Wiederholen</button>`
      : "";
    return `${topbar(s.name || "Training", { back: true, sub: formatWhen(s.finishedAt || s.startedAt) })}
      <div class="view" id="view">
        ${z2}${hr}${notes}${prHtml}
        ${blocks}
        <div class="actions">
          <button class="btn" id="share-session" data-share="${esc(s.id)}">Karte teilen</button>
          <button class="btn danger" id="del-session" data-del="${esc(s.id)}">Löschen</button>
          ${repeatBtn}
        </div>
      </div>
      ${nav("verlauf")}`;
  }

  function syncSub() {
    const S = window.FBSync;
    if (!S) return "Gespeicherte Einheiten";
    if (!(S.canSync && S.canSync()) && !(window.FBAuth && window.FBAuth.signedIn())) return "Nur auf diesem Gerät";
    const pending = S.pendingCount();
    if (pending) return pending + " Änderung" + (pending === 1 ? "" : "en") + " wartet auf Sync";
    return S.lastSyncLabel();
  }

  function moreView() {
    const S = window.FBSync;
    const connected = S && S.hasApiKey();
    const pending = S ? S.pendingCount() : 0;
    const keyHint = connected ? "Gespeichert auf diesem Gerät. Zum Ändern neu eintragen." : "Einmal eintragen, dann bleibt er auf diesem Gerät.";
    return `${topbar("Mehr", { sub: "Favoriten, Sync, Backup" })}
      <div class="view" id="view">
        <button class="list-link" data-go="#/konto">${window.FBAuth && window.FBAuth.signedIn() ? "Konto" : "Anmelden"} <small>${window.FBAuth && window.FBAuth.signedIn() ? esc((window.FBAuth.currentUser() || {}).username || (window.FBAuth.currentUser() || {}).email || "") : "Passkey oder Passwort"}</small> <span class="chev">${ICONS.chev}</span></button>
        <button class="list-link" data-go="#/ratgeber">Ratgeber <small>Zonen-Rechner &amp; Artikel</small> <span class="chev">${ICONS.chev}</span></button>
        <button class="list-link" data-go="#/fortschritt">Fortschritt <small>Rekorde, Volumen, Serien</small> <span class="chev">${ICONS.chev}</span></button>
        <button class="list-link" data-go="#/zone2">Zone 2 <small>Einheiten und Wochenziel</small> <span class="chev">${ICONS.chev}</span></button>
        <button class="list-link" data-go="#/generator">Training erzeugen <small>Zeit, Gerät, Ziel</small> <span class="chev">${ICONS.chev}</span></button>
        <button class="list-link" data-go="#/favoriten">Favoriten <small>${state.favs.size}</small> <span class="chev">${ICONS.chev}</span></button>
        <button class="list-link" data-go="#/ueberraschung">Überraschung <small>4 Kurzfilme</small> <span class="chev">${ICONS.chev}</span></button>
        <button class="list-link" id="open-timer">Pausen-Timer <span class="chev">${ICONS.chev}</span></button>
        <div class="panel" style="margin-top:18px">
          <h2>Cloud-Sync</h2>
          <p>${connected
            ? "Verbunden. Trainings werden mit deinem Cloudflare-Konto synchronisiert und bleiben offline zwischengespeichert."
            : "Damit der Verlauf auf mehreren Geräten landet, trag einmal deinen persönlichen API-Schlüssel ein."}</p>
          <p class="muted" id="sync-status">${esc(syncSub())}${pending ? " · Warteschlange: " + pending : ""}</p>
          <label class="field-label" for="api-key">API-Schlüssel</label>
          <input class="name-input" id="api-key" type="password" autocomplete="off" spellcheck="false" placeholder="${connected ? "••••••••" : "Schlüssel einfügen"}" aria-label="API-Schlüssel">
          <p class="muted">${keyHint}</p>
          <div class="actions" style="margin-top:12px">
            <button class="btn primary" id="save-key">${connected ? "Aktualisieren" : "Verbinden"}</button>
            <button class="btn" id="sync-now" ${connected ? "" : "disabled"}>Jetzt synchronisieren</button>
          </div>
          ${connected ? `<button class="btn ghost" id="clear-key" style="margin-top:8px">Schlüssel auf diesem Gerät löschen</button>` : ""}
        </div>
        <div class="panel" style="margin-top:14px">
          <h2>Backup</h2>
          <p>Exportiere oder importiere deinen Verlauf als JSON oder CSV. Das funktioniert auch ohne Cloud-Sync.</p>
          <div class="actions" style="margin-top:12px">
            <button class="btn" id="export-json">JSON exportieren</button>
            <button class="btn" id="export-csv">CSV exportieren</button>
          </div>
          <label class="field-label" for="import-file">Importieren</label>
          <input id="import-file" type="file" accept=".json,.csv,application/json,text/csv">
        </div>
        <div class="panel" style="margin-top:14px">
          <h2>Auf den Home-Bildschirm</h2>
          <p>Im Safari-Teilen-Menü „Zum Home-Bildschirm“ wählen. Danach öffnet sich FitnessBuddy wie eine App und funktioniert auch offline.</p>
        </div>
        <div class="panel" style="margin-top:14px">
          <h2>Kurzbefehle auf dem iPhone</h2>
          <p>In der Kurzbefehle-App einen Befehl mit „URL öffnen“ anlegen, zum Beispiel:</p>
          <p><code class="inline">https://fitness-buddy.timomoebes11.workers.dev/?start=tag1</code></p>
          <p class="muted" style="margin-top:8px">Weitere Parameter: <code class="inline">tag2</code>, <code class="inline">tag3</code>, <code class="inline">last</code>, <code class="inline">zone2</code>, <code class="inline">generator</code>. Den Befehl kannst du auf den Action Button, den Sperrbildschirm oder den Home-Bildschirm legen. Nach dem Installieren der PWA erscheinen dieselben Schnellaktionen auch in den App-Shortcuts, soweit iOS sie anzeigt.</p>
        </div>
        <p class="note">Bei Sync-Konflikten gilt die neueste Änderung (<code class="inline">updatedAt</code>). Lokale Änderungen bleiben in der Warteschlange, bis sie geschrieben sind.</p>
        <p class="note"><a href="/datenschutz.html">Datenschutz</a> · <a href="/impressum.html">Impressum</a></p>
        <p class="note">Erstellt von Grok Bot. Das ist ein Startplan, keine medizinische Beratung. Bei Schmerzen aufhören. Demovideos sind öffentliche YouTube-Clips Dritter.</p>
      </div>
      ${nav("mehr")}`;
  }

  function surpriseView() {
    const cards = DATA.clips.map((c) => `
      <article class="video-card">
        <video controls playsinline preload="metadata" poster="${esc(c.poster)}" src="${esc(c.file)}"></video>
        <div class="cap">
          <h3>${esc(c.title)}</h3>
          <p>${esc(c.caption)}</p>
        </div>
      </article>`).join("");
    return `${topbar("Überraschung", { back: true, sub: "Kurzfilme zu deinem Setup" })}
      <div class="view" id="view">
        <p class="note" style="margin-top:0">Diese Clips sind zur Stimmung, nicht als Technik-Vorlage. Für die saubere Form die YouTube-Demos in den Übungsdetails nutzen.</p>
        ${cards}
      </div>
      ${nav("mehr")}`;
  }

  function filterSheet() {
    const btn = (group, id, label, on) =>
      `<button type="button" class="chip ${on ? "on" : ""}" data-filter="${group}:${id}">${esc(label)}</button>`;
    return `<div class="sheet-bg" id="sheet">
      <div class="sheet" role="dialog" aria-label="Filter">
        <div class="grab"></div>
        <h2>Filter</h2>
        <h3>Gerät</h3>
        <div class="choice">
          ${btn("equip", "kurzhantel", "Kurzhantel", state.equip.includes("kurzhantel"))}
          ${btn("equip", "kettlebell", "Kettlebell", state.equip.includes("kettlebell"))}
          ${btn("equip", "eigengewicht", "Eigengewicht", state.equip.includes("eigengewicht"))}
        </div>
        <h3>Bank</h3>
        <div class="choice">
          ${btn("bench", "flach", "Flach", state.bench.includes("flach"))}
          ${btn("bench", "schraeg", "Schräg", state.bench.includes("schraeg"))}
          ${btn("bench", "negativ", "Negativ", state.bench.includes("negativ"))}
        </div>
        <h3>Niveau</h3>
        <div class="choice">
          ${DATA.levels.map((l) => btn("levels", l, l, state.levels.includes(l))).join("")}
        </div>
        <div class="actions" style="margin-top:22px">
          <button class="btn" id="clear-filters">Zurücksetzen</button>
          <button class="btn primary" id="close-sheet">Fertig</button>
        </div>
      </div>
    </div>`;
  }

  function timerOverlay() {
    if (!state.rest.open) return "";
    const s = Math.max(0, state.rest.remaining);
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return `<div class="timer-overlay" id="timer">
      <div class="sub muted">Pause</div>
      <div class="timer-num">${mm}:${ss}</div>
      <div class="timer-presets">
        <button class="chip ${state.rest.total === 60 ? "on" : ""}" data-tsec="60">60 s</button>
        <button class="chip ${state.rest.total === 90 ? "on" : ""}" data-tsec="90">90 s</button>
        <button class="chip ${state.rest.total === 120 ? "on" : ""}" data-tsec="120">120 s</button>
      </div>
      <div class="actions" style="max-width:320px">
        <button class="btn" id="timer-close">Schließen</button>
        <button class="btn primary" id="timer-restart">Neu starten</button>
      </div>
    </div>`;
  }

  function formatWhen(iso) {
    if (!iso) return "Datum unbekannt";
    try {
      const d = new Date(iso);
      return new Intl.DateTimeFormat("de-DE", {
        timeZone: "Asia/Nicosia",
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }).format(d);
    } catch {
      return iso;
    }
  }

  function zone2Goal() {
    const n = Number(load(KEYS.zone2Goal, 120));
    return Number.isFinite(n) && n > 0 ? n : 120;
  }

  function setSetsFromHistory(n, count, fallbackReps, fallbackWeight) {
    const V = window.FBV2;
    const prev = V && V.lastForExercise(state.sessions, n);
    if (V && prev) return V.prefillFromLast(count || 3, prev.item);
    const c = count || 3;
    return Array.from({ length: c }, () => ({
      reps: fallbackReps || "",
      weight: fallbackWeight || "",
      done: false,
    }));
  }

  function newDraft(name, items, extra) {
    extra = extra || {};
    return {
      id: uid(),
      name,
      startedAt: new Date().toISOString(),
      notes: extra.notes || "",
      hrLow: extra.hrLow ?? "",
      hrHigh: extra.hrHigh ?? "",
      kind: extra.kind || "strength",
      durationMin: extra.durationMin || "",
      items: (items || []).map((it) => {
        if (Array.isArray(it.sets) && it.sets.length && typeof it.sets[0] === "object") {
          return {
            n: it.n,
            sets: it.sets.map((s) => ({
              reps: s.reps || "",
              weight: s.weight || "",
              done: false,
            })),
          };
        }
        return {
          n: it.n,
          sets: setSetsFromHistory(it.n, it.sets || 3, it.reps, it.weight),
        };
      }),
    };
  }

  function startLastWorkout(applySuggestions) {
    const V = window.FBV2;
    const last = V && V.lastStrength(state.sessions);
    if (!last) { toast("Noch kein Training zum Wiederholen"); return; }
    const built = V.draftFromSession(last, !!applySuggestions);
    state.draft = newDraft(built.name, built.items, { notes: last.notes || "" });
    persistDraft();
    toast(applySuggestions ? "Letztes Training, mit Steigerungsvorschlag" : "Letztes Training übernommen");
    go("#/training/aktiv");
  }

  function startGenerated(plan) {
    state.draft = newDraft(plan.name, plan.items, { notes: plan.notes || "" });
    persistDraft();
    go("#/training/aktiv");
  }

  function saveZone2() {
    const mins = (document.getElementById("z2-min") || {}).value;
    const notes = (document.getElementById("z2-notes") || {}).value || "";
    const lo = (document.getElementById("z2-hr-low") || {}).value || "122";
    const hi = (document.getElementById("z2-hr-high") || {}).value || "140";
    const n = Number(String(mins).replace(",", "."));
    if (!n || n < 1) { toast("Bitte die Minuten eintragen"); return; }
    const now = new Date().toISOString();
    const date = (window.FBV2 && window.FBV2.civilDate(now)) || now.slice(0, 10);
    const session = {
      id: uid(),
      name: "Zone 2",
      kind: "zone2",
      durationMin: n,
      notes,
      hrLow: lo.trim(),
      hrHigh: hi.trim(),
      items: [],
      startedAt: now,
      finishedAt: now,
      updatedAt: now,
      date,
    };
    state.sessions.push(session);
    persistSessions();
    if (window.FBSync) window.FBSync.queueUpsert(session);
    toast("Zone-2-Einheit gespeichert");
    go("#/verlauf/" + session.id);
    syncSoon();
  }

  function startTemplate(id) {
    const t = DATA.templates.find((x) => x.id === id);
    if (!t) return;
    state.draft = newDraft(t.name, t.items);
    persistDraft();
    go("#/training/aktiv");
  }

  function addExerciseToDraft(n) {
    n = Number(n);
    if (!BY_N[n]) return;
    if (!state.draft) state.draft = newDraft("Freies Training", []);
    const existing = state.draft.items.find((i) => i.n === n);
    if (!existing) {
      state.draft.items.push({
        n,
        sets: setSetsFromHistory(n, 3, "", ""),
      });
    }
    persistDraft();
    toast(`${BY_N[n].name} ist im Training`);
    go("#/training/aktiv");
  }

  function toast(msg) {
    clearTimeout(state.toastTimer);
    let el = document.getElementById("toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast";
      el.className = "toast";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.hidden = false;
    state.toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
  }

  function startTimer(secs) {
    if (secs) {
      state.rest.total = secs;
      save(KEYS.timer, secs);
    }
    state.rest.open = true;
    state.rest.remaining = state.rest.total;
    if (state.rest.handle) clearInterval(state.rest.handle);
    if (window.FBV2) window.FBV2.requestWake();
    render();
    state.rest.handle = setInterval(() => {
      state.rest.remaining -= 1;
      if (state.rest.remaining <= 0) {
        state.rest.remaining = 0;
        clearInterval(state.rest.handle);
        state.rest.handle = null;
        try { navigator.vibrate && navigator.vibrate([200, 80, 200]); } catch {}
        if (window.FBV2) window.FBV2.beep();
      }
      const num = document.querySelector(".timer-num");
      if (num) {
        const s = state.rest.remaining;
        num.textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
      } else render();
    }, 1000);
  }

  function closeTimer() {
    if (state.rest.handle) clearInterval(state.rest.handle);
    state.rest.handle = null;
    state.rest.open = false;
    if (window.FBV2) window.FBV2.releaseWake();
    render();
  }

  function readDraftMeta(d) {
    const notesEl = document.getElementById("wo-notes");
    const lo = document.getElementById("wo-hr-low");
    const hi = document.getElementById("wo-hr-high");
    if (notesEl) d.notes = notesEl.value;
    if (lo) d.hrLow = lo.value.trim();
    if (hi) d.hrHigh = hi.value.trim();
  }

  function saveWorkout() {
    const d = state.draft;
    if (!d || !d.items.length) return;
    readDraftMeta(d);
    const now = new Date().toISOString();
    const date = (window.FBV2 && window.FBV2.civilDate(now)) || now.slice(0, 10);
    const session = {
      ...d,
      name: d.name || "Training",
      kind: d.kind || "strength",
      finishedAt: now,
      updatedAt: now,
      date,
    };
    const previous = state.sessions.filter((s) => s.id !== session.id);
    const prs = window.FBV2 ? window.FBV2.newRecordsIn(session, previous) : [];
    state.sessions.push(session);
    persistSessions();
    if (window.FBSync) window.FBSync.queueUpsert(session);
    state.draft = null;
    persistDraft();
    if (prs.length) {
      const names = prs.map((p) => {
        const ex = BY_N[p.n];
        return (ex ? ex.name.split(",")[0] : "Übung") + " " + p.text;
      }).slice(0, 3);
      toast("Neuer Rekord: " + names.join(" · "));
    } else {
      toast("Training gespeichert");
    }
    go("#/verlauf/" + session.id);
    syncSoon();
  }

  function bind() {
    const root = document.getElementById("app");

    root.querySelector("#btn-back")?.addEventListener("click", () => history.back());
    root.querySelectorAll("[data-nav]").forEach((b) => b.addEventListener("click", () => go("#/" + b.dataset.nav)));
    root.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => go(b.dataset.go)));
    root.querySelectorAll("[data-open]").forEach((el) => {
      el.addEventListener("click", () => go("#/uebung/" + el.dataset.open));
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go("#/uebung/" + el.dataset.open); }
      });
    });
    root.querySelectorAll("[data-fav]").forEach((b) => b.addEventListener("click", (e) => toggleFav(b.dataset.fav, e)));
    root.querySelectorAll("[data-group]").forEach((b) => b.addEventListener("click", () => {
      state.group = b.dataset.group;
      render();
    }));

    const q = root.querySelector("#q");
    if (q) {
      q.addEventListener("input", () => { state.query = q.value; });
      q.addEventListener("search", () => { state.query = q.value; render(); });
      q.addEventListener("keydown", (e) => { if (e.key === "Enter") { state.query = q.value; render(); } });
      // live filter without losing focus: debounce re-render of list only is harder; simple debounce render + restore focus/caret
      let t;
      q.addEventListener("input", () => {
        clearTimeout(t);
        t = setTimeout(() => {
          const val = q.value;
          const start = q.selectionStart;
          state.query = val;
          render();
          const nq = document.getElementById("q");
          if (nq) { nq.focus(); nq.value = val; nq.setSelectionRange(start, start); }
        }, 160);
      });
    }

    root.querySelector("#open-filters")?.addEventListener("click", () => { state.sheet = "filters"; render(); });
    root.querySelector("#reset-filters")?.addEventListener("click", clearFilters);
    root.querySelector("#clear-filters")?.addEventListener("click", clearFilters);
    root.querySelector("#close-sheet")?.addEventListener("click", () => { state.sheet = null; render(); });
    root.querySelector("#sheet")?.addEventListener("click", (e) => {
      if (e.target.id === "sheet") { state.sheet = null; render(); }
    });
    root.querySelectorAll("[data-filter]").forEach((b) => b.addEventListener("click", () => {
      const [group, id] = b.dataset.filter.split(":");
      const arr = state[group];
      const i = arr.indexOf(id);
      if (i >= 0) arr.splice(i, 1);
      else arr.push(id);
      render();
    }));

    root.querySelector("#add-to-wo")?.addEventListener("click", () => addExerciseToDraft(root.querySelector("#add-to-wo").dataset.add));
    root.querySelector("#start-empty")?.addEventListener("click", () => {
      state.draft = newDraft("Freies Training", []);
      persistDraft();
      go("#/training/aktiv");
    });
    root.querySelector("#continue-draft")?.addEventListener("click", () => go("#/training/aktiv"));
    root.querySelector("#discard-draft")?.addEventListener("click", () => {
      state.draft = null;
      persistDraft();
      toast("Entwurf verworfen");
      render();
    });
    root.querySelectorAll("[data-template]").forEach((b) => b.addEventListener("click", () => startTemplate(b.dataset.template)));

    const name = root.querySelector("#wo-name");
    if (name) name.addEventListener("change", () => {
      if (state.draft) { state.draft.name = name.value; persistDraft(); }
    });
    root.querySelectorAll("[data-set]").forEach((inp) => {
      const [idx, si, field] = inp.dataset.set.split("-");
      const handler = () => {
        const set = state.draft.items[Number(idx)].sets[Number(si)];
        if (field === "done") set.done = inp.checked;
        else set[field] = inp.value;
        persistDraft();
        if (field === "done" && inp.checked) startTimer();
      };
      inp.addEventListener(inp.type === "checkbox" ? "change" : "change", handler);
      if (inp.type !== "checkbox") inp.addEventListener("blur", handler);
    });
    root.querySelectorAll("[data-add-set]").forEach((b) => b.addEventListener("click", () => {
      state.draft.items[Number(b.dataset.addSet)].sets.push({ reps: "", weight: "", done: false });
      persistDraft();
      render();
    }));
    root.querySelectorAll("[data-remove-ex]").forEach((b) => b.addEventListener("click", () => {
      state.draft.items.splice(Number(b.dataset.removeEx), 1);
      persistDraft();
      render();
    }));
    root.querySelector("#add-ex")?.addEventListener("click", () => go("#/uebungen"));
    root.querySelector("#save-wo")?.addEventListener("click", saveWorkout);

    root.querySelectorAll("[data-session]").forEach((b) => b.addEventListener("click", () => go("#/verlauf/" + b.dataset.session)));
    root.querySelector("#del-session")?.addEventListener("click", () => {
      const id = root.querySelector("#del-session").dataset.del;
      state.sessions = state.sessions.filter((s) => s.id !== id);
      persistSessions();
      if (window.FBSync) window.FBSync.queueDelete(id);
      toast("Eintrag gelöscht");
      go("#/verlauf");
      syncSoon();
    });
    root.querySelector("#repeat-session")?.addEventListener("click", () => {
      const id = root.querySelector("#repeat-session").dataset.repeat;
      const s = state.sessions.find((x) => x.id === id);
      if (!s) return;
      const built = window.FBV2 ? window.FBV2.draftFromSession(s, false) : null;
      state.draft = built
        ? newDraft(built.name, built.items)
        : newDraft(s.name, s.items || []);
      persistDraft();
      go("#/training/aktiv");
    });

    root.querySelector("#open-timer")?.addEventListener("click", () => startTimer());
    root.querySelector("#timer-close")?.addEventListener("click", closeTimer);
    root.querySelector("#timer-restart")?.addEventListener("click", () => startTimer(state.rest.total));
    root.querySelectorAll("[data-tsec]").forEach((b) => b.addEventListener("click", () => startTimer(Number(b.dataset.tsec))));

    root.querySelector("#save-key")?.addEventListener("click", async () => {
      const input = root.querySelector("#api-key");
      const key = (input && input.value || "").trim();
      if (!key) { toast("Bitte den Schlüssel eintragen"); return; }
      const result = await window.FBSync.testKey(key);
      if (!result.ok) {
        toast(result.status === 401 ? "Schlüssel abgelehnt" : ("Verbindung fehlgeschlagen: " + result.error));
        return;
      }
      window.FBSync.setApiKey(key);
      toast("Verbunden");
      await runSync({ toastOnDone: true });
      render();
    });
    root.querySelector("#clear-key")?.addEventListener("click", () => {
      window.FBSync.setApiKey("");
      toast("Schlüssel auf diesem Gerät gelöscht");
      render();
    });
    root.querySelector("#sync-now")?.addEventListener("click", async () => {
      await runSync({ toastOnDone: true });
      render();
    });
    root.querySelector("#export-json")?.addEventListener("click", () => {
      const payload = { exportedAt: new Date().toISOString(), workouts: state.sessions };
      window.FBSync.download("fitnessbuddy-trainings.json", JSON.stringify(payload, null, 2), "application/json");
      toast("JSON gespeichert");
    });
    root.querySelector("#export-csv")?.addEventListener("click", () => {
      const names = Object.fromEntries(EX.map((e) => [e.n, e.name]));
      window.FBSync.download("fitnessbuddy-trainings.csv", window.FBSync.sessionsToCsv(state.sessions, names), "text/csv");
      toast("CSV gespeichert");
    });
    root.querySelector("#import-file")?.addEventListener("change", async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      ev.target.value = "";
      if (!file) return;
      try {
        const text = await file.text();
        let list;
        if (/\.csv$/i.test(file.name) || file.type === "text/csv") list = window.FBSync.parseCsv(text);
        else {
          const data = JSON.parse(text);
          list = Array.isArray(data) ? data : (data.workouts || data.sessions || []);
        }
        if (!Array.isArray(list) || !list.length) { toast("Keine Einträge gefunden"); return; }
        const byId = new Map(state.sessions.map((s) => [s.id, s]));
        let added = 0;
        for (const w of list) {
          if (!w || !w.id) continue;
          byId.set(w.id, { ...byId.get(w.id), ...w, updatedAt: w.updatedAt || new Date().toISOString() });
          if (window.FBSync) window.FBSync.queueUpsert(byId.get(w.id));
          added += 1;
        }
        state.sessions = [...byId.values()];
        persistSessions();
        toast(added + " Einträge importiert");
        syncSoon();
        render();
      } catch (err) {
        toast("Import fehlgeschlagen");
      }
    });

    const nameEl = root.querySelector("#wo-name");
    const notesEl = root.querySelector("#wo-notes");
    const lo = root.querySelector("#wo-hr-low");
    const hi = root.querySelector("#wo-hr-high");
    const persistMeta = () => {
      if (!state.draft) return;
      if (nameEl) state.draft.name = nameEl.value;
      if (notesEl) state.draft.notes = notesEl.value;
      if (lo) state.draft.hrLow = lo.value;
      if (hi) state.draft.hrHigh = hi.value;
      persistDraft();
    };
    nameEl?.addEventListener("change", persistMeta);
    notesEl?.addEventListener("change", persistMeta);
    lo?.addEventListener("change", persistMeta);
    hi?.addEventListener("change", persistMeta);

    root.querySelector("#repeat-last")?.addEventListener("click", () => startLastWorkout(false));
    root.querySelector("#repeat-last-plus")?.addEventListener("click", () => startLastWorkout(true));
    root.querySelector("#voice-log")?.addEventListener("click", startVoiceLog);
    root.querySelectorAll("[data-apply-sug]").forEach((b) => b.addEventListener("click", () => applySuggestion(Number(b.dataset.applySug))));
    root.querySelector("#share-session")?.addEventListener("click", () => shareSession(root.querySelector("#share-session").dataset.share));
    root.querySelector("#save-zone2")?.addEventListener("click", saveZone2);
    root.querySelector("#save-z2-goal")?.addEventListener("click", () => {
      const n = Number((root.querySelector("#z2-goal") || {}).value);
      if (!n || n < 10) { toast("Bitte ein realistisches Wochenziel in Minuten"); return; }
      save(KEYS.zone2Goal, n);
      toast("Wochenziel gespeichert");
      render();
    });
    root.querySelectorAll("[data-gen]").forEach((b) => {
      b.addEventListener("click", () => {
        const [group, id] = b.dataset.gen.split(":");
        if (group === "min") state.genMinutes = Number(id);
        else if (group === "goal") state.genGoal = id;
        else if (group === "equip") {
          state.genEquip = state.genEquip || ["kurzhantel", "kettlebell", "eigengewicht"];
          const i = state.genEquip.indexOf(id);
          if (i >= 0) state.genEquip.splice(i, 1);
          else state.genEquip.push(id);
        }
        render();
      });
    });
    root.querySelector("#run-generator")?.addEventListener("click", () => {
      if (!window.FBV2) return;
      state.genPlan = window.FBV2.generateWorkout({
        minutes: state.genMinutes || 30,
        goal: state.genGoal || "ganzkoerper",
        equip: state.genEquip || ["kurzhantel", "kettlebell", "eigengewicht"],
        sessions: state.sessions,
        exercises: EX,
        templates: DATA.templates,
      });
      render();
    });
    root.querySelector("#start-generated")?.addEventListener("click", () => {
      if (state.genPlan) startGenerated(state.genPlan);
    });

    root.querySelector("#send-code")?.addEventListener("click", async () => {
      const email = (root.querySelector("#login-email") || {}).value || "";
      const status = root.querySelector("#login-status");
      try {
        await window.FBAuth.requestCode(email);
        root.querySelector("#code-box")?.removeAttribute("hidden");
        if (status) status.textContent = "Code unterwegs. Schau auch im Spam-Ordner nach.";
        toast("Code gesendet");
      } catch (err) {
        if (status) status.textContent = err.message || "Senden fehlgeschlagen";
        toast(err.message || "Senden fehlgeschlagen");
      }
    });
    root.querySelector("#verify-code")?.addEventListener("click", async () => {
      const email = (root.querySelector("#login-email") || {}).value || "";
      const code = (root.querySelector("#login-code") || {}).value || "";
      try {
        await window.FBAuth.verifyCode(email, code);
        toast("Angemeldet");
        render();
        syncSoon();
      } catch (err) {
        toast(err.message || "Code ungültig");
      }
    });
    function setKontoStatus(msg) {
      const el = root.querySelector("#login-status") || root.querySelector("#konto-status");
      if (el) el.textContent = msg || "";
    }
    root.querySelector("#passkey-login")?.addEventListener("click", async () => {
      const username = (root.querySelector("#login-username") || {}).value || "";
      try {
        setKontoStatus("Passkey wird abgefragt …");
        await window.FBAuth.loginWithPasskey(username.trim() || undefined);
        toast("Angemeldet");
        render();
        syncSoon();
      } catch (err) {
        if (err && err.name === "NotAllowedError") setKontoStatus("Passkey-Anmeldung abgebrochen.");
        else setKontoStatus(err.message || "Passkey-Anmeldung fehlgeschlagen");
        toast(err.message || "Passkey-Anmeldung fehlgeschlagen");
      }
    });
    root.querySelector("#password-login")?.addEventListener("click", async () => {
      const username = (root.querySelector("#login-username") || {}).value || "";
      const password = (root.querySelector("#login-password") || {}).value || "";
      try {
        await window.FBAuth.loginPassword({ username, password });
        toast("Angemeldet");
        render();
        syncSoon();
      } catch (err) {
        setKontoStatus(err.message || "Anmeldung fehlgeschlagen");
        toast(err.message || "Anmeldung fehlgeschlagen");
      }
    });
    root.querySelector("#register-passkey")?.addEventListener("click", async () => {
      const username = (root.querySelector("#reg-username") || {}).value || "";
      const inviteCode = (root.querySelector("#reg-invite") || {}).value || "";
      const password = (root.querySelector("#reg-password") || {}).value || "";
      try {
        if (!window.FBAuth.passkeySupported()) throw new Error("Dieses Gerät unterstützt keine Passkeys.");
        setKontoStatus("Passkey wird erstellt …");
        await window.FBAuth.registerWithPasskey({ username, inviteCode, password: password || undefined });
        toast("Konto erstellt");
        render();
        syncSoon();
      } catch (err) {
        if (err && err.name === "NotAllowedError") setKontoStatus("Passkey-Erstellung abgebrochen.");
        else setKontoStatus(err.message || "Registrierung fehlgeschlagen");
        toast(err.message || "Registrierung fehlgeschlagen");
      }
    });
    root.querySelector("#register-password")?.addEventListener("click", async () => {
      const username = (root.querySelector("#reg-username") || {}).value || "";
      const inviteCode = (root.querySelector("#reg-invite") || {}).value || "";
      const password = (root.querySelector("#reg-password") || {}).value || "";
      try {
        await window.FBAuth.registerPassword({ username, inviteCode, password });
        toast("Konto erstellt");
        render();
        syncSoon();
      } catch (err) {
        setKontoStatus(err.message || "Registrierung fehlgeschlagen");
        toast(err.message || "Registrierung fehlgeschlagen");
      }
    });
    root.querySelector("#add-passkey")?.addEventListener("click", async () => {
      try {
        await window.FBAuth.addPasskey("Passkey");
        toast("Passkey hinzugefügt");
        render();
      } catch (err) {
        toast(err.message || "Passkey konnte nicht hinzugefügt werden");
      }
    });
    root.querySelectorAll("[data-del-passkey]").forEach((b) => {
      b.addEventListener("click", async () => {
        if (!confirm("Diesen Passkey entfernen?")) return;
        try {
          await window.FBAuth.deletePasskey(b.dataset.delPasskey);
          toast("Passkey entfernt");
          render();
        } catch (err) {
          toast(err.message || "Löschen fehlgeschlagen");
        }
      });
    });
    root.querySelector("#change-password")?.addEventListener("click", async () => {
      const current = (root.querySelector("#pw-current") || {}).value || "";
      const next = (root.querySelector("#pw-next") || {}).value || "";
      try {
        await window.FBAuth.changePassword({ current, next });
        toast("Passwort gespeichert");
        render();
      } catch (err) {
        toast(err.message || "Passwort ändern fehlgeschlagen");
      }
    });
    root.querySelectorAll("[data-disable-user]").forEach((b) => {
      b.addEventListener("click", async () => {
        const id = b.dataset.disableUser;
        const disabled = b.dataset.disabled === "1" ? false : true;
        try {
          await window.FBAuth.adminDisable(id, disabled);
          toast(disabled ? "Konto deaktiviert" : "Konto wieder aktiv");
          render();
        } catch (err) {
          toast(err.message || "Änderung fehlgeschlagen");
        }
      });
    });
    root.querySelector("#rotate-invite")?.addEventListener("click", async () => {
      const code = (root.querySelector("#new-invite") || {}).value || "";
      if (!code) return toast("Bitte einen neuen Code eintragen.");
      if (!confirm("Den Einladungscode wirklich ersetzen? Der alte Code gilt danach nicht mehr.")) return;
      try {
        await window.FBAuth.adminInvite(code);
        root.querySelector("#new-invite").value = "";
        toast("Einladungscode aktualisiert");
      } catch (err) {
        toast(err.message || "Aktualisieren fehlgeschlagen");
      }
    });
    root.querySelector("#logout-btn")?.addEventListener("click", async () => {
      await window.FBAuth.logout();
      toast("Abgemeldet");
      render();
    });
    root.querySelector("#delete-account")?.addEventListener("click", async () => {
      if (!confirm("Konto und alle in der Cloud gespeicherten Trainings unwiderruflich löschen? Lokale Einträge auf diesem Gerät bleiben, bis du sie selbst löschst.")) return;
      try {
        await window.FBAuth.deleteAccount();
        toast("Konto gelöscht");
        render();
      } catch (err) {
        toast(err.message || "Löschen fehlgeschlagen");
      }
    });
    root.querySelector("#upload-local")?.addEventListener("click", async () => {
      for (const s of state.sessions) {
        if (window.FBSync) window.FBSync.queueUpsert(s);
      }
      toast("Wird synchronisiert …");
      await runSync({ toastOnDone: true });
    });
    root.querySelector("#export-my-data")?.addEventListener("click", async () => {
      try {
        const data = await window.FBAuth.req("/api/export?format=json");
        const payload = data || { exportedAt: new Date().toISOString(), workouts: state.sessions, account: window.FBAuth.currentUser() };
        window.FBSync.download("fitnessbuddy-meine-daten.json", JSON.stringify(payload, null, 2), "application/json");
        toast("Export gespeichert");
      } catch {
        const payload = { exportedAt: new Date().toISOString(), workouts: state.sessions, account: window.FBAuth && window.FBAuth.currentUser() };
        window.FBSync.download("fitnessbuddy-meine-daten.json", JSON.stringify(payload, null, 2), "application/json");
        toast("Lokaler Export gespeichert");
      }
    });
  }

  function clearFilters() {
    state.equip = [];
    state.bench = [];
    state.levels = [];
    state.query = "";
    if (state.group === "favs") { /* keep */ }
    state.sheet = null;
    render();
  }



  function generatorView() {
    const minutes = state.genMinutes || 30;
    const goal = state.genGoal || "ganzkoerper";
    const equip = state.genEquip || ["kurzhantel", "kettlebell", "eigengewicht"];
    const chip = (group, id, label, on) =>
      `<button type="button" class="chip ${on ? "on" : ""}" data-gen="${group}:${id}">${esc(label)}</button>`;
    const preview = state.genPlan
      ? `<div class="panel"><h2>${esc(state.genPlan.name)}</h2>
          <ol style="margin:8px 0 0; padding-left:18px; color:var(--text-dim)">${
            state.genPlan.items.map((it) => {
              const ex = BY_N[it.n];
              const s0 = it.sets && it.sets[0];
              const pre = s0 && (s0.reps || s0.weight) ? ` · zuletzt ${esc(s0.reps || "–")} × ${esc(s0.weight || "–")} kg` : "";
              return `<li>${esc(ex ? ex.name : "Übung " + it.n)}${pre}</li>`;
            }).join("")
          }</ol>
          <div class="row-end" style="margin-top:12px"><button class="btn primary" id="start-generated">Training starten</button></div>
        </div>`
      : "";
    return `${topbar("Training erzeugen", { back: true, sub: "Aus Zeit, Gerät und Ziel" })}
      <div class="view" id="view">
        <p class="note" style="margin-top:0">Ein regelbasierter Vorschlag aus deinem 100er-Katalog. Kein KI-Coach — du siehst die Liste vorher und kannst sie im Protokoll noch ändern.</p>
        <p class="field-label">Verfügbare Zeit</p>
        <div class="choice">
          ${[20, 30, 45, 60].map((m) => chip("min", String(m), m + " min", minutes === m)).join("")}
        </div>
        <p class="field-label">Ziel</p>
        <div class="choice">
          ${chip("goal", "ganzkoerper", "Ganzkörper", goal === "ganzkoerper")}
          ${chip("goal", "kraft", "Kraft", goal === "kraft")}
          ${chip("goal", "ausdauer", "Ausdauer", goal === "ausdauer")}
          ${chip("goal", "core", "Core", goal === "core")}
        </div>
        <p class="field-label">Geräte</p>
        <div class="choice">
          ${chip("equip", "kurzhantel", "Kurzhantel", equip.includes("kurzhantel"))}
          ${chip("equip", "kettlebell", "Kettlebell", equip.includes("kettlebell"))}
          ${chip("equip", "eigengewicht", "Eigengewicht", equip.includes("eigengewicht"))}
        </div>
        <button class="btn primary full" id="run-generator" style="margin-top:16px">Vorschlag erzeugen</button>
        ${preview}
      </div>
      ${nav("training")}`;
  }

  function fortschrittView() {
    const V = window.FBV2;
    const today = V ? V.civilDate(new Date()) : new Date().toISOString().slice(0, 10);
    const series = V ? V.weeklySeries(state.sessions, 8, today) : [];
    const week = V ? V.weekDays(state.sessions, today) : { count: 0 };
    const streak = V ? V.consistencyStreak(state.sessions, today, 2) : 0;
    const vol = V ? V.volumeByGroup(state.sessions.filter((s) => {
      const mon = V.mondayOf(today);
      const d = V.sessionDate(s);
      return d >= mon && d <= V.addDays(mon, 6);
    }), EX) : {};
    const groupItems = Object.entries(vol)
      .map(([id, value]) => ({ label: GROUP_LABEL[id] || id, value }))
      .sort((a, b) => b.value - a.value);
    const prs = V ? V.computePRs(state.sessions) : new Map();
    const prRows = [...prs.values()]
      .filter((r) => r.maxWeight || r.maxReps)
      .sort((a, b) => b.maxSetVol - a.maxSetVol)
      .slice(0, 12)
      .map((r) => {
        const ex = BY_N[r.n];
        return `<li><strong>${esc(ex ? ex.name : "Übung " + r.n)}</strong><br><span class="muted">${r.maxWeight ? r.maxWeight + " kg" : "–"} · ${r.maxReps || "–"} Wdh. · Satzvolumen ${Math.round(r.maxSetVol)}</span></li>`;
      }).join("");
    const chart = V && series.length
      ? V.barChart(series.map((r) => r.sets), series.map((r) => r.label), { label: "Sätze pro Woche" })
      : "<p class='muted'>Noch zu wenig Daten für ein Diagramm.</p>";
    const gchart = V && groupItems.length
      ? V.hBarChart(groupItems, { color: "#5ee0a0" })
      : "";
    return `${topbar("Fortschritt", { back: true, sub: "Volumen, Rekorde, Serie" })}
      <div class="view" id="view">
        <div class="stat-row">
          <div class="stat-card"><strong>${streak}</strong><span>Wochen-Serie</span></div>
          <div class="stat-card"><strong>${week.count}</strong><span>Einheiten diese Woche</span></div>
        </div>
        <div class="panel">
          <h2>Sätze je Woche</h2>
          ${chart}
        </div>
        <div class="panel">
          <h2>Volumen diese Woche nach Muskelgruppe</h2>
          <p class="muted">Gezählte Sätze, nicht Tonnen — das passt besser zu leichten Hanteln.</p>
          ${gchart || "<p class='muted'>Diese Woche noch keine Kraft-Sätze.</p>"}
        </div>
        <div class="panel">
          <h2>Persönliche Rekorde</h2>
          <ul style="margin:8px 0 0; padding-left:18px">${prRows || "<li class='muted'>Noch keine Rekorde — nach der ersten gespeicherten Einheit erscheinen sie hier.</li>"}</ul>
        </div>
      </div>
      ${nav("verlauf")}`;
  }

  function zone2View() {
    const V = window.FBV2;
    const today = V ? V.civilDate(new Date()) : new Date().toISOString().slice(0, 10);
    const goal = zone2Goal();
    const week = V ? V.zone2MinutesInWeek(state.sessions, today) : { minutes: 0, logs: [] };
    const series = V ? V.weeklySeries(state.sessions, 8, today) : [];
    const logs = (week.logs || []).map((s) =>
      `<button type="button" class="hist-item" data-session="${esc(s.id)}">
        <strong>${esc(s.name || "Zone 2")}</strong>
        <span class="meta">${esc(formatWhen(s.finishedAt || s.startedAt))} · ${esc(String(s.durationMin || "?"))} min</span>
      </button>`
    ).join("");
    return `${topbar("Zone 2", { back: true, sub: "Minuten, Pulsbereich, Wochenziel" })}
      <div class="view" id="view">
        ${V ? V.ringSvg(week.minutes / goal, week.minutes + " min", "von " + goal + " min") : ""}
        <p class="note">Live-Puls vom Armband kann eine PWA auf dem iPhone nicht lesen. Trag die Minuten ein und nutze den Bereich, in dem du typischerweise bleibst — oft 122–140 bpm. Das ist keine medizinische Vorgabe.</p>
        <label class="field-label" for="z2-min">Dauer in Minuten</label>
        <input class="name-input" id="z2-min" type="text" inputmode="numeric" placeholder="30" aria-label="Minuten">
        <p class="field-label">Pulsbereich (optional)</p>
        <div class="hr-row">
          <input id="z2-hr-low" type="text" inputmode="numeric" value="122" aria-label="Puls von">
          <span class="muted">–</span>
          <input id="z2-hr-high" type="text" inputmode="numeric" value="140" aria-label="Puls bis">
          <span class="muted">bpm</span>
        </div>
        <label class="field-label" for="z2-notes">Notiz</label>
        <textarea class="name-input note-input" id="z2-notes" rows="2" placeholder="z. B. draußen gegangen, Atmung ruhig"></textarea>
        <button class="btn primary full" id="save-zone2" style="margin-top:16px">Einheit speichern</button>
        <label class="field-label" for="z2-goal">Wochenziel (Minuten)</label>
        <div class="hr-row">
          <input id="z2-goal" type="text" inputmode="numeric" value="${goal}" aria-label="Wochenziel">
          <button class="btn" id="save-z2-goal">Ziel speichern</button>
        </div>
        <p class="field-label">Diese Woche</p>
        ${logs || "<p class='muted'>Noch keine Zone-2-Einheit in dieser Woche.</p>"}
        <div class="panel" style="margin-top:14px">
          <h2>Minuten in den letzten Wochen</h2>
          ${V ? V.barChart(series.map((r) => r.zone2), series.map((r) => r.label), { color: "#5ee0a0", label: "Zone-2-Minuten" }) : ""}
        </div>
        <p class="note"><a href="/ratgeber/zone-2-training-fuer-anfaenger.html">Ratgeber: Zone-2-Training</a> · <a href="/ratgeber/herzfrequenz-zonen-wearables.html">Zonen-Rechner</a></p>
      </div>
      ${nav("training")}`;
  }

  function applySuggestion(idx) {
    const V = window.FBV2;
    if (!V || !state.draft) return;
    const item = state.draft.items[idx];
    if (!item) return;
    const prev = V.lastForExercise(state.sessions, item.n, state.draft.id);
    const sug = prev && V.suggestProgression(prev.item);
    if (!sug) return;
    item.sets.forEach((s) => {
      if (sug.reps && /^\d+$/.test(sug.reps)) s.reps = sug.reps;
      else if (sug.reps && sug.kind === "weight") s.reps = String(sug.reps).split("–")[0];
      if (sug.weight) s.weight = sug.weight;
      s.done = false;
    });
    persistDraft();
    toast("Vorschlag übernommen");
    render();
  }

  function applyVoiceResult(parsed) {
    if (!state.draft) return;
    const items = state.draft.items || [];
    for (const item of items) {
      for (let i = 0; i < (item.sets || []).length; i++) {
        const s = item.sets[i];
        if (s.done) continue;
        if (parsed.same) {
          const prev = i > 0 ? item.sets[i - 1] : null;
          if (prev) { s.reps = prev.reps; s.weight = prev.weight; }
        } else {
          if (parsed.reps != null) s.reps = String(parsed.reps);
          if (parsed.weight != null) s.weight = String(parsed.weight).replace(".", ",");
        }
        persistDraft();
        render();
        const ex = BY_N[item.n];
        toast((ex ? ex.name.split(",")[0] : "Satz") + ": " + (s.reps || "–") + " × " + (s.weight || "–") + " kg");
        return;
      }
    }
    toast("Alle Sätze sind schon abgehakt");
  }

  function startVoiceLog() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const status = document.getElementById("voice-status");
    const bar = document.getElementById("voice-bar");
    if (!SR) { toast("Spracheingabe wird hier nicht unterstützt"); return; }
    const rec = new SR();
    rec.lang = "de-DE";
    rec.interimResults = false;
    rec.maxAlternatives = 3;
    rec.onstart = () => {
      if (bar) bar.classList.add("listening");
      if (status) status.textContent = "Ich höre zu …";
    };
    rec.onerror = () => {
      if (bar) bar.classList.remove("listening");
      if (status) status.textContent = "Nicht erkannt. Nochmal versuchen oder tippen.";
    };
    rec.onend = () => { if (bar) bar.classList.remove("listening"); };
    rec.onresult = (ev) => {
      const text = ev.results && ev.results[0] && ev.results[0][0] ? ev.results[0][0].transcript : "";
      const parsed = window.FBV2 && window.FBV2.parseVoice(text);
      if (status) status.textContent = "„" + text + "“";
      if (!parsed) { toast("Konnte den Satz nicht lesen"); return; }
      applyVoiceResult(parsed);
    };
    try { rec.start(); }
    catch { toast("Spracheingabe konnte nicht starten. In Safari nach einem Tippen erneut versuchen."); }
  }

  function shareSession(id) {
    const s = state.sessions.find((x) => x.id === id);
    if (!s || !window.FBV2) return;
    const names = Object.fromEntries(EX.map((e) => [e.n, e.name]));
    const previous = state.sessions.filter((x) => x.id !== s.id);
    const prs = window.FBV2.newRecordsIn(s, previous);
    toast("Karte wird erzeugt …");
    window.FBV2.renderShareCard(s, names, prs).then((canvas) =>
      window.FBV2.shareCanvas(canvas, "fitnessbuddy-training.png")
    ).then((mode) => {
      if (mode === "download") toast("Bild gespeichert");
      else if (mode === "shared") toast("Geteilt");
    }).catch((err) => {
      if (err && err.name === "AbortError") return;
      toast("Teilen nicht möglich");
    });
  }

  function consumeStartParam() {
    const params = new URLSearchParams(location.search);
    const start = params.get("start");
    if (!start) return;
    const url = new URL(location.href);
    url.searchParams.delete("start");
    history.replaceState({}, "", url.pathname + url.search + (url.hash || ""));
    const key = start.toLowerCase();
    if (key === "tag1" || key === "day1") startTemplate("tag1");
    else if (key === "tag2" || key === "day2") startTemplate("tag2");
    else if (key === "tag3" || key === "day3") startTemplate("tag3");
    else if (key === "last") startLastWorkout(true);
    else if (key === "zone2") go("#/zone2");
    else if (key === "generator") go("#/generator");
  }


  function kontoView() {
    const A = window.FBAuth;
    const user = A && A.currentUser();
    const cfg = (A && A.getConfig && A.getConfig()) || {};
    const params = new URLSearchParams((location.hash.split("?")[1] || "").replace(/#.*$/, ""));
    const err = params.get("err");
    const ok = params.get("ok");
    let banner = "";
    if (ok) banner = `<p class="hint comeback">Anmeldung geklappt. Deine Trainings können jetzt synchronisiert werden.</p>`;
    if (err === "link") banner = `<p class="hint spike">Der Link ist ungültig oder abgelaufen. Bitte einen neuen Code anfordern.</p>`;
    if (err === "google") banner = `<p class="hint spike">Google-Anmeldung abgebrochen oder noch nicht eingerichtet.</p>`;
    if (err === "email-off") banner = `<p class="hint spike">E-Mail-Versand ist noch nicht konfiguriert.</p>`;

    if (user) {
      const n = (state.sessions || []).length;
      const keys = state.passkeys || [];
      const keyList = keys.length
        ? `<ul class="plain-list">${keys.map((k) => `<li>${esc(k.name || "Passkey")} <span class="muted">${esc((k.created_at || "").slice(0, 10))}</span> <button class="btn" data-del-passkey="${esc(k.id)}">Entfernen</button></li>`).join("")}</ul>`
        : `<p class="muted">Noch kein Passkey gespeichert.</p>`;
      const admin = user.isAdmin ? `
          <div class="panel" id="admin-panel">
            <h2>Administration</h2>
            <p>Du bist das erste registrierte Konto und kannst Einladungscode und Nutzer verwalten.</p>
            ${(state.adminUsers || []).map((u) => `
              <p>${esc(u.username)}${u.isAdmin ? " (Admin)" : ""}${u.disabled ? " — deaktiviert" : ""}
                ${u.id === user.id ? "" : `<button class="btn" data-disable-user="${esc(u.id)}" data-disabled="${u.disabled ? "1" : "0"}">${u.disabled ? "Wieder aktivieren" : "Deaktivieren"}</button>`}
              </p>`).join("") || "<p class=\"muted\">Keine weiteren Konten.</p>"}
            <label class="field-label" for="new-invite">Neuen Einladungscode setzen</label>
            <input class="name-input" id="new-invite" type="password" autocomplete="new-password" placeholder="Neuer Code">
            <button class="btn full" id="rotate-invite" style="margin-top:12px">Einladungscode ersetzen</button>
          </div>` : "";
      return `${topbar("Konto", { back: true, sub: esc(user.username || user.email || "") })}
        <div class="view" id="view">
          ${banner}
          <div class="panel">
            <h2>${esc(user.username || user.name || "Angemeldet")}</h2>
            ${user.email ? `<p>${esc(user.email)}</p>` : ""}
            ${user.isAdmin ? `<p class="hint comeback">Admin-Konto</p>` : ""}
            ${user.picture ? `<p><img class="avatar" src="${esc(user.picture)}" alt="" width="56" height="56"></p>` : ""}
          </div>
          <div class="panel">
            <h2>Passkeys</h2>
            <p>Face ID, Touch ID oder ein anderer Passkey dieses Geräts. Gespeichert wird nur der öffentliche Schlüssel.</p>
            ${keyList}
            <button class="btn primary full" id="add-passkey">Passkey hinzufügen</button>
          </div>
          <div class="panel">
            <h2>${user.hasPassword ? "Passwort ändern" : "Passwort festlegen"}</h2>
            ${user.hasPassword ? `<label class="field-label" for="pw-current">Bisheriges Passwort</label>
            <input class="name-input" id="pw-current" type="password" autocomplete="current-password">` : ""}
            <label class="field-label" for="pw-next">Neues Passwort (mindestens 10 Zeichen)</label>
            <input class="name-input" id="pw-next" type="password" autocomplete="new-password">
            <button class="btn full" id="change-password" style="margin-top:12px">Speichern</button>
          </div>
          ${admin}
          ${n ? `<div class="panel"><h2>Lokale Trainings hochladen</h2>
            <p>${n} Einträge liegen auf diesem Gerät. Beim Synchronisieren werden sie mit deinem Konto verbunden.</p>
            <button class="btn primary" id="upload-local">Jetzt synchronisieren</button>
          </div>` : ""}
          <div class="mini-actions">
            <button class="btn full" id="export-my-data">Meine Daten exportieren (JSON)</button>
            <button class="btn full" id="logout-btn">Abmelden</button>
            <button class="btn danger full" id="delete-account">Konto und Cloud-Daten löschen</button>
          </div>
          <p class="note"><a href="/datenschutz.html">Datenschutz</a> · Ohne Konto funktioniert die App weiter nur auf diesem Gerät.</p>
        </div>
        ${nav("mehr")}`;
    }

    const emailBlock = cfg.emailAuth
      ? `<div class="panel">
          <h2>Per E-Mail (optional)</h2>
          <label class="field-label" for="login-email">E-Mail</label>
          <input class="name-input" id="login-email" type="email" autocomplete="email" inputmode="email" placeholder="name@beispiel.de">
          <button class="btn primary full" id="send-code" style="margin-top:12px">Code senden</button>
          <div id="code-box" hidden>
            <label class="field-label" for="login-code">6-stelliger Code</label>
            <input class="name-input" id="login-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123456">
            <button class="btn primary full" id="verify-code" style="margin-top:12px">Anmelden</button>
          </div>
        </div>`
      : "";
    const googleBtn = cfg.googleAuth
      ? `<div class="panel"><h2>Oder mit Google</h2><a class="btn full google-btn" id="google-login" href="/auth/google">Mit Google anmelden</a></div>`
      : "";

    return `${topbar("Anmelden", { back: true, sub: "Für Sync zwischen Geräten" })}
      <div class="view" id="view">
        ${banner}
        <div class="panel">
          <h2>Anmelden</h2>
          <p>Am einfachsten mit einem Passkey (Face ID oder Touch ID). Alternativ mit Benutzername und Passwort. Katalog und Ratgeber bleiben ohne Konto nutzbar.</p>
          <button class="btn primary full" id="passkey-login">Mit Passkey anmelden</button>
          <label class="field-label" for="login-username">Benutzername</label>
          <input class="name-input" id="login-username" type="text" autocomplete="username webauthn" autocapitalize="none" spellcheck="false">
          <label class="field-label" for="login-password">Passwort</label>
          <input class="name-input" id="login-password" type="password" autocomplete="current-password">
          <button class="btn full" id="password-login" style="margin-top:12px">Mit Passwort anmelden</button>
        </div>
        <div class="panel">
          <h2>Konto erstellen</h2>
          <p>Dazu brauchst du einen Einladungscode. Anschließend einen Passkey anlegen und/oder ein Passwort setzen (mindestens 10 Zeichen).</p>
          <label class="field-label" for="reg-username">Benutzername</label>
          <input class="name-input" id="reg-username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="z. B. timo">
          <label class="field-label" for="reg-invite">Einladungscode</label>
          <input class="name-input" id="reg-invite" type="password" autocomplete="off">
          <label class="field-label" for="reg-password">Passwort (optional, wenn du einen Passkey nutzt)</label>
          <input class="name-input" id="reg-password" type="password" autocomplete="new-password">
          <button class="btn primary full" id="register-passkey" style="margin-top:12px">Konto mit Passkey erstellen</button>
          <button class="btn full" id="register-password" style="margin-top:8px">Konto mit Passwort erstellen</button>
          <p class="muted" id="login-status" style="margin-top:10px"></p>
        </div>
        ${emailBlock}
        ${googleBtn}
        <p class="note"><a href="/datenschutz.html">Datenschutz</a> · <a href="/impressum.html">Impressum</a></p>
      </div>
      ${nav("mehr")}`;
  }

  function ratgeberView() {
    const guides = window.GUIDES_INDEX || [];
    const cards = guides.map((g) => `
      <a class="guide-card ${g.featured ? "featured" : ""}" href="/ratgeber/${esc(g.slug)}.html">
        <p class="kicker" style="margin:0 0 6px">${esc(g.kicker || "")}</p>
        <h2>${esc(g.h1 || g.title)}</h2>
        <p>${esc(g.description)}</p>
      </a>`).join("");
    return `${topbar("Ratgeber", { sub: "Herzfrequenz, Ausdauer, Home-Gym" })}
      <div class="view" id="view">
        <p class="lead">Kurz und auf Deutsch: Wie du Pulsbereiche wie 122–140 bpm einordnest, Zone 2 aufbaust und Kraft mit leichten Hanteln steigerst. Der Hauptartikel enthält einen interaktiven Zonen-Rechner. Das ist allgemeine Information, keine medizinische Beratung.</p>
        ${cards}
      </div>
      ${nav("ratgeber")}`;
  }

  function render() {
    const { page, parts } = parseHash();
    const app = document.getElementById("app");
    let html;
    if (page === "uebung" && parts[1]) html = detailView(Number(parts[1]));
    else if (page === "training" && parts[1] === "aktiv") html = draftView();
    else if (page === "training") html = trainingHub();
    else if (page === "verlauf" && parts[1]) html = historyDetail(parts[1]);
    else if (page === "verlauf") html = historyList();
    else if (page === "favoriten") html = catalogView({ favoritesOnly: true });
    else if (page === "ueberraschung") html = surpriseView();
    else if (page === "ratgeber") html = ratgeberView();
    else if (page === "mehr") html = moreView();
    else if (page === "konto") html = kontoView();
    else if (page === "generator") html = generatorView();
    else if (page === "fortschritt") html = fortschrittView();
    else if (page === "zone2") html = zone2View();
    else html = catalogView();

    if (state.sheet === "filters") html += filterSheet();
    html += timerOverlay();
    app.innerHTML = html;
    bind();
    if (page === "konto") loadKontoExtras();
  }

  async function loadKontoExtras() {
    const A = window.FBAuth;
    if (!A || !A.signedIn()) return;
    try {
      const [keys, admins] = await Promise.all([
        A.listPasskeys().catch(() => []),
        (A.currentUser() && A.currentUser().isAdmin) ? A.adminUsers().catch(() => []) : Promise.resolve([]),
      ]);
      const changed = JSON.stringify(state.passkeys || []) !== JSON.stringify(keys)
        || JSON.stringify(state.adminUsers || []) !== JSON.stringify(admins);
      state.passkeys = keys;
      state.adminUsers = admins;
      if (changed) render();
    } catch { /* ignore */ }
  }

  async function runSync({ toastOnDone } = {}) {
    const S = window.FBSync;
    if (!S || !(S.canSync ? S.canSync() : S.hasApiKey())) return;
    try {
      const flushed = await S.flush();
      if (flushed && flushed.error && flushed.error !== "Nicht autorisiert") {
        if (toastOnDone) toast("Sync: " + flushed.error);
      }
      const pulled = await S.pull();
      if (pulled && pulled.workouts) {
        state.sessions = S.mergeRemote(state.sessions, pulled.workouts);
        persistSessions();
      }
      if (toastOnDone) {
        const pending = S.pendingCount();
        toast(pending ? ("Teilweise synchronisiert, " + pending + " offen") : "Synchronisiert");
      }
    } catch (err) {
      if (toastOnDone) toast(err && err.status === 401 ? "Schlüssel abgelehnt" : "Sync gerade nicht möglich");
    }
  }

  let syncTimer = null;
  function syncSoon() {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => runSync(), 400);
  }

  window.addEventListener("hashchange", render);
  window.addEventListener("online", () => runSync());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") runSync();
  });
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  consumeStartParam();
  (async () => {
    if (window.FBAuth) {
      try { await window.FBAuth.loadConfig(); } catch {}
      try { await window.FBAuth.me(); } catch {}
    }
    render();
    runSync();
  })();
})();
/* fb-v2-mime */
