/* FitnessBuddy v2 — Insights, Generator, Voice, Share, Progression */
(function (global) {
  "use strict";

  const TZ = "Asia/Nicosia";
  const MAX_DUMBBELL = 15;
  const STEP = 2.5;

  function civilDate(d) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(d instanceof Date ? d : new Date(d));
    const g = (t) => parts.find((p) => p.type === t).value;
    return `${g("year")}-${g("month")}-${g("day")}`;
  }

  function addDays(ymd, n) {
    const [y, m, d] = ymd.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + n));
    return dt.toISOString().slice(0, 10);
  }

  function mondayOf(ymd) {
    const [y, m, d] = ymd.split("-").map(Number);
    const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const back = (wd + 6) % 7;
    return addDays(ymd, -back);
  }

  function sessionDate(s) {
    return s.date || civilDate(s.finishedAt || s.startedAt || new Date());
  }

  function isZone2(s) {
    return s.kind === "zone2" || /zone\s*2|ausdauer/i.test(s.name || "");
  }

  function isStrength(s) {
    return !isZone2(s) && (s.items || []).length > 0;
  }

  function num(v) {
    if (v === null || v === undefined || v === "") return null;
    const n = parseFloat(String(v).replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }

  function lastStrength(sessions) {
    return [...(sessions || [])]
      .filter(isStrength)
      .sort((a, b) => (b.finishedAt || b.startedAt || "").localeCompare(a.finishedAt || a.startedAt || ""))[0] || null;
  }

  function lastForExercise(sessions, n, beforeId) {
    const list = [...(sessions || [])]
      .filter(isStrength)
      .filter((s) => !beforeId || s.id !== beforeId)
      .sort((a, b) => (b.finishedAt || b.startedAt || "").localeCompare(a.finishedAt || a.startedAt || ""));
    for (const s of list) {
      const item = (s.items || []).find((it) => Number(it.n) === Number(n));
      if (item && item.sets && item.sets.length) return { session: s, item };
    }
    return null;
  }

  function prefillFromLast(itemSets, lastItem) {
    const last = (lastItem && lastItem.sets) || [];
    const count = Math.max(itemSets || 3, last.length || 0, 3);
    return Array.from({ length: count }, (_, i) => {
      const src = last[i] || last[last.length - 1] || {};
      return { reps: src.reps || "", weight: src.weight || "", done: false };
    });
  }

  function suggestProgression(lastItem) {
    if (!lastItem || !lastItem.sets || !lastItem.sets.length) return null;
    const done = lastItem.sets.filter((s) => s.done !== false);
    const use = done.length ? done : lastItem.sets;
    const reps = use.map((s) => num(s.reps)).filter((n) => n !== null);
    const weights = use.map((s) => num(s.weight)).filter((n) => n !== null);
    if (!reps.length) return null;
    const minReps = Math.min(...reps);
    const maxReps = Math.max(...reps);
    const w = weights.length ? Math.max(...weights) : null;
    const allTop = minReps >= 15;
    const allSolid = minReps >= 12;

    if (allTop && w !== null && w < MAX_DUMBBELL) {
      const nextW = Math.min(MAX_DUMBBELL, w + STEP);
      const wLabel = String(nextW).replace(".", ",");
      return {
        kind: "weight",
        reps: "8–10",
        weight: wLabel,
        text: `Alle Sätze mit mindestens 15 Wdh. bei ${String(w).replace(".", ",")} kg. Vorschlag: ${wLabel} kg für 8–10 Wdh. (Doppelprogression).`,
      };
    }
    if (allTop && (w === null || w >= MAX_DUMBBELL)) {
      return {
        kind: "intensity",
        reps: "10–12",
        weight: w !== null ? String(w).replace(".", ",") : "",
        text: `${w || 15} kg und 15 Wdh. sind ausgereizt. Vorschlag: Tempo 3-1-2, kurze Pausen unten, oder die Übung einarmig/einbeinig.`,
      };
    }
    if (allSolid) {
      const next = Math.min(15, maxReps + 2);
      return {
        kind: "reps",
        reps: String(next),
        weight: w !== null ? String(w).replace(".", ",") : "",
        text: `Letztes Mal mindestens 12 Wdh. Vorschlag: ${next} Wiederholungen bei gleichem Gewicht.`,
      };
    }
    const target = Math.max(10, minReps);
    return {
      kind: "hold",
      reps: String(target),
      weight: w !== null ? String(w).replace(".", ",") : "",
      text: `Zuletzt ${minReps}–${maxReps} Wdh. Erst die Spanne sauber halten, dann steigern.`,
    };
  }

  function draftFromSession(session, applySuggestions) {
    const items = (session.items || []).map((it) => {
      const sets = prefillFromLast((it.sets || []).length, it);
      if (applySuggestions) {
        const sug = suggestProgression(it);
        if (sug && (sug.kind === "reps" || sug.kind === "weight")) {
          sets.forEach((s) => {
            if (sug.reps && /^\d+$/.test(sug.reps)) s.reps = sug.reps;
            else if (sug.kind === "weight" && sug.reps) s.reps = String(sug.reps).split("–")[0];
            if (sug.weight) s.weight = sug.weight;
          });
        }
      }
      return { n: it.n, sets };
    });
    return {
      sourceId: session.id,
      name: session.name || "Training",
      items,
    };
  }

  function setVolume(st) {
    const r = num(st.reps) || 0;
    const w = num(st.weight) || 0;
    return r * w;
  }

  function computePRs(sessions) {
    const byEx = new Map();
    const ordered = [...(sessions || [])]
      .filter(isStrength)
      .sort((a, b) => (a.finishedAt || a.startedAt || "").localeCompare(b.finishedAt || b.startedAt || ""));
    for (const s of ordered) {
      for (const it of s.items || []) {
        const n = Number(it.n);
        if (!byEx.has(n)) {
          byEx.set(n, { n, maxWeight: 0, maxReps: 0, maxSetVol: 0, at: {} });
        }
        const rec = byEx.get(n);
        for (const st of it.sets || []) {
          const w = num(st.weight) || 0;
          const r = num(st.reps) || 0;
          const v = setVolume(st);
          if (w > rec.maxWeight) { rec.maxWeight = w; rec.at.weight = sessionDate(s); }
          if (r > rec.maxReps) { rec.maxReps = r; rec.at.reps = sessionDate(s); }
          if (v > rec.maxSetVol) { rec.maxSetVol = v; rec.at.vol = sessionDate(s); }
        }
      }
    }
    return byEx;
  }

  function newRecordsIn(session, previousSessions) {
    const before = computePRs(previousSessions);
    const found = [];
    for (const it of session.items || []) {
      const n = Number(it.n);
      const rec = before.get(n) || { maxWeight: 0, maxReps: 0, maxSetVol: 0 };
      for (const st of it.sets || []) {
        const w = num(st.weight) || 0;
        const r = num(st.reps) || 0;
        const v = setVolume(st);
        if (w > 0 && w > rec.maxWeight) found.push({ type: "weight", n, value: w, text: `${w} kg` });
        if (r > 0 && r > rec.maxReps) found.push({ type: "reps", n, value: r, text: `${r} Wdh.` });
        if (v > 0 && v > rec.maxSetVol) found.push({ type: "volume", n, value: v, text: `${r} × ${w} kg` });
        if (w > rec.maxWeight) rec.maxWeight = w;
        if (r > rec.maxReps) rec.maxReps = r;
        if (v > rec.maxSetVol) rec.maxSetVol = v;
      }
    }
    const uniq = [];
    const seen = new Set();
    for (const f of found) {
      const k = f.type + ":" + f.n;
      if (seen.has(k)) continue;
      seen.add(k);
      uniq.push(f);
    }
    return uniq;
  }

  function weekDays(sessions, today) {
    const mon = mondayOf(today || civilDate(new Date()));
    const days = new Set();
    for (const s of sessions || []) {
      const d = sessionDate(s);
      if (d >= mon && d <= addDays(mon, 6)) days.add(d);
    }
    return { monday: mon, days, count: days.size };
  }

  function consistencyStreak(sessions, today, minDays) {
    const need = minDays || 2;
    let week = mondayOf(today || civilDate(new Date()));
    let streak = 0;
    let guard = 0;
    while (guard++ < 80) {
      const { count } = weekDays(sessions, week);
      // For the current week, count only if already meeting goal; otherwise look at last complete week first
      if (week === mondayOf(today || civilDate(new Date())) && count < need) {
        week = addDays(week, -7);
        continue;
      }
      if (count >= need) {
        streak += 1;
        week = addDays(week, -7);
      } else break;
    }
    return streak;
  }

  function lastTrainingGap(sessions, today) {
    const dates = [...new Set((sessions || []).map(sessionDate))].sort();
    if (!dates.length) return null;
    const last = dates[dates.length - 1];
    const t = today || civilDate(new Date());
    let gap = 0;
    let d = last;
    while (d < t) { d = addDays(d, 1); gap += 1; }
    return { last, gap };
  }

  function deloadHint(sessions, today) {
    const t = today || civilDate(new Date());
    const mon = mondayOf(t);
    const recent7 = (sessions || []).filter((s) => sessionDate(s) >= addDays(t, -6) && sessionDate(s) <= t);
    const strength7 = recent7.filter(isStrength);
    const days = new Set(strength7.map(sessionDate));
    const thisWeekVol = weeklyVolume((sessions || []).filter((s) => sessionDate(s) >= mon && sessionDate(s) <= t));
    const prevMon = addDays(mon, -7);
    const lastWeekVol = weeklyVolume((sessions || []).filter((s) => sessionDate(s) >= prevMon && sessionDate(s) < mon));
    if (days.size >= 6) {
      return { level: "rest", text: "Sechs oder sieben Krafttage in Folge. Heute eher Zone 2, mobilisieren oder frei lassen — Qualität vor Kalender." };
    }
    if (strength7.length >= 6) {
      return { level: "deload", text: "Sehr viel Volumen diese Woche. Eine leichte Einheit (weniger Sätze, gleiche Übungen) oder eine Zone-2-Session schont die Erholung." };
    }
    if (lastWeekVol.sets > 0 && thisWeekVol.sets >= lastWeekVol.sets * 1.5 && thisWeekVol.sets >= 20) {
      return { level: "spike", text: "Das Wochenvolumen liegt deutlich über der Vorwoche. Nicht jede Woche muss steigen — eine ruhigere Einheit ist in Ordnung." };
    }
    const gap = lastTrainingGap(sessions, t);
    if (gap && gap.gap >= 10) {
      return { level: "comeback", text: `Seit ${gap.gap} Tagen kein Eintrag. Stell dir ein kürzeres Training (20–30 min) und starte leicht, nicht mit einem Rekordversuch.` };
    }
    return null;
  }

  function weeklyVolume(sessions) {
    let sets = 0, tonnage = 0;
    const byGroup = {};
    for (const s of sessions || []) {
      if (!isStrength(s)) continue;
      for (const it of s.items || []) {
        for (const st of it.sets || []) {
          if (st.done === false) continue;
          const r = num(st.reps);
          const w = num(st.weight);
          if (r || w) {
            sets += 1;
            tonnage += (r || 0) * (w || 0);
          }
        }
      }
    }
    return { sets, tonnage };
  }

  function volumeByGroup(sessions, exercises) {
    const byN = {};
    (exercises || []).forEach((e) => { byN[e.n] = e; });
    const out = {};
    for (const s of sessions || []) {
      if (!isStrength(s)) continue;
      for (const it of s.items || []) {
        const ex = byN[it.n];
        const g = (ex && ex.group) || "sonst";
        if (!out[g]) out[g] = 0;
        for (const st of it.sets || []) {
          if (st.done === false) continue;
          if (num(st.reps) || num(st.weight)) out[g] += 1;
        }
      }
    }
    return out;
  }

  function weeklySeries(sessions, weeks, today) {
    const t = today || civilDate(new Date());
    let mon = mondayOf(t);
    const rows = [];
    for (let i = 0; i < (weeks || 8); i++) {
      const start = mon;
      const end = addDays(mon, 6);
      const slice = (sessions || []).filter((s) => {
        const d = sessionDate(s);
        return d >= start && d <= end;
      });
      const vol = weeklyVolume(slice);
      const z2 = slice.filter(isZone2).reduce((acc, s) => acc + (num(s.durationMin) || 0), 0);
      rows.unshift({ start, end, label: start.slice(5), sets: vol.sets, tonnage: vol.tonnage, zone2: z2, sessions: slice.length });
      mon = addDays(mon, -7);
    }
    return rows;
  }

  function zone2MinutesInWeek(sessions, today) {
    const mon = mondayOf(today || civilDate(new Date()));
    const end = addDays(mon, 6);
    let min = 0;
    const logs = [];
    for (const s of sessions || []) {
      if (!isZone2(s)) continue;
      const d = sessionDate(s);
      if (d < mon || d > end) continue;
      const m = num(s.durationMin) || 0;
      min += m;
      logs.push(s);
    }
    return { monday: mon, minutes: min, logs };
  }

  function generateWorkout({ minutes, goal, equip, sessions, exercises, templates }) {
    const budget = Number(minutes) || 30;
    const count = budget <= 20 ? 4 : budget <= 35 ? 6 : budget <= 50 ? 7 : 8;
    const allow = new Set(equip && equip.length ? equip : ["kurzhantel", "kettlebell", "eigengewicht"]);
    const last = lastStrength(sessions);
    const lastNs = new Set((last && last.items || []).map((it) => it.n));
    const pool = (exercises || []).filter((ex) => (ex.equip || []).some((t) => allow.has(t)));

    let wantedGroups;
    if (goal === "core") wantedGroups = ["core", "kb", "beine"];
    else if (goal === "ausdauer") wantedGroups = ["cardio", "kb", "beine", "core"];
    else if (goal === "kraft") wantedGroups = ["brust", "ruecken", "schultern", "beine", "arme"];
    else wantedGroups = ["brust", "ruecken", "schultern", "beine", "core", "kb"];

    const picked = [];
    const used = new Set();
    function take(pred) {
      const cands = pool.filter((ex) => !used.has(ex.n) && pred(ex));
      cands.sort((a, b) => {
        const aRecent = lastNs.has(a.n) ? 1 : 0;
        const bRecent = lastNs.has(b.n) ? 1 : 0;
        if (aRecent !== bRecent) return aRecent - bRecent;
        return a.n - b.n;
      });
      if (!cands.length) return;
      const ex = cands[0];
      used.add(ex.n);
      picked.push(ex);
    }
    for (const g of wantedGroups) {
      if (picked.length >= count) break;
      take((ex) => ex.group === g);
    }
    while (picked.length < count) {
      const before = picked.length;
      take(() => true);
      if (picked.length === before) break;
    }

    const items = picked.map((ex) => {
      const prev = lastForExercise(sessions, ex.n);
      const sets = prefillFromLast(3, prev && prev.item);
      if (!sets.some((s) => s.reps)) sets.forEach((s) => { s.reps = goal === "ausdauer" ? "15" : "12"; });
      return { n: ex.n, sets };
    });

    const goalLabel = { kraft: "Kraft", ausdauer: "Ausdauer", core: "Core", ganzkoerper: "Ganzkörper" }[goal] || "Training";
    return {
      name: `${budget} min · ${goalLabel}`,
      notes: "Regelbasierter Vorschlag aus deinem Katalog, vorausgefüllt aus der Historie wo möglich.",
      items,
    };
  }

  const WORD_NUM = {
    ein: 1, eine: 1, eins: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, fuenf: 5, sechs: 6,
    sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12, zwoelf: 12,
    dreizehn: 13, vierzehn: 14, fünfzehn: 15, fuenfzehn: 15, sechzehn: 16,
    siebzehn: 17, achtzehn: 18, neunzehn: 19, zwanzig: 20,
  };

  function tokenizeNumbers(text) {
    const t = String(text || "").toLowerCase().replace(/,/g, ".");
    const out = [];
    t.replace(/(\d+(?:\.\d+)?)|([a-zäöüß]+)/gi, (_, d, w) => {
      if (d) out.push({ n: parseFloat(d), raw: d });
      else if (WORD_NUM[w]) out.push({ n: WORD_NUM[w], raw: w });
    });
    return { t, nums: out };
  }

  function parseVoice(text) {
    const { t, nums } = tokenizeNumbers(text);
    if (/gleich|nochmal|dasselbe|das selbe|selbe satz|same/.test(t)) return { same: true };
    if (!nums.length) return null;
    let reps = null, weight = null;
    const kgIdx = t.search(/\b(kg|kilo|kilogramm)\b/);
    const wdhIdx = t.search(/\b(wdh|wiederholung|wiederholungen|reps?)\b/);
    if (kgIdx >= 0 && nums.length) {
      // number closest before "kilo"
      const before = t.slice(0, kgIdx);
      const m = before.match(/(\d+(?:\.\d+)?|[a-zäöüß]+)\s*$/);
      if (m) {
        const n = parseFloat(m[1]) || WORD_NUM[m[1]];
        if (n) weight = n;
      }
    }
    if (wdhIdx >= 0) {
      const before = t.slice(0, wdhIdx);
      const m = before.match(/(\d+(?:\.\d+)?|[a-zäöüß]+)\s*$/);
      if (m) {
        const n = parseFloat(m[1]) || WORD_NUM[m[1]];
        if (n) reps = n;
      }
    }
    if (reps === null || weight === null) {
      if (nums.length === 1) {
        if (kgIdx >= 0) weight = nums[0].n;
        else reps = nums[0].n;
      } else if (nums.length >= 2) {
        // "12 15 kilo" or "15 kilo 12"
        if (weight !== null && reps === null) {
          reps = nums.find((x) => x.n !== weight)?.n || nums[0].n;
        } else if (reps !== null && weight === null) {
          weight = nums.find((x) => x.n !== reps)?.n || nums[1].n;
        } else {
          // assume first is reps, second is kg if first looks like reps
          if (nums[0].n <= 30 && nums[1].n <= 40) { reps = nums[0].n; weight = nums[1].n; }
          else { weight = nums[0].n; reps = nums[1].n; }
        }
      }
    }
    if (reps === null && weight === null) return null;
    return { reps, weight, same: false };
  }

  function barChart(values, labels, opts) {
    const w = (opts && opts.width) || 320;
    const h = (opts && opts.height) || 140;
    const max = Math.max(1, ...values);
    const pad = 24;
    const gap = 4;
    const innerW = w - 8;
    const barW = Math.max(6, (innerW / values.length) - gap);
    let bars = "";
    values.forEach((v, i) => {
      const bh = Math.round(((h - pad - 8) * v) / max);
      const x = 4 + i * (barW + gap);
      const y = h - pad - bh;
      bars += `<rect x="${x}" y="${y}" width="${barW}" height="${bh}" rx="3" fill="${(opts && opts.color) || "#ff8a4c"}"></rect>`;
      if (labels && labels[i]) {
        bars += `<text x="${x + barW / 2}" y="${h - 8}" text-anchor="middle" fill="#8b909a" font-size="9">${labels[i]}</text>`;
      }
    });
    return `<svg class="chart" viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="${(opts && opts.label) || "Diagramm"}">${bars}</svg>`;
  }

  function hBarChart(items, opts) {
    const w = 320;
    const rowH = 26;
    const h = Math.max(rowH, items.length * rowH + 4);
    const max = Math.max(1, ...items.map((i) => i.value));
    const labelW = 86;
    let rows = "";
    items.forEach((it, i) => {
      const y = i * rowH + 4;
      const bw = Math.round(((w - labelW - 40) * it.value) / max);
      rows += `<text x="0" y="${y + 12}" fill="#c5c8ce" font-size="11">${it.label}</text>`;
      rows += `<rect x="${labelW}" y="${y}" width="${bw}" height="16" rx="4" fill="${(opts && opts.color) || "#5ee0a0"}"></rect>`;
      rows += `<text x="${labelW + bw + 6}" y="${y + 12}" fill="#8b909a" font-size="11">${it.value}</text>`;
    });
    return `<svg class="chart" viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img">${rows}</svg>`;
  }

  function ringSvg(frac, label, sub) {
    const p = Math.max(0, Math.min(1, frac || 0));
    const r = 42, c = 2 * Math.PI * r;
    const dash = (p * c).toFixed(1);
    return `<div class="ring-wrap"><svg viewBox="0 0 100 100" class="ring" aria-hidden="true">
      <circle cx="50" cy="50" r="${r}" fill="none" stroke="#1c2028" stroke-width="8"/>
      <circle cx="50" cy="50" r="${r}" fill="none" stroke="#5ee0a0" stroke-width="8"
        stroke-dasharray="${dash} ${(c - p * c).toFixed(1)}" stroke-linecap="round"
        transform="rotate(-90 50 50)"/></svg>
      <div class="ring-label"><strong>${label}</strong><span>${sub || ""}</span></div></div>`;
  }

  async function renderShareCard(session, names, prs) {
    const W = 1080, H = 1350;
    const canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#0c0e12";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#ff8a4c";
    ctx.fillRect(0, 0, 16, H);
    ctx.fillStyle = "#ff8a4c";
    ctx.font = "600 28px system-ui, -apple-system, sans-serif";
    ctx.fillText("FITNESSBUDDY", 72, 90);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 64px system-ui, -apple-system, sans-serif";
    const title = session.name || "Training";
    wrapText(ctx, title, 72, 180, W - 140, 72);
    ctx.fillStyle = "#8b909a";
    ctx.font = "400 32px system-ui, -apple-system, sans-serif";
    const when = session.date || (session.finishedAt || "").slice(0, 10);
    ctx.fillText(when, 72, 320);
    if (session.kind === "zone2") {
      ctx.fillStyle = "#5ee0a0";
      ctx.font = "600 44px system-ui, -apple-system, sans-serif";
      ctx.fillText(`${session.durationMin || "?"} min Zone 2`, 72, 420);
      if (session.hrLow || session.hrHigh) {
        ctx.fillStyle = "#c5c8ce";
        ctx.font = "400 32px system-ui, -apple-system, sans-serif";
        ctx.fillText(`Puls ${session.hrLow || "?"}–${session.hrHigh || "?"} bpm`, 72, 480);
      }
    } else {
      let y = 400;
      ctx.font = "400 34px system-ui, -apple-system, sans-serif";
      for (const it of (session.items || []).slice(0, 8)) {
        const name = (names && names[it.n]) || ("Übung " + it.n);
        const best = (it.sets || []).reduce((acc, st) => {
          const v = setVolume(st);
          return v >= acc.v ? { v, st } : acc;
        }, { v: -1, st: null });
        const st = best.st;
        const line = st ? `${st.reps || "–"} Wdh. × ${st.weight || "–"} kg` : "";
        ctx.fillStyle = "#ffffff";
        ctx.fillText(name, 72, y);
        ctx.fillStyle = "#ff8a4c";
        ctx.fillText(line, 72, y + 40);
        y += 90;
      }
      const vol = weeklyVolume([session]);
      ctx.fillStyle = "#c5c8ce";
      ctx.font = "600 32px system-ui, -apple-system, sans-serif";
      ctx.fillText(`${vol.sets} Sätze · ${Math.round(vol.tonnage)} kg Volumen`, 72, H - 180);
      if (prs && prs.length) {
        ctx.fillStyle = "#5ee0a0";
        ctx.fillText("Neue Rekorde: " + prs.map((p) => p.text).join(", "), 72, H - 120);
      }
    }
    ctx.fillStyle = "#5a5f69";
    ctx.font = "400 24px system-ui, -apple-system, sans-serif";
    ctx.fillText("Home-Gym · keine medizinische Beratung", 72, H - 56);
    return canvas;
  }

  function wrapText(ctx, text, x, y, maxW, lineH) {
    const words = String(text).split(" ");
    let line = "";
    let yy = y;
    for (const w of words) {
      const test = line ? line + " " + w : w;
      if (ctx.measureText(test).width > maxW) {
        ctx.fillText(line, x, yy);
        line = w;
        yy += lineH;
      } else line = test;
    }
    if (line) ctx.fillText(line, x, yy);
  }

  async function shareCanvas(canvas, filename) {
    const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
    if (!blob) throw new Error("Bild fehlgeschlagen");
    const file = new File([blob], filename || "fitnessbuddy.png", { type: "image/png" });
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: "FitnessBuddy", text: "Mein Training" });
      return "shared";
    }
    if (navigator.share) {
      try {
        await navigator.share({ files: [file], title: "FitnessBuddy" });
        return "shared";
      } catch (err) {
        if (err && err.name === "AbortError") return "abort";
      }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename || "fitnessbuddy.png";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
    return "download";
  }

  let wakeSentinel = null;
  let wantWake = false;

  async function requestWake() {
    wantWake = true;
    if (!navigator.wakeLock || !navigator.wakeLock.request) return false;
    try {
      if (document.visibilityState !== "visible") return false;
      wakeSentinel = await navigator.wakeLock.request("screen");
      wakeSentinel.addEventListener("release", () => { wakeSentinel = null; });
      return true;
    } catch {
      return false;
    }
  }
  async function releaseWake() {
    wantWake = false;
    try { if (wakeSentinel) await wakeSentinel.release(); } catch {}
    wakeSentinel = null;
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && wantWake) requestWake();
  });

  function beep() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      gain.gain.value = 0.08;
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start();
      setTimeout(() => { try { osc.stop(); ctx.close(); } catch {} }, 420);
    } catch {}
  }

  global.FBV2 = {
    civilDate, mondayOf, addDays, sessionDate, isZone2, isStrength,
    lastStrength, lastForExercise, prefillFromLast, suggestProgression,
    draftFromSession, computePRs, newRecordsIn, weekDays, consistencyStreak,
    lastTrainingGap, deloadHint, weeklyVolume, volumeByGroup, weeklySeries,
    zone2MinutesInWeek, generateWorkout, parseVoice, barChart, hBarChart,
    ringSvg, renderShareCard, shareCanvas, requestWake, releaseWake, beep, num,
  };
})(window);
/* fb-v2-mime */
