/* Suhail Chalil — portfolio motion.
   One loop reads the scroll and the pointer and writes CSS custom properties;
   style.css does the moving. Reduced motion (html.still) skips all of it.
   The photo's dust effect lives in dust.js. */
(() => {
'use strict';
const root = document.documentElement;
const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
root.classList.toggle('still', still);
root.classList.toggle('fine', fine && !still);

/* ---------- loader: count to 100, then lift ---------- */
const loader = $('[data-loader]'), loaderCount = $('[data-loader-count]');
let isReady = false;
function ready() {
  if (isReady) return;
  isReady = true;
  root.classList.add('ready');
  document.dispatchEvent(new Event('portfolio:ready'));
  setTimeout(() => loader && loader.remove(), 1500);
}
if (still || !loader) ready();
else {
  const t0 = performance.now(), MIN = 1200;
  const tick = now => {
    const k = clamp((now - t0) / MIN);
    loaderCount.textContent = String(Math.round(k * 100)).padStart(3, '0');
    if (k < 1) { requestAnimationFrame(tick); return; }
    if (document.readyState === 'complete') ready();
    else addEventListener('load', ready, { once: true });
  };
  requestAnimationFrame(tick);
  setTimeout(ready, 4000);            // never hold the page longer than this
}

/* ---------- words of the about statement ---------- */
const wordsEl = $('[data-words]');
if (wordsEl) wordsEl.innerHTML = wordsEl.textContent.trim().split(/\s+/).map(w => `<span class="w">${w}</span>`).join(' ');
const words = $$('.w');

/* ---------- reveal on enter ---------- */
const revealables = $$('.label, .section-title, .stats li, .svc li, .contact-title, .contact-row, .p-info > *');
revealables.forEach(el => el.classList.add('rv'));
const revealObs = new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add('in'); revealObs.unobserve(e.target); }
}), { rootMargin: '0px 0px -8% 0px' });
revealables.forEach(el => revealObs.observe(el));
const projObs = new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add('in'); projObs.unobserve(e.target); }
}), { threshold: .2 });
$$('.project').forEach(p => projObs.observe(p));

/* ---------- numbers count up once ---------- */
const countObs = new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return;
  countObs.unobserve(e.target);
  const to = Number(e.target.dataset.count);
  if (still || to < 2) { e.target.textContent = to; return; }
  const t0 = performance.now(), dur = 1700;
  const step = t => {
    const k = clamp((t - t0) / dur);
    e.target.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  e.target.textContent = '0';
  requestAnimationFrame(step);
}), { threshold: .6 });
$$('[data-count]').forEach(n => countObs.observe(n));

/* ---------- project clips play while on screen ---------- */
const clipObs = new IntersectionObserver(es => es.forEach(e => {
  const v = e.target;
  if (e.isIntersecting) {
    if (!v.src) { v.src = v.dataset.src; v.addEventListener('playing', () => v.classList.add('is-playing'), { once: true }); }
    v.play().catch(() => {});
  } else v.pause();
}), { threshold: .25 });
if (!still) $$('.p-media video').forEach(v => clipObs.observe(v));

if (still) return;   // everything below is motion

/* ---------- pointer ---------- */
const pointer = { x: innerWidth / 2, y: innerHeight / 2, nx: 0, ny: 0, mouse: false };
addEventListener('pointermove', e => {
  pointer.x = e.clientX; pointer.y = e.clientY;
  pointer.nx = e.clientX / innerWidth * 2 - 1;
  pointer.ny = e.clientY / innerHeight * 2 - 1;
  pointer.mouse = e.pointerType === 'mouse';
}, { passive: true });

/* tilt on project pictures */
if (fine) $$('[data-tilt]').forEach(el => {
  el.addEventListener('pointermove', e => {
    const r = el.getBoundingClientRect();
    el.style.setProperty('--tx', ((e.clientX - r.left) / r.width * 2 - 1).toFixed(3));
    el.style.setProperty('--ty', ((e.clientY - r.top) / r.height * 2 - 1).toFixed(3));
  });
  el.addEventListener('pointerleave', () => { el.style.setProperty('--tx', 0); el.style.setProperty('--ty', 0); });
});

/* magnetic contact button */
$$('[data-magnet]').forEach(el => {
  const inner = el.firstElementChild;
  el.addEventListener('pointermove', e => {
    const r = el.getBoundingClientRect();
    const x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
    el.style.transform = `translate(${x * .35}px, ${y * .35}px)`;
    inner.style.transform = `translate(${x * .2}px, ${y * .2}px)`;
  });
  el.addEventListener('pointerleave', () => { el.style.transform = ''; inner.style.transform = ''; });
});

/* custom cursor with a label over work */
const dot = $('[data-cursor-dot]'), dotLabel = $('[data-cursor-label]');
let cx = pointer.x, cy = pointer.y;
if (fine) {
  document.addEventListener('pointerover', e => {
    const labelled = e.target.closest('[data-cursor]');
    const link = e.target.closest('a, button');
    dot.classList.toggle('is-label', !!labelled);
    dot.classList.toggle('is-link', !labelled && !!link);
    if (labelled) dotLabel.textContent = labelled.dataset.cursor;
  });
  document.addEventListener('pointerleave', () => { dot.style.opacity = 0; });
  document.addEventListener('pointerenter', () => { dot.style.opacity = 1; });
}

/* marquees: copy the row once so it loops without a seam */
const marquees = $$('[data-marquee]').map(m => {
  const row = m.firstElementChild;
  row.innerHTML += row.innerHTML;
  const item = { m, row, x: 0, dir: Number(m.dataset.dir) || -1, on: false };
  new IntersectionObserver(([e]) => { item.on = e.isIntersecting; }).observe(m);
  return item;
});

/* ---------- measuring ---------- */
const hero = $('[data-hero]'), rig = $('[data-rig]'), figure = $('[data-figure]');
const about = $('[data-about]'), stack = $('[data-stack]'), projects = $$('.project');
const designs = $('[data-designs]'), rail = $('[data-rail]'), phones = $$('.phone'), railBar = $('[data-rail-bar]');
const docTop = el => el.getBoundingClientRect().top + scrollY;
let W = 0, H = 0, heroLen = 1, stackTop = 0, stackOn = false, designsTop = 0, railTravel = 0, pinRail = false;

function measure() {
  W = innerWidth; H = innerHeight;
  heroLen = Math.max(1, hero.offsetHeight - H);
  stackOn = W > 900;
  stackTop = docTop(stack);
  pinRail = W > 900;
  if (pinRail) {
    rail.style.transform = 'none';
    railTravel = Math.max(0, rail.scrollWidth - W);
    designs.style.height = (H + railTravel) + 'px';
  } else {
    railTravel = 0;
    designs.style.height = '';
    rail.style.transform = '';
  }
  designsTop = docTop(designs);
  if (!stackOn) projects.forEach(p => p.style.setProperty('--c', 0));
}
let resizeT;
addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(measure, 120); });
addEventListener('load', measure);
measure();

/* ---------- the loop ---------- */
let rx = 0, ry = 0, sx = 60, sy = 35, lastY = scrollY, vel = 0;
function frame(now) {
  const y = scrollY;
  vel = lerp(vel, y - lastY, .1);
  lastY = y;

  /* hero: depth tilt follows the pointer, or drifts on its own */
  if (y < heroLen + H) {
    const hp = clamp(y / heroLen);
    hero.style.setProperty('--hp', hp.toFixed(4));
    let ty, tx;
    if (pointer.mouse) { tx = pointer.nx * 10; ty = -pointer.ny * 6; }
    else { tx = Math.sin(now / 2600) * 6; ty = Math.cos(now / 3300) * 3; }
    ry = lerp(ry, tx, .055); rx = lerp(rx, ty, .055);
    rig.style.setProperty('--ry', ry.toFixed(3));
    rig.style.setProperty('--rx', rx.toFixed(3));
    const r = figure.getBoundingClientRect();
    sx = lerp(sx, clamp((pointer.x - r.left) / r.width, -.1, 1.1) * 100, .08);
    sy = lerp(sy, clamp((pointer.y - r.top) / r.height, -.1, 1.1) * 100, .08);
    figure.style.setProperty('--sx', sx.toFixed(1) + '%');
    figure.style.setProperty('--sy', sy.toFixed(1) + '%');
  }

  /* about: words light up as the statement moves through the screen */
  const ar = about.getBoundingClientRect();
  if (ar.top < H && ar.bottom > 0) {
    const p = clamp((H * .82 - ar.top) / (ar.height * .62));
    const upto = p * words.length;
    words.forEach((w, i) => w.classList.toggle('on', i < upto));
  }

  /* work: each card sinks back as the next one covers it */
  if (stackOn) {
    for (let i = 0; i < projects.length - 1; i++) {
      const c = clamp((y - (stackTop + i * H)) / H);
      if (projects[i]._c !== c) { projects[i]._c = c; projects[i].style.setProperty('--c', c.toFixed(3)); }
    }
  }

  /* designs: the rail slides sideways and each phone turns toward the middle */
  const dr = designs.getBoundingClientRect();
  if (dr.top < H && dr.bottom > 0) {
    if (pinRail) {
      const dp = clamp((y - designsTop) / Math.max(1, railTravel));
      rail.style.transform = `translate3d(${(-dp * railTravel).toFixed(1)}px, 0, 0)`;
      railBar.style.transform = `scaleX(${dp.toFixed(4)})`;
    }
    phones.forEach(ph => {
      const r = ph.getBoundingClientRect();
      const d = clamp(((r.left + r.width / 2) - W / 2) / W, -1, 1);
      ph.style.setProperty('--d', d.toFixed(3));
      ph.style.setProperty('--ad', Math.abs(d).toFixed(3));
    });
  }

  /* marquees run faster while you scroll */
  const boost = 1 + Math.min(14, Math.abs(vel) * .35);
  marquees.forEach(mq => {
    if (!mq.on) return;
    const half = mq.row.scrollWidth / 2;
    mq.x += mq.dir * .55 * boost;
    if (mq.x <= -half) mq.x += half;
    if (mq.x > 0) mq.x -= half;
    mq.row.style.transform = `translate3d(${mq.x.toFixed(1)}px, 0, 0)`;
  });

  /* cursor */
  if (fine) {
    cx = lerp(cx, pointer.x, .22); cy = lerp(cy, pointer.y, .22);
    dot.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0)`;
  }

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
})();
