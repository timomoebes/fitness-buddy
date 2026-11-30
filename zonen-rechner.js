/* Interaktiver HF-Zonen-Rechner. Schätzformeln, keine individuelle Diagnose. */
(function () {
  "use strict";

  var ZONES = [
    { id: 1, name: "Zone 1", lo: 0.50, hi: 0.60, cls: "z1", hint: "Regeneration, sehr locker" },
    { id: 2, name: "Zone 2", lo: 0.60, hi: 0.70, cls: "z2", hint: "Grundlagenausdauer, locker" },
    { id: 3, name: "Zone 3", lo: 0.70, hi: 0.80, cls: "z3", hint: "Tempo, gemäßigt" },
    { id: 4, name: "Zone 4", lo: 0.80, hi: 0.90, cls: "z4", hint: "Schwelle, hart" },
    { id: 5, name: "Zone 5", lo: 0.90, hi: 1.00, cls: "z5", hint: "Maximalbereich" }
  ];

  function fox(age) { return 220 - age; }
  function tanaka(age) { return 208 - 0.7 * age; }
  function clamp(n, a, b) { return Math.min(b, Math.max(a, n)); }
  function rnd(n) { return Math.round(n); }
  function pct(part, whole) { return whole ? (100 * part / whole) : 0; }

  function zoneAt(bpm, max) {
    if (!max || max <= 0) return null;
    var p = bpm / max;
    if (p < 0.5) return { id: 0, name: "unter Zone 1", p: p };
    for (var i = 0; i < ZONES.length; i++) {
      var z = ZONES[i];
      if (p < z.hi || (z.id === 5 && p <= 1.05)) {
        if (p >= z.lo || (z.id === 1 && p >= 0.5)) return { id: z.id, name: z.name, p: p, hint: z.hint };
      }
    }
    if (p >= 1) return { id: 5, name: "Zone 5", p: p, hint: "Maximalbereich" };
    return { id: 0, name: "außerhalb", p: p };
  }

  function rangeZones(lo, hi, max) {
    var names = [];
    var seen = {};
    var samples = [lo, (lo + hi) / 2, hi];
    // also check each zone midpoint in range
    ZONES.forEach(function (z) {
      var mid = ((z.lo + z.hi) / 2) * max;
      if (mid >= lo && mid <= hi) samples.push(mid);
      var edge = z.lo * max;
      if (edge >= lo && edge <= hi) samples.push(edge);
    });
    samples.forEach(function (b) {
      var z = zoneAt(b, max);
      if (z && z.id && !seen[z.id]) { seen[z.id] = z; names.push(z); }
    });
    names.sort(function (a, b) { return a.id - b.id; });
    return names;
  }

  function zoneSentence(list) {
    if (!list.length) return "Der Bereich liegt außerhalb der üblichen Trainingszonen (unter 50 % oder über 100 % der HFmax).";
    if (list.length === 1) return "Der Bereich liegt in " + list[0].name + " (" + list[0].hint + ").";
    var first = list[0], last = list[list.length - 1];
    return "Der Bereich reicht von " + first.name + " bis " + last.name + " (" + first.hint + " bis " + last.hint + ").";
  }

  function karvonenBpm(rest, max, p) { return rest + p * (max - rest); }

  function el(id) { return document.getElementById(id); }

  function render() {
    var out = el("calc-out");
    if (!out) return;
    var age = parseFloat(el("calc-age").value);
    var customMax = parseFloat(el("calc-max").value);
    var rest = parseFloat(el("calc-rest").value);
    var lo = parseFloat(el("calc-lo").value);
    var hi = parseFloat(el("calc-hi").value);

    if (!age || age < 12 || age > 90) {
      out.innerHTML = "<p class=\"muted\">Bitte ein Alter zwischen 12 und 90 Jahren eintragen. Das Alter dient nur der Schätzung der Maximalherzfrequenz, nicht als Diagnose.</p>";
      return;
    }
    if (!lo || !hi) {
      lo = 122; hi = 140;
    }
    if (lo > hi) { var t = lo; lo = hi; hi = t; }

    var foxMax = fox(age);
    var tanakaMax = tanaka(age);
    var usedMax = (customMax && customMax >= 100 && customMax <= 230) ? customMax : tanakaMax;
    var maxLabel = (customMax && customMax >= 100 && customMax <= 230)
      ? "deiner eingegebenen HFmax von " + rnd(usedMax) + " bpm"
      : "der Tanaka-Schätzung von " + rnd(usedMax) + " bpm";

    var zLo = zoneAt(lo, usedMax);
    var zHi = zoneAt(hi, usedMax);
    var covered = rangeZones(lo, hi, usedMax);

    var rows = ZONES.map(function (z) {
      var a = rnd(z.lo * usedMax);
      var b = rnd(z.hi * usedMax);
      var width = (z.hi - z.lo) * 100 / 0.5; // 50–100% scale of the bar? Better: full 50-100 mapped to 100%
      // bar represents 50–100% HFmax
      var left = ((z.lo - 0.5) / 0.5) * 100;
      var w = ((z.hi - z.lo) / 0.5) * 100;
      return "<div class=\"zone-row\"><strong>" + z.name + "</strong><div class=\"zone-track\"><div class=\"zone-fill " + z.cls + "\" style=\"width:" + w + "%;margin-left:" + left + "%\"></div></div><span>" + a + "–" + b + " bpm</span></div>";
    }).join("");

    // mark range on a combined scale 50-100%
    var markLo = clamp(pct(lo / usedMax - 0.5, 0.5), 0, 100);
    var markHi = clamp(pct(hi / usedMax - 0.5, 0.5), 0, 100);

    var table = "<table class=\"guide\"><thead><tr><th>Zone</th><th>% HFmax</th><th>Bereich (bei " + rnd(usedMax) + " bpm)</th></tr></thead><tbody>" +
      ZONES.map(function (z) {
        return "<tr><td>" + z.name + "</td><td>" + Math.round(z.lo * 100) + "–" + Math.round(z.hi * 100) + " %</td><td>" + rnd(z.lo * usedMax) + "–" + rnd(z.hi * usedMax) + " bpm · " + z.hint + "</td></tr>";
      }).join("") + "</tbody></table>";

    var karv = "";
    if (rest && rest >= 30 && rest <= 110 && rest < usedMax - 20) {
      karv = "<h3>Karvonen (Herzfrequenzreserve)</h3><p>Mit Ruhepuls " + rnd(rest) + " bpm und HFmax " + rnd(usedMax) + " bpm ist die Reserve " + rnd(usedMax - rest) + " bpm. Zielpuls = Ruhepuls + Prozentsatz × Reserve.</p><table class=\"guide\"><thead><tr><th>Zone</th><th>% Reserve</th><th>Pulse</th></tr></thead><tbody>" +
        ZONES.map(function (z) {
          return "<tr><td>" + z.name + "</td><td>" + Math.round(z.lo * 100) + "–" + Math.round(z.hi * 100) + " %</td><td>" + rnd(karvonenBpm(rest, usedMax, z.lo)) + "–" + rnd(karvonenBpm(rest, usedMax, z.hi)) + " bpm</td></tr>";
        }).join("") + "</tbody></table><p>Dein Bereich " + rnd(lo) + "–" + rnd(hi) + " bpm entspricht damit etwa " +
        rnd(pct(lo - rest, usedMax - rest)) + "–" + rnd(pct(hi - rest, usedMax - rest)) + " % der Herzfrequenzreserve. " +
        zoneSentence(rangeZones(lo, hi, usedMax).length ? (function () {
          // remap via %HRR against %HRmax zone names is messy; describe %HRR and compare
          return covered;
        })() : []) + "</p>";
      // Actually for Karvonen the zone names should be based on %HRR not %HRmax
      var hrrCovered = rangeZones(lo, hi, usedMax); // wrong
      // Compute zones by %HRR
      function zoneAtHrr(bpm) {
        var p = (bpm - rest) / (usedMax - rest);
        if (p < 0.5) return { id: 0, name: "unter Zone 1", hint: "sehr leicht" };
        for (var i = 0; i < ZONES.length; i++) {
          var z = ZONES[i];
          if (p < z.hi || z.id === 5) {
            if (p >= z.lo || z.id === 1) return z;
          }
        }
        return ZONES[4];
      }
      var hrrList = [];
      var seenH = {};
      [lo, (lo + hi) / 2, hi].forEach(function (b) {
        var z = zoneAtHrr(b);
        if (z && z.id && !seenH[z.id]) { seenH[z.id] = 1; hrrList.push(z); }
      });
      hrrList.sort(function (a, b) { return a.id - b.id; });
      karv = "<h3>Karvonen (Herzfrequenzreserve)</h3><p>Mit Ruhepuls " + rnd(rest) + " bpm und HFmax " + rnd(usedMax) + " bpm beträgt die Reserve " + rnd(usedMax - rest) + " bpm. Die Formel lautet: Zielpuls = Ruhepuls + gewählter Prozentsatz × Reserve.</p><table class=\"guide\"><thead><tr><th>Zone</th><th>% Reserve</th><th>Pulse</th></tr></thead><tbody>" +
        ZONES.map(function (z) {
          return "<tr><td>" + z.name + "</td><td>" + Math.round(z.lo * 100) + "–" + Math.round(z.hi * 100) + " %</td><td>" + rnd(karvonenBpm(rest, usedMax, z.lo)) + "–" + rnd(karvonenBpm(rest, usedMax, z.hi)) + " bpm</td></tr>";
        }).join("") + "</tbody></table><p>Dein Bereich " + rnd(lo) + "–" + rnd(hi) + " bpm entspricht etwa " +
        rnd(pct(lo - rest, usedMax - rest)) + "–" + rnd(pct(hi - rest, usedMax - rest)) + " % der Reserve. " + zoneSentence(hrrList) + " In der Karvonen-Rechnung liegen die Pulse für dieselbe Zone etwas höher als bei einer reinen Prozentrechnung von der HFmax.</p>";
    }

    var summary = "Bei " + maxLabel + " entspricht " + rnd(lo) + " bpm etwa " + rnd(pct(lo, usedMax)) + " % und " + rnd(hi) + " bpm etwa " + rnd(pct(hi, usedMax)) + " % der Maximalherzfrequenz. " + zoneSentence(covered) +
      (zLo && zHi ? " Konkret: die untere Grenze fällt in " + zLo.name + ", die obere in " + zHi.name + "." : "");

    out.innerHTML =
      "<div class=\"summary\">" + summary + "</div>" +
      "<p>Geschätzte HFmax nach 220 − Alter: <strong>" + rnd(foxMax) + " bpm</strong>. Nach Tanaka (208 − 0,7 × Alter): <strong>" + rnd(tanakaMax) + " bpm</strong>. Einzelne Menschen weichen davon oft um rund 10 bis 20 Schläge ab. Die Zonentabelle unten nutzt " + rnd(usedMax) + " bpm als Maximalwert.</p>" +
      "<div class=\"zone-bars\">" + rows +
      "<div class=\"zone-row\"><span>Dein Bereich</span><div class=\"zone-track\" style=\"position:relative\">" +
      "<div style=\"position:absolute;left:" + Math.min(markLo, markHi) + "%;width:" + Math.max(2, Math.abs(markHi - markLo)) + "%;top:0;bottom:0;background:rgba(255,255,255,0.35);border-radius:2px\"></div>" +
      "</div><span>" + rnd(lo) + "–" + rnd(hi) + "</span></div></div>" +
      table + karv +
      "<p class=\"muted\">Das ist eine Orientierung anhand gängiger 5-Zonen-Prozente, keine medizinische Bewertung. Wearables weichen bei den Zonengrenzen teilweise ab. Der Sprechtest bleibt eine gute Kontrolle: In Zone 2 kannst du in ganzen Sätzen sprechen.</p>";
  }

  function init() {
    if (!el("calc-age") || !el("calc-out")) return;
    ["calc-age", "calc-max", "calc-rest", "calc-lo", "calc-hi"].forEach(function (id) {
      var node = el(id);
      if (node) {
        node.addEventListener("input", render);
        node.addEventListener("change", render);
      }
    });
    render();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
