// Renders the trailer frame by frame with headless Chromium.
// usage: node render.cjs <repoRoot> <outDir> [--w 1920] [--h 1080] [--fps 30]
//        [--from 0] [--to 82] [--workers 2] [--times 1.5,20,61.6] [--q 94]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { serve } = require('./capture-site.cjs');

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const [root, out] = argv;
const Wd = +opt('w', 1920), Hd = +opt('h', 1080), fps = +opt('fps', 30), q = +opt('q', 94);
const from = +opt('from', 0), to = +opt('to', 82), workers = +opt('workers', 2);
const times = opt('times', null);

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const srv = await serve(path.resolve(root));
  const url = `http://127.0.0.1:${srv.address().port}/film/film.html?w=${Wd}&h=${Hd}${argv.includes('--clean') ? '&clean' : ''}`;
  const jobs = times
    ? times.split(',').map((t) => ({ t: +t, file: path.join(out, `test_${(+t).toFixed(2)}.jpg`) }))
    : Array.from({ length: Math.round((to - from) * fps) }, (_, i) => {
      const n = Math.round(from * fps) + i;
      return { t: n / fps, file: path.join(out, `f_${String(n).padStart(5, '0')}.jpg`) };
    }).filter((j) => !fs.existsSync(j.file));
  console.log(`${jobs.length} frames, ${workers} workers`);
  const t0 = Date.now();
  let done = 0;
  const run = async (k) => {
    const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    const p = await b.newPage({ viewport: { width: Wd, height: Hd } });
    p.on('pageerror', (e) => console.log('ERR', e.message));
    p.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text()); });
    await p.goto(url);
    await p.waitForFunction('window.ready', null, { timeout: 120000 });
    await p.evaluate('window.ready');
    for (let i = k; i < jobs.length; i += workers) {
      const j = jobs[i];
      await p.evaluate((t) => window.renderAt(t), j.t);
      await p.screenshot({ path: j.file, type: 'jpeg', quality: q });
      done++;
      if (done % 50 === 0) {
        const el = (Date.now() - t0) / 1000;
        console.log(`${done}/${jobs.length}  ${(el / done).toFixed(2)} s/frame  eta ${((jobs.length - done) * el / done / 60).toFixed(1)} min`);
      }
    }
    await b.close();
  };
  await Promise.all(Array.from({ length: Math.min(workers, jobs.length) }, (_, k) => run(k)));
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  srv.close();
})();
