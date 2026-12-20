// Builds index.html: inlines pdf.js, its worker and src/core.js into src/page.html,
// so the page is a single file that works offline and loads nothing from the network.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

let html = read('src/page.html');
const parts = {
  '/*PDFJS*/': read('node_modules/pdfjs-dist/build/pdf.min.js'),
  '/*WORKER*/': read('node_modules/pdfjs-dist/build/pdf.worker.min.js'),
  '/*CORE*/': read('src/core.js'),
};

for (const [marker, code] of Object.entries(parts)) {
  if (html.split(marker).length !== 2) throw new Error(`${marker} must appear exactly once in src/page.html`);
  // these sequences would end or confuse the inline <script> element
  if (/<\/script|<!--/i.test(code)) throw new Error(`code for ${marker} cannot be inlined safely`);
  // function form, so "$&" and friends inside the code are not treated as replacement patterns
  html = html.replace(marker, () => code);
}

fs.writeFileSync(path.join(root, 'index.html'), html);
console.log(`index.html written (${(Buffer.byteLength(html) / 1e6).toFixed(2)} MB)`);
