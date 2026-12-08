// Captures each section of the page as its own image for the trailer's
// exploded page shot. usage: node capture-sections.cjs <repoRoot> <outDir>
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { serve } = require('./capture-site.cjs');

(async () => {
  const [root, out] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const srv = await serve(path.resolve(root));
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => { try { localStorage.setItem('skinslist.cart', JSON.stringify(['drifter', 'gilded'])); } catch (e) { /* ignore */ } });
  const p = await ctx.newPage();
  await p.goto(`http://127.0.0.1:${srv.address().port}/index.html?capture`);
  await p.waitForFunction('window.__site');
  await p.evaluate('window.__site.ready');
  await p.evaluate(() => window.__site.freeze(1.2));
  await p.evaluate(() => document.querySelectorAll('.phone').forEach((ph) => { ph.style.setProperty('--rx', '0deg'); ph.style.setProperty('--ry', '0deg'); }));
  await p.evaluate(() => Promise.all([...document.images].map((im) => (im.complete && im.naturalWidth ? 0 : new Promise((r) => { im.addEventListener('load', r); im.addEventListener('error', r); setTimeout(r, 5000); })))));
  await p.evaluate(() => Promise.all([...document.images].map((im) => im.decode().catch(() => 0))));
  await p.waitForTimeout(600);
  // sections: [id, selector of first element, selector of last element]
  const parts = [['hero', '#nav', '#home'], ['app', '.marquee', '#app'], ['skins', '#skins', '#skins'], ['trending', '#trending', '#drop'],
    ['profile', '#profile', '#checkout'], ['trailer', '#trailer', '#faq'], ['final', '.final', '#contact']];
  const layout = [];
  for (const [id, a, z] of parts) {
    const r = await p.evaluate(([a, z]) => {
      const A = document.querySelector(a).getBoundingClientRect(), Z = document.querySelector(z).getBoundingClientRect();
      const top = a === '#nav' ? 0 : A.top + scrollY;
      return { y: Math.round(top), h: Math.round(Z.bottom + scrollY - top) };
    }, [a, z]);
    await p.screenshot({ path: path.join(out, `${id}.jpg`), type: 'jpeg', quality: 88, fullPage: true, clip: { x: 0, y: r.y, width: 1600, height: r.h } });
    layout.push({ id, ...r });
    console.log(id, r);
  }
  fs.writeFileSync(path.join(out, 'layout.json'), JSON.stringify(layout));
  await b.close();
  srv.close();
})();
