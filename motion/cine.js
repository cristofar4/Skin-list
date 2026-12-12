/* cine.js: the film look laid over everything: letterbox bars that slide in for the cinematic
   moments, a fine moving grain, a soft vignette, and a credit line that sits in the lower bar.
   Cine(F, cfg) -> { render(t) }
   cfg.bars: [[from, to], ...] windows where the 2.39:1 bars are in; cfg.grain, cfg.vignette: strengths;
   cfg.credit: { at, text } shown in the lower bar until the end. */
(function () {
  const { clamp, seg, E, hash, el, S, show } = M;
  const BAR = 138; // 1920 / 2.39 = 803 px of picture, so 138 px top and bottom

  // seeded noise tiles drawn once, then shifted every frame (24 fps, like film)
  function grainTiles(n, size) {
    const out = [];
    for (let k = 0; k < n; k++) {
      const c = document.createElement('canvas'); c.width = c.height = size;
      const g = c.getContext('2d'), im = g.createImageData(size, size);
      let s = 1234567 + k * 7919;
      for (let i = 0; i < size * size; i++) {
        s = (s * 1103515245 + 12345) & 0x7fffffff;
        const v = 128 + ((s >> 8) % 255 - 127) * 0.9;
        im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255;
      }
      g.putImageData(im, 0, 0);
      out.push(c.toDataURL('image/png'));
    }
    return out;
  }

  window.Cine = function (F, cfg) {
    const root = el('div', 'layer', F);
    root.style.cssText += ';z-index:60;pointer-events:none';
    const vig = el('div', 'abs', root);
    vig.style.cssText = `inset:0;background:radial-gradient(ellipse 75% 70% at 50% 50%, transparent 55%, rgba(0,0,0,${cfg.vignette ?? 0.32}) 100%)`;
    const tiles = grainTiles(4, 256);
    const grain = el('div', 'abs', root);
    grain.style.cssText = `left:-256px;top:-256px;width:${1920 + 512}px;height:${1080 + 512}px;mix-blend-mode:overlay;opacity:${cfg.grain ?? 0.09};background-size:256px 256px`;
    const top = el('div', 'abs', root), bot = el('div', 'abs', root);
    top.style.cssText = `left:0;top:0;width:1920px;height:${BAR}px;background:#000;transform-origin:50% 0`;
    bot.style.cssText = `left:0;bottom:0;width:1920px;height:${BAR}px;background:#000;transform-origin:50% 100%`;
    const credit = el('div', 'abs', root, cfg.credit ? cfg.credit.text : '');
    credit.style.cssText = `left:0;width:1920px;bottom:${BAR / 2 - 12}px;text-align:center;font:500 17px Inter;letter-spacing:.04em;color:rgba(255,255,255,.62);opacity:0`;

    function barAmt(t) {
      let a = 0;
      (cfg.bars || []).forEach(([f, to]) => { a = Math.max(a, E.inOut(seg(t, f, f + 0.7)) * (1 - E.inOut(seg(t, to - 0.6, to)))); });
      return a;
    }
    function render(t) {
      const b = barAmt(t);
      show(top, b > 0.001); show(bot, b > 0.001);
      S(top, 'transform', `scaleY(${b.toFixed(4)})`);
      S(bot, 'transform', `scaleY(${b.toFixed(4)})`);
      const f = Math.floor(t * 24);
      S(grain, 'backgroundImage', `url(${tiles[f % 4]})`);
      S(grain, 'transform', `translate(${(hash(f * 1.7) * 256).toFixed(0)}px,${(hash(f * 3.1) * 256).toFixed(0)}px)`);
      if (cfg.credit) S(credit, 'opacity', (E.out(seg(t, cfg.credit.at, cfg.credit.at + 0.6)) * b).toFixed(3));
    }
    return { render, barAmt };
  };
})();
