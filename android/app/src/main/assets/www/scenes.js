/* Orée : les paysages animés. Chaque monde est dessiné par le code, sans image. */
'use strict';

const SCENES = {
  vallee: {
    label: 'Vallée', deep: '#12302f', panel: '#17393a', ink: '#f8f1e2', soft: '#c3cfc3', accent: '#f4c47c', on: '#2c1b04',
    sky: ['#2f5564', '#7fa09f', '#e9c795', '#f7dcae'], stops: [0, .32, .58, .72],
    body: { x: .67, y: .47, r: .05, c: '#fff6dd', glow: '255,214,150' },
    far: '#b3b79f', near: '#0c2324', fog: '250,224,184', motes: 'pollen'
  },
  marais: {
    label: 'Marais', deep: '#232c1c', panel: '#2c3724', ink: '#f3f0da', soft: '#bfc3a0', accent: '#e9d98c', on: '#25230a',
    sky: ['#2a3a2c', '#5d6c40', '#b3a655', '#dfcb7d'], stops: [0, .3, .52, .64],
    body: { x: .72, y: .44, r: .036, c: '#fbf3c4', glow: '236,220,130' },
    far: '#97924f', near: '#141a10', fog: '205,199,122', motes: 'pollen', water: .66
  },
  givre: {
    label: 'Givre', deep: '#152c4a', panel: '#1b3759', ink: '#eef7fa', soft: '#adc6d8', accent: '#aeeedd', on: '#07302b',
    sky: ['#0c1c38', '#1f4468', '#5b93ab', '#b9dedd'], stops: [0, .35, .62, .78],
    body: { x: .74, y: .2, r: .03, c: '#f4fbff', glow: '190,225,240' },
    far: '#86b2c2', near: '#0e2440', fog: '205,232,238', motes: 'neige', aurora: true, stars: true
  },
  dunes: {
    label: 'Dunes', deep: '#4a1f2c', panel: '#5a2835', ink: '#fff0e0', soft: '#dfb5a2', accent: '#ffc27d', on: '#3b1505',
    sky: ['#53233f', '#a8443f', '#e98750', '#f9c27f'], stops: [0, .32, .56, .7],
    body: { x: .61, y: .34, r: .16, c: '#f7c795', glow: '255,170,110', planet: true },
    far: '#d9824f', near: '#3a1623', fog: '250,180,120', motes: 'pollen', smooth: true
  },
  cite: {
    label: 'Cité', deep: '#2e2438', panel: '#3a2e46', ink: '#fbeee9', soft: '#cdb3bd', accent: '#ffa48c', on: '#3c0f06',
    sky: ['#2a2340', '#68405f', '#c96f69', '#f0a67f'], stops: [0, .34, .6, .76],
    body: { x: .69, y: .52, r: .06, c: '#ffd9b5', glow: '255,160,125' },
    far: '#a8636c', near: '#1f1829', fog: '240,160,140', motes: 'pluie', city: true
  },
  abysses: {
    label: 'Abysses', deep: '#083b46', panel: '#0d4a56', ink: '#e8fbf6', soft: '#9fcfcd', accent: '#8ff0d6', on: '#03302a',
    sky: ['#5fc4bf', '#1f8a94', '#0d5866', '#07343f'], stops: [0, .22, .55, 1],
    body: null, far: '#1b7480', near: '#04222b', fog: '120,215,205', motes: 'bulles', deepSea: true
  }
};

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashSeed(s) {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
function mix(a, b, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const x = p(a), y = p(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
function noiseLine(rnd, octaves, rough) {
  const tables = Array.from({ length: octaves }, () => Array.from({ length: 256 }, rnd));
  return (x) => {
    let v = 0, amp = 1, f = 1, sum = 0;
    for (const t of tables) {
      const p = x * f, i = Math.floor(p), k = p - i, s = k * k * (3 - 2 * k);
      v += amp * (t[i & 255] * (1 - s) + t[(i + 1) & 255] * s);
      sum += amp; amp *= rough; f *= 2.05;
    }
    return v / sum;
  };
}
function newCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return [c, c.getContext('2d')];
}

function conifer(g, x, y, h, rnd) {
  const tiers = 7, w = h * .2;
  g.beginPath(); g.moveTo(x, y - h);
  const side = (dir) => {
    const pts = [];
    for (let i = 1; i <= tiers; i++) {
      const t = i / tiers, ww = w * t * (.8 + rnd() * .4);
      pts.push([x + dir * ww, y - h + h * t * .94], [x + dir * ww * .5, y - h + h * t * .9]);
    }
    return pts;
  };
  for (const p of side(1)) g.lineTo(...p);
  g.lineTo(x + w * .12, y + 4); g.lineTo(x - w * .12, y + 4);
  for (const p of side(-1).reverse()) g.lineTo(...p);
  g.closePath(); g.fill();
}
function deadTree(g, x, y, len, ang, width, rnd) {
  if (len < 3) return;
  const nx = x + Math.cos(ang) * len, ny = y + Math.sin(ang) * len;
  g.lineWidth = width; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
  const n = rnd() < .35 ? 3 : 2;
  for (let i = 0; i < n; i++) deadTree(g, nx, ny, len * (.58 + rnd() * .2), ang + (rnd() - .5) * 1.5, Math.max(.6, width * .64), rnd);
}
function castle(g, x, y, s, color, light) {
  g.fillStyle = color;
  const tower = (dx, w, h, roof) => {
    g.fillRect(x + dx * s, y - h * s, w * s, (h + 1.4) * s);
    g.beginPath(); g.moveTo(x + (dx - .08) * s, y - h * s); g.lineTo(x + (dx + w / 2) * s, y - (h + roof) * s);
    g.lineTo(x + (dx + w + .08) * s, y - h * s); g.fill();
  };
  tower(-1.5, .42, 1.1, .7); tower(-.8, .5, 1.9, 1.05); tower(-.12, .62, 2.7, 1.5); tower(.7, .4, 1.5, .8); tower(1.3, .36, .8, .6);
  g.fillRect(x - 1.3 * s, y - .75 * s, 2.8 * s, 2.2 * s);
  for (let i = -1.25; i < 1.45; i += .2) g.fillRect(x + i * s, y - .87 * s, .11 * s, .14 * s);
  g.fillStyle = light;
  for (const [dx, dy] of [[.14, 2.2], [.14, 1.6], [-.6, 1.4], [.86, 1.1]]) g.fillRect(x + dx * s, y - dy * s, .09 * s, .2 * s);
}
function pylon(g, x, y, h) {
  const w = h * .16; g.lineWidth = Math.max(1, h * .012);
  g.beginPath();
  g.moveTo(x - w, y); g.lineTo(x - w * .2, y - h); g.lineTo(x + w * .2, y - h); g.lineTo(x + w, y);
  for (let i = 0; i < 6; i++) {
    const a = i / 6, b = (i + 1) / 6, wa = w * (1 - .8 * a), wb = w * (1 - .8 * b);
    g.moveTo(x - wa, y - h * a); g.lineTo(x + wb, y - h * b); g.moveTo(x + wa, y - h * a); g.lineTo(x - wb, y - h * b);
  }
  for (const k of [.72, .86]) { g.moveTo(x - w * 1.7, y - h * k); g.lineTo(x + w * 1.7, y - h * k); g.moveTo(x - w * 1.7, y - h * k); g.lineTo(x, y - h * (k + .07)); g.lineTo(x + w * 1.7, y - h * k); }
  g.stroke();
}
function house(g, x, y, s, color, light) {
  g.fillStyle = color;
  g.fillRect(x, y - s * .55, s * 1.5, s * .6);
  g.beginPath(); g.moveTo(x - s * .14, y - s * .53); g.lineTo(x + s * .35, y - s * 1.12); g.lineTo(x + s * 1.2, y - s * 1.12); g.lineTo(x + s * 1.64, y - s * .53); g.fill();
  g.fillRect(x + s * 1.02, y - s * 1.4, s * .16, s * .4);
  g.fillStyle = light; g.fillRect(x + s * .3, y - s * .4, s * .16, s * .2);
}

/* Construit les calques d'un monde : du ciel au premier plan. */
function buildScene(type, w, h, seedKey) {
  const S = SCENES[type] || SCENES.vallee, rnd = makeRng(hashSeed(type + '|' + seedKey));
  const W = Math.round(w * 1.08), layers = [];
  const add = (depth, draw) => { const [c, g] = newCanvas(W, h); draw(g); layers.push({ c, depth }); };
  const U = Math.min(h, w * .72);

  add(0, (g) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    S.sky.forEach((c, i) => sky.addColorStop(S.stops[i], c));
    g.fillStyle = sky; g.fillRect(0, 0, W, h);
    if (S.stars) for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,255,255,${rnd() * .8})`; const r = rnd() * 1.3 + .2; g.fillRect(rnd() * W, rnd() * h * .5, r, r); }
    if (S.aurora) {
      g.globalCompositeOperation = 'screen';
      for (let k = 0; k < 3; k++) {
        const n = noiseLine(rnd, 3, .5), base = h * (.16 + k * .075);
        for (let x = 0; x < W; x += 2) {
          const y = base + (n(x / W * 4) - .5) * h * .3, tall = h * (.14 + n(x / W * 22 + 9) * .2), a = .05 + n(x / W * 34 + 40) * .17;
          const gr = g.createLinearGradient(0, y - tall, 0, y + 8), c = k === 1 ? '110,200,235' : '120,240,195';
          gr.addColorStop(0, `rgba(${c},0)`); gr.addColorStop(.85, `rgba(${c},${a})`); gr.addColorStop(1, `rgba(${c},0)`);
          g.fillStyle = gr; g.fillRect(x, y - tall, 2, tall + 8);
        }
      }
      g.globalCompositeOperation = 'source-over';
    }
    if (S.body) {
      const b = S.body, x = b.x * W, y = b.y * h, r = b.r * U;
      const gl = g.createRadialGradient(x, y, r * .5, x, y, U * .75);
      gl.addColorStop(0, `rgba(${b.glow},.75)`); gl.addColorStop(.25, `rgba(${b.glow},.3)`); gl.addColorStop(1, `rgba(${b.glow},0)`);
      g.fillStyle = gl; g.fillRect(0, 0, W, h);
      if (b.planet) {
        const p = g.createLinearGradient(x - r, y - r, x + r, y + r);
        p.addColorStop(0, '#ffe3b8'); p.addColorStop(.5, '#ee9a68'); p.addColorStop(1, '#cf6450');
        const rings = (from, to) => { g.strokeStyle = 'rgba(255,226,186,.6)'; g.lineWidth = Math.max(1, r * .02); for (const k of [1.42, 1.52, 1.64]) { g.beginPath(); g.ellipse(x, y, r * k, r * k * .2, -.3, from, to); g.stroke(); } };
        rings(Math.PI, 2 * Math.PI);
        g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.clip(); g.fillStyle = p; g.fillRect(x - r, y - r, 2 * r, 2 * r);
        for (let i = 0; i < 16; i++) { g.fillStyle = `rgba(150,50,50,${rnd() * .13})`; g.fillRect(x - r, y - r + rnd() * 2 * r, 2 * r, rnd() * r * .13); }
        g.restore();
        rings(0, Math.PI);
      } else { g.fillStyle = b.c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    }
    if (!S.deepSea && !S.aurora) for (let i = 0; i < 26; i++) {
      const x = rnd() * W, y = h * (.05 + rnd() * .4), cw = W * (.1 + rnd() * .26), ch = h * (.006 + rnd() * .02);
      g.save(); g.translate(x, y); g.scale(1, ch / cw);
      const cl = g.createRadialGradient(0, 0, 0, 0, 0, cw); cl.addColorStop(0, `rgba(${S.fog},.32)`); cl.addColorStop(1, `rgba(${S.fog},0)`);
      g.fillStyle = cl; g.fillRect(-cw, -cw, cw * 2, cw * 2); g.restore();
    }
    if (S.deepSea) {
      g.globalCompositeOperation = 'screen';
      for (let i = 0; i < 15; i++) {
        const x = W * (.2 + rnd() * .75), sw = W * (.01 + rnd() * .035), lean = W * (rnd() * .1 + .05);
        const gr = g.createLinearGradient(0, 0, 0, h * .85); gr.addColorStop(0, `rgba(190,255,240,${.1 + rnd() * .16})`); gr.addColorStop(1, 'rgba(190,255,240,0)');
        g.fillStyle = gr; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + sw, 0); g.lineTo(x + sw * 3 - lean, h * .85); g.lineTo(x - lean, h * .85); g.fill();
      }
      g.globalCompositeOperation = 'source-over';
    }
  });

  const count = 6, horizon = S.water ? S.water : null;
  if (horizon) add(.04, (g) => {
    const y0 = h * horizon, gr = g.createLinearGradient(0, y0, 0, h);
    gr.addColorStop(0, '#c2b468'); gr.addColorStop(.25, '#76793f'); gr.addColorStop(1, '#1d2617');
    g.fillStyle = gr; g.fillRect(0, y0, W, h - y0);
    for (let i = 0; i < 170; i++) {
      const t = Math.pow(rnd(), 1.6), y = y0 + t * (h - y0), near = Math.abs(rnd() + rnd() - 1);
      const len = W * (.01 + t * .07) * (.4 + rnd()), x = S.body.x * W + (rnd() < .5 ? -1 : 1) * near * W * (.05 + t * .5);
      g.fillStyle = `rgba(250,238,170,${(.34 - t * .26) * rnd()})`; g.fillRect(x - len / 2, y, len, 1 + t * 2.5);
    }
  });

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1), color = mix(S.far, S.near, Math.pow(t, .8));
    add(.08 + t * t * .92, (g) => {
      const n = noiseLine(rnd, S.smooth ? 2 : 6, S.smooth ? .3 : .52), off = rnd() * 60;
      const y0 = horizon ? h * horizon : h;
      const base = horizon ? h * (horizon - .015 + t * .03) : h * (S.deepSea ? .62 + t * .3 : .56 + t * .34);
      const amp = horizon ? h * (.16 * (1 - t) + .03) : h * (.31 * (1 - t) + .13), freq = S.smooth ? 2.2 + t * 1.4 : 3.2 + t * 2;
      const line = (x) => {
        const u = x / W; let v = n(u * freq + off);
        if (S.smooth) v = Math.abs(v - .5) * 1.6;
        else if (!horizon) v = Math.pow(v, 1.25) * 1.25;
        return base - (v - .32) * amp;
      };
      const gr = g.createLinearGradient(0, base - amp * .7, 0, base + h * .22);
      gr.addColorStop(0, color); gr.addColorStop(1, t < .8 ? mix(color, S.sky[S.deepSea ? 2 : 3], .42 * (1 - t)) : color);
      g.fillStyle = gr; g.strokeStyle = color;

      if (S.city) {
        let x = -20;
        while (x < W) {
          const bw = U * (.03 + rnd() * .05) * (1 + t * .9), bh = U * (.12 + Math.pow(rnd(), 2) * .42) * (1.05 - t * .5), top = h * (.7 + t * .16) - bh;
          g.fillStyle = gr; g.fillRect(x, top, bw, h - top);
          if (rnd() < .4) g.fillRect(x + bw * .46, top - U * .05 * rnd() - 6, Math.max(1, bw * .04), U * .07);
          if (rnd() < .35) g.fillRect(x + bw * .2, top - U * .018, bw * .6, U * .02);
          if (t > .15) {
            const s = Math.max(2, U * .0045 * (1 + t)), gap = s * 2.6;
            for (let wy = top + gap; wy < h * .97; wy += gap * 1.25) for (let wx = x + gap * .6; wx < x + bw - gap * .6; wx += gap)
              if (rnd() < .17) { g.fillStyle = `rgba(255,${195 + rnd() * 45 | 0},${140 + rnd() * 50 | 0},${.25 + rnd() * .6})`; g.fillRect(wx, wy, s, s * 1.25); }
          }
          x += bw * (.82 + rnd() * .4);
        }
        return;
      }

      g.beginPath(); g.moveTo(0, y0);
      for (let x = 0; x <= W; x += 2) g.lineTo(x, Math.min(line(x), y0));
      g.lineTo(W, y0); g.closePath(); g.fill();

      if (type === 'givre' && t < .65) {
        g.save(); g.clip(); g.fillStyle = `rgba(240,250,255,${.55 - t * .4})`;
        g.beginPath(); g.moveTo(0, 0); g.lineTo(0, line(0));
        for (let x = 0; x <= W; x += 3) { const y = line(x), up = Math.max(0, base - y) / amp; g.lineTo(x, y + amp * up * (.12 + Math.abs(n(x / W * 46 + 30) - .5) * 1.7)); }
        g.lineTo(W, 0); g.fill();
        g.restore();
      }
      if (S.smooth) {
        g.save(); g.clip(); g.fillStyle = `rgba(255,205,140,${.28 * (1 - t * .7)})`;
        g.beginPath(); g.moveTo(0, h);
        for (let x = 0; x <= W; x += 4) g.lineTo(x, line(x) + (n(x / W * 14 + 7) * .1 + .03) * h * (.3 + 1.7 * Math.min(1, Math.max(0, .5 + (line(x + W * .02) - line(x - W * .02)) / (W * .02)))));
        g.lineTo(W, h); g.lineTo(W, 0); g.lineTo(0, 0); g.fill(); g.restore();
      }
      if (type === 'vallee' && i === 2) { let bx = W * .5, by = h; for (let x = W * .46; x < W * .6; x += 4) if (line(x) < by) { by = line(x); bx = x; } castle(g, bx, by + U * .012, U * .034, gr, 'rgba(255,226,160,.95)'); }
      if ((type === 'vallee' || type === 'givre') && t > .35) {
        g.fillStyle = color; const size = U * (.025 + t * t * .16), step = size * (t > .9 ? .3 : .24);
        for (let x = 0; x < W; x += step * (.5 + rnd())) {
          const clear = t > .9 ? Math.abs(x / W - .6) / .4 : 1;
          conifer(g, x, line(x) + size * .1, size * (.45 + rnd() * .75) * (.35 + .65 * Math.min(1, clear)), rnd);
        }
      }
      if (horizon) {
        g.fillStyle = color; g.strokeStyle = color; g.lineCap = 'round';
        if (i === 1 || i === 2) for (let k = 0; k < 5; k++) pylon(g, W * (.12 + k * .2 + rnd() * .04), y0, U * (.13 + i * .06));
        if (i === 3) for (const px of [.44, .55, .86]) house(g, W * px, y0 + U * .02, U * (.055 + rnd() * .025), color, 'rgba(250,232,150,.8)');
        if (i >= 3) for (let k = 0; k < 7; k++) { const hh = U * (.035 + t * .05); deadTree(g, W * rnd(), y0 + 2, hh, -Math.PI / 2 + (rnd() - .5) * .3, hh * .13, rnd); }
        if (i < 5) {
          const [tmp, tg] = newCanvas(W, h); tg.drawImage(g.canvas, 0, 0);
          g.save(); g.beginPath(); g.rect(0, y0, W, h - y0); g.clip(); g.globalAlpha = .4; g.translate(0, 2 * y0); g.scale(1, -1); g.drawImage(tmp, 0, 0); g.restore();
        } else {
          for (const [px, s] of [[.99, .2], [.9, .13], [.03, .17]]) deadTree(g, W * px, h * 1.02, U * s, -Math.PI / 2 + (px > .5 ? -.12 : .12), U * s * .13, rnd);
          for (let k = 0; k < 240; k++) { const u = rnd(), x = W * (u < .5 ? u * u * 1.3 : 1 - (1 - u) * (1 - u) * 1.3); g.lineWidth = 1 + rnd() * 2; g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + 4, h - U * .08, x + (rnd() - .4) * 34, h - U * (.05 + rnd() * .15)); g.stroke(); }
        }
      }
      if (S.deepSea && t > .3) {
        g.strokeStyle = color; g.lineCap = 'round';
        for (let k = 0; k < 10 + t * 16; k++) {
          const x = rnd() * W, y = line(x) + 6, len = U * (.05 + rnd() * .2) * (.4 + t), sway = (rnd() - .5) * len * .6;
          g.lineWidth = 2 + t * 5 * rnd(); g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + sway, y - len * .35, x - sway, y - len * .7, x + sway * .7, y - len); g.stroke();
        }
        if (i === 3) for (let k = 0; k < 34; k++) {
          const a = rnd() * 6.3, d = Math.sqrt(rnd()), x = W * .66 + Math.cos(a) * d * W * .13, y = h * .36 + Math.sin(a) * d * h * .1, s = U * (.006 + rnd() * .006);
          g.fillStyle = color; g.beginPath(); g.ellipse(x, y, s * 1.7, s * .62, -.1, 0, 7); g.fill(); g.beginPath(); g.moveTo(x + s * 1.3, y); g.lineTo(x + s * 2.6, y - s * .7); g.lineTo(x + s * 2.6, y + s * .7); g.fill();
        }
      }
    });
  }
  const [fog, fg] = newCanvas(512, 128);
  fg.save(); fg.scale(1, .25);
  const f = fg.createRadialGradient(256, 256, 0, 256, 256, 256); f.addColorStop(0, `rgba(${S.fog},.55)`); f.addColorStop(.5, `rgba(${S.fog},.2)`); f.addColorStop(1, `rgba(${S.fog},0)`);
  fg.fillStyle = f; fg.fillRect(0, 0, 512, 512); fg.restore();
  const fogs = Array.from({ length: S.deepSea ? 4 : 11 }, (_, i) => ({ after: 1 + (i % 5), x: rnd(), y: (horizon ? .58 : .6) + rnd() * .2, w: .5 + rnd() * .7, s: (.3 + rnd()) * (rnd() < .5 ? -1 : 1) }));
  const motes = Array.from({ length: S.motes === 'pluie' ? 150 : S.motes === 'neige' ? 120 : 46 }, () => ({ x: rnd(), y: rnd(), z: .3 + rnd() * .7, p: rnd() * 6.3 }));
  return { S, layers, fog, fogs, motes, W, w, h };
}

function paintScene(g, sc, time, px, py) {
  const { S, w, h, W } = sc, slack = W - w;
  g.clearRect(0, 0, w, h);
  sc.layers.forEach((l, i) => {
    g.drawImage(l.c, -slack / 2 - px * l.depth * slack * .45, -py * l.depth * h * .008);
    for (const f of sc.fogs) if (f.after === i) {
      const fw = f.w * w, x = ((f.x + time * f.s * .0035) % 1.6 + 1.6) % 1.6 - .5;
      g.drawImage(sc.fog, x * w - fw / 3, f.y * h - h * .09, fw, h * .2);
    }
  });
  g.lineWidth = 1;
  for (const m of sc.motes) {
    if (S.motes === 'pluie') {
      const y = (m.y + time * m.z * .9) % 1.1, x = (m.x - y * .06 + 1) % 1;
      g.strokeStyle = `rgba(255,225,220,${m.z * .2})`; g.beginPath(); g.moveTo(x * w, y * h); g.lineTo(x * w - 3 * m.z, y * h + 22 * m.z); g.stroke(); continue;
    }
    const dir = S.motes === 'neige' ? .03 : S.motes === 'bulles' ? -.035 : -.006;
    const y = ((m.y + time * dir * m.z) % 1 + 1) % 1, x = ((m.x + Math.sin(time * .3 + m.p) * .012 + time * .002) % 1 + 1) % 1;
    const a = S.motes === 'pollen' ? .28 + .28 * Math.sin(time * .9 + m.p) : .55 * m.z, r = m.z * (S.motes === 'pollen' ? 1.7 : 2.3);
    g.beginPath(); g.arc(x * w, y * h, r, 0, 7);
    if (S.motes === 'bulles') { g.strokeStyle = `rgba(215,255,248,${a})`; g.stroke(); } else { g.fillStyle = `rgba(255,250,232,${a})`; g.fill(); }
  }
}

const thumbCache = new Map();
function sceneThumb(type, seed, w = 480, h = 270) {
  const key = [type, seed, w, h].join('|');
  if (!thumbCache.has(key)) {
    const [c, g] = newCanvas(w, h);
    paintScene(g, buildScene(type, w, h, seed), 4, 0, 0);
    thumbCache.set(key, c.toDataURL('image/jpeg', .86));
  }
  return thumbCache.get(key);
}
