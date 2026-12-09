/* compare.js: the "which one is the strongest?" stage, shared by both edits.
   A real model picker the cursor clicks, then the same prompt races through every model:
   glass towers rise out of the floor, the fastest finishes first, the tallest is the strongest.
   Compare(F, cfg) -> { render(u) -> [vx, vy], cues: [[u, kind, opts]], SEG }   (u = local seconds) */
(function () {
  const { W, H, clamp, lerp, seg, E, spring, kick, hash, noise1, mix, rgba, el, S, show, html, drift, camVel, Words, Cursor, kcam, smooth } = M;
  const SEG = 9.6;

  const cam3 = (c) => {
    const z = c.z.toFixed(4);
    return `translate3d(${(W / 2 + (c.sx || 0)).toFixed(2)}px,${(H / 2 + (c.sy || 0)).toFixed(2)}px,0) rotateX(${(c.rx || 0).toFixed(3)}deg) rotateY(${(c.ry || 0).toFixed(3)}deg) rotateZ(${(c.rz || 0).toFixed(3)}deg) scale3d(${z},${z},${z}) translate3d(${(-c.cx).toFixed(2)}px,${(-c.cy).toFixed(2)}px,0)`;
  };
  const p3 = (e) => { e.style.transformStyle = 'preserve-3d'; return e; };

  window.Compare = function (F, cfg) {
    const A = cfg.accent, HI = cfg.hi, INK = cfg.ink, MU = cfg.mute;
    const cues = [];
    const cue = (u, k, o = {}) => cues.push([u, k, o]);
    const N = cfg.models.length;
    const iS = N - 1; // the strongest sits on the right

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
      const w = cfg.w, d = cfg.d;
      const x = cfg.xs[i];
      const pool = el('div', 'abs', cam);
      pool.style.cssText = `left:0;top:0;width:760px;height:760px;transform:translate3d(${x - 380}px,0,380px) rotateX(-90deg);transform-origin:0 0;
        background:radial-gradient(circle, ${rgba(A, 0.55)} 0%, ${rgba(A, 0.18)} 30%, ${rgba(A, 0)} 62%);opacity:0`;
      const g = p3(el('div', 'abs', cam));
      g.style.cssText += `;left:0;top:0;width:0;height:0;transform:translate3d(${x}px,0,0)`;
      const glow = el('div', 'abs', g); // light behind the tower
      glow.style.cssText = `left:-700px;top:0;width:1400px;height:1400px;background:radial-gradient(circle, ${rgba(HI, 0.5)}, ${rgba(A, 0.18)} 35%, ${rgba(A, 0)} 66%);opacity:0`;
      const beam = el('div', 'abs', g);
      beam.style.cssText = `left:0;top:0;width:${w}px;height:1700px;transform-origin:50% 100%;background:linear-gradient(to top, ${rgba(HI, 0.75)} 0%, ${rgba(A, 0.32)} 26%, ${rgba(A, 0)} 100%);filter:blur(14px);opacity:0`;
      const core = el('div', 'abs', g);
      core.style.cssText = `left:0;top:0;width:${(w * 0.28).toFixed(0)}px;height:1700px;transform-origin:50% 100%;background:linear-gradient(to top, #fff 0%, ${rgba(HI, 0.6)} 22%, ${rgba(HI, 0)} 85%);filter:blur(6px);opacity:0`;
      const side = (wd) => { const f = el('div', 'abs', g); f.style.cssText = `left:0;top:0;width:${wd}px;height:10px;background:linear-gradient(180deg, ${cfg.side2}, ${cfg.side});border:1px solid ${rgba(INK, 0.1)}`; return f; };
      const left = side(d), right = side(d);
      const top = el('div', 'abs', g);
      top.style.cssText = `left:0;top:0;width:${w}px;height:${d}px;background:${rgba(A, 0.5)};border:1.5px solid ${rgba(INK, 0.35)}`;
      const front = el('div', 'abs', g);
      front.style.cssText = `left:0;top:0;width:${w}px;height:10px;overflow:hidden;background:linear-gradient(180deg, ${cfg.glass2} 0%, ${cfg.glass} 46%, ${mix(cfg.glass, A, 0.28)} 100%);border:1.5px solid ${rgba(INK, 0.24)};box-shadow:inset 0 2px 0 ${rgba(INK, 0.28)}`;
      const ign = el('div', 'abs', front);
      ign.style.cssText = `inset:0;background:${cfg.ignite};opacity:0`;
      const fill = el('div', 'abs', front); // light gathers at the base
      fill.style.cssText = `left:0;right:0;bottom:0;height:60%;background:linear-gradient(to top, ${rgba(A, 0.42)}, ${rgba(A, 0)})`;
      const bars = (v) => `<div class="cf-bar" style="position:relative;flex:1;height:9px;border-radius:5px;background:${rgba(INK, 0.13)};overflow:hidden"><i style="position:absolute;left:0;top:0;bottom:0;width:0;border-radius:5px;background:linear-gradient(90deg, ${A}, ${HI})"></i></div>`;
      const dollars = '<b style="font-weight:700;letter-spacing:.06em">' + [0, 1, 2, 3].map((k) => `<span class="cd" data-k="${k}">$</span>`).join('') + '</b>';
      const inner = el('div', 'abs', front, `
        <div class="cf-fam" style="display:flex;align-items:center;gap:9px;font:700 14px Inter;letter-spacing:.16em;color:${MU}"><span style="width:19px;height:19px;color:${A};display:inline-block">${cfg.mark}</span>${cfg.family}</div>
        <div class="cf-name" style="margin-top:6px;font:${cfg.nameFont};letter-spacing:-.02em;color:${INK};white-space:nowrap">${m.name}</div>
        <div class="cf-tag" style="margin-top:6px;font:400 19px/25px Inter;color:${MU};height:50px">${m.tag}</div>
        <div class="cf-st" style="margin-top:20px;display:flex;flex-direction:column;gap:14px;font:600 13.5px Inter;letter-spacing:.1em;color:${MU}">
          <div style="display:flex;align-items:center;gap:12px"><span style="width:62px">POWER</span>${bars()}</div>
          <div style="display:flex;align-items:center;gap:12px"><span style="width:62px">SPEED</span>${bars()}</div>
          <div style="display:flex;align-items:center;gap:12px;height:22px"><span style="width:62px">COST</span><span style="font:700 21px Inter;color:${INK}">${dollars}</span></div>
        </div>`);
      inner.style.cssText = `left:0;top:0;width:${w}px;padding:26px 26px 0`;
      const fills = [...inner.querySelectorAll('.cf-bar i')];
      [...inner.querySelectorAll('.cd')].forEach((s) => (s.style.opacity = +s.dataset.k < m.cost ? '1' : '0.22'));
      const chipW = el('div', 'abs row', g);
      chipW.style.cssText = `left:0;top:0;width:520px;justify-content:center`;
      const strong = i === iS;
      const chip = el('div', 'row', chipW, strong
        ? `<span style="display:inline-flex;color:${cfg.badgeInk}">${ICON('star', 32, 2.2)}</span><span>${m.chip}</span>`
        : `<span style="display:inline-flex;color:${A}">${ICON('check', 23, 2.6)}</span><span>${m.chip}</span>`);
      chip.style.cssText = strong
        ? `gap:14px;height:76px;padding:0 36px 0 28px;border-radius:999px;background:${cfg.badge};color:${cfg.badgeInk};font:800 30px Inter;letter-spacing:.2em;box-shadow:0 0 0 1.5px ${rgba(INK, 0.5)}, 0 12px 50px ${rgba(A, 0.65)}, 0 0 90px ${rgba(HI, 0.45)};opacity:0`
        : `gap:10px;height:56px;padding:0 24px 0 18px;border-radius:999px;background:${rgba(INK, 0.1)};border:1.5px solid ${rgba(INK, 0.22)};color:${INK};font:600 24px Inter;opacity:0`;
      const sparks = strong ? Array.from({ length: 26 }, (_, k) => {
        const s = el('div', 'abs', g);
        const r = 3 + hash(k * 3.1) * 5;
        s.style.cssText = `left:${-r}px;top:${-r}px;width:${2 * r}px;height:${2 * r}px;border-radius:50%;background:${k % 3 ? HI : '#fff'};box-shadow:0 0 ${r * 3}px ${HI};opacity:0`;
        return { s, x: (hash(k * 7.7) - 0.5) * w * 1.3, z: (hash(k * 5.3) - 0.5) * d * 1.2, v: 160 + hash(k * 2.9) * 260, o: hash(k * 9.1) };
      }) : [];
      return { m, i, x, w, d, g, pool, glow, beam, core, left, right, top, front, ign, fill, inner, fills, chip, chipW, strong, sparks,
        t0: cfg.raceAt, t1: cfg.raceAt + cfg.durs[i] };
    });
    towers.forEach((q) => cue(q.t1, q.strong ? 'success' : 'check', q.strong ? {} : { n: q.i }));
    const tIgn = towers[iS].t1;
    cue(tIgn + 0.14, 'pop'); cue(tIgn + 0.2, 'glint');
    cue(cfg.raceAt, 'gen', { d: cfg.durs[iS] });

    /* camera, in local seconds */
    const xs = cfg.xs[iS], hs = cfg.models[iS].h;
    const camRaw = kcam([
      [3.9, { cx: 0, cy: -260, z: 0.34, rx: -34, ry: -32, rz: -4 }],
      [5.0, { cx: 0, cy: -330, z: 0.72, rx: -13, ry: -15, rz: 0 }, E.outExpo],
      [6.4, { cx: xs * 0.22, cy: -345, z: 0.76, rx: -10, ry: 3, rz: 0 }, E.inOut],
      [7.9, { cx: xs * 0.62, cy: -365, z: 0.84, rx: -8, ry: 13, rz: 0.5 }, E.inOut],
      [8.75, { cx: xs, cy: -hs + 60, z: 1.32, rx: -6, ry: 19, rz: 1 }, E.inOut],
      [9.6, { cx: xs, cy: -hs - 180, z: 2.9, rx: 0, ry: 23, rz: 5 }, E.inExpo],
    ]);
    const camS = smooth(camRaw, 0.06);
    const camF = (u) => { const c = camS(u); const dr = drift(u + 50, 0.8, 21); c.sx = dr.sx; c.sy = dr.sy; c.rz += dr.rz; return c; };
    cue(8.75, 'riser', { d: 0.85 });

    /* ---------------- captions */
    const capWrap = el('div', 'abs', root);
    capWrap.style.cssText = 'left:0;top:0;width:1920px;height:1080px';
    const mkCap = (h) => { const c = el('div', 'abs', capWrap, h); c.style.cssText = `left:0;width:1920px;top:948px;text-align:center;font:${cfg.capFont};color:${INK};letter-spacing:-.01em;opacity:0`; return c; };
    const cap1 = mkCap(cfg.cap1), cap2 = mkCap(cfg.cap2);
    cap2.querySelectorAll('b').forEach((b) => (b.style.cssText = `color:${A};font-weight:inherit;text-shadow:0 0 28px ${rgba(A, 0.55)}`));
    const note = el('div', 'abs', root, 'Relative scale, for illustration');
    note.style.cssText = `right:56px;bottom:34px;font:500 17px Inter;color:${rgba(INK, 0.42)};letter-spacing:.02em;opacity:0`;

    /* ---------------- the question */
    const LW = el('div', 'abs', root);
    LW.style.cssText = 'left:0;top:0;width:1920px;height:1080px';
    const qw = Words(LW, cfg.question, { glow: A, ink: INK, font: cfg.wordFont, weight: cfg.wordWeight, size: cfg.wordSize, y: -10 });
    qw.words.forEach((q) => cue(q.t, 'word'));

    /* ---------------- the model picker */
    const PK = el('div', 'abs', root);
    PK.style.cssText = 'left:0;top:0;width:1920px;height:1080px';
    const P = cfg.picker;
    const ROW = 100, HEAD = 72, CWD = 740;
    const cardH = HEAD + N * ROW + 14;
    const cardL = 960 - CWD / 2, cardT = 548 - cardH / 2;
    const card = el('div', 'abs', PK);
    card.style.cssText = `left:${cardL}px;top:${cardT}px;width:${CWD}px;height:${cardH}px;border-radius:22px;background:${P.bg};border:1.5px solid ${P.border};box-shadow:0 40px 120px rgba(0,0,0,.6), 0 0 0 1px rgba(0,0,0,.4), 0 0 120px ${rgba(A, 0.14)};transform-origin:50% 50%`;
    el('div', 'abs', card, P.title).style.cssText = `left:28px;top:26px;font:600 17px Inter;letter-spacing:.02em;color:${P.mute}`;
    const order = cfg.models.map((m, i) => i).reverse(); // strongest listed first
    const rows = order.map((mi, r) => {
      const m = cfg.models[mi];
      const row = el('div', 'abs', card);
      row.style.cssText = `left:10px;top:${HEAD + r * ROW}px;width:${CWD - 20}px;height:${ROW - 6}px;border-radius:14px`;
      const hl = el('div', 'abs', row); hl.style.cssText = `inset:0;border-radius:14px;background:${P.hover};opacity:0`;
      el('div', 'abs', row, `<div style="font:600 25px Inter;color:${P.ink}">${P.prefix || ''}${m.name}</div><div style="margin-top:6px;font:400 18px Inter;color:${P.mute}">${m.desc}</div>`).style.cssText = 'left:20px;top:16px';
      const ck = el('div', 'abs', row, ICON('check', 28, 2.4)); ck.style.cssText = `right:22px;top:${(ROW - 6) / 2 - 14}px;color:${P.ink};opacity:0`;
      return { row, hl, ck, cy: cardT + HEAD + r * ROW + (ROW - 6) / 2 };
    });
    const hov = Array.from({ length: N }, (_, k) => cfg.hoverAt + k * cfg.hoverStep); // bottom row first, climbing up
    const tClick = hov[N - 1] + 0.18;
    const keys = [{ t: cfg.pickAt + 0.1, x: 1640, y: 1040 }];
    hov.forEach((t, k) => keys.push({ t, x: 1120 - k * 14, y: rows[N - 1 - k].cy + 8, hand: true, arc: k ? 0.03 : 0.12, e: k ? E.inOut : E.inOut5 }));
    const cur = Cursor(PK, keys, [tClick], { ring: A, from: cfg.pickAt + 0.1, to: 4.05 });
    hov.forEach((t) => cue(t, 'tick'));
    cue(cfg.pickAt, 'panel'); cue(tClick, 'click'); cue(tClick + 0.05, 'pop'); cue(3.98, 'whip');

    /* ---------------- flash */
    const flash = el('div', 'abs', root);
    flash.style.cssText = `inset:0;background:${cfg.flash};z-index:5`;
    const veil = el('div', 'abs', root); // vignette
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

      /* question */
      if (show(LW, u < 2.3)) qw.render(u);

      /* picker */
      if (show(PK, u >= cfg.pickAt - 0.05 && u < 4.5)) {
        const pin = spring(u - cfg.pickAt, 2.2, 0.55);
        const pout = E.in(seg(u, 3.95, 4.42));
        S(card, 'opacity', (clamp(pin * 2) * (1 - pout)).toFixed(3));
        S(card, 'transform', `translateY(${((1 - pin) * 60).toFixed(1)}px) scale(${((0.93 + 0.07 * pin) * (1 + 0.045 * seg(u, cfg.pickAt, 3.95)) + pout * 1.1).toFixed(4)}) rotateX(${((1 - pin) * 18).toFixed(2)}deg)`);
        S(card, 'filter', pout > 0.01 ? `blur(${(pout * 22).toFixed(1)}px)` : 'none');
        const k = hov.filter((t) => t <= u + 0.07).length - 1;
        rows.forEach((r, ri) => {
          const fromBottom = N - 1 - ri;
          const on = k === fromBottom && u < tClick + 0.5 ? E.out(seg(u, hov[fromBottom] - 0.07, hov[fromBottom] + 0.04)) : 0;
          const was = k > fromBottom ? 1 - E.out(seg(u, hov[fromBottom + 1] - 0.07, hov[fromBottom + 1] + 0.05)) : 0;
          S(r.hl, 'opacity', Math.max(on, was, ri === 0 && u >= tClick ? 1 : 0).toFixed(3));
          const press = ri === 0 ? 0.015 * kick(u - tClick, 3.2, 0.35) : 0;
          S(r.row, 'transform', `scale(${(1 - press).toFixed(4)})`);
          let ckOp = 0, ckSc = 1;
          if (ri === P.checked) { ckOp = 1 - seg(u, tClick, tClick + 0.12); }
          if (ri === 0 && u >= tClick) { const sp = spring(u - tClick - 0.02, 3, 0.4); ckOp = clamp(sp * 2); ckSc = 0.3 + 0.7 * sp; }
          S(r.ck, 'opacity', ckOp.toFixed(3)); S(r.ck, 'transform', `scale(${ckSc.toFixed(3)})`);
          S(r.ck, 'color', ri === 0 && u >= tClick ? A : P.ink);
        });
        cur.render(u);
      }

      /* stage */
      if (show(persp, u >= 3.88)) {
        const c = camF(u);
        S(cam, 'transform', cam3(c));
        vel = camVel(camF, u);
        S(persp, 'opacity', E.out(seg(u, 3.92, 4.4)).toFixed(3));
        show(floor, c.z < 2.0);
        S(floor, 'opacity', (1 - seg(c.z, 1.4, 2.0)).toFixed(3));
        const ign = E.out(seg(u, tIgn, tIgn + 0.45));
        const dim = 1 - 0.55 * E.inOut(seg(u, tIgn + 0.05, tIgn + 0.6));
        towers.forEach((q) => {
          const p = seg(u, q.t0, q.t1);
          const rise = q.strong ? E.inOut(p) * 0.15 + E.out(p) * 0.85 : E.out(p);
          const bob = 0.012 * kick(u - q.t1, 2.2, 0.35);
          const h = Math.max(2, q.m.h * (rise + bob));
          towerFaces(q, h);
          const fin = u >= q.t1;
          const fd = q.strong ? 1 : dim;
          S(q.front, 'opacity', fd.toFixed(3)); S(q.left, 'opacity', fd.toFixed(3)); S(q.right, 'opacity', fd.toFixed(3));
          const flashTop = fin ? Math.exp(-(u - q.t1) * 5) : seg(u, q.t0, q.t0 + 0.1);
          S(q.top, 'background', mix(A, '#ffffff', flashTop * 0.7).replace('rgb(', 'rgba(').replace(')', `,${(0.45 + 0.5 * flashTop).toFixed(3)})`));
          S(q.top, 'opacity', fd.toFixed(3));
          S(q.pool, 'opacity', (seg(u, 4.15, 4.6) * (0.45 + 0.35 * q.m.power) * (q.strong ? 1 + ign * 0.9 : dim)).toFixed(3));
          q.fills[0].style.width = (100 * q.m.power * E.out(seg(u, q.t0, q.t1 + 0.25))).toFixed(1) + '%';
          q.fills[1].style.width = (100 * q.m.speed * E.out(seg(u, q.t0 + 0.1, q.t0 + 0.6))).toFixed(1) + '%';
          // chip pops when this model finishes
          const cp = spring(u - q.t1 - (q.strong ? 0.12 : 0.02), q.strong ? 2.4 : 2.8, 0.42);
          S(q.chip, 'opacity', (clamp(cp * 2) * (q.strong ? 1 : dim)).toFixed(3));
          S(q.chipW, 'transform', `translate3d(-260px,${(-h - (q.strong ? 126 : 88) - (1 - cp) * 30).toFixed(1)}px,${(q.d / 2).toFixed(1)}px) scale(${(0.5 + 0.5 * cp).toFixed(3)})`);
          if (q.strong) {
            S(q.ign, 'opacity', (ign * 0.96).toFixed(3));
            const ic = mix(INK, cfg.ignInk, ign);
            q.inner.querySelector('.cf-name').style.color = ic;
            q.inner.querySelector('.cf-tag').style.color = mix(MU, cfg.ignInk, ign * 0.85);
            q.inner.querySelector('.cf-fam').style.color = mix(MU, cfg.ignInk, ign * 0.8);
            q.inner.querySelector('.cf-st').style.color = mix(MU, cfg.ignInk, ign * 0.8);
            q.inner.querySelectorAll('.cd').forEach((s) => (s.style.color = ic));
            S(q.front, 'boxShadow', `inset 0 2px 0 ${rgba(INK, 0.28)}, 0 0 ${(80 * ign).toFixed(0)}px ${rgba(HI, 0.6 * ign)}`);
            const bp = E.outExpo(seg(u, tIgn + 0.02, tIgn + 0.9));
            const pulse = 1 + 0.08 * Math.sin(u * 7.5);
            [q.beam, q.core].forEach((b, j) => {
              const bw = j ? q.w * 0.28 : q.w;
              S(b, 'transform', `translate3d(${(-bw / 2).toFixed(1)}px,${(-h - 1700).toFixed(1)}px,0) scaleY(${Math.max(0.001, bp).toFixed(4)}) scaleX(${(pulse * (j ? 1 : 1.15)).toFixed(3)})`);
              S(b, 'opacity', (ign * (j ? 0.95 : 0.85)).toFixed(3));
            });
            S(q.glow, 'transform', `translate3d(0,${(-h - 700).toFixed(1)}px,-260px)`);
            S(q.glow, 'opacity', (ign * 0.9).toFixed(3));
            q.sparks.forEach((s, k) => {
              const age = u - tIgn - s.o * 0.4;
              if (!show(s.s, age > 0)) return;
              const y = -h - ((age * s.v + s.o * 300) % 620);
              const a = clamp(age * 4) * (1 - ((age * s.v + s.o * 300) % 620) / 620);
              S(s.s, 'transform', `translate3d(${(s.x + Math.sin(age * 3 + k) * 14).toFixed(1)}px,${y.toFixed(1)}px,${s.z.toFixed(1)}px)`);
              S(s.s, 'opacity', a.toFixed(3));
            });
          }
        });
        S(back, 'opacity', (0.6 + 0.4 * E.out(seg(u, tIgn, tIgn + 0.6))).toFixed(3));
      }
      S(horizon, 'opacity', (0.5 + 0.5 * seg(u, 3.9, 4.6)).toFixed(3));

      /* captions */
      const c1 = E.outExpo(seg(u, cfg.raceAt - 0.25, cfg.raceAt + 0.3)) * (1 - E.inOut(seg(u, tIgn - 0.1, tIgn + 0.15)));
      const c2 = E.outExpo(seg(u, tIgn + 0.12, tIgn + 0.65)) * (1 - E.in(seg(u, 8.8, 9.25)));
      [[cap1, c1], [cap2, c2]].forEach(([c, p]) => {
        S(c, 'opacity', p.toFixed(3));
        S(c, 'transform', `translateY(${((1 - p) * 22).toFixed(1)}px)`);
        S(c, 'filter', p < 0.98 ? `blur(${((1 - p) * 10).toFixed(1)}px)` : 'none');
      });
      S(note, 'opacity', (E.out(seg(u, 4.6, 5.2)) * (1 - seg(u, 8.7, 9.1))).toFixed(3));

      /* flash in from the previous scene, out into the next */
      S(flash, 'opacity', (u < 0.5 ? 1 - E.out(seg(u, 0, 0.45)) : E.in(seg(u, 9.32, 9.6))).toFixed(3));
      return vel;
    }

    return { render, cues, SEG, root };
  };
})();
