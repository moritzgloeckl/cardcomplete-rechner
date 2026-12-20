// Parsing and claim calculation for card complete statements ("Umsatznachricht").
// Shared by the browser page and the Node test, so both run exactly the same logic.
(function (root) {
  'use strict';

  // Refund scheme start dates (card complete / BAK settlement after OGH 5 Ob 191/24k).
  const CUTOFF_DINERS = '2015-03-01';
  const CUTOFF_DEFAULT = '2018-08-01';

  // ---------- PDF text -> lines ----------

  // Groups pdf.js text items into visual lines. Wide gaps become double spaces so
  // columns stay separable; rotated items (the vertical sidebar text) are dropped.
  function itemsToLines(items) {
    const flat = items
      .filter(i => i.str && i.str.trim() !== '' && Math.abs(i.transform[1]) < 0.01 && Math.abs(i.transform[2]) < 0.01)
      .map(i => ({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.transform[3]) || 6 }))
      .sort((a, b) => b.y - a.y || a.x - b.x);
    const groups = [];
    for (const it of flat) {
      const g = groups[groups.length - 1];
      if (g && Math.abs(g.y - it.y) <= 1.5) g.items.push(it);
      else groups.push({ y: it.y, items: [it] });
    }
    return groups.map(g => {
      g.items.sort((a, b) => a.x - b.x);
      let out = '', end = null;
      for (const it of g.items) {
        if (end !== null) {
          const gap = it.x - end;
          out += gap > it.h * 0.8 ? '  ' : gap > it.h * 0.15 ? ' ' : '';
        }
        out += it.s;
        end = it.x + it.w;
      }
      return out.replace(/\s+$/, '');
    });
  }

  async function pdfToPages(pdfjs, bytes) {
    const doc = await pdfjs.getDocument({ data: bytes, isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise;
    const pages = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const tc = await (await doc.getPage(p)).getTextContent();
      pages.push(itemsToLines(tc.items));
    }
    await doc.destroy();
    return pages;
  }

  // ---------- statement parsing ----------

  const toCents = s => {
    const m = /^([\d.]+),(\d{2})\s*([+-])$/.exec(s.trim());
    const v = parseInt(m[1].replace(/\./g, '') + m[2], 10);
    return m[3] === '-' ? v : -v; // debit positive, credit negative
  };
  const deNum = s => parseFloat(s.replace(/\./g, '').replace(',', '.'));

  const ROW_RE = new RegExp(
    '^\\s*(?:(\\d)\\s+)?(\\d\\d\\.\\d\\d)\\s+(\\d\\d\\.\\d\\d)\\s+(.*?)\\s+' +
    '([\\d.]+,\\d{2})\\s+([A-Z]{3})\\s+(\\d+,\\d+)\\s+' +
    '((?:[+-]?\\s?\\d+,\\d+\\s*%?\\s+)?(?:[\\d.]+,\\d{2}\\s*[+-]\\s*){2,4})$');
  const FX_HINT = /\d,\d{2}\s+[A-Z]{3}\s+\d+,\d+/;

  // The tail holds EUR amount, Bearbeitungsentgelt, Barbehebungsentgelt, Endbetrag
  // (empty columns are simply missing). The layout is accepted only if the amounts add up.
  function splitAmounts(tail) {
    const signed = (tail.match(/[\d.]+,\d{2}\s*[+-]/g) || []).map(toCents);
    const n = signed.length, end = signed[n - 1];
    const layouts = [
      a => n === 3 && { eur: a[0], fee: a[1], barb: 0 },
      a => n === 4 && { eur: a[0], fee: a[1], barb: a[2] },
      a => n === 4 && { eur: a[1], fee: a[2], barb: 0 },
      a => n === 2 && { eur: a[0], fee: 0, barb: 0 },
    ];
    for (const l of layouts) {
      const r = l(signed);
      if (r && r.eur + r.fee + r.barb === end) return { ...r, end };
    }
    return null;
  }

  function isoDate(ddmm, stmtIso) {
    const [sy, sm] = [+stmtIso.slice(0, 4), +stmtIso.slice(5, 7)];
    const [d, m] = ddmm.split('.').map(Number);
    const y = m > sm ? sy - 1 : sy;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  function parseStatement(pages) {
    const all = pages.flat();
    const text = all.join('\n');
    if (!/card complete/i.test(text) || !/Umsatznachricht/.test(text)) return { error: 'Not a card complete statement' };

    const acct = /Kontonummer\s+(\d{4})\s?(\d{2})[\dx]{2}\s?[\dx]{4}\s?(\d{4})/.exec(text);
    const type = /Kartentyp\s+(.+?)(?:\s{2,}|$)/m.exec(text);
    let stmtDate = null;
    // not just page 1: some statements open with a cover letter
    for (const l of all) {
      if (/nächste/.test(l)) continue;
      const m = /(?:^|\s)Datum\s+(\d\d)\.(\d\d)\.(\d{4})/.exec(l);
      if (m) { stmtDate = `${m[3]}-${m[2]}-${m[1]}`; break; }
    }
    if (!acct || !stmtDate) return { error: 'Could not find account number or statement date' };

    const cardType = type ? type[1].trim() : 'unknown card';
    const account = `${acct[1]} ${acct[2]}•• •••• ${acct[3]}`;
    // "Auszugsnummer 7/1": running number of the statement within its year (missing on newer layouts)
    const seqMatch = /Auszugsnummer\s+(\d+)\s*\/\s*\d+/.exec(text);
    const seq = seqMatch ? +seqMatch[1] : null;
    const cutoff = /diners/i.test(cardType) ? CUTOFF_DINERS : CUTOFF_DEFAULT;
    const rows = [], warnings = [];

    for (const line of all) {
      if (!FX_HINT.test(line)) continue;
      const m = ROW_RE.exec(line);
      const amts = m && splitAmounts(m[8]);
      if (!amts) { warnings.push(line.trim().replace(/\s{2,}/g, '  ')); continue; }
      const parts = m[4].split(/\s{2,}/);
      rows.push({
        purchase: isoDate(m[2], stmtDate), booking: isoDate(m[3], stmtDate),
        merchant: parts[0], details: parts.slice(1).join(' · '),
        foreign: deNum(m[5]), foreignText: m[5], cur: m[6], rate: deNum(m[7]), rateText: m[7],
        eur: amts.eur, fee: amts.fee, barb: amts.barb, end: amts.end,
        inPeriod: isoDate(m[3], stmtDate) >= cutoff,
      });
    }
    return { account, cardType, stmtDate, seq, cutoff, rows, warnings };
  }

  // ---------- claim ----------

  // Refundable under the settlement: the Bearbeitungsentgelt on foreign-currency (non-EUR)
  // transactions booked on or after the card's cutoff date. Euro transactions abroad and
  // earlier bookings are kept separately so the page can show why they are not counted.
  function computeClaim(statements) {
    const seen = new Map(), dupes = [], cards = new Map();
    for (const s of statements) {
      const key = s.account + '|' + s.stmtDate;
      if (seen.has(key)) { dupes.push({ file: s.file, sameAs: seen.get(key) }); continue; }
      seen.set(key, s.file);
      if (!cards.has(s.account)) cards.set(s.account, { account: s.account, cardType: s.cardType, cutoff: s.cutoff, statements: [], seqs: new Map(), rows: [], warnings: [] });
      const c = cards.get(s.account);
      c.statements.push(s.stmtDate);
      c.seqs.set(s.stmtDate, s.seq);
      if (s.stmtDate > (c.latest || '')) { c.latest = s.stmtDate; c.cardType = s.cardType; }
      for (const r of s.rows) c.rows.push({ ...r, stmtDate: s.stmtDate, file: s.file });
      for (const w of s.warnings) c.warnings.push({ file: s.file, line: w });
    }
    for (const c of cards.values()) {
      c.statements.sort();
      c.rows.sort((x, y) => x.booking.localeCompare(y.booking) || x.purchase.localeCompare(y.purchase));
      c.gaps = monthGaps(c.statements, c.seqs);
      c.firstSeq = c.seqs.get(c.statements[0]);
      c.counted = []; c.euro = []; c.early = [];
      for (const r of c.rows) {
        if (r.cur === 'EUR') { if (r.fee) c.euro.push(r); }
        else if (!r.inPeriod) c.early.push(r);
        else c.counted.push(r);
      }
      const sum = (rows, k) => rows.reduce((t, r) => t + r[k], 0);
      c.fee = sum(c.counted, 'fee');
      c.volume = sum(c.counted, 'eur');
      c.cashFee = sum(c.counted, 'barb');
      c.euroFee = sum(c.euro, 'fee');
      c.earlyFee = sum(c.early, 'fee');
      c.n = c.counted.length;
    }
    const list = [...cards.values()];
    const total = k => list.reduce((t, c) => t + c[k], 0);
    return { cards: list, dupes, fee: total('fee'), n: total('n'), euroFee: total('euroFee'), earlyFee: total('earlyFee') };
  }

  // Months between two statements without a statement of their own. card complete only issues a
  // statement in months with bookings, so if both neighbours carry consecutive statement numbers
  // within the same year, the months between simply had no bookings and are not reported.
  function monthGaps(isoDates, seqs) {
    const sorted = [...isoDates].sort();
    const gaps = [];
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1], next = sorted[i];
      const a = seqs.get(prev), b = seqs.get(next);
      if (a != null && b != null && prev.slice(0, 4) === next.slice(0, 4) && b === a + 1) continue;
      let [y, m] = prev.slice(0, 7).split('-').map(Number);
      const until = next.slice(0, 7);
      for (;;) {
        m++; if (m > 12) { m = 1; y++; }
        const k = `${y}-${String(m).padStart(2, '0')}`;
        if (k >= until) break;
        gaps.push(k);
      }
    }
    return gaps;
  }

  const api = { itemsToLines, pdfToPages, parseStatement, computeClaim };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CCClaim = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
