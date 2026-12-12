/* feats.js: "a few things you might not know", a cinematic montage shared by both edits.
   A title card, then one shot per capability: a headline on the left and a live product panel on
   the right, tilted in 3D, with a slow push in and a whip between shots. Every panel acts out the
   feature (photo questions, a browser agent, deep research, long documents, spreadsheets, live
   translation). Photos are real (see tools/fetch-images.sh).
   Feats(F, cfg) -> { render(u) -> [vx, vy], cues: [[u, kind, opts]], SEG, root }   (u = local seconds) */
(function () {
  const { clamp, lerp, seg, E, spring, hash, noise1, rgba, el, S, show, html, esc, typeTimes, typed, stream } = M;
  const PW = 1040, PH = 660;
  const ARROW = '<svg width="34" height="34" viewBox="0 0 24 24" style="display:block"><path d="M5 2.5l14.5 9-6.6 1.4-3.3 6.4z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  const fmt = (n) => n.toLocaleString('en-US');

  window.Feats = function (F, cfg) {
    const A = cfg.accent, BG = cfg.bg, INK = cfg.ink, MU = cfg.mute, UI = cfg.ui;
    const shots = cfg.shots, SEG = cfg.seg, T0 = shots[0].from;
    const cues = [];
    const cue = (u, k, o = {}) => cues.push([u, k, o]);

    const root = el('div', 'layer', F);
    root.style.cssText += `;z-index:24;background:${BG};display:none`;

    /* ---------------- atmosphere: two drifting glows, haze and dust */
    const g1 = el('div', 'abs', root), g2 = el('div', 'abs', root);
    g1.style.cssText = `left:0;top:0;width:1500px;height:1500px;border-radius:50%;background:radial-gradient(circle, ${rgba(A, 0.34)}, ${rgba(A, 0)} 65%)`;
    g2.style.cssText = `left:0;top:0;width:1300px;height:1300px;border-radius:50%;background:radial-gradient(circle, ${rgba(cfg.accent2 || A, 0.2)}, ${rgba(cfg.accent2 || A, 0)} 65%)`;
    const floor = el('div', 'abs', root);
    floor.style.cssText = `left:-200px;right:-200px;top:780px;height:420px;background:radial-gradient(ellipse 50% 60% at 62% 0%, ${rgba(A, 0.16)}, transparent 70%)`;
    const dust = Array.from({ length: 44 }, (_, k) => {
      const big = k % 6 === 0, sz = big ? 26 + hash(k * 3.1) * 40 : 2 + hash(k * 5.7) * 3.5;
      const d = el('div', 'abs', root);
      d.style.cssText = `left:0;top:0;width:${sz.toFixed(1)}px;height:${sz.toFixed(1)}px;border-radius:50%;background:${big ? rgba(A, 0.1) : 'rgba(255,255,255,.55)'};${big ? 'filter:blur(6px)' : ''}`;
      return { d, x: hash(k * 1.3) * 2000 - 40, y: hash(k * 2.9) * 1100, v: 10 + hash(k * 4.4) * 26, a: big ? 1 : 0.25 + hash(k * 7.7) * 0.6, z: big ? 1.6 : 0.6 + hash(k) * 0.8 };
    });

    const fl = el('div', 'abs', root); fl.style.cssText = `inset:0;background:${cfg.flash || '#fff'};z-index:5;pointer-events:none`;

    /* ---------------- title card */
    const tc = el('div', 'layer', root);
    const flare = el('div', 'abs', tc);
    flare.style.cssText = `left:0;top:612px;width:1920px;height:3px;background:linear-gradient(90deg, transparent, ${rgba(cfg.flare || A, 0.9)} 30%, #fff 50%, ${rgba(cfg.flare || A, 0.9)} 70%, transparent);filter:blur(1.5px);box-shadow:0 0 40px 6px ${rgba(cfg.flare || A, 0.45)};opacity:0`;
    const tk = el('div', 'abs', tc, cfg.kicker);
    tk.style.cssText = `left:0;width:1920px;top:392px;text-align:center;font:700 20px Inter;letter-spacing:.42em;color:${A};opacity:0`;
    const tline = el('div', 'abs', tc);
    tline.style.cssText = `left:0;width:1920px;top:440px;text-align:center;white-space:nowrap;font:${cfg.titleCardFont};letter-spacing:-.03em;color:${INK}`;
    const tw = cfg.title.split(' ').map((w) => {
      const m = el('span', '', tline); m.style.cssText = 'display:inline-block;overflow:hidden;padding:0 .12em .14em;vertical-align:top';
      const s = el('span', '', m, esc(w)); s.style.cssText = 'display:inline-block';
      return s;
    });
    const tAt = (k) => 0.3 + k * 0.08;
    tw.forEach((_, k) => cue(tAt(k), 'word', { i: k }));
    cue(0.1, 'sparkle');

    /* ---------------- builders: each returns { render(v), cues } with v = seconds into the shot */
    function chatHead(P, x, w, title) {
      const h = el('div', 'abs row', P, `<span style="display:inline-flex;width:30px;height:30px;color:${UI.markInk || UI.ink}">${UI.mark}</span><span style="font:600 21px Inter;color:${UI.ink}">${title || UI.name}</span>`);
      h.style.cssText = `left:${x + 28}px;top:24px;gap:12px`;
      const ln = el('div', 'abs', P); ln.style.cssText = `left:${x}px;top:78px;width:${w}px;height:1px;background:${UI.line}`;
    }
    function bubble(P, x, y, w, text) {
      const b = el('div', 'abs', P, esc(text));
      b.style.cssText = `right:${PW - x - w}px;top:${y}px;max-width:${w - 40}px;padding:14px 20px;border-radius:22px;background:${UI.user};font:400 21px/30px Inter;color:${UI.ink};transform-origin:100% 50%;opacity:0`;
      return b;
    }
    const pop = (e, v, at) => {
      const p = spring(v - at, 2.6, 0.5);
      S(e, 'opacity', clamp(p * 2).toFixed(3));
      S(e, 'transform', `translateY(${((1 - p) * 16).toFixed(1)}px) scale(${(0.9 + 0.1 * p).toFixed(3)})`);
    };

    const BUILD = {
      /* a real photo, a question about it, a scan, and an answer */
      photo(P, s) {
        const ph = el('div', 'abs', P); ph.style.cssText = 'left:0;top:0;width:600px;height:660px;overflow:hidden';
        const img = el('div', 'abs', ph); img.style.cssText = `inset:0;background:url(${s.img}) ${s.imgPos || 'center'}/cover`;
        const scan = el('div', 'abs', ph);
        scan.style.cssText = `left:0;top:0;width:600px;height:150px;background:linear-gradient(180deg, transparent, ${rgba(A, 0.32)} 92%, #fff 99%, transparent);mix-blend-mode:screen;opacity:0`;
        const [bx, by, bw, bh] = s.box;
        const brk = el('div', 'abs', ph); brk.style.cssText = `left:${bx}px;top:${by}px;width:${bw}px;height:${bh}px;opacity:0`;
        [['left:0;top:0', 'border-left', 'border-top'], ['right:0;top:0', 'border-right', 'border-top'], ['left:0;bottom:0', 'border-left', 'border-bottom'], ['right:0;bottom:0', 'border-right', 'border-bottom']]
          .forEach(([p, b1, b2]) => { const c = el('div', 'abs', brk); c.style.cssText = `${p};width:46px;height:46px;${b1}:4px solid #fff;${b2}:4px solid #fff;filter:drop-shadow(0 0 8px ${rgba(A, 0.9)})`; });
        const tag = el('div', 'abs row', ph, `<span style="width:10px;height:10px;border-radius:50%;background:${A};box-shadow:0 0 12px ${A}"></span>${esc(s.tag)}`);
        tag.style.cssText = `left:${bx}px;top:${by + bh + 14}px;gap:10px;padding:9px 16px;border-radius:999px;background:rgba(10,10,10,.72);backdrop-filter:blur(8px);color:#fff;font:600 19px Inter;opacity:0`;
        chatHead(P, 600, 440);
        const q = bubble(P, 600 + 24, 108, 392, s.q);
        const ans = el('div', 'abs', P); ans.style.cssText = `left:628px;top:${s.ansTop || 210}px;width:384px;font:400 22px/34px Inter;color:${UI.ink}`;
        return {
          cues: [[0.35, 'pop'], [0.55, 'think', { d: 0.9 }], [1.3, 'glint'], [1.55, 'pop']],
          render(v) {
            S(img, 'transform', `scale(${(1.1 - 0.08 * E.out(seg(v, 0, 3))).toFixed(4)})`);
            pop(q, v, 0.35);
            const sp = seg(v, 0.55, 1.45);
            S(scan, 'opacity', (sp > 0 && sp < 1 ? 1 : 0).toString());
            S(scan, 'transform', `translateY(${(-150 + E.inOut(sp) * 810).toFixed(1)}px)`);
            const bp = spring(v - 1.3, 2.4, 0.5);
            S(brk, 'opacity', clamp(bp * 2).toFixed(3));
            S(brk, 'transform', `scale(${(1.35 - 0.35 * bp).toFixed(3)})`);
            pop(tag, v, 1.55);
            stream(ans, s.a, 1.6, s.wps || 12, v);
          },
        };
      },

      /* an agent works through a web form on its own, then asks before it commits */
      browser(P, s) {
        const bar = el('div', 'abs row', P, `<span style="display:flex;gap:9px">${['#ff5f57', '#febc2e', '#28c840'].map((c) => `<i style="width:14px;height:14px;border-radius:50%;background:${c}"></i>`).join('')}</span>
          <span class="row" style="margin-left:26px;gap:10px;width:430px;height:38px;padding:0 16px;border-radius:12px;background:#fff;border:1px solid #e3e3e3;font:500 17px Inter;color:#6b6b6b"><span style="display:inline-flex">${ICON('lock', 17, 2.2)}</span>${esc(s.addr)}</span>`);
        bar.style.cssText = 'left:0;top:0;width:1040px;height:64px;padding:0 22px;background:#f3f3f3;border-bottom:1px solid #e6e6e6';
        const stat = el('div', 'abs row', P, `<i class="dot" style="width:11px;height:11px;border-radius:50%;background:${A}"></i><span style="display:inline-flex;width:20px;height:20px;color:${UI.markInk || UI.ink}">${UI.mark}</span>${esc(s.status)}`);
        stat.style.cssText = `right:22px;top:13px;gap:9px;height:38px;padding:0 16px;border-radius:999px;background:${rgba(A, 0.12)};border:1px solid ${rgba(A, 0.4)};font:600 16px Inter;color:${UI.ink}`;
        const dot = stat.querySelector('.dot');
        const pg = el('div', 'abs', P); pg.style.cssText = 'left:0;top:64px;width:690px;height:596px';
        el('div', 'abs', pg, `<div style="font:700 15px Inter;letter-spacing:.16em;color:#9a9a9a">${esc(s.site)}</div><div style="margin-top:6px;font:700 34px Inter;letter-spacing:-.02em;color:#151515">${esc(s.page)}</div>`).style.cssText = 'left:44px;top:30px';
        const FY = (k) => 136 + k * 96;
        const fields = s.fields.map(([lab, val], k) => {
          const f = el('div', 'abs', pg, `<div style="font:600 15px Inter;color:#8a8a8a">${esc(lab)}</div>`);
          f.style.cssText = `left:44px;top:${FY(k)}px;width:600px`;
          const box = el('div', 'abs row', f); box.style.cssText = 'left:0;top:26px;width:600px;height:56px;padding:0 18px;border-radius:12px;border:1.5px solid #dcdcdc;background:#fff;font:500 21px Inter;color:#151515';
          const t = el('span', '', box);
          return { box, t, val, times: typeTimes(val, s.t0 + k * s.step + 0.18, 0.045, k + 4) };
        });
        const nf = fields.length, ctaAt = s.t0 + nf * s.step + 0.15;
        const cta = el('div', 'abs row', pg, esc(s.cta));
        cta.style.cssText = `left:44px;top:${FY(nf) + 14}px;width:600px;height:60px;justify-content:center;border-radius:12px;background:${s.siteInk || '#1d3b5c'};color:#fff;font:600 21px Inter`;
        const side = el('div', 'abs', P); side.style.cssText = 'left:690px;top:64px;width:350px;height:596px;background:#f7f7f8;border-left:1px solid #e8e8e8';
        el('div', 'abs', side, `<div style="font:700 15px Inter;letter-spacing:.16em;color:#9a9a9a">${esc(s.stepsTitle)}</div>`).style.cssText = 'left:28px;top:30px';
        const doneAt = s.steps.map((_, j) => (j < s.steps.length - 1 ? s.t0 + 0.2 + j * (ctaAt + 0.2 - s.t0) / (s.steps.length - 1) : 1e9));
        const steps = s.steps.map((txt, j) => {
          const r = el('div', 'abs row', side, `<span class="ic" style="position:relative;width:26px;height:26px;flex:none"></span><span class="tx" style="font:500 19px/26px Inter">${esc(txt)}</span>`);
          r.style.cssText = `left:28px;top:${74 + j * 56}px;width:300px;gap:14px;color:#151515;opacity:0`;
          return { r, ic: r.querySelector('.ic'), tx: r.querySelector('.tx') };
        });
        const conf = el('div', 'abs', side, `<div style="font:600 20px/28px Inter;color:#151515">${esc(s.confirm)}</div>
          <div class="row" style="margin-top:16px;gap:10px"><span class="ok row" style="height:44px;padding:0 20px;border-radius:999px;background:${UI.btn};color:${UI.btnInk};font:600 18px Inter">${esc(s.yes)}</span><span class="row" style="height:44px;padding:0 18px;border-radius:999px;border:1.5px solid #d6d6d6;color:#151515;font:600 18px Inter">${esc(s.no)}</span></div>`);
        conf.style.cssText = `left:20px;top:${74 + s.steps.length * 56 + 18}px;width:310px;padding:20px;border-radius:18px;background:#fff;border:1.5px solid ${rgba(A, 0.55)};box-shadow:0 18px 40px rgba(0,0,0,.08), 0 0 0 5px ${rgba(A, 0.1)};opacity:0`;
        const confAt = ctaAt + 0.45;
        const cur = el('div', 'abs', P, ARROW + `<i class="rg" style="position:absolute;left:-17px;top:-17px;width:34px;height:34px;border-radius:50%;border:3px solid ${A};opacity:0"></i>`);
        cur.style.cssText = 'left:0;top:0;filter:drop-shadow(0 6px 10px rgba(0,0,0,.3))';
        const ring = cur.querySelector('.rg');
        const pts = [[880, 520], ...fields.map((_, k) => [330 + k * 40, 64 + FY(k) + 26 + 28]), [360, 64 + FY(nf) + 14 + 30]];
        const at = [0, ...fields.map((_, k) => s.t0 + k * s.step), ctaAt];
        const cl = [];
        fields.forEach((f, k) => { cl.push(at[k + 1]); f.times.forEach((t, c) => c % 2 === 0 && cl.push(['key', t])); });
        const cueList = [[ctaAt, 'click'], [confAt, 'success']];
        cl.forEach((c) => cueList.push(Array.isArray(c) ? [c[1], c[0]] : [c, 'click']));
        return {
          cues: cueList,
          render(v) {
            S(dot, 'opacity', (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(v * 9))).toFixed(3));
            let j = 0; while (j < at.length - 1 && v > at[j + 1]) j++;
            let x, y;
            if (j >= at.length - 1) [x, y] = pts[pts.length - 1];
            else {
              const p = E.inOut(clamp((v - at[j]) / Math.max(0.25, Math.min(0.42, at[j + 1] - at[j]))));
              const a0 = pts[j], a1 = pts[j + 1];
              x = lerp(a0[0], a1[0], p); y = lerp(a0[1], a1[1], p) - Math.sin(p * Math.PI) * 30;
            }
            S(cur, 'transform', `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`);
            const lastClick = [...at.slice(1)].reverse().find((t) => v >= t + 0.38);
            const rc = lastClick == null ? 1 : seg(v, lastClick + 0.38, lastClick + 0.78);
            S(ring, 'opacity', (rc < 1 ? 1 - rc : 0).toFixed(3));
            S(ring, 'transform', `scale(${(0.4 + rc * 1.4).toFixed(3)})`);
            fields.forEach((f, k) => {
              const on = v >= at[k + 1] + 0.3 && v < (at[k + 2] ?? 99) + 0.3;
              S(f.box, 'borderColor', on ? A : '#dcdcdc');
              S(f.box, 'boxShadow', on ? `0 0 0 4px ${rgba(A, 0.16)}` : 'none');
              typed(f.t, f.val, f.times, v, { caret: on, caretFrom: at[k + 1] + 0.3 });
            });
            const cp = v >= ctaAt + 0.38 ? kickPress(v - ctaAt - 0.38) : 0;
            S(cta, 'transform', `scale(${(1 - cp * 0.04).toFixed(3)})`);
            steps.forEach((st, k) => {
              const appear = k === 0 ? s.t0 - 0.1 : doneAt[k - 1];
              S(st.r, 'opacity', clamp((v - appear) * 5).toFixed(3));
              const done = v >= doneAt[k];
              html(st.ic, done
                ? `<span style="position:absolute;inset:0;border-radius:50%;background:${A};color:#fff;display:flex;align-items:center;justify-content:center">${ICON('check', 16, 3)}</span>`
                : `<span style="position:absolute;inset:0;border-radius:50%;border:3px solid ${rgba(A, 0.25)};border-top-color:${A};transform:rotate(${(v * 400) % 360}deg)"></span>`);
              S(st.tx, 'color', done ? '#151515' : '#6f6f6f');
            });
            pop(conf, v, confAt);
          },
        };
      },

      /* deep research: sources stream in on the left, a cited report writes itself on the right */
      research(P, s) {
        const L = el('div', 'abs', P); L.style.cssText = 'left:0;top:0;width:410px;height:660px;background:#f7f7f8;border-right:1px solid #e8e8e8;overflow:hidden';
        el('div', 'abs', L, `<div style="font:700 15px Inter;letter-spacing:.16em;color:#9a9a9a">READING SOURCES</div>`).style.cssText = 'left:30px;top:30px';
        const cnt = el('div', 'abs', L); cnt.style.cssText = `left:30px;top:62px;font:700 64px Inter;letter-spacing:-.03em;color:${UI.ink}`;
        el('div', 'abs', L, 'sources').style.cssText = 'left:30px;top:138px;font:500 19px Inter;color:#8a8a8a';
        const clip = el('div', 'abs', L); clip.style.cssText = 'left:0;top:180px;width:410px;height:480px;overflow:hidden';
        const list = el('div', 'abs', clip); list.style.cssText = 'left:20px;top:6px;width:370px';
        const rows = s.sources.map((t, k) => {
          const r = el('div', 'row', list, `<span class="ck" style="width:24px;height:24px;border-radius:50%;flex:none;display:flex;align-items:center;justify-content:center;color:#fff"></span><span style="font:500 17px/23px Inter;color:#2a2a2a">${esc(t)}</span>`);
          r.style.cssText = 'gap:12px;height:58px;padding:0 12px;margin-bottom:8px;border-radius:12px;background:#fff;border:1px solid #ececec;opacity:0';
          return { r, ck: r.querySelector('.ck') };
        });
        const R = el('div', 'abs', P); R.style.cssText = 'left:410px;top:0;width:630px;height:660px';
        const head = el('div', 'abs', R, `<div class="row" style="gap:10px;font:700 15px Inter;letter-spacing:.16em;color:${A}"><span style="display:inline-flex;width:22px;height:22px;color:${UI.markInk || UI.ink}">${UI.mark}</span>DEEP RESEARCH</div>
          <div style="margin-top:12px;font:700 32px/40px Inter;letter-spacing:-.02em;color:#151515;width:560px">${esc(s.report)}</div>`);
        head.style.cssText = 'left:40px;top:40px;opacity:0';
        const body = el('div', 'abs', R); body.style.cssText = 'left:40px;top:196px;width:556px;font:400 21px/34px Inter;color:#2a2a2a';
        const RA = s.reportAt;
        return {
          cues: [...rows.map((_, k) => [0.25 + k * 0.17, 'tick']), [RA, 'panel'], [RA + 1.6, 'glint']],
          render(v) {
            const n = Math.round(s.total * E.out(seg(v, 0.2, RA + 0.6)));
            html(cnt, String(n));
            rows.forEach((r, k) => {
              const a = 0.25 + k * 0.17;
              const p = E.outExpo(seg(v, a, a + 0.4));
              S(r.r, 'opacity', p.toFixed(3));
              S(r.r, 'transform', `translateX(${((1 - p) * -40).toFixed(1)}px)`);
              const ok = v > a + 0.3;
              S(r.ck, 'background', ok ? A : '#dedede');
              html(r.ck, ok ? ICON('check', 15, 3.2) : '');
            });
            S(list, 'transform', `translateY(${(-Math.max(0, 66 * (Math.min(rows.length, (v - 0.25) / 0.17) - 6))).toFixed(1)}px)`);
            const hp = E.outExpo(seg(v, RA, RA + 0.6));
            S(head, 'opacity', hp.toFixed(3)); S(head, 'transform', `translateY(${((1 - hp) * 20).toFixed(1)}px)`);
            let k = 0;
            const out = s.body.split(/(\[\d\])/).map((part) => {
              if (/^\[\d\]$/.test(part)) { const t = RA + 0.35 + k / (s.wps || 11); return v >= t ? `<span style="display:inline-flex;align-items:center;justify-content:center;min-width:26px;height:24px;margin:0 2px;padding:0 6px;border-radius:7px;background:${rgba(A, 0.16)};color:${UI.cite || A};font:700 14px Inter;vertical-align:2px">${part.slice(1, -1)}</span>` : ''; }
              return part.split(/(\s+)/).map((w) => { if (!w.trim()) return w; const t = RA + 0.35 + k++ / (s.wps || 11); if (v < t) return ''; const a2 = E.out(clamp((v - t) / 0.3)); return `<span style="opacity:${a2.toFixed(2)}">${esc(w)}</span>`; }).join('');
            }).join('');
            html(body, out);
          },
        };
      },

      /* long documents: hundreds of pages riffle past, then the one line that matters */
      docs(P, s) {
        const L = el('div', 'abs', P); L.style.cssText = 'left:0;top:0;width:500px;height:660px;background:#f4f3ef;overflow:hidden';
        const file = el('div', 'abs row', L, `<span style="width:40px;height:48px;border-radius:7px;background:#e5484d;color:#fff;font:800 12px Inter;display:flex;align-items:flex-end;justify-content:center;padding-bottom:7px">PDF</span><span><div style="font:600 19px Inter;color:#151515">${esc(s.file)}</div><div class="pg" style="margin-top:4px;font:500 16px Inter;color:#8a8a8a"></div></span>`);
        file.style.cssText = 'left:30px;top:28px;gap:14px';
        const pgLab = file.querySelector('.pg');
        const lines = (n, seed) => Array.from({ length: n }, (_, k) => `<i style="display:block;height:9px;margin:0 0 13px;border-radius:5px;background:#d9d8d3;width:${(62 + hash(seed + k) * 36).toFixed(0)}%"></i>`).join('');
        const pages = Array.from({ length: 7 }, (_, k) => {
          const p = el('div', 'abs', L, `<div style="font:700 13px Inter;color:#b0aea7;margin-bottom:18px">PAGE <b class="no"></b></div>${lines(14, k * 13)}`);
          p.style.cssText = 'left:90px;top:120px;width:320px;height:440px;padding:30px 30px;border-radius:10px;background:#fff;box-shadow:0 10px 30px rgba(0,0,0,.12);transform-origin:50% 100%';
          return { p, no: p.querySelector('.no') };
        });
        const hit = el('div', 'abs', L);
        hit.style.cssText = `z-index:120;left:104px;top:300px;width:300px;padding:10px 12px;border-radius:8px;background:${rgba(A, 0.18)};border:2px solid ${A};font:600 16px/22px Inter;color:#151515;opacity:0`;
        hit.innerHTML = esc(s.line);
        chatHead(P, 500, 540);
        const q = bubble(P, 500 + 24, 108, 492, s.q);
        const ans = el('div', 'abs', P); ans.style.cssText = `left:532px;top:214px;width:470px;font:400 22px/34px Inter;color:${UI.ink}`;
        const FA = s.foundAt;
        const flips = 38;
        return {
          cues: [[0.3, 'pop'], [0.5, 'think', { d: FA - 0.5 }], ...Array.from({ length: 8 }, (_, k) => [0.6 + k * (FA - 0.7) / 8, 'tick']), [FA, 'glint'], [FA + 0.3, 'pop']],
          render(v) {
            pop(q, v, 0.3);
            const pr = E.inOut(seg(v, 0.55, FA));
            const read = Math.round(s.pages * pr);
            html(pgLab, `${s.pages} pages${v > 0.55 ? ` · reading ${v < FA ? read : s.pages}` : ''}`);
            const f = pr * flips;
            pages.forEach((pg, k) => {
              const ph = f - k;
              const cyc = ((ph % 7) + 7) % 7;
              const lift = v < FA ? cyc : 3;
              const isTop = v >= FA && k === 6;
              const z = isTop ? 99 : Math.round(7 - lift);
              const fly = v < FA ? E.in(clamp(lift - 6)) : 0;
              S(pg.p, 'zIndex', String(z));
              S(pg.p, 'transform', isTop ? 'none' : `translate(${(lift * 6 + fly * 420).toFixed(1)}px,${(-lift * 6 - fly * 60).toFixed(1)}px) rotate(${(fly * 14).toFixed(2)}deg)`);
              S(pg.p, 'opacity', isTop ? '1' : (1 - fly * 0.9).toFixed(3));
              html(pg.no, String(isTop ? s.hitPage : Math.max(1, Math.round(read - lift * 3))));
            });
            const hp = spring(v - FA, 2.2, 0.5);
            S(hit, 'opacity', clamp(hp * 2).toFixed(3));
            S(hit, 'transform', `scale(${(1.08 - 0.08 * hp).toFixed(3)})`);
            stream(ans, s.a, FA + 0.3, 10, v);
          },
        };
      },

      /* a real spreadsheet with working formulas, and a chart */
      sheet(P, s) {
        const inc = s.income, cost = s.costs, prof = inc.map((x, k) => x - cost[k]), total = prof.reduce((a, b) => a + b, 0);
        const top = el('div', 'abs row', P, `<span style="display:inline-flex;width:28px;height:28px;color:${UI.markInk || UI.ink}">${UI.mark}</span><span style="font:600 20px Inter">${esc(s.file)}</span><span style="margin-left:14px;padding:5px 12px;border-radius:999px;background:${rgba(A, 0.14)};color:${UI.cite || A};font:600 14px Inter">${esc(s.badge)}</span>`);
        top.style.cssText = 'left:0;top:0;width:1040px;height:62px;padding:0 24px;gap:12px;border-bottom:1px solid #e8e8e8;background:#fbfbfa';
        const fx = el('div', 'abs row', P, '<b style="font:italic 700 18px Georgia;color:#8a8a8a;width:34px">fx</b><span class="f" style="font:500 19px \'JetBrains Mono\', monospace;color:#151515"></span>');
        fx.style.cssText = 'left:0;top:62px;width:1040px;height:46px;padding:0 24px;border-bottom:1px solid #e8e8e8';
        const fxT = fx.querySelector('.f');
        const G = el('div', 'abs', P); G.style.cssText = 'left:20px;top:122px;width:560px';
        const cw = [56, 118, 128, 128, 128], RH = 35;
        const cells = [];
        const row = (vals, r, bold) => {
          let x = 0;
          vals.forEach((t, c) => {
            const d = el('div', 'abs', G, esc(t));
            d.style.cssText = `left:${x}px;top:${r * RH}px;width:${cw[c]}px;height:${RH}px;line-height:${RH}px;padding:0 10px;border-right:1px solid #eee;border-bottom:1px solid #eee;font:${bold ? 700 : 400} 16px Inter;color:${c === 0 ? '#9a9a9a' : '#1d1d1d'};text-align:${c > 1 ? 'right' : 'left'};${c === 0 ? 'background:#fafafa;text-align:center' : ''}`;
            cells.push({ d, r, c });
            x += cw[c];
          });
        };
        row(['1', 'Month', 'Income', 'Costs', 'Profit'], 0, true);
        s.months.forEach((m, k) => row([String(k + 2), m, fmt(inc[k]), fmt(cost[k]), fmt(prof[k])], k + 1));
        row([String(s.months.length + 2), 'Total', '', '', fmt(total)], s.months.length + 1, true);
        const totCell = cells[cells.length - 1].d;
        const ch = el('div', 'abs', P); ch.style.cssText = 'left:620px;top:132px;width:390px;height:480px;border-radius:16px;background:#fbfbfa;border:1px solid #ececec';
        el('div', 'abs', ch, '<div style="font:700 15px Inter;letter-spacing:.14em;color:#9a9a9a">PROFIT BY MONTH</div>').style.cssText = 'left:24px;top:22px';
        const tl = el('div', 'abs', ch); tl.style.cssText = 'left:24px;top:48px;font:700 40px Inter;letter-spacing:-.02em;color:#151515';
        const mx = Math.max(...prof);
        const bars = prof.map((p, k) => {
          const b = el('div', 'abs', ch);
          b.style.cssText = `left:${26 + k * 29}px;bottom:40px;width:19px;height:${(300 * p / mx).toFixed(0)}px;border-radius:5px 5px 2px 2px;background:linear-gradient(180deg, ${A}, ${rgba(A, 0.55)});transform-origin:50% 100%;transform:scaleY(0)`;
          return b;
        });
        el('div', 'abs', ch, s.months.map((m) => `<span style="display:inline-block;width:29px;text-align:center">${m[0]}</span>`).join('')).style.cssText = 'left:21px;bottom:12px;font:600 12px Inter;color:#a0a0a0';
        const F1 = s.f1, F2 = s.f2;
        const fT1 = typeTimes(F1, 1.0, 0.04, 2), fT2 = typeTimes(F2, 1.75, 0.035, 5);
        const totAt = 1.75 + F2.length * 0.035 + 0.2;
        return {
          cues: [[0.3, 'tiles', { d: 0.8 }], [1.0, 'key'], [1.2, 'key'], [1.75, 'key'], [1.95, 'key'], [totAt, 'success']],
          render(v) {
            cells.forEach(({ d, r, c }) => {
              let a;
              if (r === 0) a = 0.15;
              else if (r <= s.months.length) a = c === 4 ? 1.25 + r * 0.035 : 0.3 + r * 0.035 + (c > 1 ? 0.25 : 0);
              else a = c === 4 ? totAt : 0.8;
              const p = E.out(seg(v, a, a + 0.25));
              S(d, 'opacity', (c === 0 ? 1 : p).toFixed(3));
              if (c === 4 && r > 0) S(d, 'background', r <= s.months.length ? rgba(A, 0.14 * (1 - seg(v, a + 0.25, a + 0.9))) : rgba(A, 0.2 * p));
            });
            if (v < 1.72) typed(fxT, F1, fT1, v, { caret: v > 0.95 && v < 1.3 });
            else typed(fxT, F2, fT2, v, { caret: v < totAt });
            const tp = spring(v - totAt, 2.4, 0.45);
            S(totCell, 'transform', `scale(${(1 + 0.08 * Math.sin(Math.min(1, tp) * Math.PI)).toFixed(3)})`);
            S(totCell, 'boxShadow', v > totAt ? `inset 0 0 0 2.5px ${A}` : 'none');
            bars.forEach((b, k) => S(b, 'transform', `scaleY(${E.outBack(seg(v, 1.35 + k * 0.05, 1.85 + k * 0.05)).toFixed(3)})`));
            html(tl, '$' + fmt(Math.round(total * E.out(seg(v, 1.4, totAt)))));
          },
        };
      },

      /* live translation: a voice orb and captions in two languages */
      translate(P, s) {
        const bgc = el('div', 'abs', P); bgc.style.cssText = `inset:0;background:radial-gradient(ellipse 70% 60% at 50% 35%, ${rgba(s.orb[0], 0.12)}, transparent 70%)`;
        const pill = el('div', 'abs row', P, `<span>${esc(s.langs[0])}</span><span style="display:inline-flex;color:${UI.cite || A}">${ICON('swap', 20, 2.4)}</span><span>${esc(s.langs[1])}</span>`);
        pill.style.cssText = `left:${PW / 2}px;top:34px;transform:translateX(-50%);gap:14px;height:46px;padding:0 22px;border-radius:999px;background:#f2f2f2;font:600 19px Inter;color:#151515`;
        const orb = el('div', 'abs', P);
        orb.style.cssText = `left:${PW / 2 - 105}px;top:118px;width:210px;height:210px;border-radius:50%;background:radial-gradient(circle at 35% 30%, #fff 0%, ${s.orb[1]} 22%, ${s.orb[0]} 62%, ${s.orb[2]} 100%);box-shadow:0 20px 60px ${rgba(s.orb[0], 0.45)}`;
        const caps = s.lines.map(([who, src, dst, at]) => {
          const c = el('div', 'abs', P);
          c.style.cssText = 'left:60px;top:372px;width:920px;text-align:center;opacity:0';
          c.innerHTML = `<div style="font:700 14px Inter;letter-spacing:.16em;color:#9a9a9a">${esc(who)}</div><div class="a" style="margin-top:12px;font:400 25px/34px Inter;color:#7a7a7a;min-height:34px"></div><div class="b" style="margin-top:14px;font:600 36px/46px Inter;letter-spacing:-.015em;color:#151515;min-height:46px"></div>`;
          return { c, a: c.querySelector('.a'), b: c.querySelector('.b'), src, dst, at };
        });
        return {
          cues: [[0.15, 'orb'], ...caps.map((c) => [c.at, 'pop'])],
          render(v) {
            const lv = 0.5 + 0.5 * noise1(v * 9, 3), talk = caps.some((c) => v > c.at && v < c.at + 1.2) ? 1 : 0.25;
            S(orb, 'transform', `scale(${(0.94 + 0.1 * lv * talk + 0.02 * Math.sin(v * 2)).toFixed(4)}) rotate(${(v * 40).toFixed(1)}deg)`);
            caps.forEach((c, k) => {
              const nx = caps[k + 1];
              const op = clamp((v - c.at) * 5) * (nx ? 1 - clamp((v - nx.at + 0.2) * 5) : 1);
              if (!show(c.c, op > 0)) return;
              S(c.c, 'opacity', op.toFixed(3));
              stream(c.a, c.src, c.at, 12, v);
              stream(c.b, c.dst, c.at + 0.45, 9, v);
            });
          },
        };
      },
    };
    function kickPress(dt) { return dt < 0 ? 0 : Math.exp(-dt * 9) * Math.sin(Math.min(1, dt * 8) * Math.PI) ; }

    /* ---------------- shots */
    const built = shots.map((s, i) => {
      const sh = el('div', 'layer', root);
      const txt = el('div', 'abs', sh);
      txt.style.cssText = 'left:140px;top:0;width:660px;height:1080px';
      const rows = [
        [326, `<div style="font:700 19px Inter;letter-spacing:.3em;color:${A}">${String(i + 1).padStart(2, '0')}<span style="display:inline-block;width:44px;height:2px;background:${rgba(A, 0.7)};vertical-align:middle;margin:0 16px 4px"></span>${s.kicker}</div>`],
        [372, `<div style="font:${cfg.shotTitleFont};letter-spacing:-.025em;color:${INK};width:640px">${s.title}</div>`],
        [372 + s.titleH, `<div style="font:400 27px/38px Inter;color:${MU};width:560px">${s.sub}</div>`],
      ].map(([top, h]) => {
        const m = el('div', 'abs', txt); m.style.cssText = `left:0;top:${top}px;overflow:hidden;padding:6px 10px 12px 0`;
        return el('div', '', m, h);
      });
      const st = el('div', 'persp', sh);
      st.style.perspectiveOrigin = '1290px 540px';
      const halo = el('div', 'abs', st);
      halo.style.cssText = `left:${1290 - 760}px;top:${540 - 520}px;width:1520px;height:1040px;border-radius:50%;background:radial-gradient(ellipse 50% 50% at 50% 50%, ${rgba(A, 0.28)}, transparent 68%)`;
      const P = el('div', 'abs', st);
      P.style.cssText = `left:${1290 - PW / 2}px;top:${540 - PH / 2}px;width:${PW}px;height:${PH}px;border-radius:26px;overflow:hidden;background:${UI.bg};font-family:Inter;color:${UI.ink};
        box-shadow:0 70px 160px rgba(0,0,0,.6), 0 0 0 1.5px rgba(255,255,255,.1), 0 0 90px ${rgba(A, 0.22)}`;
      const sheen = el('div', 'abs', st);
      sheen.style.cssText = `left:${1290 - PW / 2}px;top:${540 - PH / 2}px;width:${PW}px;height:${PH}px;border-radius:26px;pointer-events:none;background:linear-gradient(115deg, transparent 30%, rgba(255,255,255,.22) 45%, transparent 60%);background-size:300% 100%;mix-blend-mode:screen`;
      const play = BUILD[s.kind](P, s, i);
      cue(s.from - 0.12, i ? 'whip' : 'move');
      (play.cues || []).forEach(([v, k, o]) => cue(s.from + v, k, o));
      return { s, sh, rows, P, sheen, halo, play };
    });

    /* ---------------- render */
    function render(u) {
      if (!show(root, u >= 0 && u < SEG)) return [0, 0];
      // atmosphere
      S(g1, 'transform', `translate(${(1100 + noise1(u * 0.18, 2) * 260 - 750).toFixed(1)}px,${(240 + noise1(u * 0.15, 5) * 160 - 750).toFixed(1)}px)`);
      S(g2, 'transform', `translate(${(300 + noise1(u * 0.14, 8) * 240 - 650).toFixed(1)}px,${(780 + noise1(u * 0.2, 9) * 120 - 650).toFixed(1)}px)`);
      dust.forEach((p) => {
        const y = ((p.y - u * p.v * p.z) % 1160 + 1160) % 1160 - 40;
        S(p.d, 'transform', `translate(${(p.x + noise1(u * 0.3 + p.x, 4) * 30).toFixed(1)}px,${y.toFixed(1)}px)`);
        S(p.d, 'opacity', (p.a * clamp(u * 2)).toFixed(3));
      });

      // title card
      const tOut = E.inExpo(seg(u, T0 - 0.42, T0 + 0.05));
      if (show(tc, u < T0 + 0.1)) {
        tw.forEach((s2, k) => {
          const p = E.outExpo(seg(u, tAt(k), tAt(k) + 0.7));
          S(s2, 'transform', `translateY(${((1 - p) * 105).toFixed(1)}%)`);
          S(s2, 'filter', p < 0.98 ? `blur(${((1 - p) * 8).toFixed(1)}px)` : 'none');
        });
        const kp = E.out(seg(u, 0.1, 0.6));
        S(tk, 'opacity', (kp * (1 - tOut)).toFixed(3));
        S(tk, 'letterSpacing', `${(0.6 - 0.18 * kp).toFixed(3)}em`);
        S(tline, 'transform', `scale(${(1 + 0.03 * seg(u, 0, T0) + tOut * 0.5).toFixed(4)})`);
        S(tline, 'opacity', (1 - tOut).toFixed(3));
        S(tline, 'filter', tOut > 0.01 ? `blur(${(tOut * 16).toFixed(1)}px)` : 'none');
        const fl = E.out(seg(u, 0.25, 0.9)) * (1 - E.in(seg(u, 1.2, T0)));
        S(flare, 'opacity', fl.toFixed(3));
        S(flare, 'transform', `scaleX(${(0.2 + 0.8 * E.outExpo(seg(u, 0.25, 1.2))).toFixed(3)})`);
      }

      // shots
      built.forEach((b, i) => {
        const { s } = b, v = u - s.from, L = s.to - s.from;
        const last = i === built.length - 1;
        const vis = u >= s.from - 0.3 && (last || u < s.to + 0.06);
        if (!show(b.sh, vis)) return;
        const { pin, pout, x } = slide(i, u);
        const ry = -17 + 7 * E.inOut(seg(v, 0, L)) - (1 - pin) * 18 + pout * 20;
        const zp = -140 + 140 * E.out(seg(v, 0, L + 0.5));
        S(b.P, 'transform', `translate3d(${x.toFixed(1)}px,${(Math.sin(u * 0.9 + i) * 6).toFixed(1)}px,${zp.toFixed(1)}px) rotateY(${ry.toFixed(2)}deg) rotateX(${(3 - 2 * seg(v, 0, L)).toFixed(2)}deg)`);
        S(b.sheen, 'transform', b.P.style.transform);
        S(b.sheen, 'backgroundPosition', `${(100 - 100 * E.inOut(seg(v, 0.1, 1.1))).toFixed(1)}% 0`);
        S(b.sheen, 'opacity', (pin * (1 - pout) * 0.9).toFixed(3));
        S(b.P, 'opacity', clamp(pin * 1.4 * (1 - pout)).toFixed(3));
        S(b.halo, 'opacity', (pin * (1 - pout)).toFixed(3));
        S(b.halo, 'transform', `translateX(${(x * 0.6).toFixed(1)}px)`);
        b.rows.forEach((r, k) => {
          const a = E.outExpo(seg(v, 0.05 + k * 0.08, 0.75 + k * 0.08));
          const o = last ? 0 : E.in(seg(v, L - 0.3 + k * 0.03, L + k * 0.03));
          S(r, 'transform', `translateY(${((1 - a) * 110 - o * 110).toFixed(1)}%)`);
        });
        b.play.render(clamp(v, 0, L + 1));
      });
      // white flash in from the app and out into the comparison
      S(fl, 'opacity', (u < 0.6 ? 1 - E.out(seg(u, 0, 0.5)) : E.in(seg(u, SEG - 0.28, SEG))).toFixed(3));
      // whip speed in px per frame, for motion blur (the first entrance stays sharp)
      const sum = (t) => built.reduce((a, b, i) => { const q = slide(i, t); return a + (i ? q.x : Math.min(0, q.x)); }, 0);
      const dv = sum(u) - sum(u - 1 / 60);
      return [dv * 0.6, 0];
    }
    function slide(i, u) {
      const s = built[i].s, v = u - s.from, L = s.to - s.from, last = i === built.length - 1;
      const pin = E.outExpo(seg(v, -0.3, 0.55));
      const pout = last ? 0 : E.inExpo(seg(v, L - 0.32, L + 0.06));
      return { pin, pout, x: (1 - pin) * 760 - pout * 1100 };
    }

    return { render, cues, SEG, root };
  };
})();
