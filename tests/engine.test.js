// Run: node --test tests/*.test.js
const test = require('node:test'),
  assert = require('node:assert'),
  fs = require('fs'),
  path = require('path'),
  vm = require('vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const { Puppet, KITS } = vm.runInNewContext(
  read('earcut.min.js') + ';\n' + read('engine.js') + ';\n' + read('kits.js') + ';({ Puppet, KITS })',
  { TextEncoder, console },
);

// draw black boxes [x, y, w, h] on white
function picture(boxes, width = 400, height = 400) {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const [x, y, w, h] of boxes)
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) data.fill(0, (j * width + i) * 4, (j * width + i) * 4 + 3);
  return { data, width, height };
}
function convert(boxes, options) {
  const src = Puppet.findInk(picture(boxes)),
    all = Puppet.findFigures(src);
  return { count: all.figs.length, built: Puppet.build(Puppet.crop(src, all, all.figs[0]), options) };
}
// reads an STL: every edge must be shared by two triangles facing opposite ways, and all triangles must be connected
function inspect(stl) {
  const d = new DataView(stl.buffer),
    n = d.getUint32(80, true),
    ids = new Map(),
    parent = [],
    edges = new Map();
  const root = i => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  for (let t = 0; t < n; t++) {
    const v = [0, 1, 2].map(k => {
      const p = [0, 1, 2].map(a => d.getFloat32(96 + t * 50 + k * 12 + a * 4, true)).join();
      if (!ids.has(p)) {
        ids.set(p, parent.length);
        parent.push(parent.length);
      }
      return ids.get(p);
    });
    for (let k = 0; k < 3; k++) {
      const a = v[k],
        b = v[(k + 1) % 3];
      parent[root(a)] = root(b);
      edges.set(a + '>' + b, (edges.get(a + '>' + b) || 0) + 1);
    }
  }
  let open = 0;
  for (const [e, c] of edges) {
    const [a, b] = e.split('>');
    if (edges.get(b + '>' + a) !== c) open++;
  }
  return { open, solids: new Set(parent.map((_, i) => root(i))).size };
}
const man = [
  [150, 50, 100, 120],
  [150, 173, 100, 150],
]; // one body cut in two by a belt

test('joins a figure cut in two by a belt', () => {
  const { count, built } = convert(man);
  assert.equal(count, 1);
  assert.equal(built.solidPieces, 1);
  assert.ok(built.note.bridges > 0);
});
test('separates figures that stand apart', () =>
  assert.equal(
    convert([
      [20, 50, 80, 200],
      [250, 50, 80, 200],
    ]).count,
    2,
  ));
test('makes the puppet the size that was asked for', () =>
  assert.ok(Math.abs(convert(man, { size: 120, holder: 'none' }).built.height - 120) < 1));
test('thickens parts too thin to print', () =>
  assert.ok(
    convert(
      [
        [150, 50, 100, 200],
        [250, 100, 100, 1],
      ],
      { minWidth: 3 },
    ).built.note.thickened > 0,
  ));
for (const holder of ['slot', 'strip', 'none'])
  test('STL is one closed solid, holder: ' + holder, () =>
    assert.deepEqual(inspect(Puppet.stl(convert(man, { holder }).built)), { open: 0, solids: 1 }),
  );
test('a blank picture gives no figures', () =>
  assert.equal(Puppet.findFigures(Puppet.findInk(picture([]))).figs.length, 0));
test('every line in every story uses puppets that exist', () => {
  for (const k of KITS)
    for (const s of k.scenes)
      for (const u of s.use)
        assert.ok(
          k.puppets.some(p => p.id === u),
          k.id + ': ' + u,
        );
});
