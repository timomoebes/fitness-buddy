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

    return `${topbar("Training", { sub: "Vorlagen und Protokoll" })}
      <div class="view" id="view">
        ${draftCard}
        <p class="count-line">3-Tage-Split</p>
        ${templates}
        <button class="btn full" id="open-timer">Pausen-Timer</button>
        <p class="note">Sätze, Wiederholungen und Gewicht bleiben auf diesem Gerät gespeichert.</p>
      </div>
      ${nav("training")}`;
  }

  function draftView() {
    if (!state.draft) {
      state.draft = newDraft("Freies Training", []);
      persistDraft();
    }
    const d = state.draft;
    const blocks = d.items.map((item, idx) => {
      const ex = BY_N[item.n];
      const rows = (item.sets || []).map((s, si) => `
        <tr>
          <td>${si + 1}</td>
          <td><input type="text" inputmode="numeric" data-set="${idx}-${si}-reps" value="${esc(s.reps)}" placeholder="12" aria-label="Wiederholungen"></td>
          <td><input type="text" inputmode="decimal" data-set="${idx}-${si}-weight" value="${esc(s.weight)}" placeholder="kg" aria-label="Gewicht"></td>
          <td><input class="set-check" type="checkbox" data-set="${idx}-${si}-done" ${s.done ? "checked" : ""} aria-label="Satz erledigt"></td>
        </tr>`).join("");
      return `<section class="wo-ex">
        <div class="head">
          <div>
            <h3>${esc(ex ? ex.name : "Übung " + item.n)}</h3>
            <p class="muted">${ex ? esc(ex.gear) : ""}</p>
          </div>
          <button class="icon-btn" data-remove-ex="${idx}" aria-label="Übung entfernen">×</button>
        </div>
        <table class="set-table">
          <thead><tr><th>#</th><th>Wdh.</th><th>Gewicht</th><th>OK</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <button class="btn" data-add-set="${idx}">+ Satz</button>
        <button class="btn ghost" data-open="${item.n}">Details</button>
      </section>`;
    }).join("");

    return `${topbar("Aktives Training", { back: true })}
      <div class="view" id="view">
        <input class="name-input" id="wo-name" value="${esc(d.name || "Freies Training")}" aria-label="Trainingsname">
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
          return `<button type="button" class="hist-item" data-session="${esc(s.id)}">
            <strong>${esc(s.name || "Training")}</strong>
            <span>${esc(when)} · ${n} Übung${n === 1 ? "" : "en"}</span>
          </button>`;
        }).join("")
      : `<div class="empty"><h2>Noch kein Verlauf</h2><p>Wenn du ein Training speicherst, erscheint es hier.</p></div>`;
    return `${topbar("Verlauf", { sub: syncSub() })}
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
    return `${topbar(s.name || "Training", { back: true, sub: formatWhen(s.finishedAt || s.startedAt) })}
      <div class="view" id="view">
        ${hr}${notes}
        ${blocks}
        <div class="actions">
          <button class="btn danger" id="del-session" data-del="${esc(s.id)}">Löschen</button>
          <button class="btn primary" id="repeat-session" data-repeat="${esc(s.id)}">Wiederholen</button>
        </div>
      </div>
      ${nav("verlauf")}`;
  }

  function syncSub() {
    const S = window.FBSync;
    if (!S) return "Gespeicherte Einheiten";
    if (!S.hasApiKey()) return "Nur auf diesem Gerät";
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
        <button class="list-link" data-go="#/ratgeber">Ratgeber <small>Zonen-Rechner &amp; Artikel</small> <span class="chev">${ICONS.chev}</span></button>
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

  function newDraft(name, items) {
    return {
      id: uid(),
      name,
      startedAt: new Date().toISOString(),
      notes: "",
      hrLow: "",
      hrHigh: "",
      items: items.map((it) => ({
        n: it.n,
        sets: Array.from({ length: it.sets || 3 }, () => ({
          reps: it.reps || "",
          weight: it.weight || "",
          done: false,
        })),
      })),
    };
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
        sets: [
          { reps: "", weight: "", done: false },
          { reps: "", weight: "", done: false },
          { reps: "", weight: "", done: false },
        ],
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
    render();
    state.rest.handle = setInterval(() => {
      state.rest.remaining -= 1;
      if (state.rest.remaining <= 0) {
        state.rest.remaining = 0;
        clearInterval(state.rest.handle);
        state.rest.handle = null;
        try { navigator.vibrate && navigator.vibrate([200, 80, 200]); } catch {}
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
    const session = {
      ...d,
      name: d.name || "Training",
      finishedAt: now,
      updatedAt: now,
      date: now.slice(0, 10),
    };
    state.sessions.push(session);
    persistSessions();
    if (window.FBSync) window.FBSync.queueUpsert(session);
    state.draft = null;
    persistDraft();
    toast("Training gespeichert");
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
      state.draft = newDraft(s.name, (s.items || []).map((it) => ({
        n: it.n,
        sets: (it.sets || []).length,
        reps: it.sets?.[0]?.reps || "",
        weight: it.sets?.[0]?.weight || "",
      })));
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
    else html = catalogView();

    if (state.sheet === "filters") html += filterSheet();
    html += timerOverlay();
    app.innerHTML = html;
    bind();
  }

  async function runSync({ toastOnDone } = {}) {
    const S = window.FBSync;
    if (!S || !S.hasApiKey()) return;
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
  render();
  runSync();
})();
