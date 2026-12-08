/* Dust portrait.
   The photo is rebuilt as tens of thousands of coloured grains on a canvas laid over it.
   - The face is never touched: it stays sharp until the very end of the scroll.
   - Everywhere else (clothes, hair, headphones) the outline crumbles into shimmering grains,
     a few grains twinkle gold, and a steady stream lifts off and drifts away, even when nothing moves.
   - When the page opens, the dust gathers into the photo, face first.
   - Scrolling through the hero blows it into dust from the clothes inward; the sharp photo
     shrinks toward the face as it goes, and the face goes last (scrolling up rebuilds it).
   - With a mouse, the pointer pushes the grains aside like sand; they settle back.
   If anything is missing (reduced motion, no canvas, an unreadable image) the plain photo stays. */
(() => {
'use strict';
const root = document.documentElement;
const hero = document.querySelector('[data-hero]');
const figure = document.querySelector('[data-figure]');
const img = figure && figure.querySelector('img');
const markOff = () => figure && figure.classList.add('dust-off');
if (!hero || !img || matchMedia('(prefers-reduced-motion: reduce)').matches) { markOff(); return; }

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = k => k * k * (3 - 2 * k);
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

// The canvas reaches past the photo (mostly to the left and up, where the dust blows).
const ML = .55, MR = .1, MT = .35;
const SPREAD = .45;                       // how long each grain takes to leave, as a share of the whole dissolve
// what each grain does while the photo is sharp
const EDGE = 1, SHED = 2, SPARK = 4, DROP = 8;
// the face in assets/suhail.webp, as an ellipse in fractions of the photo (forehead to beard)
const FACE = { cx: .665, cy: .335, rx: .165, ry: .175 };
const FAR = 6;                            // the farthest corner of the photo is about 6 face-radii away
const SOFT = .6;                          // width of the photo's soft edge as it shrinks, in face-radii
// grains leave when the dust passes th = .45 * (1 - distance / FAR) + up to .1 at random
const leaveRadius = d => FAR * (1 - (d - .1) / .45);   // beyond this distance every grain has left

const canvas = document.createElement('canvas');
canvas.className = 'dust';
canvas.setAttribute('aria-hidden', 'true');
const ctx = canvas.getContext('2d');
if (!ctx) { markOff(); return; }
figure.insertBefore(canvas, img.nextSibling);

let CW = 0, CH = 0, scale = 1, STEP = 2, n = 0;
let hx, hy, ox, oy, th, ph, sp, so, fd, cr, cg, cb, role, edge, dx, dy, vx, vy, idleIdx, frameData, buf32;
let dust = 1, introStart = 0, hover = 0, settled = true, blank = false, running = false, inView = true, maskUrl = '';
const ptr = { x: -1e4, y: -1e4, cx: -1e4, cy: -1e4, over: false };

/* How far each opaque pixel is from the photo's outline, in pixels (two-pass chamfer distance). */
function outlineDistance(src, w, h) {
  const D = new Float32Array(w * h);
  for (let p = 0; p < w * h; p++) D[p] = src[p * 4 + 3] > 140 ? 1e6 : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x; let v = D[p];
    if (v === 0) continue;
    if (x > 0) v = Math.min(v, D[p - 1] + 1);
    if (y > 0) {
      v = Math.min(v, D[p - w] + 1);
      if (x > 0) v = Math.min(v, D[p - w - 1] + 1.41);
      if (x < w - 1) v = Math.min(v, D[p - w + 1] + 1.41);
    }
    D[p] = v;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const p = y * w + x; let v = D[p];
    if (v === 0) continue;
    if (x < w - 1) v = Math.min(v, D[p + 1] + 1);
    if (y < h - 1) {
      v = Math.min(v, D[p + w] + 1);
      if (x < w - 1) v = Math.min(v, D[p + w + 1] + 1.41);
      if (x > 0) v = Math.min(v, D[p + w - 1] + 1.41);
    }
    D[p] = v;
  }
  return D;
}

function build() {
  const bw0 = figure.offsetWidth, bh0 = figure.offsetHeight;
  if (bw0 < 20 || bh0 < 20) return false;
  scale = Math.min(1, 1150 / (bh0 * (1 + MT)));          // keep the canvas small enough to redraw every frame
  const bw = Math.round(bw0 * scale), bh = Math.round(bh0 * scale);
  const cw = Math.round(bw * (1 + ML + MR)), ch = Math.round(bh * (1 + MT));
  if (cw === CW && ch === CH && n) return true;
  CW = cw; CH = ch;
  canvas.width = CW; canvas.height = CH;

  // read the photo's pixels at the size it is shown
  const off = document.createElement('canvas');
  off.width = bw; off.height = bh;
  const octx = off.getContext('2d', { willReadFrequently: true });
  octx.drawImage(img, 0, 0, bw, bh);
  const src = octx.getImageData(0, 0, bw, bh).data;     // throws if the image cannot be read
  const D = outlineDistance(src, bw, bh);
  // how far a pixel is from the middle of the face, in face-radii, and how much of the face it is
  const faceDist = (x, y) => Math.hypot((x / bw - FACE.cx) / FACE.rx, (y / bh - FACE.cy) / FACE.ry);
  const faceness = d => d <= 1 ? 1 : d >= 1.3 ? 0 : 1 - smooth((d - 1) / .3);
  // width of the crumbling edge: widest at the back of the head and in the hair, none on the face
  // (measured against the photo's width, so a phone gets the same look as a big screen)
  const band = (x, y) => (.01 + .038 * (1 - x / bw) + (y < bh * .38 ? .014 : 0)) * bw * (1 - faceness(faceDist(x, y)));

  // The photo fades out across that edge, speckled, so the grains on top take over there.
  const mask = octx.createImageData(bw, bh);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const p = y * bw + x, d = D[p];
    if (d === 0) continue;
    const e = band(x, y), a = e < .5 ? 1 : d / e;
    const m = a >= 1 ? 1 : clamp(a * 1.35 - .35 + (Math.random() - .5) * .7 * (1 - a));
    mask.data[p * 4 + 3] = m * 255;
  }
  octx.putImageData(mask, 0, 0);
  off.toBlob(b => {
    if (!b) return;
    if (maskUrl) URL.revokeObjectURL(maskUrl);
    maskUrl = URL.createObjectURL(b);
    img.style.setProperty('--edge', `url(${maskUrl})`);
  });

  // fine grains if there are not too many, coarser otherwise
  STEP = 2;
  let count = 0;
  for (let y = 0; y < bh; y += 2) for (let x = 0; x < bw; x += 2) if (src[(y * bw + x) * 4 + 3] > 140) count++;
  if (count > 95000) {
    STEP = 3; count = 0;
    for (let y = 0; y < bh; y += 3) for (let x = 0; x < bw; x += 3) if (src[(y * bw + x) * 4 + 3] > 140) count++;
  }
  n = count;
  hx = new Float32Array(n); hy = new Float32Array(n); ox = new Float32Array(n); oy = new Float32Array(n);
  th = new Float32Array(n); ph = new Float32Array(n); sp = new Float32Array(n); so = new Float32Array(n); fd = new Float32Array(n);
  cr = new Uint8Array(n); cg = new Uint8Array(n); cb = new Uint8Array(n); role = new Uint8Array(n); edge = new Uint8Array(n);
  dx = new Float32Array(n); dy = new Float32Array(n); vx = new Float32Array(n); vy = new Float32Array(n);
  const offX = ML * bw, offY = MT * bh, idle = [];
  let i = 0;
  for (let y = 0; y < bh; y += STEP) for (let x = 0; x < bw; x += STEP) {
    const s = (y * bw + x) * 4;
    if (src[s + 3] <= 140) continue;
    hx[i] = offX + x; hy[i] = offY + y;
    cr[i] = src[s]; cg[i] = src[s + 1]; cb[i] = src[s + 2];
    // the clothes farthest from the face go first, the face last; dust blows up and to the left
    const fx = x / bw, fy = y / bh, dist = faceDist(x, y), onFace = faceness(dist);
    fd[i] = dist;
    th[i] = .45 * (1 - Math.min(1, dist / FAR)) + Math.random() * .1;
    ox[i] = -(0.12 + Math.random() * .43 + (1 - fx) * .05) * bw;
    oy[i] = -(Math.random() * .3 + .02) * bh + (Math.random() - .5) * .12 * bh;
    ph[i] = Math.random() * Math.PI * 2;
    sp[i] = .11 + Math.random() * .17;     // a drifting grain's trip takes 3.5 to 9 seconds
    so[i] = Math.random();

    let r = 0;
    const e = band(x, y), a = e < .5 ? 1 : D[s / 4] / e;
    if (a < 1) {                           // on the crumbling edge: sparser toward the outside
      r |= Math.random() > .22 + .78 * Math.pow(a, .6) ? DROP : EDGE;
      edge[i] = (1 - a) * 255;
    }
    if (!(r & DROP)) {
      const off = 1 - onFace;               // nothing drifts or twinkles on the face
      if (Math.random() < (.015 + .16 * Math.pow(1 - fx, 1.6) + (fy < .4 ? .05 : 0) + (r & EDGE ? .14 : 0)) * off) r |= SHED;
      else if (Math.random() < (.02 + .03 * (1 - fx)) * off) r |= SPARK;
    }
    role[i] = r;
    if (r && !(r & DROP)) idle.push(i);
    i++;
  }
  idleIdx = Uint32Array.from(idle);
  frameData = ctx.createImageData(CW, CH);
  buf32 = new Uint32Array(frameData.data.buffer);
  blank = false;
  return true;
}

/* The sharp photo covers everything nearer the face than photoR (in face-radii). Grains at home
   there are drawn only if they make the edge, drift, twinkle or get pushed; grains beyond it are
   all drawn, and grains that have left are always drawn. */
function draw(now, photoR) {
  const t = now * .0011, sec = now * .001;
  const R = 95 * scale, R2 = R * R;
  const hovering = hover > .01, physics = hovering || !settled;
  const HR = hover * 105 * scale, HR2 = HR * HR;
  const s1 = STEP, s2 = Math.max(1, STEP - 1);
  const mx = ptr.cx, my = ptr.cy;
  const useList = dust === 0 && !physics;
  const coverR = photoR - SOFT;
  const count = useList ? idleIdx.length : n;
  let moving = 0;
  buf32.fill(0);
  for (let j = 0; j < count; j++) {
    const i = useList ? idleIdx[j] : j;
    const ro = role[i];
    if (ro & DROP) continue;
    let ddx = dx[i], ddy = dy[i];
    if (physics) {
      let a = vx[i], b = vy[i];
      if (hovering) {
        const qx = hx[i] + ddx - mx, qy = hy[i] + ddy - my, q2 = qx * qx + qy * qy;
        if (q2 < R2) {
          const q = Math.sqrt(q2) + .01, f = (1 - q / R) * 2.1 * hover;
          a += qx / q * f; b += qy / q * f;
        }
      }
      a = (a - ddx * .045) * .86;          // spring home, with friction
      b = (b - ddy * .045) * .86;
      ddx += a; ddy += b;
      vx[i] = a; vy[i] = b; dx[i] = ddx; dy[i] = ddy;
      if (a > .04 || a < -.04 || b > .04 || b < -.04 || ddx > .4 || ddx < -.4 || ddy > .4 || ddy < -.4) moving++;
    }
    let x = hx[i] + ddx, y = hy[i] + ddy, alpha = 255, size = s1, glow = 0, show = fd[i] > coverR;
    const k = (dust - th[i]) / SPREAD;
    if (k > 0) {                            // blown away by the scroll (or not yet gathered)
      if (k >= 1) continue;
      const e = smooth(k), w = ph[i] + t;
      x += ox[i] * e + Math.sin(w) * 16 * e;
      y += oy[i] * e + Math.cos(w * 1.3) * 11 * e;
      alpha = (1 - e * e) * 255 | 0;
      if (alpha < 8) continue;
      glow = Math.min(1, e * 2.2);         // flying grains warm up like embers, so dark hair and cloth still show
      if (e > .6) size = s2;
      show = true;
    } else if (ro & SHED) {                 // an endless slow drift up and to the left, then back to its place
      const e = (sec * sp[i] + so[i]) % 1, w = ph[i] + t;
      x += ox[i] * .75 * e + Math.sin(w) * 12 * e;
      y += oy[i] * .75 * e - 46 * scale * e + Math.cos(w * 1.3) * 8 * e;
      alpha = (1 - e) * 255 | 0;
      if (alpha < 8) continue;
      glow = Math.min(1, .3 + e * 1.8);
      show = true;
    } else {
      if (ro & EDGE) {                      // edge grains shimmer in place and catch a little gold light
        const a = edge[i] / 255, w = ph[i] + sec * 2.4;
        x += Math.sin(w) * 2.4 * a;
        y += Math.cos(w * 1.3) * 2 * a - a * 1.5;
        glow = a * .42;
        show = true;
      }
      if (ro & SPARK) {                     // now and then a grain flashes gold
        const s = Math.sin(sec * (1.2 + sp[i] * 6) + so[i] * 6.283);
        if (s > .9) { glow = Math.max(glow, (s - .9) * 10); show = true; }
      }
    }
    if (physics) {                          // grains the pointer pushes catch the light too
      const offset = (ddx < 0 ? -ddx : ddx) + (ddy < 0 ? -ddy : ddy);
      if (offset > 1) glow = Math.max(glow, Math.min(.55, offset / 30));
      if (offset > .35) show = true;
      if (!show && hovering) {             // fill the hole the pointer opens in the photo
        const qx = hx[i] - mx, qy = hy[i] - my;
        if (qx * qx + qy * qy < HR2) show = true;
      }
    }
    if (!show) continue;
    const xi = x | 0, yi = y | 0;
    if (xi < 0 || yi < 0 || xi + size > CW || yi + size > CH) continue;
    let r = cr[i], g = cg[i], b = cb[i];
    if (glow > 0) { r += (255 - r) * glow; g += (198 - g) * glow; b += (128 - b) * glow; }
    const c = (alpha << 24) | (b << 16) | (g << 8) | r;   // canvas pixels are stored as ABGR
    let p = yi * CW + xi;
    for (let row = 0; row < size; row++, p += CW) for (let q = 0; q < size; q++) buf32[p + q] = c;
  }
  settled = moving === 0;
  ctx.putImageData(frameData, 0, 0);
  blank = false;
}

function frame(now) {
  if (!inView) { running = false; return; }
  const vh = innerHeight;
  const hp = clamp(scrollY / Math.max(1, hero.offsetHeight - vh));
  const introDust = introStart ? 1 - smooth(clamp((now - introStart) / 2600)) : 1;
  const scrollDust = clamp((hp - .03) / .6);
  const target = Math.max(introDust, scrollDust);
  // follow the intro exactly; ease toward the scroll position so fast flicks stay soft
  dust = introDust > scrollDust ? target : dust + (target - dust) * .14;
  if (Math.abs(dust - target) < .0005) dust = target;

  // pointer: only counts while it is over the photo
  if (fine && ptr.over) {
    const r = canvas.getBoundingClientRect();
    ptr.cx = (ptr.x - r.left) / r.width * CW;
    ptr.cy = (ptr.y - r.top) / r.height * CH;
  }
  hover += ((fine && ptr.over && dust < .3 ? 1 : 0) - hover) * .12;
  if (hover < .002) hover = 0;

  // the sharp photo shrinks toward the face as the dust leaves, so the face stays clear longest
  const photoR = Math.max(0, leaveRadius(dust));
  img.style.opacity = '1';
  if (photoR >= FAR) img.style.setProperty('--reveal', 'linear-gradient(#000, #000)');
  else if (photoR <= .05) img.style.setProperty('--reveal', 'linear-gradient(transparent, transparent)');
  else {
    const w = img.offsetWidth, h = img.offsetHeight;
    img.style.setProperty('--reveal', `radial-gradient(ellipse ${(FACE.rx * w * photoR).toFixed(1)}px ${(FACE.ry * h * photoR).toFixed(1)}px at ${(FACE.cx * w).toFixed(1)}px ${(FACE.cy * h).toFixed(1)}px, #000 ${(Math.max(0, 1 - SOFT / photoR) * 100).toFixed(1)}%, transparent 100%)`);
  }
  hero.style.setProperty('--clear', (1 - clamp(dust * 5)).toFixed(3));
  if (hover > 0) {
    const ir = img.getBoundingClientRect();
    img.style.setProperty('--hx', ((ptr.x - ir.left) / ir.width * img.offsetWidth).toFixed(1) + 'px');
    img.style.setProperty('--hy', ((ptr.y - ir.top) / ir.height * img.offsetHeight).toFixed(1) + 'px');
    img.style.setProperty('--hr', (hover * 105).toFixed(1) + 'px');
  } else img.style.setProperty('--hr', '0px');

  // nothing to draw once the dust has all blown away
  if (dust >= 1 && hover === 0 && settled) {
    if (!blank) { ctx.clearRect(0, 0, CW, CH); blank = true; }
  } else draw(now, photoR);

  requestAnimationFrame(frame);
}
function start() { if (!running && inView && n) { running = true; requestAnimationFrame(frame); } }

if (fine) {
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    ptr.x = e.clientX; ptr.y = e.clientY;
    const r = img.getBoundingClientRect();
    ptr.over = e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom;
  }, { passive: true });
  document.addEventListener('pointerleave', () => { ptr.over = false; });
}
new IntersectionObserver(([e]) => { inView = e.isIntersecting; start(); }).observe(hero);

let resizeT;
addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => { try { build(); } catch (err) { /* keep the old grains */ } }, 200);
});

function begin() {
  try {
    if (!build()) throw new Error('figure has no size yet');
  } catch (err) {
    canvas.remove(); markOff(); img.style.opacity = ''; return;
  }
  figure.classList.add('dust-ready');
  img.style.opacity = '0';
  const go = () => { if (!introStart) introStart = performance.now(); };
  if (root.classList.contains('ready')) go();
  else document.addEventListener('portfolio:ready', go, { once: true });
  start();
}
(img.complete ? Promise.resolve() : img.decode()).then(begin, () => { markOff(); });
})();
