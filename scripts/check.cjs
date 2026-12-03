const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const files = ['main.js', 'storage.js', 'quran_data.js', 'download_quran.js', 'fix.js', 'patch_mushaf.js', 'playwright.config.cjs', 'tests/fixtures/tailwind.config.cjs', ...fs.readdirSync(path.join(root, 'scripts')).filter(f => f.endsWith('.cjs')).map(f => 'scripts/' + f), ...fs.readdirSync(path.join(root, 'tests')).filter(f => f.endsWith('.cjs')).map(f => 'tests/' + f)];
for (const file of files) execFileSync(process.execPath, ['--check', path.join(root, file)], { stdio: 'inherit' });
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
for (const [, target] of readme.matchAll(/\]\(([^)]+)\)/g)) {
  if (!/^https?:/.test(target) && !fs.existsSync(path.resolve(root, target.split('#')[0]))) throw new Error(`Broken README link: ${target}`);
}
console.log(`Syntax: ${files.length} JavaScript files; README local links valid.`);
