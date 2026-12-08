import * as esbuild from 'esbuild';
const watch = process.argv.includes('--watch');
const entries = [
  { in: 'src/site.js', out: 'dist/site.js' },
  { in: 'src/film.js', out: 'film/dist/film.js' }
].filter((e) => !process.argv.includes('--only') || process.argv.includes(e.in));
for (const e of entries) {
  const opts = { entryPoints: [e.in], bundle: true, minify: !watch, format: 'iife', target: 'es2020', outfile: e.out, logLevel: 'info', legalComments: 'none' };
  if (watch) (await esbuild.context(opts)).watch(); else await esbuild.build(opts);
}
