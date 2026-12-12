/* endcard.js: the closing card of both edits. The real logo locks up with its name, the
   product's own prompt box rises underneath, the tagline types itself in and the cursor
   presses send.   Endcard(F, cfg) -> { render(u), cues, DUR }   (u = local seconds) */
(function () {
  const { W, H, clamp, lerp, seg, E, spring, kick, noise1, rgba, el, S, show, attr, Cursor, typeTimes, typed } = M;

  window.Endcard = function (F, cfg) {
    const A = cfg.accent, INK = cfg.ink, B = cfg.box;
    const DUR = 5.6;
    const cues = [];
    const cue = (u, k, o = {}) => cues.push([u, k, o]);
    const T = { build: 0.25, lock: 0.75, box: 1.25, type: 1.6, click: 3.05, fade: 4.85 };

    const root = el('div', 'layer', F);
    root.style.cssText += `;z-index:26;background:radial-gradient(ellipse 70% 60% at 50% 45%, ${cfg.bg2} 0%, ${cfg.bg} 72%);display:none`;
    const stage = el('div', 'abs', root);
    stage.style.cssText = 'left:0;top:0;width:1920px;height:1080px;transform-origin:960px 520px';

    /* lockup */
    const LS = 150, GAP = 38;
    const logo = el('div', 'abs', stage, cfg.logo);
    logo.style.cssText = `left:${-LS / 2}px;top:${-LS / 2}px;width:${LS}px;height:${LS}px;color:${cfg.logoColor}`;
    const lgO = logo.querySelector('.lg-o'), lgF = logo.querySelector('.lg-f');
    const wm = el('div', 'abs', stage);
    wm.style.cssText = `left:0;top:0;white-space:nowrap;font:${cfg.wordFont};letter-spacing:${cfg.wordTrack || '-.04em'};color:${INK}`;
    const wch = cfg.wordmark.split('').map((ch) => {
      const m = el('span', '', wm); m.style.cssText = 'display:inline-block;overflow:hidden;vertical-align:top;padding-bottom:.1em';
      const s = el('span', '', m, ch); s.style.cssText = 'display:inline-block';
      return s;
    });
    const sweep = el('div', 'abs', stage); // a light passing over the lockup after send
    sweep.style.cssText = `left:0;top:330px;width:260px;height:220px;background:linear-gradient(100deg, ${rgba('#ffffff', 0)}, ${rgba('#ffffff', 0.75)}, ${rgba('#ffffff', 0)});mix-blend-mode:soft-light;opacity:0`;

    /* the prompt box */
    const BW = 780, BH = 86, BX = 960 - BW / 2, BY = 612;
    const box = el('div', 'abs', stage);
    box.style.cssText = `left:${BX}px;top:${BY}px;width:${BW}px;height:${BH}px;border-radius:${B.radius}px;background:${B.bg};border:1.5px solid ${B.border};box-shadow:0 18px 50px rgba(0,0,0,.08), 0 2px 6px rgba(0,0,0,.05);transform-origin:50% 50%`;
    const ph = el('div', 'abs', box, cfg.placeholder);
    ph.style.cssText = `left:34px;top:0;height:${BH}px;display:flex;align-items:center;font:${B.font};color:${B.mute}`;
    const txt = el('div', 'abs', box);
    txt.style.cssText = `left:34px;top:0;height:${BH}px;display:flex;align-items:center;font:${B.font};color:${B.ink};white-space:pre`;
    const SB = 54;
    const send = el('div', 'abs', box, ICON('up', 28, 2.4));
    send.style.cssText = `right:${(BH - SB) / 2}px;top:${(BH - SB) / 2 - 1.5}px;width:${SB}px;height:${SB}px;border-radius:${B.sendRadius ?? SB / 2}px;background:${B.sendBg};color:${B.sendInk};display:grid;place-items:center`;
    const sendC = [BX + BW - BH / 2, BY + BH / 2];
    const TT = typeTimes(cfg.prompt, T.type, Math.min(0.068, 1.3 / cfg.prompt.length), 9);
    TT.forEach((t) => cue(t, 'key'));

    const cur = Cursor(stage, [
      { t: 2.2, x: 1620, y: 1020 }, { t: 2.9, x: sendC[0] + 4, y: sendC[1] + 6, hand: true, arc: -0.1 }, { t: 4.4, x: sendC[0] + 4, y: sendC[1] + 6, hand: true },
      { t: 5.0, x: 1700, y: 1100 }], [T.click], { ring: A, from: 2.2, to: 5.0 });

    cue(T.build, 'sparkle'); cue(T.lock, 'move'); cue(T.box, 'pop'); cue(2.25, 'move');
    cue(T.click, 'click'); cue(T.click + 0.02, 'send'); cue(T.click + 0.04, 'final'); cue(T.click + 0.04, 'end'); cue(T.click + 0.35, 'glint');

    let laid = false, wmW = 0, wmH = 0;
    function render(u) {
      if (!show(root, u >= 0 && u < DUR + 0.5)) return;
      if (!laid) { const r = wm.getBoundingClientRect(); wmW = r.width; wmH = r.height; laid = true; }
      const tot = LS + GAP + wmW;
      const lx = 960 - tot / 2 + LS / 2, ly = 450;
      // logo: outline draws, fill lands, slight turn
      const sp = spring(u - T.build, 2.0, 0.5);
      attr(lgO, 'stroke-dashoffset', (1000 * (1 - E.inOut(seg(u, T.build, T.build + 0.55)))).toFixed(1));
      S(lgO, 'opacity', (1 - seg(u, T.build + 0.55, T.build + 0.8)).toFixed(3));
      S(lgF, 'opacity', E.out(seg(u, T.build + 0.35, T.build + 0.7)).toFixed(3));
      const pressK = 0.06 * kick(u - T.click - 0.04, 2.6, 0.4);
      const rot = (cfg.spin || -60) * (1 - E.outExpo(seg(u, T.build, T.build + 0.9)));
      S(logo, 'transform', `translate(${lx.toFixed(1)}px,${ly}px) rotate(${rot.toFixed(2)}deg) scale(${(0.6 + 0.4 * sp + pressK).toFixed(4)})`);
      S(wm, 'transform', `translate(${(lx + LS / 2 + GAP).toFixed(1)}px,${(ly - wmH / 2).toFixed(1)}px)`);
      wch.forEach((c, i) => {
        const p = E.outExpo(seg(u, T.lock + i * 0.045, T.lock + 0.65 + i * 0.045));
        S(c, 'transform', `translateY(${((1 - p) * 110).toFixed(2)}%)`);
      });
      // prompt box
      const bp = spring(u - T.box, 2.0, 0.55);
      S(box, 'opacity', clamp(bp * 2).toFixed(3));
      const lastKey = TT[Math.max(0, TT.filter((x) => x <= u).length - 1)];
      const bump = u >= TT[0] ? 0.004 * Math.exp(-(u - lastKey) * 30) : 0;
      const press = 0.012 * kick(u - T.click, 3, 0.4);
      S(box, 'transform', `translateY(${((1 - bp) * 50).toFixed(1)}px) scale(${((0.94 + 0.06 * bp) * (1 + bump - press)).toFixed(5)})`);
      S(ph, 'opacity', (u < T.type ? 1 : 0).toString());
      // after send the line lifts away like a sent message
      const sent = E.inOut(seg(u, T.click + 0.05, T.click + 0.45));
      typed(txt, cfg.prompt, TT, u, { caretFrom: T.box + 0.2, caretTo: T.click });
      S(txt, 'opacity', (1 - sent).toFixed(3));
      S(txt, 'transform', `translateY(${(-sent * 36).toFixed(1)}px)`);
      const ready = u >= TT[TT.length - 1] ? 1 : 0;
      const sendP = 1 - 0.16 * Math.exp(-Math.max(0, u - T.click) * 10) * (u >= T.click - 0.05 ? 1 : 0) + 0.05 * kick(u - T.click, 3.6, 0.3);
      S(send, 'transform', `scale(${(sendP * (1 + 0.05 * ready * Math.sin(u * 9) * (u < T.click ? 1 : 0))).toFixed(4)})`);
      S(send, 'opacity', (0.45 + 0.55 * Math.max(ready, u >= T.type ? 0.6 : 0)).toFixed(3));
      S(box, 'boxShadow', `0 18px 50px rgba(0,0,0,.08), 0 2px 6px rgba(0,0,0,.05), 0 0 0 ${(4 * E.out(seg(u, T.box + 0.3, T.box + 0.7))).toFixed(1)}px ${rgba(A, 0.14)}`);
      // light sweep over the lockup
      const sw = seg(u, T.click + 0.3, T.click + 1.1);
      S(sweep, 'opacity', (sw > 0 && sw < 1 ? Math.sin(Math.PI * sw) : 0).toFixed(3));
      S(sweep, 'transform', `translateX(${lerp(lx - 300, lx + tot + 100, E.inOut(sw)).toFixed(1)}px) skewX(-12deg)`);
      cur.render(u);
      // slow push, then everything settles away
      const fo = E.inOut(seg(u, T.fade, T.fade + 0.6));
      S(stage, 'transform', `scale(${(1 + 0.035 * seg(u, 0, DUR) + 0.012 * kick(u - T.click, 2.4, 0.4)).toFixed(4)}) rotate(${(noise1(u * 0.3, 41) * 0.4).toFixed(3)}deg)`);
      S(stage, 'opacity', (1 - fo).toFixed(3));
      S(stage, 'filter', fo > 0.01 ? `blur(${(fo * 10).toFixed(1)}px)` : 'none');
    }
    return { render, cues, DUR };
  };
})();
