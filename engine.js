/* Shadow puppet engine: picture -> printable outline -> STL / SVG / PDF.
   Runs entirely in the browser. No AI and no server. Needs earcut.min.js. */
const Puppet = (() => {
  // ---------- distance transform (Felzenszwalb): squared distance to the nearest pixel where src is 1 ----------
  function edt(src, w, h) {
    const INF = 1e12,
      out = new Float32Array(w * h),
      n = Math.max(w, h);
    const f = new Float64Array(n),
      d = new Float64Array(n),
      v = new Int32Array(n),
      z = new Float64Array(n + 1);
    const line = len => {
      let k = 0;
      v[0] = 0;
      z[0] = -INF;
      z[1] = INF;
      for (let q = 1; q < len; q++) {
        let s;
        do {
          const r = v[k];
          s = (f[q] + q * q - f[r] - r * r) / (2 * (q - r));
        } while (s <= z[k] && --k > -1);
        k++;
        v[k] = q;
        z[k] = s;
        z[k + 1] = INF;
      }
      k = 0;
      for (let q = 0; q < len; q++) {
        while (z[k + 1] < q) k++;
        const t = q - v[k];
        d[q] = t * t + f[v[k]];
      }
    };
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) f[y] = src[y * w + x] ? 0 : 1e9;
      line(h);
      for (let y = 0; y < h; y++) out[y * w + x] = d[y];
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) f[x] = out[y * w + x];
      line(w);
      for (let x = 0; x < w; x++) out[y * w + x] = d[x];
    }
    return out;
  }
  const within = (m, w, h, r) => {
    const d = edt(m, w, h),
      o = new Uint8Array(w * h),
      r2 = r * r;
    for (let i = 0; i < o.length; i++) o[i] = d[i] <= r2 ? 1 : 0;
    return o;
  };
  const invert = m => {
    const o = new Uint8Array(m.length);
    for (let i = 0; i < o.length; i++) o[i] = m[i] ? 0 : 1;
    return o;
  };

  // ---------- connected pieces (edge neighbours only, to match how outlines are traced) ----------
  function label(m, w, h) {
    const lab = new Int32Array(w * h),
      st = [],
      info = [null];
    for (let i = 0; i < m.length; i++) {
      if (!m[i] || lab[i]) continue;
      const id = info.length,
        c = { id, area: 0, x0: w, y0: h, x1: 0, y1: 0 };
      lab[i] = id;
      st.push(i);
      while (st.length) {
        const p = st.pop(),
          x = p % w,
          y = (p - x) / w;
        c.area++;
        if (x < c.x0) c.x0 = x;
        if (x > c.x1) c.x1 = x;
        if (y < c.y0) c.y0 = y;
        if (y > c.y1) c.y1 = y;
        if (x > 0 && m[p - 1] && !lab[p - 1]) {
          lab[p - 1] = id;
          st.push(p - 1);
        }
        if (x < w - 1 && m[p + 1] && !lab[p + 1]) {
          lab[p + 1] = id;
          st.push(p + 1);
        }
        if (y > 0 && m[p - w] && !lab[p - w]) {
          lab[p - w] = id;
          st.push(p - w);
        }
        if (y < h - 1 && m[p + w] && !lab[p + w]) {
          lab[p + w] = id;
          st.push(p + w);
        }
      }
      info.push(c);
    }
    return { lab, info };
  }

  // ---------- 1. which pixels are puppet? returns 0..1 per pixel, 0.5 is the edge ----------
  function findInk({ data, width: w, height: h }, { mode = 'auto', sens = 1 } = {}) {
    const n = w * h,
      ink = new Float32Array(n),
      cnt = {},
      border = [];
    for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
    for (let y = 0; y < h; y++) border.push(y * w, y * w + w - 1);
    let clear = 0;
    for (const i of border) {
      const p = i * 4;
      if (data[p + 3] < 128) {
        clear++;
        continue;
      }
      const k = (data[p] >> 3) + ',' + (data[p + 1] >> 3) + ',' + (data[p + 2] >> 3),
        c = cnt[k] || (cnt[k] = [0, 0, 0, 0]);
      c[0]++;
      c[1] += data[p];
      c[2] += data[p + 1];
      c[3] += data[p + 2];
    }
    const transparent = clear > border.length * 0.5;
    if (mode === 'auto') mode = 'solid';
    if (mode === 'dark') {
      const cut = Math.min(0.95, Math.max(0.05, 0.5 / sens));
      for (let i = 0; i < n; i++) {
        const p = i * 4,
          a = data[p + 3] / 255,
          L = 1 - (0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) / 255;
        ink[i] = Math.min(1, (L * a) / (2 * cut));
      }
    } else if (transparent) {
      for (let i = 0; i < n; i++) ink[i] = Math.min(1, (data[i * 4 + 3] / 255) * sens);
    } else {
      const c = Object.values(cnt).sort((a, b) => b[0] - a[0])[0],
        R = c[1] / c[0],
        G = c[2] / c[0],
        B = c[3] / c[0];
      const hist = new Int32Array(450);
      let tot = 0;
      for (let i = 0; i < n; i++) {
        const p = i * 4,
          a = data[p + 3] / 255,
          d = Math.hypot(data[p] - R, data[p + 1] - G, data[p + 2] - B) * a;
        ink[i] = d;
        if (d > 30) {
          hist[d | 0]++;
          tot++;
        }
      }
      let k = 30,
        s = 0;
      while (k < 449 && s < tot * 0.1) s += hist[k++];
      const T = Math.max(20, k * 0.5) / sens;
      for (let i = 0; i < n; i++) ink[i] = Math.min(1, ink[i] / (2 * T));
    }
    return { ink, w, h };
  }

  // ---------- 2. split a sheet into separate figures ----------
  function findFigures(src, gap = 1) {
    const { ink, w, h } = src,
      f = Math.max(1, Math.ceil(Math.max(w, h) / 1100)),
      W = Math.ceil(w / f),
      H = Math.ceil(h / f);
    const m = new Uint8Array(W * H);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) if (ink[y * w + x] > 0.5) m[((y / f) | 0) * W + ((x / f) | 0)] = 1;
    const g = (Math.max(W, H) * gap) / 100,
      { lab, info } = label(m, W, H),
      up = info.map((_, i) => i),
      root = i => {
        while (up[i] !== i) i = up[i];
        return i;
      };
    const diag = c => Math.hypot(c.x1 - c.x0 + 1, c.y1 - c.y0 + 1);
    // two pieces belong to one figure when they are close along a real edge (a belt, a headband) or one sits
    // inside the other. Touching at a toe is not enough.
    for (const a of info) {
      if (!a || a.area < 4) continue;
      const r = Math.ceil(g),
        x0 = Math.max(0, a.x0 - r),
        y0 = Math.max(0, a.y0 - r),
        x1 = Math.min(W, a.x1 + r + 1),
        y1 = Math.min(H, a.y1 + r + 1),
        cw = x1 - x0,
        ch = y1 - y0;
      const only = new Uint8Array(cw * ch);
      let others = false;
      for (let y = 0; y < ch; y++)
        for (let x = 0; x < cw; x++) {
          const l = lab[(y + y0) * W + x + x0];
          if (l === a.id) only[y * cw + x] = 1;
          else if (l) others = true;
        }
      if (!others) continue;
      const d = edt(only, cw, ch),
        near = {};
      for (let y = 0; y < ch; y++)
        for (let x = 0; x < cw; x++) {
          const l = lab[(y + y0) * W + x + x0];
          if (!l || l === a.id || d[y * cw + x] > g * g) continue;
          const n = near[l] || (near[l] = { x0: x, y0: y, x1: x, y1: y });
          n.x0 = Math.min(n.x0, x);
          n.x1 = Math.max(n.x1, x);
          n.y0 = Math.min(n.y0, y);
          n.y1 = Math.max(n.y1, y);
        }
      for (const l in near) {
        const b = info[l],
          ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + 1,
          oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + 1,
          small = Math.min((a.x1 - a.x0 + 1) * (a.y1 - a.y0 + 1), (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1));
        if (diag(near[l]) > 0.15 * Math.min(diag(a), diag(b)) || (ox > 0 && oy > 0 && ox * oy > 0.6 * small))
          up[root(a.id)] = root(+l);
      }
    }
    for (let i = 0; i < lab.length; i++) if (lab[i]) lab[i] = root(lab[i]);
    const fig = info.map((c, id) => c && { id, area: 0, x0: W, y0: H, x1: -1, y1: -1 });
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!m[i]) continue;
        const c = fig[lab[i]];
        c.area++;
        c.x0 = Math.min(c.x0, x);
        c.x1 = Math.max(c.x1, x);
        c.y0 = Math.min(c.y0, y);
        c.y1 = Math.max(c.y1, y);
      }
    for (let k = 0; k < 2; k++) {
      const old = lab.slice();
      for (let y = 1; y < H - 1; y++)
        for (let x = 1; x < W - 1; x++) {
          const i = y * W + x;
          if (!old[i]) lab[i] = old[i - 1] || old[i + 1] || old[i - W] || old[i + W];
        }
    } // soft edges travel with their figure
    let list = fig.filter(c => c && c.area > 6).map(c => ({ ...c, ids: [c.id] }));
    if (!list.length) return { figs: [], lab, W, H, f };
    const med = list.reduce((a, c) => Math.max(a, (c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1)), 0);
    const box = c => (c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1),
      big = list.filter(c => box(c) > med * 0.03);
    // loose marks join the nearest real figure, or are dropped as dust
    for (const c of list.filter(c => !big.includes(c))) {
      let best = null,
        bd = 1e9;
      for (const b of big) {
        const dx = Math.max(0, b.x0 - c.x1, c.x0 - b.x1),
          dy = Math.max(0, b.y0 - c.y1, c.y0 - b.y1),
          q = Math.hypot(dx, dy);
        if (q < bd) {
          bd = q;
          best = b;
        }
      }
      if (best && bd < g * 4 && c.area > W * H * 1e-4) Object.assign(best, joinFigs(best, c));
    }
    const rowH = Math.max(...big.map(c => c.y1 - c.y0)) * 0.6;
    big.sort((a, b) => a.y0 - b.y0);
    let row = 0,
      y = big[0].y0;
    for (const c of big) {
      if (c.y0 > y + rowH) {
        row++;
        y = c.y0;
      }
      c.row = row;
    }
    big.sort((a, b) => a.row - b.row || a.x0 - b.x0);
    return { figs: big, lab, W, H, f };
  }
  const joinFigs = (a, b) => ({
    ...a,
    ids: [...a.ids, ...b.ids],
    area: a.area + b.area,
    x0: Math.min(a.x0, b.x0),
    y0: Math.min(a.y0, b.y0),
    x1: Math.max(a.x1, b.x1),
    y1: Math.max(a.y1, b.y1),
  });

  // cut one figure out of the sheet
  function crop(src, found, fig) {
    const { ink, w, h } = src,
      { lab, W, f } = found,
      ids = new Set(fig.ids);
    const x0 = Math.max(0, fig.x0 * f - 2),
      y0 = Math.max(0, fig.y0 * f - 2),
      x1 = Math.min(w, (fig.x1 + 1) * f + 2),
      y1 = Math.min(h, (fig.y1 + 1) * f + 2);
    const cw = x1 - x0,
      ch = y1 - y0,
      o = new Float32Array(cw * ch);
    let ax = cw,
      ay = ch,
      bx = 0,
      by = 0;
    for (let y = 0; y < ch; y++)
      for (let x = 0; x < cw; x++) {
        const X = x + x0,
          Y = y + y0;
        if (!ids.has(lab[((Y / f) | 0) * W + ((X / f) | 0)])) continue;
        const v = (o[y * cw + x] = ink[Y * w + X]);
        if (v > 0.5) {
          if (x < ax) ax = x;
          if (x > bx) bx = x;
          if (y < ay) ay = y;
          if (y > by) by = y;
        }
      }
    return { ink: o, w: cw, h: ch, ax, ay, bw: bx - ax + 1, bh: by - ay + 1 };
  }

  // ---------- 3. repair and add the holder ----------
  const DEFAULTS = {
    size: 150,
    sizeBy: 'height',
    thick: 2,
    minWidth: 2,
    closeGap: 0,
    fillHoles: false,
    loose: 'bridge',
    bridge: 3,
    holder: 'slot',
    holderX: 0,
    stick: 3,
    stripWidth: 10,
    stripLength: 90,
    smooth: 1.2,
  };
  function build(fig, options = {}) {
    const o = { ...DEFAULTS, ...options };
    const mmPerSrc = o.size / (o.sizeBy === 'width' ? fig.bw : fig.bh),
      bw = fig.bw * mmPerSrc,
      bh = fig.bh * mmPerSrc;
    const s = Math.min(10, 1300 / Math.max(bw, bh)); // working pixels per mm
    const strip = o.holder === 'strip' ? o.stripLength : 0,
      pad = Math.ceil((8 + o.minWidth) * s);
    const w = Math.ceil(bw * s) + 2 * pad,
      h = Math.ceil((bh + strip) * s) + 2 * pad,
      k = 1 / (mmPerSrc * s);
    let m = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const sy = (y - pad + 0.5) * k + fig.ay - 0.5,
        iy = Math.floor(sy),
        fy = sy - iy;
      if (iy < 0 || iy >= fig.h - 1) continue;
      for (let x = 0; x < w; x++) {
        const sx = (x - pad + 0.5) * k + fig.ax - 0.5,
          ix = Math.floor(sx),
          fx = sx - ix;
        if (ix < 0 || ix >= fig.w - 1) continue;
        const p = iy * fig.w + ix,
          a = fig.ink;
        if (
          (a[p] * (1 - fx) + a[p + 1] * fx) * (1 - fy) +
            (a[p + fig.w] * (1 - fx) + a[p + fig.w + 1] * fx) * fy >
          0.5
        )
          m[y * w + x] = 1;
      }
    }
    const note = { bridges: 0, pieces: 0, specks: 0, thickened: 0, holes: 0 };
    const kind = new Uint8Array(w * h); // 1 picture, 2 thickened, 3 bridge, 4 holder
    // close white lines
    if (o.closeGap > 0) {
      const r = (o.closeGap * s) / 2 + 0.5;
      m = invert(within(invert(within(m, w, h, r)), w, h, r));
    }
    // drop dust, fill pinholes
    {
      const { lab, info } = label(m, w, h),
        tiny = info.map(c => c && c.area < 3 * s * s);
      if (info.filter(c => c).some(c => !tiny[c.id]))
        for (let i = 0; i < m.length; i++) if (lab[i] && tiny[lab[i]]) m[i] = 0;
      note.specks = tiny.filter(Boolean).length;
    }
    {
      const { lab, info } = label(invert(m), w, h),
        fill = info.map(c => c && c.x0 > 0 && c.y0 > 0 && (o.fillHoles || c.area < 1.2 * s * s));
      for (let i = 0; i < m.length; i++) if (lab[i] && fill[lab[i]]) m[i] = 1;
      note.holes = fill.filter(Boolean).length;
    }
    if (o.loose === 'drop') {
      const { lab, info } = label(m, w, h),
        top = info.filter(Boolean).reduce((a, b) => (a.area > b.area ? a : b)).id;
      for (let i = 0; i < m.length; i++) if (lab[i] !== top) m[i] = 0;
    }
    for (let i = 0; i < m.length; i++) if (m[i]) kind[i] = 1;
    // thicken anything narrower than minWidth
    if (o.minWidth > 0) {
      const r = (o.minWidth * s) / 2,
        d = edt(invert(m), w, h),
        core = new Uint8Array(w * h);
      for (let i = 0; i < d.length; i++) if (d[i] > r * r) core[i] = 1;
      const open = within(core, w, h, r + 0.8),
        thin = new Uint8Array(w * h);
      for (let i = 0; i < m.length; i++) thin[i] = m[i] && !open[i] ? 1 : 0;
      const { lab, info } = label(thin, w, h),
        ridge = new Uint8Array(w * h);
      let any = 0;
      for (let y = 1; y < h - 1; y++)
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          if (!thin[i] || info[lab[i]].area < r * r * 0.9) continue;
          const v = d[i];
          if ((v >= d[i - 1] && v >= d[i + 1]) || (v >= d[i - w] && v >= d[i + w])) {
            ridge[i] = 1;
            any = 1;
          }
        }
      if (any) {
        const g = within(ridge, w, h, r);
        let a = 0;
        for (let i = 0; i < m.length; i++)
          if (g[i] && !m[i]) {
            m[i] = 1;
            kind[i] = 2;
            a++;
          }
        note.thickened = a / s / s;
      }
    }
    // bridge loose pieces to the main body
    {
      const { info } = label(m, w, h);
      note.pieces = info.length - 1;
      if (note.pieces > 1)
        for (const b of planBridges(m, w, h, s)) {
          stamp(b, (o.bridge * s) / 2);
          note.bridges++;
        }
    }
    function stamp([x0, y0, x1, y1], r) {
      const L = Math.hypot(x1 - x0, y1 - y0) || 1,
        ux = (x1 - x0) / L,
        uy = (y1 - y0) / L,
        e = 0.8 * s;
      x0 -= ux * e;
      y0 -= uy * e;
      x1 += ux * e;
      y1 += uy * e;
      const LL = L + 2 * e;
      for (let y = Math.max(0, (Math.min(y0, y1) - r) | 0); y <= Math.min(h - 1, Math.max(y0, y1) + r); y++)
        for (
          let x = Math.max(0, (Math.min(x0, x1) - r) | 0);
          x <= Math.min(w - 1, Math.max(x0, x1) + r);
          x++
        ) {
          const t = Math.max(0, Math.min(LL, (x - x0) * ux + (y - y0) * uy));
          if (Math.hypot(x - x0 - t * ux, y - y0 - t * uy) <= r) {
            const i = y * w + x;
            if (!m[i]) {
              m[i] = 1;
              kind[i] = 3;
            }
          }
        }
    }
    // holder
    let rails = null;
    if (o.holder !== 'none') {
      let cx = 0,
        a = 0;
      for (let y = 0, i = 0; y < h; y++)
        for (let x = 0; x < w; x++, i++)
          if (m[i]) {
            cx += x;
            a++;
          }
      cx /= a || 1;
      const want = Math.max(pad, Math.min(w - pad, cx + (o.holderX * bw * s) / 2)),
        box = (x0, y0, x1, y1) => {
          for (let y = Math.max(1, y0 | 0); y < Math.min(h - 1, y1); y++)
            for (let x = Math.max(1, x0 | 0); x < Math.min(w - 1, x1); x++) {
              const i = y * w + x;
              if (!m[i]) {
                m[i] = 1;
                kind[i] = 4;
              }
            }
        };
      if (o.holder === 'strip') {
        const hw = (o.stripWidth * s) / 2,
          room = o.holderX ? 1 : bw * s * 0.18,
          foot = pad + bh * s;
        let best = null;
        for (let x = want - room; x <= want + room; x += 2) {
          if (x < hw || x > w - hw) continue;
          let y = Math.min(h - 1, (foot + 2 * s) | 0);
          const solid = yy => {
            let c = 0;
            for (let q = -hw; q <= hw; q += 2) if (m[yy * w + ((x + q) | 0)]) c++;
            return c > hw * 0.6;
          };
          while (y > 0 && !solid(y)) y--;
          const cost = foot - y + Math.abs(x - want) * 0.4;
          if (y > 0 && (!best || cost < best.cost)) best = { x, y, cost };
        }
        if (best) box(best.x - hw, best.y - 9 * s, best.x + hw, foot + strip * s);
      } else {
        const gapW = o.stick + 0.35,
          wall = 2.4,
          pw = (gapW + 2 * wall) * s,
          len = Math.max(12, Math.min(26, bh * 0.3)) * s;
        const I = new Int32Array((w + 1) * (h + 1));
        for (let y = 0; y < h; y++) {
          let r = 0;
          for (let x = 0; x < w; x++) {
            r += m[y * w + x];
            I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + r;
          }
        }
        const sum = (x0, y0, x1, y1) =>
          I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0];
        const room = o.holderX ? 2 : bw * s * 0.25;
        let best = null;
        const PW = Math.round(pw),
          PL = Math.round(len);
        for (let y = pad; y + PL < pad + bh * s; y += 3)
          for (let x = Math.max(0, (want - room) | 0); x <= want + room; x += 3) {
            const X = x - (PW >> 1),
              side = X + PW >= w || X < 0;
            if (side) continue;
            const c = sum(X, y, X + PW, y + PL) / (PW * PL),
              score = c * 4 + (0.5 * (y - pad)) / (bh * s) - (Math.abs(x - want) / (bw * s)) * 0.8;
            if (!best || score > best.score) best = { X, y, score, c };
          }
        if (best) {
          const rim = 0.8 * s;
          box(best.X - rim, best.y - rim, best.X + PW + rim, best.y + PL + rim);
          // the rim above keeps the socket inside the outline
          rails = {
            x: best.X / s,
            y: best.y / s,
            w: PW / s,
            len: PL / s,
            wall: (PW / s - gapW) / 2,
            high: o.stick,
          };
        }
      }
    }
    // outline
    const loops = trace(blur(m, w, h, o.smooth), w, h)
      .map(l =>
        simplify(
          l.map(([x, y]) => [x / s, (h - y) / s]),
          0.04,
        ),
      )
      .filter(l => l.length > 3 && Math.abs(area(l)) > 0.6);
    const outs = loops
      .filter(l => area(l) > 0)
      .map(l => ({ out: l, a: area(l), holes: [] }))
      .sort((a, b) => a.a - b.a);
    for (const l of loops)
      if (area(l) < 0) {
        const p = outs.find(p => p.a > -area(l) && inside(l[0], p.out));
        if (p) p.holes.push(l);
      }
    let X0 = 1e9,
      Y0 = 1e9,
      X1 = -1e9,
      Y1 = -1e9;
    for (const p of outs)
      for (const [x, y] of p.out) {
        X0 = Math.min(X0, x);
        X1 = Math.max(X1, x);
        Y0 = Math.min(Y0, y);
        Y1 = Math.max(Y1, y);
      }
    const mv = l => l.map(([x, y]) => [x - X0, y - Y0]);
    for (const p of outs) {
      p.out = mv(p.out);
      p.holes = p.holes.map(mv);
    }
    if (rails) {
      rails.gx = rails.x;
      rails.gy = rails.y;
      rails.x -= X0;
      rails.y = h / s - rails.y - Y0;
    } // y is now the top edge, measured up from the bottom
    return {
      polys: outs,
      width: X1 - X0,
      height: Y1 - Y0,
      thick: o.thick,
      rails,
      note,
      kind,
      gw: w,
      gh: h,
      s,
      solidPieces: outs.length,
    };
  }

  function planBridges(M, w, h, s) {
    const f = Math.max(1, Math.floor(Math.max(w, h) / 420)),
      W = Math.ceil(w / f),
      H = Math.ceil(h / f),
      full = label(M, w, h);
    // anchor bridges a little inside each piece so they do not poke out past the outline
    const L = new Int32Array(W * H),
      depth = edt(invert(M), w, h),
      deep = (1.4 * s) ** 2,
      okay = new Uint8Array(full.info.length);
    for (let i = 0; i < depth.length; i++) if (full.lab[i] && depth[i] > deep) okay[full.lab[i]] = 1;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x,
          v = full.lab[i];
        if (v && (depth[i] > deep || !okay[v])) L[((y / f) | 0) * W + ((x / f) | 0)] = v;
      }
    const left = new Set(full.info.filter(Boolean).map(c => c.id)),
      main = full.info.filter(Boolean).reduce((a, b) => (a.area > b.area ? a : b)).id,
      body = new Uint8Array(W * H),
      out = [];
    const eat = id => {
      left.delete(id);
      for (let i = 0; i < L.length; i++) if (L[i] === id) body[i] = 1;
    };
    eat(main);
    const nearest = (px, py, d) => {
      let b = null,
        bd = 1e9;
      const r = Math.ceil(Math.sqrt(d)) + 1;
      for (let y = Math.max(0, py - r); y <= Math.min(H - 1, py + r); y++)
        for (let x = Math.max(0, px - r); x <= Math.min(W - 1, px + r); x++)
          if (body[y * W + x]) {
            const q = (x - px) ** 2 + (y - py) ** 2;
            if (q < bd) {
              bd = q;
              b = [x, y];
            }
          }
      return b;
    };
    while (left.size) {
      const d = edt(body, W, H);
      let bi = -1;
      for (let i = 0; i < L.length; i++) if (left.has(L[i]) && (bi < 0 || d[i] < d[bi])) bi = i;
      if (bi < 0) break;
      const id = L[bi],
        c = full.info[id],
        lim = Math.max(Math.sqrt(d[bi]) * 2.2, Math.sqrt(d[bi]) + (2.5 * s) / f) ** 2;
      const spots = [bi],
        need = Math.max((7 * s) / f, (0.12 * Math.hypot(c.x1 - c.x0, c.y1 - c.y0)) / f);
      let far = -1,
        fd = need;
      const bx = bi % W,
        by = (bi / W) | 0;
      for (let i = 0; i < L.length; i++)
        if (L[i] === id && d[i] <= lim) {
          const q = Math.hypot((i % W) - bx, ((i / W) | 0) - by);
          if (q > fd) {
            fd = q;
            far = i;
          }
        }
      if (far >= 0) spots.push(far);
      if (far >= 0 && c.area > full.info[main].area * 0.15) {
        let mid = -1,
          md = need;
        for (let i = 0; i < L.length; i++)
          if (L[i] === id && d[i] <= lim) {
            const q = Math.min(
              Math.hypot((i % W) - bx, ((i / W) | 0) - by),
              Math.hypot((i % W) - (far % W), ((i / W) | 0) - ((far / W) | 0)),
            );
            if (q > md) {
              md = q;
              mid = i;
            }
          }
        if (mid >= 0) spots.push(mid);
      }
      for (const i of spots) {
        const x = i % W,
          y = (i / W) | 0,
          n = nearest(x, y, d[i]);
        if (n) out.push([(x + 0.5) * f, (y + 0.5) * f, (n[0] + 0.5) * f, (n[1] + 0.5) * f]);
      }
      eat(id);
    }
    return out;
  }

  // ---------- outline helpers ----------
  function blur(m, w, h, sig) {
    const r = Math.ceil(sig * 2.5),
      g = [];
    let t = 0;
    for (let i = -r; i <= r; i++) {
      const v = Math.exp((-i * i) / (2 * sig * sig));
      g.push(v);
      t += v;
    }
    const a = new Float32Array(w * h),
      b = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = r; x < w - r; x++) {
        let v = 0;
        for (let j = -r; j <= r; j++) if (m[y * w + x + j]) v += g[j + r];
        a[y * w + x] = v / t;
      }
    for (let y = r; y < h - r; y++)
      for (let x = 0; x < w; x++) {
        let v = 0;
        for (let j = -r; j <= r; j++) v += a[(y + j) * w + x] * g[j + r];
        b[y * w + x] = v / t;
      }
    return b;
  }
  // marching squares; solid stays on the left, so outer loops run anticlockwise and holes clockwise
  function trace(f, w, h) {
    const T = 0,
      R = 1,
      B = 2,
      L = 3,
      C = {
        1: [L, T],
        2: [T, R],
        4: [R, B],
        8: [B, L],
        3: [L, R],
        6: [T, B],
        12: [R, L],
        9: [B, T],
        5: [L, T, R, B],
        10: [T, R, B, L],
        14: [T, L],
        13: [R, T],
        11: [B, R],
        7: [L, B],
      };
    const next = new Int32Array(w * h * 2).fill(-1),
      iso = 0.5000001,
      starts = [];
    const edge = (x, y, e) =>
      e === T
        ? 2 * (y * w + x)
        : e === B
          ? 2 * ((y + 1) * w + x)
          : e === L
            ? 2 * (y * w + x) + 1
            : 2 * (y * w + x + 1) + 1;
    for (let y = 0; y < h - 1; y++)
      for (let x = 0; x < w - 1; x++) {
        const i = y * w + x,
          c = (f[i] > iso) + 2 * (f[i + 1] > iso) + 4 * (f[i + w + 1] > iso) + 8 * (f[i + w] > iso),
          q = C[c];
        if (!q) continue;
        for (let j = 0; j < q.length; j += 2) {
          const a = edge(x, y, q[j]);
          next[a] = edge(x, y, q[j + 1]);
          starts.push(a);
        }
      }
    const pt = e => {
      const i = e >> 1,
        x = i % w,
        y = (i - x) / w,
        v = e & 1,
        a = f[i],
        b = f[v ? i + w : i + 1],
        t = (iso - a) / (b - a);
      return v ? [x, y + t] : [x + t, y];
    };
    const out = [];
    for (const s0 of starts) {
      if (next[s0] < 0) continue;
      const l = [];
      let e = s0;
      while (next[e] >= 0) {
        l.push(pt(e));
        const n = next[e];
        next[e] = -1;
        e = n;
      }
      out.push(l);
    }
    return out;
  }
  const area = l => {
    let a = 0;
    for (let i = 0, j = l.length - 1; i < l.length; j = i++) a += l[j][0] * l[i][1] - l[i][0] * l[j][1];
    return a / 2;
  };
  const inside = ([x, y], l) => {
    let c = false;
    for (let i = 0, j = l.length - 1; i < l.length; j = i++)
      if (
        l[i][1] > y !== l[j][1] > y &&
        x < ((l[j][0] - l[i][0]) * (y - l[i][1])) / (l[j][1] - l[i][1]) + l[i][0]
      )
        c = !c;
    return c;
  };
  function simplify(l, tol) {
    if (l.length < 8) return l;
    let a = 0,
      b = 0;
    for (let i = 0; i < l.length; i++) if (l[i][0] < l[a][0]) a = i;
    l = [...l.slice(a), ...l.slice(0, a)];
    for (let i = 0, m = -1; i < l.length; i++) {
      const d = Math.hypot(l[i][0] - l[0][0], l[i][1] - l[0][1]);
      if (d > m) {
        m = d;
        b = i;
      }
    }
    l.push(l[0]);
    const keep = new Uint8Array(l.length);
    keep[0] = keep[b] = 1;
    const st = [
      [0, b],
      [b, l.length - 1],
    ];
    while (st.length) {
      const [i, j] = st.pop(),
        [x, y] = l[i],
        dx = l[j][0] - x,
        dy = l[j][1] - y,
        L = Math.hypot(dx, dy) || 1;
      let k = -1,
        m = tol;
      for (let q = i + 1; q < j; q++) {
        const d = Math.abs((l[q][0] - x) * dy - (l[q][1] - y) * dx) / L;
        if (d > m) {
          m = d;
          k = q;
        }
      }
      if (k > 0) {
        keep[k] = 1;
        st.push([i, k], [k, j]);
      }
    }
    return l.slice(0, -1).filter((_, i) => keep[i]);
  }

  // ---------- 4. files ----------
  // cut a flat shape (outline plus holes) into triangles that face up
  function triangulate(loops) {
    const flat = [],
      holes = [];
    let n = 0;
    loops.forEach((l, i) => {
      if (i) holes.push(n);
      for (const [x, y] of l) flat.push(x, y);
      n += l.length;
    });
    const t = (earcut.default || earcut)(flat, holes),
      at = i => [flat[i * 2], flat[i * 2 + 1]],
      out = [];
    for (let i = 0; i < t.length; i += 3) out.push([at(t[i]), at(t[i + 1]), at(t[i + 2])]);
    let turn = 0;
    for (const [a, b, c] of out) turn += (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (turn < 0) for (const q of out) q.reverse();
    return { faces: out, complete: out.length === n + 2 * holes.length - 2 };
  }
  // Turn a flat shape into a solid. `raised` is an outline inside the shape that stands higher (the skewer socket).
  // Its footprint is left out of the flat top, so plate and socket share one closed surface.
  function extrude(p, z0, z1, tris, raised = null, jitter = 0) {
    const shake = l =>
      jitter
        ? l.map(([x, y]) => [x + (Math.random() - 0.5) * jitter, y + (Math.random() - 0.5) * jitter])
        : l;
    const loops = [p.out, ...p.holes].map(shake),
      ring = raised && shake(raised.outline);
    const bottom = triangulate(loops),
      top = ring ? triangulate([...loops, [...ring].reverse()]) : bottom,
      cap = ring && triangulate([ring]);
    // every outline point must be used, or the mesh would have cracks; nudge and retry if not
    if (!(bottom.complete && top.complete && (!cap || cap.complete)) && jitter < 0.02)
      return extrude(p, z0, z1, tris, raised, jitter ? jitter * 4 : 0.0005);
    const flat = (faces, z, down) => {
      for (const [a, b, c] of faces)
        tris.push(
          down
            ? [
                [...a, z],
                [...c, z],
                [...b, z],
              ]
            : [
                [...a, z],
                [...b, z],
                [...c, z],
              ],
        );
    };
    const walls = (l, lo, hi) =>
      l.forEach((a, i) => {
        const b = l[(i + 1) % l.length];
        tris.push(
          [
            [...a, lo],
            [...b, lo],
            [...b, hi],
          ],
          [
            [...a, lo],
            [...b, hi],
            [...a, hi],
          ],
        );
      });
    flat(bottom.faces, z0, true);
    flat(top.faces, z1);
    for (const l of loops) walls(l, z0, z1);
    if (ring) {
      walls(ring, z1, raised.top);
      flat(cap.faces, raised.top);
    }
  }
  // the skewer socket seen from above: a U, open at the bottom
  function channel({ x, y, w, len, wall }) {
    const i0 = x + wall,
      i1 = x + w - wall,
      bot = y - len;
    return [
      [x, bot],
      [i0, bot],
      [i0, y - wall],
      [i1, y - wall],
      [i1, bot],
      [x + w, bot],
      [x + w, y],
      [x, y],
    ];
  }
  function stl(b) {
    const tris = [],
      u = b.rails && channel(b.rails);
    const host = u && b.polys.find(p => inside(u[0], p.out));
    for (const p of b.polys)
      extrude(p, 0, b.thick, tris, p === host ? { outline: u, top: b.thick + b.rails.high } : null);
    const buf = new ArrayBuffer(84 + tris.length * 50),
      d = new DataView(buf);
    d.setUint32(80, tris.length, true);
    let o = 84;
    for (const [a, q, c] of tris) {
      const u = [q[0] - a[0], q[1] - a[1], q[2] - a[2]],
        v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
        n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
        L = Math.hypot(...n) || 1;
      for (const val of [n[0] / L, n[1] / L, n[2] / L, ...a, ...q, ...c]) {
        d.setFloat32(o, val, true);
        o += 4;
      }
      o += 2;
    }
    return new Uint8Array(buf);
  }
  const R2 = v => +v.toFixed(2),
    pathOf = (b, fx = x => x, fy = y => b.height - y) =>
      b.polys
        .flatMap(p => [p.out, ...p.holes])
        .map(l => 'M' + l.map(([x, y]) => R2(fx(x)) + ' ' + R2(fy(y))).join('L') + 'Z')
        .join('');
  const svg = b =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${R2(b.width)}mm" height="${R2(b.height)}mm" viewBox="0 0 ${R2(b.width)} ${R2(b.height)}"><path fill-rule="evenodd" d="${pathOf(b)}"/></svg>`;

  // A4 cut-outs at true size. Big puppets run over several pages that overlap by 10 mm.
  function pdf(list) {
    const K = 72 / 25.4,
      PW = 210,
      PH = 297,
      M = 12,
      head = 12,
      ov = 10,
      pages = [];
    const txt = (x, y, s, t) =>
      `BT /F1 ${s} Tf ${R2(x * K)} ${R2(y * K)} Td (${t.replace(/[^\x20-\x7e]/g, '?').replace(/[\\()]/g, '\\$&')}) Tj ET\n`;
    for (const { name, b } of list) {
      const land = b.width > b.height && b.width > PW - 2 * M,
        W = land ? PH : PW,
        H = land ? PW : PH,
        aw = W - 2 * M,
        ah = H - 2 * M - head;
      const nx = b.width <= aw ? 1 : Math.ceil((b.width - ov) / (aw - ov)),
        ny = b.height <= ah ? 1 : Math.ceil((b.height - ov) / (ah - ov));
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const ox = M + (nx === 1 ? (aw - b.width) / 2 : -i * (aw - ov)),
            top = M + ah - (ny === 1 ? (ah - b.height) / 2 : -j * (ah - ov)),
            path = b.polys
              .flatMap(p => [p.out, ...p.holes])
              .map(
                l =>
                  l
                    .map(
                      ([x, y], q) => `${R2((x + ox) * K)} ${R2((top - b.height + y) * K)} ${q ? 'l' : 'm'}`,
                    )
                    .join(' ') + ' h',
              )
              .join('\n');
          pages.push({
            W,
            H,
            c:
              `q ${R2(M * K)} ${R2(M * K)} ${R2(aw * K)} ${R2(ah * K)} re W n 0.86 g 0.2 G 0.6 w\n${path}\nB*\nQ\n` +
              (nx * ny > 1
                ? `0.6 G 0.3 w [3 3] 0 d ${R2(M * K)} ${R2(M * K)} ${R2(aw * K)} ${R2(ah * K)} re S [] 0 d\n`
                : '') +
              '0 g ' +
              txt(
                M,
                H - M - 4,
                12,
                name + (nx * ny > 1 ? ` - sheet ${j * nx + i + 1} of ${nx * ny}, overlap by 10 mm` : ''),
              ) +
              txt(
                M,
                H - M - 9,
                8,
                'Print at 100 percent (actual size) on black card, or paste onto card. Cut along the line. Tape a stick to the back.',
              ),
          });
        }
    }
    const obj = [
      '<</Type/Catalog/Pages 2 0 R>>',
      `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => 4 + i * 2 + ' 0 R').join(' ')}]>>`,
      '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
    ];
    pages.forEach((p, i) =>
      obj.push(
        `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${R2(p.W * K)} ${R2(p.H * K)}]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5 + i * 2} 0 R>>`,
        `<</Length ${p.c.length}>>stream\n${p.c}endstream`,
      ),
    );
    let s = '%PDF-1.4\n';
    const at = obj.map((x, i) => {
        const p = s.length;
        s += `${i + 1} 0 obj\n${x}\nendobj\n`;
        return p;
      }),
      x = s.length;
    s += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${at.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size ${obj.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
    return new TextEncoder().encode(s);
  }

  const CRC = new Uint32Array(256).map((_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n;
  });
  function zip(files) {
    const enc = new TextEncoder(),
      parts = [],
      dir = [];
    let pos = 0;
    for (let { name, data } of files) {
      if (typeof data === 'string') data = enc.encode(data);
      const nm = enc.encode(name);
      let c = -1;
      for (const v of data) c = CRC[(c ^ v) & 255] ^ (c >>> 8);
      c = (c ^ -1) >>> 0;
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true);
      h.setUint16(4, 20, true);
      h.setUint16(6, 0x800, true);
      h.setUint16(12, 0x5c21, true);
      h.setUint32(14, c, true);
      h.setUint32(18, data.length, true);
      h.setUint32(22, data.length, true);
      h.setUint16(26, nm.length, true);
      const e = new DataView(new ArrayBuffer(46));
      e.setUint32(0, 0x02014b50, true);
      e.setUint16(4, 20, true);
      e.setUint16(6, 20, true);
      e.setUint16(8, 0x800, true);
      e.setUint16(14, 0x5c21, true);
      e.setUint32(16, c, true);
      e.setUint32(20, data.length, true);
      e.setUint32(24, data.length, true);
      e.setUint16(28, nm.length, true);
      e.setUint32(42, pos, true);
      parts.push(new Uint8Array(h.buffer), nm, data);
      dir.push(new Uint8Array(e.buffer), nm);
      pos += 30 + nm.length + data.length;
    }
    const dl = dir.reduce((a, b) => a + b.length, 0),
      z = new DataView(new ArrayBuffer(22));
    z.setUint32(0, 0x06054b50, true);
    z.setUint16(8, files.length, true);
    z.setUint16(10, files.length, true);
    z.setUint32(12, dl, true);
    z.setUint32(16, pos, true);
    const all = [...parts, ...dir, new Uint8Array(z.buffer)],
      out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
    let o = 0;
    for (const p of all) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  }
  return { DEFAULTS, findInk, findFigures, joinFigs, crop, build, stl, svg, pathOf, pdf, zip };
})();
