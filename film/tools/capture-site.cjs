// Captures the website as textures for the trailer.
// usage: node capture-site.cjs <repoRoot> <outDir>
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const http = require('http');

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json', '.mp4': 'video/mp4', '.svg': 'image/svg+xml' };
// serve the repo over http so WebGL can read the skin textures
function serve(root) {
  return new Promise((res) => {
    const srv = http.createServer((req, rsp) => {
      const f = path.join(root, decodeURIComponent(req.url.split('?')[0]));
      if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); rsp.end(); return; }
      rsp.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(rsp);
    }).listen(0, '127.0.0.1', () => res(srv));
  });
}
module.exports = { serve };

if (require.main === module) (async () => {
  const [root, out] = process.argv.slice(2);
  fs.mkdirSync(path.join(out, 'seq'), { recursive: true });
  const srv = await serve(path.resolve(root));
  const url = `http://127.0.0.1:${srv.address().port}/index.html?capture`;
  const b = await chromium.launch();
  const open = async (w, h, dsf, prep) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log('ERR', e.message));
    if (prep) await p.addInitScript(prep);
    await p.goto(url);
    await p.waitForFunction('window.__site');
    await p.evaluate('window.__site.ready');
    await p.waitForTimeout(300);
    return p;
  };
  const cart = () => {
    try {
      localStorage.setItem('skinslist.cart', JSON.stringify(['drifter', 'gilded']));
      localStorage.setItem('skinslist.owned', JSON.stringify(['flynight', 'ridge']));
    } catch (e) { /* ignore */ }
  };
  const only = process.argv[4] || 'all';

  // 1) hero sequence: the site playing live (say hi, then the slipper toss)
  if (only === 'all' || only === 'seq') {
    const p = await open(1600, 1000, 1, cart);
    await p.evaluate(() => { window.__site.pointer(0.25, 0.05); window.__site.play('hello', 0.4); window.__site.play('slipper', 3.4); });
    const fps = 20, dur = 8.2;
    for (let i = 0; i < fps * dur; i++) {
      const t = i / fps;
      await p.evaluate((tt) => window.__site.freeze(tt), t);
      await p.screenshot({ path: path.join(out, 'seq', `hero_${String(i).padStart(3, '0')}.jpg`), type: 'jpeg', quality: 88 });
    }
    console.log('hero seq done');
    await p.close();
  }

  if (only === 'all' || only === 'panels') {
    // 2) full page for the scrolling browser shot
    const p = await open(1440, 900, 1, cart);
    await p.evaluate(() => window.__site.freeze(1.0));
    await p.evaluate(() => { document.querySelectorAll('.phone').forEach((ph) => { ph.style.setProperty('--rx', '0deg'); ph.style.setProperty('--ry', '0deg'); }); });
    const h = await p.evaluate(() => document.documentElement.scrollHeight);
    await p.screenshot({ path: path.join(out, 'page.jpg'), type: 'jpeg', quality: 90, fullPage: true, clip: { x: 0, y: 0, width: 1440, height: Math.min(h, 8000) } });
    console.log('page', h);
    await p.close();

    // 3) panels with transparent backgrounds
    const q = await open(1440, 900, 2, cart);
    await q.evaluate(() => window.__site.freeze(1.0));
    await q.evaluate(() => {
      const st = document.createElement('style');
      st.textContent = 'html,body{background:transparent !important}body::before{display:none !important}.phone{--rx:0deg !important;--ry:0deg !important;transform:none !important;translate:none !important}';
      document.head.appendChild(st);
    });
    const phones = await q.$$('.phone');
    for (let i = 0; i < phones.length; i++) {
      await q.evaluate((k) => {
        let st = document.getElementById('iso');
        if (!st) { st = document.createElement('style'); st.id = 'iso'; document.head.appendChild(st); }
        st.textContent = `body *{visibility:hidden !important}.phone:nth-child(${k + 1}),.phone:nth-child(${k + 1}) *{visibility:visible !important}`;
      }, i);
      const bb = await phones[i].boundingBox();
      const top = i === 1 || i === 3 ? bb.height * 0.2 : 8;
      await q.screenshot({ path: path.join(out, `phone${i}.png`), omitBackground: true, fullPage: true, clip: { x: bb.x - 40, y: bb.y - top, width: bb.width + 80, height: bb.height + top + 40 } });
    }
    await q.evaluate(() => document.getElementById('iso').remove());
    const panel = async (sel, name) => {
      const el = await q.$(sel);
      const bb = await el.boundingBox();
      await q.screenshot({ path: path.join(out, name), omitBackground: true, fullPage: true, clip: { x: bb.x - 30, y: bb.y - 30, width: bb.width + 60, height: bb.height + 60 } });
    };
    await panel('#profile .wrap', 'profile.png');
    await panel('#checkout .wrap', 'checkout.png');
    await panel('#skins .wrap', 'grid.png');
    await panel('#trending .wrap', 'trending.png');
    // extra states for the trailer beats
    await q.evaluate(() => { const i = document.querySelector('#q'); i.value = 'night'; i.dispatchEvent(new Event('input', { bubbles: true })); });
    await q.waitForTimeout(300);
    await panel('#skins .wrap', 'grid_search.png');
    await q.evaluate(() => { const i = document.querySelector('#q'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#chips .chip[data-r="Legendary"]').click(); });
    await q.waitForTimeout(300);
    await panel('#skins .wrap', 'grid_filter.png');
    await q.evaluate(() => document.querySelector('.menu button[data-tab="progress"]').click());
    await q.waitForTimeout(300);
    await panel('#profile .wrap', 'profile_progress.png');
    console.log('panels done');
  }
  await b.close();
  srv.close();
})();
