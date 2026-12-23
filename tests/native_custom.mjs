// Test na skutočnom Windows / macOS (beží v GitHub Actions po zostavení inštalátora):
// štart programu bez custom/, s platným a s chybným custom/, a aktualizácia z v0.8.1 bez custom/ aj s ním.
// Windows: aktualizácia sa robí tým istým inštalátorom a prepínačom /UPDATE, aký používa automatická aktualizácia.
// macOS: aplikácia sa nahradí novou, ako to robí automatická aktualizácia.
// POZOR: maže údaje aplikácie, preto sa spúšťa len v CI.
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

if (!process.env.CI) { console.error('Spúšťa sa len v CI, maže údaje aplikácie.'); process.exit(2); }
const WIN = process.platform === 'win32';
const ID = 'com.viaimagia.pdfproviewer';
const NEW = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
const OLD = '0.8.1';
const REL = `https://github.com/XXELAJKY/ppffffff/releases/download/v${OLD}/ViaImagia-PDF-Editor_${OLD}_`;
const home = os.homedir();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'via-'));
const data = WIN ? path.join(process.env.APPDATA, ID) : path.join(home, 'Library/Application Support', ID);
const log = WIN ? path.join(process.env.LOCALAPPDATA, ID, 'logs/custom.log') : path.join(home, 'Library/Logs', ID, 'custom.log');
const custom = path.join(data, 'custom');
const inst = WIN ? path.join(process.env.LOCALAPPDATA, 'Via.Imagia PDF Editor') : path.join(tmp, 'app');

let bad = 0;
const check = (n, ok, x = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${ok ? '' : ` ${x}`}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const walk = (d) => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])) : [];
const find = (re) => walk('src-tauri/target').find((f) => re.test(f.replaceAll('\\', '/')));
const hash = () => walk(custom).sort().map((f) => `${path.relative(custom, f)} ${createHash('sha256').update(fs.readFileSync(f)).digest('hex')} ${fs.statSync(f).mtimeMs}`).join('\n');
const readLog = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '');

async function download(suffix) {
  const r = await fetch(REL + suffix);
  if (!r.ok) throw new Error(`${r.status} ${suffix}`);
  const f = path.join(tmp, suffix);
  fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  return f;
}
const oldPkg = await download(WIN ? 'x64-setup.exe' : 'universal.app.tar.gz');
const newPkg = find(WIN ? /bundle\/nsis\/.*-setup\.exe$/ : /bundle\/macos\/.*\.app\.tar\.gz$/);
if (!newPkg) throw new Error('chýba nový balík');

function install(pkg, update) {
  if (WIN) execFileSync(pkg, update ? ['/P', '/UPDATE'] : ['/S'], { stdio: 'inherit', timeout: 180_000 });
  else {
    fs.rmSync(inst, { recursive: true, force: true });
    fs.mkdirSync(inst, { recursive: true });
    execFileSync('tar', ['-xzf', pkg, '-C', inst]);
  }
}
function installed() {
  const exe = WIN
    ? walk(inst).find((f) => f.endsWith('.exe') && !/uninstall/i.test(f))
    : walk(inst).find((f) => /\.app\/Contents\/MacOS\/[^/]+$/.test(f));
  const version = WIN
    ? execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Item -LiteralPath '${exe}').VersionInfo.ProductVersion`]).toString().trim()
    : execFileSync('plutil', ['-extract', 'CFBundleShortVersionString', 'raw', path.join(path.dirname(exe), '../Info.plist')]).toString().trim();
  return { exe, version };
}
/** Spustí program, počká na log (alebo len daný čas) a zistí, či stále beží. */
async function run(expectLog) {
  fs.rmSync(log, { force: true });
  const p = spawn(installed().exe, [], { stdio: 'inherit' });
  let exited = false;
  p.on('exit', () => { exited = true; });
  p.on('error', (e) => { exited = true; console.log(String(e)); });
  for (let t = 0; t < (expectLog ? 60 : 12) && !(expectLog && readLog()); t++) await sleep(1000);
  await sleep(2000);
  const res = { alive: !exited, log: readLog() };
  if (WIN) try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* už nebeží */ }
  else p.kill('SIGKILL');
  await sleep(2000);
  return res;
}

// 1) bez custom/
fs.rmSync(custom, { recursive: true, force: true });
install(oldPkg, false);
check(`nainštalovaná v${OLD}`, installed().version.startsWith(OLD), installed().version);
install(newPkg, true);
check(`bez custom/: aktualizované na v${NEW}`, installed().version.startsWith(NEW), installed().version);
let r = await run(false);
check('bez custom/: program beží', r.alive);
check('bez custom/: priečinok ani log nevznikli', !fs.existsSync(custom) && !r.log, r.log);

// 2) platný custom/ a aktualizácia
install(oldPkg, false);
check(`znova v${OLD}`, installed().version.startsWith(OLD), installed().version);
fs.cpSync('custom-example', custom, { recursive: true });
const before = hash();
install(newPkg, true);
check(`s custom/: aktualizované na v${NEW}`, installed().version.startsWith(NEW), installed().version);
check('s custom/: aktualizácia ho nezmenila', before.includes('custom.json') && hash() === before);
r = await run(true);
check('platný custom/: program beží', r.alive);
check('platný custom/: načítaný bez chýb, verzia z programu', r.log.includes('načítané bez chýb') && r.log.includes(NEW), r.log);
check('platný custom/: program ho nezmenil', hash() === before);

// 3) chybný custom/
fs.writeFileSync(path.join(custom, 'custom.json'), '{"theme": {');
r = await run(true);
check('chybný custom/: program beží', r.alive);
check('chybný custom/: chyba je v logu', r.log.includes('Počet problémov'), r.log);

fs.rmSync(custom, { recursive: true, force: true });
fs.rmSync(log, { force: true });
console.log(bad ? `${bad} zlyhalo` : 'všetko OK');
process.exit(bad ? 1 : 0);
