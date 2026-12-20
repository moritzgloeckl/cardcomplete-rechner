// Runs the calculator on a folder of your own statement PDFs from the command line.
// Usage: npm run check -- /path/to/Umsatznachrichten
const fs = require('fs');
const path = require('path');
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
const { pdfToPages, parseStatement, computeClaim } = require('../src/core.js');

const dir = process.argv[2];
if (!dir) {
  console.error('Usage: npm run check -- /path/to/Umsatznachrichten');
  process.exit(1);
}

const eur = cents => (cents / 100).toFixed(2).replace('.', ',') + ' €';

(async () => {
  const statements = [];
  for (const file of fs.readdirSync(dir).filter(f => /\.pdf$/i.test(f)).sort()) {
    const pages = await pdfToPages(pdfjs, new Uint8Array(fs.readFileSync(path.join(dir, file))));
    const s = parseStatement(pages);
    if (s.error) console.log(`übersprungen: ${file} (${s.error})`);
    else statements.push({ ...s, file });
  }
  if (!statements.length) {
    console.log('Keine card complete-Umsatznachricht gefunden.');
    return;
  }

  const claim = computeClaim(statements);
  for (const c of claim.cards) {
    console.log(`\n${c.cardType} · ${c.account}`);
    console.log(`  Umsatznachrichten: ${c.statements.length} (${c.statements[0]} bis ${c.statements[c.statements.length - 1]})`);
    console.log(`  Fremdwährungsumsätze: ${c.n}, Bearbeitungsentgelt: ${eur(c.fee)}`);
    if (c.euro.length) console.log(`  nicht dabei: ${eur(c.euroFee)} auf ${c.euro.length} Euro-Zahlungen außerhalb der EU`);
    if (c.early.length) console.log(`  nicht dabei: ${eur(c.earlyFee)} vor dem ${c.cutoff}`);
    if (c.gaps.length) console.log(`  keine Umsatznachricht für: ${c.gaps.join(', ')}`);
    for (const w of c.warnings) console.log(`  nicht lesbar (${w.file}): ${w.line}`);
  }
  if (claim.dupes.length) console.log(`\n${claim.dupes.length} doppelte Dateien ignoriert`);
  console.log(`\nSumme laut Einigung: ${eur(claim.fee)}`);
})();
