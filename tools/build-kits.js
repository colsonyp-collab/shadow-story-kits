// Turns the pictures in art/ into the puppet outlines in kits.js, using the site's own converter.
// Run: node tools/build-kits.js   (needs Playwright, because pictures are read by a browser)
const fs = require('fs'),
  path = require('path'),
  root = path.join(__dirname, '..');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
(async () => {
  const browser = await chromium.launch(),
    page = await browser.newPage();
  for (const f of ['earcut.min.js', 'engine.js']) await page.addScriptTag({ path: path.join(root, f) });
  const order = ['good-samaritan', 'noah-and-the-dove', 'tortoise-and-hare'],
    kits = [];
  for (const id of order) {
    const kit = JSON.parse(fs.readFileSync(path.join(root, 'stories', id + '.json'), 'utf8'));
    for (const p of kit.puppets) {
      const type = p.art.endsWith('.svg') ? 'image/svg+xml' : 'image/png';
      const url = `data:${type};base64,` + fs.readFileSync(path.join(root, p.art)).toString('base64');
      const made = await page.evaluate(
        async ({ url, by, mm }) => {
          const im = new Image();
          im.src = url;
          await im.decode();
          const k = 2200 / Math.max(im.width, im.height),
            c = document.createElement('canvas');
          c.width = im.width * k;
          c.height = im.height * k;
          const g = c.getContext('2d');
          g.drawImage(im, 0, 0, c.width, c.height);
          const src = Puppet.findInk(g.getImageData(0, 0, c.width, c.height)),
            all = Puppet.findFigures(src, 5);
          const fig = all.figs.reduce((a, b) => Puppet.joinFigs(a, b)),
            b = Puppet.build(Puppet.crop(src, all, fig), { sizeBy: by, size: mm, holder: 'none' });
          const r = v => +v.toFixed(1),
            d = b.polys
              .flatMap(q => [q.out, ...q.holes])
              .map(l => 'M' + l.map(([x, y]) => r(x) + ' ' + r(b.height - y)).join('L') + 'Z')
              .join('');
          return { w: r(b.width), h: r(b.height), d, pieces: b.solidPieces, bridges: b.note.bridges };
        },
        { url, by: p.by, mm: p.mm },
      );
      console.log(id, p.id, made.w + ' x ' + made.h + ' mm', 'pieces', made.pieces, 'bridges', made.bridges);
      if (made.pieces !== 1) throw new Error(p.id + ' is not one piece');
      Object.assign(p, { w: made.w, h: made.h, d: made.d });
      delete p.by;
      delete p.mm;
      delete p.art;
    }
    kits.push(kit);
  }
  fs.writeFileSync(
    path.join(root, 'kits.js'),
    '// Made by tools/build-kits.js from stories/ and art/. Edit those, not this file.\nconst KITS = ' +
      JSON.stringify(kits, null, 1) +
      ';\n',
  );
  await browser.close();
})();
