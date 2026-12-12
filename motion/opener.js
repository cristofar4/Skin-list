/* opener.js: the first seven seconds of both edits.
   A two line headline rises out of masks on a slowly turning plane, a hand drawn stroke
   underlines the key word, then the real logo draws itself, locks up with its name, and
   flies to its home in the app while the app builds itself around it.
   Opener(F, cfg) -> { render(t), cues, layer }   (t = film seconds) */
(function () {
  const { W, H, clamp, lerp, seg, E, spring, kick, noise1, rgba, el, S, show, attr, drift } = M;

  window.Opener = function (F, cfg) {
    const A = cfg.accent, INK = cfg.ink;
    const cues = [];
    const cue = (t, k, o = {}) => cues.push([t, k, o]);
    const T = Object.assign({ head: 0.4, head2: 0.95, uline: 1.75, out: 2.95, draw: 3.45, fill: 4.15, lock: 4.7, unlock: 5.75, fly: 6.1, land: 7.2, bgOut: 6.0 }, cfg.times || {});

    const layer = el('div', 'layer', F);
    layer.style.cssText += ';z-index:30;pointer-events:none';
    const bg = el('div', 'abs', layer);
    bg.style.cssText = `inset:0;background:radial-gradient(ellipse 70% 60% at 50% 46%, ${cfg.bg2} 0%, ${cfg.bg} 70%)`;

    /* headline on a 3D plane */
    const persp = el('div', 'persp', layer);
    const cam = el('div', 'cam', persp);
    const block = el('div', 'abs', cam);
    block.style.cssText = 'left:0;top:0;width:1920px;height:1080px';
    const lines = cfg.lines.map((ws, li) => {
      const ln = el('div', 'abs', block);
      ln.style.cssText = `left:0;width:1920px;top:${cfg.lineY[li]}px;text-align:center;white-space:nowrap;font:${cfg.headFont}`;
      return ws.map((w, wi) => {
        const mask = el('span', '', ln);
        mask.style.cssText = `display:inline-block;overflow:hidden;vertical-align:top;padding:0 .14em .12em;margin:0 -.02em;line-height:1.12`;
        const s = el('span', '', mask, w);
        const acc = cfg.accentWord[0] === li && cfg.accentWord[1] === wi;
        s.style.cssText = `display:inline-block;font:${cfg.headFont};letter-spacing:${cfg.headTrack || '-.035em'};color:${acc ? A : INK};transform-origin:0 100%`;
        return { mask, s, acc, t: (li ? T.head2 : T.head) + wi * (li ? 0.1 : 0.11) };
      });
    });
    const words = lines.flat();
    words.forEach((w) => cue(w.t + 0.05, 'tick'));
    const accW = words.find((w) => w.acc);
    const uline = el('div', 'abs', block);
    uline.innerHTML = `<svg viewBox="0 0 400 40" width="100%" height="100%" preserveAspectRatio="none" style="overflow:visible"><path d="M4 24 C 70 10, 150 8, 230 16 S 350 30, 396 14" fill="none" stroke="${A}" stroke-width="9" stroke-linecap="round" pathLength="1000" stroke-dasharray="1000" stroke-dashoffset="1000"/></svg>`;
    const ulP = uline.querySelector('path');
    cue(T.uline, 'move');

    /* logo + wordmark */
    const logo = el('div', 'abs', layer, cfg.logo);
    const LS = cfg.logoSize || 250;
    logo.style.cssText = `left:${-LS / 2}px;top:${-LS / 2}px;width:${LS}px;height:${LS}px;color:${cfg.logoColor};will-change:transform`;
    const lgO = logo.querySelector('.lg-o'), lgF = logo.querySelector('.lg-f');
    const wm = el('div', 'abs', layer);
    wm.style.cssText = `left:0;top:0;white-space:nowrap;font:${cfg.wordFont};letter-spacing:${cfg.wordTrack || '-.04em'};color:${cfg.wordColor || INK}`;
    const wch = cfg.wordmark.split('').map((ch) => {
      const m = el('span', '', wm); m.style.cssText = 'display:inline-block;overflow:hidden;vertical-align:top;padding-bottom:.1em';
      const s = el('span', '', m, ch); s.style.cssText = 'display:inline-block';
      return s;
    });
    const glow = el('div', 'abs', layer);
    glow.style.cssText = `left:-450px;top:-450px;width:900px;height:900px;border-radius:50%;background:radial-gradient(circle, ${rgba(A, 0.28)}, ${rgba(A, 0)} 62%);opacity:0`;
    const ring = el('div', 'abs', layer);
    ring.style.cssText = `left:-200px;top:-200px;width:400px;height:400px;border-radius:50%;border:3px solid ${rgba(A, 0.7)};opacity:0`;
    cue(T.draw, 'draw'); cue(T.fill + 0.4, 'sparkle'); cue(T.lock, 'move'); cue(T.fly + 0.05, 'riser', { d: T.land - T.fly - 0.05 }); cue(T.land, 'land');

    let laid = false, wmW = 0;
    function layout() {
      const a = accW.s.getBoundingClientRect(), b = block.getBoundingClientRect();
      uline.style.cssText = `left:${(a.left - b.left + 6).toFixed(1)}px;top:${(a.bottom - b.top - 16).toFixed(1)}px;width:${(a.width - 12).toFixed(1)}px;height:34px`;
      wmW = wm.getBoundingClientRect().width;
      laid = true;
    }

    function render(t) {
      if (!show(layer, t < T.land + 0.05)) return;
      if (!laid) layout();

      /* headline */
      const hOn = show(persp, t < T.out + 0.6);
      if (hOn) {
        const d = drift(t, 0.7, 31);
        const ry = lerp(9, -5, E.inOut(seg(t, 0, T.out + 0.4)));
        const rx = lerp(5, -2, E.inOut(seg(t, 0, T.out + 0.4)));
        const z = 0.95 + 0.08 * seg(t, 0, T.out) + 0.25 * E.in(seg(t, T.out, T.out + 0.5));
        S(cam, 'transform', `translate3d(${(W / 2 + d.sx).toFixed(2)}px,${(H / 2 + d.sy).toFixed(2)}px,0) rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg) rotateZ(${d.rz.toFixed(3)}deg) scale(${z.toFixed(4)}) translate3d(-960px,-540px,0)`);
        words.forEach((w, i) => {
          const pin = E.outExpo(seg(t, w.t, w.t + 0.8));
          const pout = E.in(seg(t, T.out + i * 0.03, T.out + 0.32 + i * 0.03));
          const y = (1 - pin) * 105 - pout * 105;
          S(w.s, 'transform', `translateY(${y.toFixed(2)}%) rotate(${((1 - pin) * 5).toFixed(2)}deg)`);
        });
        attr(ulP, 'stroke-dashoffset', (1000 * (1 - E.inOut(seg(t, T.uline, T.uline + 0.5)))).toFixed(1));
        S(uline, 'opacity', (1 - seg(t, T.out, T.out + 0.25)).toFixed(3));
      }

      /* logo build, lockup, flight */
      const lOn = show(logo, t >= T.draw - 0.05);
      show(wm, t >= T.lock - 0.05 && t < T.unlock + 0.6);
      if (lOn) {
        const sp = spring(t - T.draw, 1.6, 0.55);
        const rot = (cfg.spin || -60) * (1 - E.outExpo(seg(t, T.draw, T.fill + 0.5)));
        attr(lgO, 'stroke-dashoffset', (1000 * (1 - E.inOut(seg(t, T.draw, T.fill + 0.15)))).toFixed(1));
        S(lgO, 'opacity', (1 - seg(t, T.fill + 0.2, T.fill + 0.55)).toFixed(3));
        S(lgF, 'opacity', E.out(seg(t, T.fill, T.fill + 0.45)).toFixed(3));
        // lockup: the logo slides left as the name rises beside it
        const LK = 0.62, gap = 40;
        const lk = E.outExpo(seg(t, T.lock, T.lock + 0.7));
        const tot = LS * LK + gap + wmW;
        let x = lerp(960, 960 - tot / 2 + (LS * LK) / 2, lk), y = 520, s = lerp(1, LK, lk);
        s *= 0.55 + 0.45 * sp + 0.04 * kick(t - T.fill - 0.4, 2.6, 0.4);
        const ul = E.inOut5(seg(t, T.unlock, T.unlock + 0.5));
        x = lerp(x, 960, ul);
        // flight to the app
        const fp = E.inOut5(seg(t, T.fly, T.land));
        if (fp > 0) {
          const [tx, ty, ts] = cfg.target(t);
          const arc = Math.sin(Math.PI * fp) * 60;
          x = lerp(x, tx, fp); y = lerp(y, ty, fp) - arc;
          s = lerp(s, ts / LS, fp);
        }
        S(logo, 'transform', `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) rotate(${(rot + 360 * (cfg.flySpin || 0) * fp).toFixed(2)}deg) scale(${s.toFixed(4)})`);
        S(logo, 'filter', fp < 0.6 ? `drop-shadow(0 ${(18 * (1 - fp)).toFixed(1)}px ${(40 * (1 - fp)).toFixed(1)}px ${rgba(cfg.shadow || '#000000', 0.18 * (1 - fp))})` : 'none');
        const gl = E.out(seg(t, T.fill, T.fill + 0.5)) * (1 - seg(t, T.fly, T.fly + 0.4));
        S(glow, 'opacity', gl.toFixed(3));
        S(glow, 'transform', `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${(0.7 + 0.3 * gl).toFixed(3)})`);
        const rp = seg(t, T.fill + 0.4, T.fill + 1.2);
        S(ring, 'opacity', (rp > 0 && rp < 1 ? (1 - rp) * 0.8 : 0).toFixed(3));
        S(ring, 'transform', `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${(0.5 + rp * 1.6).toFixed(3)})`);
        if (t < T.unlock + 0.6) {
          S(wm, 'transform', `translate(${(960 - tot / 2 + LS * LK + gap).toFixed(1)}px,${(y - wm.offsetHeight / 2).toFixed(1)}px)`);
          wch.forEach((c, i) => {
            const pin = E.outExpo(seg(t, T.lock + 0.2 + i * 0.045, T.lock + 0.85 + i * 0.045));
            const pout = E.in(seg(t, T.unlock + i * 0.025, T.unlock + 0.3 + i * 0.025));
            S(c, 'transform', `translateY(${((1 - pin) * 110 + pout * 110).toFixed(2)}%)`);
          });
        }
      }
      S(bg, 'opacity', (1 - E.inOut(seg(t, T.bgOut, T.bgOut + 0.45))).toFixed(3));
    }
    return { render, cues, layer, T };
  };
})();
