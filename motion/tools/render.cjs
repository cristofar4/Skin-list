/* Frame renderer for the motion edits.
   node tools/render.cjs <page.html> --out <dir> [--fps 60] [--scale 2] [--from s] [--to s] [--workers 3]
   node tools/render.cjs <page.html> --times 1.2,3.4 --out <dir> [--scale 0.5]   (stills, png) */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const a = process.argv.slice(2);
const page0 = path.resolve(a[0]);
const opt = (k, d) => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : d; };
const out = path.resolve(opt('out', 'out/frames'));
const fps = +opt('fps', 60), scale = +opt('scale', 2), workers = +opt('workers', 3), q = +opt('q', 95);
const times = opt('times', null);
fs.mkdirSync(out, { recursive: true });

async function open() {
  const b = await chromium.launch({ args: ['--force-color-profile=srgb', '--disable-lcd-text', '--font-render-hinting=none'] });
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: scale });
  p.on('pageerror', (e) => console.error('pageerror', e.message));
  p.on('console', (m) => m.type() === 'error' && console.error('console', m.text()));
  await p.goto('file://' + page0);
  await p.evaluate(() => window.ready);
  return { b, p };
}

(async () => {
  if (times) {
    const { b, p } = await open();
    for (const t of times.split(',').map(Number)) {
      await p.evaluate((t) => window.render(t), t);
      await p.screenshot({ path: path.join(out, `t_${t.toFixed(2)}.png`) });
    }
    await b.close();
    return;
  }
  const { b: b0, p: p0 } = await open();
  const meta = await p0.evaluate(() => ({ dur: window.DUR, cues: window.CUES }));
  fs.writeFileSync(path.join(out, 'cues.json'), JSON.stringify(meta, null, 1));
  await b0.close();
  const from = +opt('from', 0), to = +opt('to', meta.dur);
  const f0 = Math.round(from * fps), f1 = Math.round(to * fps);
  const CH = 24;
  const chunks = [];
  for (let f = f0; f < f1; f += CH) chunks.push([f, Math.min(f1, f + CH)]);
  let next = 0, done = 0;
  const t0 = Date.now();
  await Promise.all(Array.from({ length: workers }, async () => {
    const { b, p } = await open();
    while (next < chunks.length) {
      const [s, e] = chunks[next++];
      for (let f = s; f < e; f++) {
        await p.evaluate((t) => window.render(t), f / fps);
        await p.screenshot({ path: path.join(out, `f_${String(f).padStart(5, '0')}.jpg`), type: 'jpeg', quality: q });
        done++;
        if (done % 60 === 0) {
          const el = (Date.now() - t0) / 1000;
          console.log(`${done}/${f1 - f0} frames  ${(done / el).toFixed(2)} fps  eta ${((f1 - f0 - done) / (done / el) / 60).toFixed(1)} min`);
        }
      }
    }
    await b.close();
  }));
  console.log('done', ((Date.now() - t0) / 1000).toFixed(0), 's');
})();
