/* compare.js: the model comparison, shared by both edits.
   The cursor opens the model picker and clicks "Compare models"; the camera passes through the
   menu into a room of glass towers (height = capability), then tours them one by one while the
   narration describes each model, with a spec card for the model in focus. It ends on every
   model lit together: pick the one that fits the job.
   Compare(F, cfg) -> { render(u) -> [vx, vy], cues: [[u, kind, opts]], SEG }   (u = local seconds) */
(function () {
  const { W, H, clamp, lerp, seg, E, spring, kick, hash, mix, rgba, el, S, show, drift, camVel, Cursor, kcam, smooth } = M;

  const cam3 = (c) => {
    const z = c.z.toFixed(4);
    return `translate3d(${(W / 2 + (c.sx || 0)).toFixed(2)}px,${(H / 2 + (c.sy || 0)).toFixed(2)}px,0) rotateX(${(c.rx || 0).toFixed(3)}deg) rotateY(${(c.ry || 0).toFixed(3)}deg) rotateZ(${(c.rz || 0).toFixed(3)}deg) scale3d(${z},${z},${z}) translate3d(${(-c.cx).toFixed(2)}px,${(-c.cy).toFixed(2)}px,0)`;
  };
  const p3 = (e) => { e.style.transformStyle = 'preserve-3d'; return e; };

  window.Compare = function (F, cfg) {
    const A = cfg.accent, HI = cfg.hi, INK = cfg.ink, MU = cfg.mute;
    const SEG = cfg.seg;
    const cues = [];
    const cue = (u, k, o = {}) => cues.push([u, k, o]);
    const N = cfg.models.length;
    const tour = cfg.tour; // [[from, to], ...] one window per model, weakest first
    const FIN = tour[N - 1][1];

    const root = el('div', 'layer', F);
    root.style.cssText += `;z-index:25;background:${cfg.bg};display:none`;
    const horizon = el('div', 'abs', root);
    horizon.style.cssText = `inset:0;background:radial-gradient(ellipse 62% 48% at 50% 64%, ${rgba(A, 0.2)}, ${rgba(A, 0)} 72%)`;

    /* ---------------- the stage */
    const persp = el('div', 'persp', root);
    const cam = el('div', 'cam', persp);
    const floor = el('div', 'abs', cam);
    floor.style.cssText = `left:0;top:0;width:3600px;height:3000px;transform-origin:0 0;transform:translate3d(-1800px,0,800px) rotateX(-90deg);
      background-image:linear-gradient(${rgba(INK, 0.075)} 1.5px, transparent 1.5px),linear-gradient(90deg, ${rgba(INK, 0.075)} 1.5px, transparent 1.5px);
      background-size:120px 120px;background-position:-60px 20px;
      -webkit-mask-image:radial-gradient(ellipse 44% 38% at 50% 27%, #000 25%, transparent 100%)`;
    const back = el('div', 'abs', cam);
    back.style.cssText = `left:0;top:0;width:3200px;height:1800px;transform:translate3d(-1600px,-1500px,-1500px);background:radial-gradient(ellipse 50% 50% at 50% 60%, ${rgba(A, 0.22)}, ${rgba(A, 0)} 70%)`;

    const towers = cfg.models.map((m, i) => {
      const w = cfg.w, d = cfg.d, x = cfg.xs[i];
      const pool = el('div', 'abs', cam);
      pool.style.cssText = `left:0;top:0;width:760px;height:760px;transform:translate3d(${x - 380}px,0,380px) rotateX(-90deg);transform-origin:0 0;
        background:radial-gradient(circle, ${rgba(A, 0.55)} 0%, ${rgba(A, 0.18)} 30%, ${rgba(A, 0)} 62%);opacity:0`;
      const g = p3(el('div', 'abs', cam));
      g.style.cssText += `;left:0;top:0;width:0;height:0;transform:translate3d(${x}px,0,0)`;
      const glow = el('div', 'abs', g);
      glow.style.cssText = `left:-650px;top:0;width:1300px;height:1300px;background:radial-gradient(circle, ${rgba(HI, 0.45)}, ${rgba(A, 0.16)} 35%, ${rgba(A, 0)} 66%);opacity:0`;
      const beam = el('div', 'abs', g);
      beam.style.cssText = `left:0;top:0;width:${w}px;height:1100px;transform-origin:50% 100%;background:linear-gradient(to top, ${rgba(HI, 0.6)} 0%, ${rgba(A, 0.24)} 30%, ${rgba(A, 0)} 100%);filter:blur(14px);opacity:0`;
      const side = (wd) => { const f = el('div', 'abs', g); f.style.cssText = `left:0;top:0;width:${wd}px;height:10px;background:linear-gradient(180deg, ${cfg.side2}, ${cfg.side});border:1px solid ${rgba(INK, 0.1)}`; return f; };
      const left = side(d), right = side(d);
      const top = el('div', 'abs', g);
      top.style.cssText = `left:0;top:0;width:${w}px;height:${d}px;border:1.5px solid ${rgba(INK, 0.35)}`;
      const front = el('div', 'abs', g);
      front.style.cssText = `left:0;top:0;width:${w}px;height:10px;overflow:hidden;background:linear-gradient(180deg, ${cfg.glass2} 0%, ${cfg.glass} 46%, ${mix(cfg.glass, A, 0.28)} 100%);border:1.5px solid ${rgba(INK, 0.24)}`;
      const ign = el('div', 'abs', front);
      ign.style.cssText = `inset:0;background:${cfg.ignite};opacity:0`;
      const base = el('div', 'abs', front);
      base.style.cssText = `left:0;right:0;bottom:0;height:60%;background:linear-gradient(to top, ${rgba(A, 0.42)}, ${rgba(A, 0)})`;
      const dollars = [0, 1, 2, 3].map((k) => `<span style="opacity:${k < m.cost ? 1 : 0.22}">$</span>`).join('');
      const inner = el('div', 'abs', front, `
        <div class="cf-fam" style="display:flex;align-items:center;gap:9px;font:700 14px Inter;letter-spacing:.16em;color:${MU}"><span style="width:19px;height:19px;color:${A};display:inline-block">${cfg.mark}</span>${cfg.family}</div>
        <div class="cf-name" style="margin-top:6px;font:${cfg.nameFont};letter-spacing:-.02em;color:${INK};white-space:nowrap">${m.name}</div>
        <div class="cf-tag" style="margin-top:6px;font:400 19px/25px Inter;color:${MU};height:50px">${m.tag}</div>
        <div class="cf-st" style="margin-top:20px;display:flex;align-items:center;gap:12px;height:22px;font:600 13.5px Inter;letter-spacing:.1em;color:${MU}"><span style="width:62px">PRICE</span><b class="cf-d" style="font:700 21px Inter;letter-spacing:.06em;color:${INK}">${dollars}</b></div>
        </div>`);
      inner.style.cssText = `left:0;top:0;width:${w}px;padding:26px 26px 0`;
      const fills = [...inner.querySelectorAll('i')];
      const tx = { fam: inner.querySelector('.cf-fam'), name: inner.querySelector('.cf-name'), tag: inner.querySelector('.cf-tag'), st: inner.querySelector('.cf-st'), d: inner.querySelector('.cf-d') };
      const chipW = el('div', 'abs row', g);
      chipW.style.cssText = 'left:0;top:0;width:520px;justify-content:center';
      const chip = el('div', 'row', chipW, `<span style="display:inline-flex;color:${A}">${ICON('check', 23, 2.6)}</span><span>${m.chip}</span>`);
      chip.style.cssText = `gap:10px;height:56px;padding:0 24px 0 18px;border-radius:999px;background:${rgba(INK, 0.1)};border:1.5px solid ${rgba(INK, 0.22)};color:${INK};font:600 24px Inter;opacity:0`;
      const sparks = Array.from({ length: 14 }, (_, k) => {
        const s = el('div', 'abs', g);
        const r = 3 + hash(k * 3.1 + i) * 4.5;
        s.style.cssText = `left:${-r}px;top:${-r}px;width:${2 * r}px;height:${2 * r}px;border-radius:50%;background:${k % 3 ? HI : '#fff'};box-shadow:0 0 ${r * 3}px ${HI};opacity:0`;
        return { s, x: (hash(k * 7.7 + i) - 0.5) * w * 1.3, z: (hash(k * 5.3 + i) - 0.5) * d * 1.2, v: 140 + hash(k * 2.9 + i) * 220, o: hash(k * 9.1 + i) };
      });
      const rise0 = cfg.riseAt + i * 0.12;
      return { m, i, x, w, d, g, pool, glow, beam, left, right, top, front, ign, inner, fills, tx, chip, chipW, sparks, rise0 };
    });

    /* spotlight weight of tower i at time u */
    const spot = (i, u) => {
      const [a, b] = tour[i];
      return E.inOut(seg(u, a - 0.3, a + 0.25)) * (1 - E.inOut(seg(u, b - 0.25, b + 0.15)));
    };
    const finale = (u) => E.inOut(seg(u, FIN - 0.1, FIN + 0.6));
    towers.forEach((q, i) => { cue(tour[i][0] + 0.05, 'check', { n: Math.min(3, i + (4 - N)) }); });
    cue(cfg.riseAt, 'tiles', { d: 0.9 }); cue(FIN + 0.05, 'success2'); cue(FIN + 0.3, 'glint');

    /* camera: establish, visit each tower, pull back for the finale */
    const focus = (i) => {
      const t = towers[i], h = t.m.h, z = cfg.tourZ || 0.95;
      return { cx: t.x - 300 / z, cy: -(h + 130) / 2, z, rx: -6, ry: 12, rz: 0 };
    };
    const ck = [
      [cfg.clickAt + 0.1, { cx: 0, cy: -260, z: 0.36, rx: -30, ry: -28, rz: -3 }],
      [tour[0][0] - 0.5, { cx: 0, cy: -360, z: 0.74, rx: -12, ry: -12, rz: 0 }, E.outExpo],
    ];
    towers.forEach((q, i) => {
      const f = focus(i);
      ck.push([tour[i][0] + 0.35, f, E.inOut5]);
      ck.push([tour[i][1] - 0.15, { ...f, cx: f.cx + 26, z: f.z * 1.035, ry: f.ry - 3 }, E.inOut]);
    });
    ck.push([FIN + 0.75, { cx: 0, cy: -380, z: 0.8, rx: -10, ry: -7, rz: 0 }, E.inOut5]);
    ck.push([SEG - 0.3, { cx: 0, cy: -390, z: 0.88, rx: -8, ry: 5, rz: 0.5 }, E.inOut]);
    ck.push([SEG, { cx: 0, cy: -420, z: 1.15, rx: -4, ry: 8, rz: 1 }, E.inExpo]);
    const camS = smooth(kcam(ck), 0.06);
    const camF = (u) => { const c = camS(u); const dr = drift(u + 50, 0.8, 21); c.sx = dr.sx; c.sy = dr.sy; c.rz += dr.rz; return c; };
    cue(SEG - 0.9, 'riser', { d: 0.85 });

    /* ---------------- spec cards (screen space, left) */
    const shade = el('div', 'abs', root);
    shade.style.cssText = `inset:0;background:linear-gradient(90deg, ${rgba(cfg.bg, 0.97)} 0%, ${rgba(cfg.bg, 0.9)} 30%, ${rgba(cfg.bg, 0.55)} 44%, ${rgba(cfg.bg, 0)} 58%);opacity:0`;
    const cards = cfg.models.map((m, i) => {
      const c = el('div', 'abs', root);
      c.style.cssText = 'left:130px;top:0;width:640px;height:1080px;display:none';
      const meter = (lab, v) => `<div style="display:flex;align-items:center;gap:18px;height:30px"><span style="width:96px;font:700 15px Inter;letter-spacing:.14em;color:${MU}">${lab}</span>
        <div style="position:relative;width:330px;height:12px;border-radius:6px;background:${rgba(INK, 0.13)};overflow:hidden"><i class="sc-f" data-v="${v}" style="position:absolute;left:0;top:0;bottom:0;width:0;border-radius:6px;background:linear-gradient(90deg, ${A}, ${HI})"></i></div></div>`;
      const dl = [0, 1, 2, 3].map((k) => `<span style="opacity:${k < m.cost ? 1 : 0.22}">$</span>`).join('');
      const parts = [
        `<div style="display:flex;align-items:center;gap:12px;font:700 16px Inter;letter-spacing:.2em;color:${A}"><span style="width:22px;height:22px;display:inline-block">${cfg.mark}</span>${cfg.family}<span style="color:${MU};margin-left:6px">${String(i + 1).padStart(2, '0')} / ${String(N).padStart(2, '0')}</span></div>`,
        `<div style="font:${cfg.cardNameFont};letter-spacing:-.03em;color:${INK};line-height:1.05">${m.name}</div>`,
        `<div style="display:inline-flex;align-items:center;gap:10px;height:46px;padding:0 20px 0 14px;border-radius:999px;background:${rgba(A, 0.16)};border:1.5px solid ${rgba(A, 0.5)};color:${INK};font:600 21px Inter"><span style="display:inline-flex;color:${A}">${ICON('check', 21, 2.6)}</span>${m.chip}</div>`,
        `<div><div style="font:700 15px Inter;letter-spacing:.14em;color:${MU}">BEST FOR</div><div style="margin-top:8px;font:${cfg.bestFont};color:${INK};width:600px">${m.best}</div></div>`,
        `<div style="display:flex;flex-direction:column;gap:14px">
          <div style="display:flex;align-items:center;gap:18px;height:34px"><span style="width:118px;font:700 15px Inter;letter-spacing:.14em;color:${MU}">PRICE</span>${m.price ? `<span style="font:600 24px Inter;color:${INK}">${m.price}</span>` : `<span style="font:700 28px Inter;letter-spacing:.06em;color:${INK}">${dl}</span><span style="margin-left:4px;font:500 18px Inter;color:${MU}">${cfg.priceNote || ''}</span>`}</div>
          ${m.test ? `<div style="display:flex;align-items:center;gap:18px;height:34px"><span style="width:118px;font:700 15px Inter;letter-spacing:.14em;color:${MU}">OUR TEST</span>${m.test.marks ? m.test.marks.map((ok) => `<span style="display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:50%;background:${ok ? A : rgba(INK, 0.15)};color:${cfg.ignInk}">${ICON(ok ? 'check' : 'x', 19, 3)}</span>`).join('') + `<span style="margin-left:6px;font:600 24px Inter;color:${INK}">${m.test.score}</span>` : `<span style="font:500 22px Inter;color:${MU}">${m.test.none}</span>`}</div>` : ''}
        </div>`,
      ];
      const tops = [292, 330, 448, 528, 668];
      const rows = parts.map((p, k) => {
        const mask = el('div', 'abs', c); mask.style.cssText = `left:0;top:${tops[k]}px;overflow:hidden;padding:4px 10px 10px 0`;
        const r = el('div', '', mask, p);
        return r;
      });
      return { c, rows, fills: [...c.querySelectorAll('.sc-f')] };
    });
    // closing captions: [[from, html], ...], each holds until the next one
    const caps = (cfg.caps || [[FIN + 0.35, cfg.capEnd]]).map(([at, h], k, arr) => {
      const e = el('div', 'abs', root, h);
      e.style.cssText = `left:0;width:1920px;top:948px;text-align:center;font:${cfg.capFont};color:${INK};letter-spacing:-.01em;opacity:0`;
      e.querySelectorAll('b').forEach((q) => (q.style.cssText = `color:${A};font-weight:inherit;text-shadow:0 0 28px ${rgba(A, 0.55)}`));
      return { e, at, to: arr[k + 1] ? arr[k + 1][0] : SEG - 0.2 };
    });
    const note = el('div', 'abs', root, cfg.note || 'Tower height shows each model\u2019s tier, not a score');
    note.style.cssText = `right:56px;bottom:34px;font:500 17px Inter;color:${rgba(INK, 0.42)};letter-spacing:.02em;opacity:0`;

    /* ---------------- the model picker */
    const PK = el('div', 'abs', root);
    PK.style.cssText = 'left:0;top:0;width:1920px;height:1080px';
    const P = cfg.picker;
    const ROW = 100, HEAD = 72, CWD = 740, FOOT = 92;
    const cardH = HEAD + N * ROW + FOOT + 10;
    const cardL = 960 - CWD / 2, cardT = 548 - cardH / 2;
    const card = el('div', 'abs', PK);
    card.style.cssText = `left:${cardL}px;top:${cardT}px;width:${CWD}px;height:${cardH}px;border-radius:22px;background:${P.bg};border:1.5px solid ${P.border};box-shadow:0 40px 120px rgba(0,0,0,.6), 0 0 0 1px rgba(0,0,0,.4), 0 0 120px ${rgba(A, 0.14)};transform-origin:50% 50%`;
    el('div', 'abs', card, P.title).style.cssText = `left:28px;top:26px;font:600 17px Inter;letter-spacing:.02em;color:${P.mute}`;
    const order = cfg.models.map((m, i) => i).reverse();
    const rows = order.map((mi, r) => {
      const m = cfg.models[mi];
      const row = el('div', 'abs', card);
      row.style.cssText = `left:10px;top:${HEAD + r * ROW}px;width:${CWD - 20}px;height:${ROW - 6}px;border-radius:14px`;
      const hl = el('div', 'abs', row); hl.style.cssText = `inset:0;border-radius:14px;background:${P.hover};opacity:0`;
      el('div', 'abs', row, `<div style="font:600 25px Inter;color:${P.ink}">${P.prefix || ''}${m.name}</div><div style="margin-top:6px;font:400 18px Inter;color:${P.mute}">${m.desc}</div>`).style.cssText = 'left:20px;top:16px';
      if (mi === P.checkedModel) { const ck = el('div', 'abs', row, ICON('check', 28, 2.4)); ck.style.cssText = `right:22px;top:${(ROW - 6) / 2 - 14}px;color:${P.ink}`; }
      return { row, hl, cy: cardT + HEAD + r * ROW + (ROW - 6) / 2 };
    });
    const divider = el('div', 'abs', card); divider.style.cssText = `left:24px;right:24px;top:${HEAD + N * ROW + 4}px;height:1.5px;background:${P.border}`;
    const foot = el('div', 'abs', card);
    foot.style.cssText = `left:10px;top:${HEAD + N * ROW + 12}px;width:${CWD - 20}px;height:${FOOT - 14}px;border-radius:14px`;
    const fhl = el('div', 'abs', foot); fhl.style.cssText = `inset:0;border-radius:14px;background:${rgba(A, 0.16)};opacity:0`;
    el('div', 'abs row', foot, `<span style="display:inline-flex;color:${A}">${ICON('sliders', 26, 2.2)}</span><span>Compare models</span><span style="margin-left:auto;display:inline-flex;color:${P.mute};transform:rotate(-90deg)">${ICON('chev', 24, 2.4)}</span>`)
      .style.cssText = `left:20px;right:22px;top:0;bottom:0;gap:14px;font:600 24px Inter;color:${P.ink}`;
    const footY = cardT + HEAD + N * ROW + 12 + (FOOT - 14) / 2;
    const hov = Array.from({ length: N }, (_, k) => cfg.hoverAt + k * cfg.hoverStep); // top row first
    const tClick = cfg.clickAt;
    const keys = [{ t: cfg.pickAt + 0.15, x: 1640, y: 1040 }];
    hov.forEach((t, k) => keys.push({ t, x: 1150 - k * 10, y: rows[k].cy + 8, hand: true, arc: k ? 0.03 : 0.12, e: k ? E.inOut : E.inOut5 }));
    keys.push({ t: tClick - 0.18, x: 900, y: footY + 8, hand: true, arc: 0.06 });
    const cur = Cursor(PK, keys, [tClick], { ring: A, from: cfg.pickAt + 0.15, to: tClick + 0.5 });
    hov.forEach((t) => cue(t, 'tick'));
    cue(cfg.pickAt, 'panel'); cue(tClick, 'click'); cue(tClick + 0.12, 'whip');

    /* ---------------- flash in from the previous scene, out into the next */
    const flash = el('div', 'abs', root);
    flash.style.cssText = `inset:0;background:${cfg.flash};z-index:5`;
    const veil = el('div', 'abs', root);
    veil.style.cssText = 'inset:0;background:radial-gradient(ellipse 75% 70% at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,.5) 100%);z-index:4;pointer-events:none';

    function towerFaces(q, h) {
      const { w, d } = q;
      S(q.front, 'height', h.toFixed(1) + 'px');
      S(q.front, 'transform', `translate3d(${(-w / 2).toFixed(1)}px,${(-h).toFixed(1)}px,${(d / 2).toFixed(1)}px)`);
      S(q.left, 'height', h.toFixed(1) + 'px'); S(q.right, 'height', h.toFixed(1) + 'px');
      S(q.left, 'transform', `translate3d(${(-w / 2 - d / 2).toFixed(1)}px,${(-h).toFixed(1)}px,0) rotateY(-90deg)`);
      S(q.right, 'transform', `translate3d(${(w / 2 - d / 2).toFixed(1)}px,${(-h).toFixed(1)}px,0) rotateY(90deg)`);
      S(q.top, 'transform', `translate3d(${(-w / 2).toFixed(1)}px,${(-h - d / 2).toFixed(1)}px,0) rotateX(90deg)`);
    }

    function render(u) {
      if (!show(root, u >= 0 && u < SEG)) return [0, 0];
      let vel = [0, 0];

      /* picker */
      if (show(PK, u >= cfg.pickAt - 0.05 && u < tClick + 0.7)) {
        const pin = spring(u - cfg.pickAt, 2.2, 0.55);
        const pout = E.in(seg(u, tClick + 0.12, tClick + 0.6));
        S(card, 'opacity', (clamp(pin * 2) * (1 - pout)).toFixed(3));
        S(card, 'transform', `translateY(${((1 - pin) * 60).toFixed(1)}px) scale(${((0.93 + 0.07 * pin) * (1 + 0.04 * seg(u, cfg.pickAt, tClick)) + pout * 1.1).toFixed(4)}) rotateX(${((1 - pin) * 18).toFixed(2)}deg)`);
        S(card, 'filter', pout > 0.01 ? `blur(${(pout * 22).toFixed(1)}px)` : 'none');
        const k = hov.filter((t) => t <= u + 0.07).length - 1;
        rows.forEach((r, ri) => {
          const on = k === ri && u < tClick - 0.3 ? E.out(seg(u, hov[ri] - 0.07, hov[ri] + 0.04)) : 0;
          const was = k > ri || u >= tClick - 0.3 ? 1 - E.out(seg(u, (hov[ri + 1] ?? tClick - 0.3) - 0.07, (hov[ri + 1] ?? tClick - 0.3) + 0.05)) : 0;
          S(r.hl, 'opacity', Math.max(on, k === ri ? on : was * (k >= ri ? 1 : 0)).toFixed(3));
        });
        S(fhl, 'opacity', E.out(seg(u, tClick - 0.3, tClick - 0.15)).toFixed(3));
        S(foot, 'transform', `scale(${(1 - 0.02 * kick(u - tClick, 3.2, 0.35)).toFixed(4)})`);
        cur.render(u);
      }

      /* stage */
      if (show(persp, u >= tClick + 0.05)) {
        const c = camF(u);
        S(cam, 'transform', cam3(c));
        vel = camVel(camF, u);
        S(persp, 'opacity', E.out(seg(u, tClick + 0.1, tClick + 0.55)).toFixed(3));
        show(floor, c.z < 2.0);
        const fin = finale(u);
        let maxSpot = 0;
        towers.forEach((q, i) => (maxSpot = Math.max(maxSpot, spot(i, u))));
        towers.forEach((q, i) => {
          const p = seg(u, q.rise0, q.rise0 + 0.85);
          const h = Math.max(2, q.m.h * (E.out(p) + 0.012 * kick(u - q.rise0 - 0.85, 2.2, 0.35)));
          towerFaces(q, h);
          const sp = spot(i, u);
          // the finale lights every model, in a wave from left to right
          const wave = fin * E.inOut(seg(u, FIN + i * 0.12, FIN + 0.5 + i * 0.12));
          const lit = Math.max(sp, 0.62 * wave);
          const dim = 1 - 0.5 * maxSpot * (1 - sp) * (1 - fin);
          [q.front, q.left, q.right, q.top].forEach((f) => S(f, 'opacity', dim.toFixed(3)));
          const flashTop = seg(u, q.rise0, q.rise0 + 0.1) * Math.exp(-Math.max(0, u - q.rise0 - 0.85) * 4);
          S(q.top, 'background', mix(A, '#ffffff', Math.max(flashTop, lit) * 0.7).replace('rgb(', 'rgba(').replace(')', `,${(0.45 + 0.5 * Math.max(flashTop, lit)).toFixed(3)})`));
          S(q.pool, 'opacity', (seg(u, q.rise0, q.rise0 + 0.4) * (0.45 + 0.35 * q.m.power) * (1 + lit * 0.9) * dim).toFixed(3));
          S(q.ign, 'opacity', (lit * 0.96).toFixed(3));
          const ic = mix(INK, cfg.ignInk, lit);
          S(q.tx.name, 'color', ic); S(q.tx.d, 'color', ic);
          ['fam', 'tag', 'st'].forEach((k2) => S(q.tx[k2], 'color', mix(MU, cfg.ignInk, lit * 0.82)));
          S(q.front, 'boxShadow', `0 0 ${(70 * lit).toFixed(0)}px ${rgba(HI, 0.55 * lit)}`);
          // chip pops when the tour reaches this model, then stays
          const cp = spring(u - tour[i][0] - 0.05, 2.6, 0.42);
          S(q.chip, 'opacity', (clamp(cp * 2) * dim).toFixed(3));
          S(q.chipW, 'transform', `translate3d(-260px,${(-h - 88 - (1 - cp) * 30).toFixed(1)}px,${(q.d / 2).toFixed(1)}px) scale(${(0.5 + 0.5 * cp).toFixed(3)})`);
          const bp = E.outExpo(seg(u, tour[i][0] - 0.1, tour[i][0] + 0.7));
          S(q.beam, 'transform', `translate3d(${(-q.w / 2).toFixed(1)}px,${(-h - 1100).toFixed(1)}px,0) scaleY(${Math.max(0.001, Math.max(bp * sp, wave * 0.7)).toFixed(4)}) scaleX(${(1.1 + 0.06 * Math.sin(u * 7)).toFixed(3)})`);
          S(q.beam, 'opacity', (lit * 0.8).toFixed(3));
          S(q.glow, 'transform', `translate3d(0,${(-h - 650).toFixed(1)}px,-240px)`);
          S(q.glow, 'opacity', (lit * 0.85).toFixed(3));
          q.sparks.forEach((s, k) => {
            const age = u - tour[i][0] - s.o * 0.4;
            if (!show(s.s, lit > 0.05 && age > 0)) return;
            const span = 520, yy = (age * s.v + s.o * 260) % span;
            S(s.s, 'transform', `translate3d(${(s.x + Math.sin(age * 3 + k) * 12).toFixed(1)}px,${(-h - yy).toFixed(1)}px,${s.z.toFixed(1)}px)`);
            S(s.s, 'opacity', (lit * clamp(age * 4) * (1 - yy / span)).toFixed(3));
          });
        });
        S(back, 'opacity', (0.6 + 0.4 * Math.max(maxSpot, fin)).toFixed(3));
      }
      S(horizon, 'opacity', (0.5 + 0.5 * seg(u, tClick, tClick + 0.7)).toFixed(3));

      /* spec cards follow the tour */
      S(shade, 'opacity', (E.inOut(seg(u, tour[0][0] - 0.3, tour[0][0] + 0.2)) * (1 - E.inOut(seg(u, FIN + 0.1, FIN + 0.55)))).toFixed(3));
      cards.forEach((cd, i) => {
        const [a, b] = tour[i];
        if (!show(cd.c, u >= a - 0.1 && u < b + 0.25)) return;
        cd.rows.forEach((r, k) => {
          const pin = E.outExpo(seg(u, a + 0.05 + k * 0.07, a + 0.75 + k * 0.07));
          const pout = E.in(seg(u, b - 0.2 + k * 0.025, b + 0.12 + k * 0.025));
          S(r, 'transform', `translateY(${((1 - pin) * 105 - pout * 105).toFixed(2)}%)`);
        });
        cd.fills.forEach((f, k) => (f.style.width = (100 * +f.dataset.v * E.out(seg(u, a + 0.45 + k * 0.1, a + 1.25 + k * 0.1))).toFixed(1) + '%'));
      });
      caps.forEach(({ e, at, to }) => {
        const ce = E.outExpo(seg(u, at, at + 0.55)) * (1 - E.in(seg(u, to - 0.35, to)));
        if (!show(e, ce > 0.001)) return;
        S(e, 'opacity', ce.toFixed(3));
        S(e, 'transform', `translateY(${((1 - ce) * 22).toFixed(1)}px)`);
        S(e, 'filter', ce < 0.98 ? `blur(${((1 - ce) * 10).toFixed(1)}px)` : 'none');
      });
      S(note, 'opacity', (E.out(seg(u, tClick + 0.6, tClick + 1.2)) * (1 - seg(u, SEG - 0.6, SEG - 0.3))).toFixed(3));

      S(flash, 'opacity', (u < 0.5 ? 1 - E.out(seg(u, 0, 0.45)) : E.in(seg(u, SEG - 0.28, SEG))).toFixed(3));
      return vel;
    }

    return { render, cues, SEG, root };
  };
})();
