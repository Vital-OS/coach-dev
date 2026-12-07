/**
 * Parser für [CTO-SIGNAL]-Mails (Zapier-Wächter).
 * Reine Funktionen – ohne Services, direkt testbar.
 */

/** CI-rot-Zeile: * Owner/Repo > Workflow (branch) - URL */
function parseCiZeile_(zeile) {
  var m = zeile.match(/^\*\s+([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\s+>\s+(.+?)\s+\(([^()]+)\)\s+-\s+(https?:\/\/\S+)\s*$/);
  if (!m) return null;
  return { repo: m[1], workflow: m[2].trim(), branch: m[3].trim(), url: m[4] };
}

/** PR-Zeile: * Owner/Repo #123: Titel (Autor) - URL */
function parsePrZeile_(zeile) {
  var m = zeile.match(/^\*\s+([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\s+#(\d+):\s+(.+?)\s+\(([^)]+)\)\s+-\s+(https?:\/\/\S+)\s*$/);
  if (!m) return null;
  return { repo: m[1], nummer: parseInt(m[2], 10), titel: m[3].trim(), autor: m[4].trim(), url: m[5] };
}

/**
 * Zerlegt eine Signal-Mail in Abschnitte.
 * Rückgabe: { ciRot: [...], neuePRs: [...], sonstigeRepos: [...], digest: bool }
 */
function parseSignalMail_(betreff, body) {
  var text = htmlDekodieren_(body || '');
  var zeilen = text.split(/\r?\n/);
  var abschnitt = 'start';
  var ciRot = [], neuePRs = [], sonstigeRepos = [];
  var istDigest = /dependabot/i.test(betreff || '');

  zeilen.forEach(function (z) {
    var t = z.trim();
    if (/^ci\s*rot/i.test(t)) { abschnitt = 'ci'; return; }
    if (/^neue\s+pull\s+requests/i.test(t)) { abschnitt = 'pr'; return; }
    if (!/^\*/.test(t)) {
      // Abschnittswechsel (Überschrift o. Ä.) beendet Listen.
      if (t && !/^-+$/.test(t) && abschnitt !== 'start') abschnitt = 'unbekannt';
      return;
    }
    if (abschnitt === 'ci') {
      var ci = parseCiZeile_(t);
      if (ci) ciRot.push(ci);
    } else if (abschnitt === 'pr') {
      var pr = parsePrZeile_(t);
      if (pr) neuePRs.push(pr);
    }
  });

  if (ciRot.length === 0 && neuePRs.length === 0) {
    // Unbekanntes Format (z. B. Dependabot-Digest): Repos grob extrahieren.
    var gesehen = {};
    (text.match(/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/g) || []).forEach(function (r) {
      if (/\//.test(r) && !gesehen[r] && !/https?:/.test(r) && r.length > 3) { gesehen[r] = 1; sonstigeRepos.push(r); }
    });
    istDigest = true;
  }
  return { ciRot: ciRot, neuePRs: neuePRs, sonstigeRepos: sonstigeRepos, digest: istDigest };
}

/** true, wenn ein CI-rot-Eintrag einen Produktionsbranch betrifft (Telegram-Gate). */
function trifftProduktion_(eintrag, branchListe) {
  return (branchListe || []).some(function (b) {
    var name = b.replace(/[()]/g, '').toLowerCase();
    return eintrag.branch.toLowerCase() === name;
  });
}
