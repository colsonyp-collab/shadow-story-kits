{
  const $ = id => document.getElementById(id),
    esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`),
    by = (id, k = kit) => k.puppets.find(p => p.id === id);
  let kit = KITS[0];
  const pause = () => new Promise(r => setTimeout(r, 30));

  // ---------- saving files: a normal download on your own site, the viewer's save box inside Claude ----------
  async function save(filename, data, say) {
    try {
      if (window.claude?.use) {
        const d = await window.claude.use('downloads');
        if (!d) return say('Downloads are not available in this view.');
        await d.save({ filename, data });
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([data]));
        a.download = filename;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
      say(filename + ' is ready.');
    } catch (e) {
      say(
        e?.code === 'declined' ? 'Not saved.' : 'That file could not be saved here. Try again in a moment.',
      );
    }
  }

  // ---------- pictures to pixels ----------
  function pixels(draw, w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    draw(g, w, h);
    return g.getImageData(0, 0, w, h);
  }
  const outline = p => {
    const k = 1000 / Math.max(p.w, p.h),
      W = Math.ceil(p.w * k) + 20,
      H = Math.ceil(p.h * k) + 20;
    return pixels(
      g => {
        g.translate(10, 10);
        g.scale(k, k);
        g.fill(new Path2D(p.d), 'evenodd');
      },
      W,
      H,
    );
  };
  function whole(img) {
    const src = Puppet.findInk(img),
      { ink, w, h } = src;
    let ax = w,
      ay = h,
      bx = 0,
      by = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (ink[y * w + x] > 0.5) {
          ax = Math.min(ax, x);
          bx = Math.max(bx, x);
          ay = Math.min(ay, y);
          by = Math.max(by, y);
        }
    return { ink, w, h, ax, ay, bw: bx - ax + 1, bh: by - ay + 1 };
  }
  const make = (p, holder) => Puppet.build(whole(outline(p)), { size: p.h, holder, minWidth: 0 });

  // ---------- the kit ----------
  const note = v => (kit.verses ? `<span>${v ? 'verse ' + v : 'added'}</span>` : '');
  const added = v => (kit.verses && !v ? 'add' : '');
  function showKit() {
    $('ktitle').textContent = kit.title;
    $('kmeta').textContent =
      `${kit.ref}. About ${kit.minutes} minutes, ${kit.puppets.length} puppets, ${kit.scenes.length} scenes. ${kit.source}`;
    $('checknote').hidden = !kit.verses;
    [...$('picker').children].forEach((b, i) => b.setAttribute('aria-pressed', KITS[i] === kit));
    $('kitmsg').textContent = '';
    const drawing = p =>
      `<svg viewBox="0 0 ${p.w} ${p.h}" aria-hidden="true"><path fill-rule="evenodd" d="${p.d}"/></svg>`;
    $('cast').innerHTML = kit.puppets
      .map(
        p =>
          `<li>${drawing(p)}<b>${esc(p.name)}<small>${Math.round(p.w)} × ${Math.round(p.h)} mm</small></b><span class="row"><button data-stl="${p.id}" aria-label="${esc(p.name)}, STL">STL</button><button data-pdf="${p.id}" aria-label="${esc(p.name)}, PDF">PDF</button></span></li>`,
      )
      .join('');
    $('scenes').innerHTML = kit.scenes
      .map(
        s =>
          `<article><h3>${esc(s.title)}</h3><p class="cue">${s.use.length ? '<b>Puppets:</b> ' + s.use.map(u => esc(by(u).name)).join(', ') + '. ' : ''}${esc(s.light)}</p><dl>${s.lines.map(([v, who, t]) => `<div class="${added(v)}"><dt>${esc(who)} ${note(v)}</dt><dd>${esc(t)}</dd></div>`).join('')}</dl></article>`,
      )
      .join('');
  }
  $('picker').innerHTML = KITS.map(k => `<button class="alt">${esc(k.title)}</button>`).join('');
  [...$('picker').children].forEach(
    (b, i) =>
      (b.onclick = () => {
        kit = KITS[i];
        showKit();
      }),
  );
  showKit();
  const scriptPage = () =>
    `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>${esc(kit.title)} script</title><style>body{font:15pt/1.5 Verdana,sans-serif;max-width:44em;margin:2em auto;padding:0 1em}h2{margin:1.6em 0 .3em}section{break-inside:avoid}.cue{background:#eee;padding:.6em}span{color:#555;font-size:.8em}.add{font-style:italic}</style><h1>${esc(kit.title)}</h1><p>${esc(kit.ref)}. ${esc(kit.source)}${kit.verses ? ' Lines in italics were added for the stage.' : ''}</p>` +
    kit.scenes
      .map(
        s =>
          `<section><h2>${esc(s.title)}</h2><p class="cue">${s.use.length ? 'Puppets: ' + s.use.map(u => esc(by(u).name)).join(', ') + '. ' : ''}${esc(s.light)}</p>${s.lines.map(([v, w, t]) => `<p class="${added(v)}"><b>${esc(w)}</b> ${note(v)}<br>${esc(t)}</p>`).join('')}</section>`,
      )
      .join('') +
    '</html>';
  const kitSay = t => ($('kitmsg').textContent = t);
  async function busy(btn, fn) {
    btn.disabled = true;
    try {
      await fn();
    } catch (e) {
      console.error(e);
      kitSay('Something went wrong while making that file.');
    }
    btn.disabled = false;
  }
  $('cast').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    busy(b, async () => {
      const p = by(b.dataset.stl || b.dataset.pdf);
      kitSay('Making ' + p.name + '…');
      await pause();
      if (b.dataset.stl) await save(p.id + '.stl', Puppet.stl(make(p, 'slot')), kitSay);
      else await save(p.id + '.pdf', Puppet.pdf([{ name: p.name, b: make(p, 'none') }]), kitSay);
    });
  });
  const cards = async () => {
    const l = [];
    for (const p of kit.puppets) {
      kitSay('Preparing ' + p.name + '…');
      await pause();
      l.push({ name: p.name, b: make(p, 'none') });
    }
    return Puppet.pdf(l);
  };
  $('kitcard').onclick = e =>
    busy(e.target, async () => save(kit.id + '-cut-outs.pdf', await cards(), kitSay));
  $('kitscript').onclick = () => save(kit.id + '-script.html', scriptPage(), kitSay);
  $('kitall').onclick = e =>
    busy(e.target, async () => {
      const files = [
        { name: 'script.html', data: scriptPage() },
        {
          name: 'read-me.txt',
          data: `${kit.title} (${kit.ref})\n\nprint/     one STL per puppet, for 3D printing. PLA, no supports, flat side down.\n           The socket on the back takes a 3 mm skewer.\ncut-outs.pdf   the same puppets to cut from card. Print at 100 percent.\nscript.html    open in a browser to read or print.\n`,
        },
      ];
      for (const p of kit.puppets) {
        kitSay('Making ' + p.name + '…');
        await pause();
        files.push({ name: `print/${p.id}.stl`, data: Puppet.stl(make(p, 'slot')) });
      }
      files.push({ name: 'cut-outs.pdf', data: await cards() });
      await save(kit.id + '-kit.zip', Puppet.zip(files), kitSay);
    });

  // ---------- the scene on the first screen ----------
  $('stage').insertAdjacentHTML(
    'beforeend',
    KITS[0].hero
      .map(([id, x, y, k]) => {
        const p = by(id);
        return `<path fill="#1c0a0c" fill-rule="evenodd" transform="translate(${x} ${y - p.h * k}) scale(${k})" d="${p.d}"/>`;
      })
      .join(''),
  );

  // ---------- the converter ----------
  const nums = ['size', 'stick', 'holderX', 'closeGap', 'thick', 'minWidth', 'bridge'],
    units = { size: ' mm', stick: ' mm', closeGap: ' mm', thick: ' mm', minWidth: ' mm', bridge: ' mm' };
  const ids = [...nums, 'holder', 'loose', 'mode', 'sens', 'gap', 'fillHoles', 'repairs'],
    first = {};
  for (const i of ids) first[i] = $(i).type === 'checkbox' ? $(i).checked : $(i).value;
  let batch = [];
  let img = null,
    src = null,
    found = null,
    sel = 0,
    built = null,
    name = 'puppet',
    joining = false,
    timer = 0;
  const say = t => ($('msg').textContent = t);
  const opts = fig => {
    const o = {
      holder: $('holder').value,
      loose: $('loose').value,
      fillHoles: $('fillHoles').checked,
      sizeBy: fig.bw > fig.bh ? 'width' : 'height',
    };
    for (const n of nums) o[n] = +$(n).value;
    return o;
  };
  const buildFig = (i, extra) => {
    const c = Puppet.crop(src, found, found.figs[i]);
    return Puppet.build(c, { ...opts(c), ...extra });
  };
  const labels = () => {
    for (const n in units) $('o-' + n).textContent = $(n).value + units[n];
    $('stickrow').hidden = $('holder').value !== 'slot';
    $('stickrow').style.display = $('stickrow').hidden ? 'none' : '';
  };

  function look() {
    // find the figures again
    if (!img) return;
    src = Puppet.findInk(img, { mode: $('mode').value, sens: +$('sens').value });
    found = Puppet.findFigures(src, +$('gap').value);
    sel = 0;
    built = null;
    thumbs();
    refresh();
  }
  function thumbs() {
    const box = $('thumbs');
    box.replaceChildren();
    joining = false;
    $('join').textContent = 'Join with another figure';
    $('join').hidden = found.figs.length < 2;
    $('join').style.display = found.figs.length < 2 ? 'none' : '';
    $('dall').style.display = found.figs.length < 2 ? 'none' : '';
    found.figs.forEach((f, i) => {
      const c = Puppet.crop(src, found, f),
        k = 60 / Math.max(c.bw, c.bh),
        cv = document.createElement('canvas');
      cv.width = c.w;
      cv.height = c.h;
      const g = cv.getContext('2d'),
        d = g.createImageData(c.w, c.h);
      for (let j = 0; j < c.ink.length; j++) {
        d.data[j * 4] = 42;
        d.data[j * 4 + 1] = 10;
        d.data[j * 4 + 2] = 18;
        d.data[j * 4 + 3] = c.ink[j] > 0.5 ? 255 : 0;
      }
      g.putImageData(d, 0, 0);
      const t = document.createElement('canvas');
      t.width = Math.max(1, c.w * k * 2);
      t.height = Math.max(1, c.h * k * 2);
      t.style.width = t.width / 2 + 'px';
      t.getContext('2d').drawImage(cv, 0, 0, t.width, t.height);
      const b = document.createElement('button');
      b.setAttribute('aria-label', 'Figure ' + (i + 1));
      b.setAttribute('aria-pressed', i === sel);
      b.append(t);
      b.onclick = () => pick(i);
      box.append(b);
    });
  }
  function pick(i) {
    if (joining && i !== sel) {
      const a = found.figs[sel],
        b = found.figs[i];
      found.figs = found.figs.filter(f => f !== b).map(f => (f === a ? Puppet.joinFigs(a, b) : f));
      sel = found.figs.findIndex(f => f.ids[0] === a.ids[0]);
      thumbs();
      say('Joined.');
      return refresh();
    }
    sel = i;
    [...$('thumbs').children].forEach((b, j) => b.setAttribute('aria-pressed', j === i));
    refresh();
  }
  function refresh() {
    clearTimeout(timer);
    labels();
    timer = setTimeout(show, 60);
  }
  function show() {
    if (!found) return;
    const files = ['dstl', 'dall', 'dpdf', 'dsvg'];
    if (!found.figs.length) {
      built = null;
      files.forEach(f => ($(f).disabled = true));
      $('info').textContent =
        'No figure found. Try "Only the dark parts" or change the sensitivity under More settings.';
      $('view').width = $('view').width;
      return;
    }
    files.forEach(f => ($(f).disabled = false));
    built = buildFig(sel);
    paint();
    const b = built,
      n = b.note,
      out = [
        `${Math.round(b.width)} × ${Math.round(b.height)} mm`,
        b.solidPieces === 1 ? 'One solid piece' : b.solidPieces + ' separate pieces: widen the bridges',
      ];
    const bits = $('repairs').checked
      ? [
          [n.bridges, '#f26a00', `${n.bridges} ${n.bridges === 1 ? 'bridge' : 'bridges'} added`],
          [n.thickened > 1, '#2f6bff', 'Thin parts strengthened'],
          [$('holder').value !== 'none', '#0a8f52', 'Holder'],
        ]
      : [];
    const big = Math.max(b.width, b.height),
      small = Math.min(b.width, b.height);
    if (big > 256 || small > 256)
      out.push(
        'Too big for a 256 mm plate: make it smaller' +
          ($('holder').value === 'strip' ? ' or choose the skewer socket' : ''),
      );
    $('info').innerHTML =
      out.map(t => `<b>${t}</b>`).join('') +
      bits
        .filter(x => x[0])
        .map(([, c, t]) => `<span class="key"><i style="background:${c}"></i>${t}</span>`)
        .join('');
  }
  function paint() {
    const b = built,
      v = $('view'),
      on = $('repairs').checked,
      P = [
        [0, 0, 0, 0],
        [28, 10, 12, 255],
        [47, 107, 255, 255],
        [242, 106, 0, 255],
        [10, 143, 82, 255],
      ];
    v.width = b.gw;
    v.height = b.gh;
    const g = v.getContext('2d'),
      d = g.createImageData(b.gw, b.gh);
    for (let i = 0; i < b.kind.length; i++) if (b.kind[i]) d.data.set(P[on ? b.kind[i] : 1], i * 4);
    g.putImageData(d, 0, 0);
    if (b.rails && on) {
      const { gx, gy, w, len, wall } = b.rails,
        s = b.s;
      g.fillStyle = '#0a8f52';
      g.fillRect(gx * s, gy * s, wall * s, len * s);
      g.fillRect((gx + w - wall) * s, gy * s, wall * s, len * s);
      g.fillRect(gx * s, gy * s, w * s, wall * s);
    }
  }
  const baseName = file =>
    file.name
      .replace(/\.[^.]*$/, '')
      .replace(/[^\p{L}\p{N} _-]+/gu, '-')
      .slice(0, 60) || 'puppet';
  async function readPicture(file) {
    const isSvg = /svg/.test(file.type) || /\.svg$/i.test(file.name);
    const url = URL.createObjectURL(isSvg ? new Blob([file], { type: 'image/svg+xml' }) : file),
      im = new Image();
    try {
      await new Promise((ok, fail) => {
        im.onload = ok;
        im.onerror = fail;
        im.src = url;
      });
      let w = im.naturalWidth || 1000,
        h = im.naturalHeight || 1000;
      const k = isSvg ? 2600 / Math.max(w, h) : Math.min(1, 2600 / Math.max(w, h));
      w = Math.max(1, Math.round(w * k));
      h = Math.max(1, Math.round(h * k));
      return pixels(g => g.drawImage(im, 0, 0, w, h), w, h);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  async function open(file) {
    if (!file) return;
    say('Reading the picture…');
    try {
      img = await readPicture(file);
      name = baseName(file);
      await pause();
      look();
      say(found.figs.length > 1 ? `Found ${found.figs.length} figures. Pick one above to check it.` : '');
    } catch (e) {
      console.error(e);
      clearPicture();
      say('That picture could not be opened. Try a PNG, JPG or SVG.');
    }
  }
  // leave nothing of the last puppet behind, so it cannot be downloaded by mistake
  function clearPicture() {
    clearTimeout(timer);
    img = src = found = built = null;
    $('thumbs').replaceChildren();
    $('info').textContent = '';
    $('view').width = $('view').width;
    for (const id of ['dstl', 'dall', 'dpdf', 'dsvg']) $(id).disabled = true;
  }

  // ---------- many pictures at once ----------
  function take(files) {
    files = [...files];
    if (!files.length) return;
    batch = files.length > 1 ? files : [];
    $('batch').hidden = !batch.length;
    $('batchmsg').textContent = '';
    $('batchtitle').textContent = `${batch.length} pictures ready`;
    $('batchlist').replaceChildren(
      ...batch.map(f => {
        const li = document.createElement('li'),
          b = document.createElement('button'),
          s = document.createElement('span');
        b.className = 'alt';
        b.textContent = f.name;
        b.onclick = () => open(f);
        li.append(b, s);
        return li;
      }),
    );
    open(files[0]);
  }
  async function convertAll(kind) {
    const out = [],
      cut = [],
      used = new Set(),
      mode = $('mode').value,
      sens = +$('sens').value,
      gap = +$('gap').value;
    let failed = 0,
      count = 0;
    for (const [i, file] of batch.entries()) {
      const mark = t => ($('batchlist').children[i].lastChild.textContent = t);
      $('batchmsg').textContent = `Converting ${i + 1} of ${batch.length}…`;
      mark('Working…');
      await pause();
      try {
        const ink = Puppet.findInk(await readPicture(file), { mode, sens }),
          all = Puppet.findFigures(ink, gap);
        if (!all.figs.length) throw new Error('No figure found');
        let base = baseName(file),
          n = 2;
        while (used.has(base.toLowerCase())) base = baseName(file) + '-' + n++;
        used.add(base.toLowerCase());
        const made = [];
        for (const [j, f] of all.figs.entries()) {
          const c = Puppet.crop(ink, all, f),
            title = base + (all.figs.length > 1 ? '-' + (j + 1) : '');
          const b = Puppet.build(c, { ...opts(c), ...(kind === 'pdf' ? { holder: 'none' } : {}) });
          if (kind === 'pdf')
            made.push({ name: title, b: { polys: b.polys, width: b.width, height: b.height } });
          else made.push({ name: title + '.stl', data: Puppet.stl(b) });
          await pause();
        }
        (kind === 'pdf' ? cut : out).push(...made);
        count += made.length;
        mark(made.length === 1 ? '1 puppet' : made.length + ' puppets');
      } catch (e) {
        console.error(e);
        failed++;
        mark('Could not be converted');
      }
    }
    const tell = t =>
      ($('batchmsg').textContent =
        t + (failed ? ` ${failed} of ${batch.length} pictures could not be converted.` : ''));
    if (!count) return tell('No puppets were made.');
    if (kind === 'pdf') await save('puppets-cut-outs.pdf', Puppet.pdf(cut), tell);
    else await save('puppets.zip', Puppet.zip(out), tell);
  }
  for (const [id, kind] of [
    ['bstl', 'stl'],
    ['bpdf', 'pdf'],
  ])
    $(id).onclick = async () => {
      $('bstl').disabled = $('bpdf').disabled = true;
      try {
        await convertAll(kind);
      } catch (e) {
        console.error(e);
        $('batchmsg').textContent = 'Something went wrong while making that file.';
      }
      $('bstl').disabled = $('bpdf').disabled = false;
    };
  $('file').onchange = e => {
    take(e.target.files);
    e.target.value = '';
  };
  for (const t of ['dragover', 'dragleave', 'drop'])
    $('converter').addEventListener(t, e => {
      e.preventDefault();
      $('drop').classList.toggle('over', t === 'dragover');
      if (t === 'drop') take(e.dataTransfer.files);
    });
  addEventListener('paste', e => {
    const f = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/'));
    if (f) take([f]);
  });
  const keep = () => {
    try {
      localStorage.setItem(
        'puppet-settings',
        JSON.stringify(
          Object.fromEntries(ids.map(i => [i, $(i).type === 'checkbox' ? $(i).checked : $(i).value])),
        ),
      );
    } catch {}
  };
  const put = o => {
    for (const i of ids)
      if (i in o) {
        if ($(i).type === 'checkbox') $(i).checked = !!o[i];
        else $(i).value = o[i];
      }
  };
  for (const i of ids)
    $(i).addEventListener('input', () => {
      keep();
      labels();
      if (['mode', 'sens', 'gap'].includes(i)) {
        clearTimeout(timer);
        timer = setTimeout(look, 200);
      } else if (i === 'repairs') {
        if (built) show();
      } else refresh();
    });
  $('reset').onclick = () => {
    put(first);
    keep();
    labels();
    look();
    say('Settings are back to normal.');
  };
  $('join').onclick = () => {
    joining = !joining;
    $('join').textContent = joining ? 'Now pick the other figure' : 'Join with another figure';
  };
  const fname = i => name + (found.figs.length > 1 ? '-' + (i + 1) : ''),
    work = (btn, fn) => async () => {
      btn.disabled = true;
      say('Working…');
      await pause();
      try {
        clearTimeout(timer);
        await fn();
      } catch (e) {
        console.error(e);
        say('Something went wrong while making that file.');
      }
      btn.disabled = false;
    };
  $('dstl').onclick = work($('dstl'), () =>
    save(fname(sel) + '.stl', Puppet.stl((built = buildFig(sel))), say),
  );
  $('dsvg').onclick = work($('dsvg'), () =>
    save(
      fname(sel) + '.svg',
      Puppet.svg(buildFig(sel, { holder: $('holder').value === 'strip' ? 'strip' : 'none' })),
      say,
    ),
  );
  $('dpdf').onclick = work($('dpdf'), () =>
    save(fname(sel) + '.pdf', Puppet.pdf([{ name: fname(sel), b: buildFig(sel, { holder: 'none' }) }]), say),
  );
  $('dall').onclick = work($('dall'), async () => {
    const l = [];
    for (let i = 0; i < found.figs.length; i++) {
      say(`Making ${i + 1} of ${found.figs.length}…`);
      await pause();
      l.push({ name: fname(i) + '.stl', data: Puppet.stl(buildFig(i)) });
    }
    await save(name + '-puppets.zip', Puppet.zip(l), say);
  });

  // start with three kit puppets loaded, so every control does something straight away
  try {
    put(JSON.parse(localStorage.getItem('puppet-settings')) || {});
  } catch {}
  labels();
  name = 'sample';
  img = pixels(
    g => {
      let x = 20;
      for (const id of ['traveler', 'robber', 'innkeeper']) {
        const p = by(id),
          k = 560 / Math.max(p.w, p.h);
        g.setTransform(k, 0, 0, k, x, 20 + 560 - p.h * k);
        g.fill(new Path2D(p.d), 'evenodd');
        x += p.w * k + 70;
      }
    },
    1720,
    600,
  );
  look();
}
