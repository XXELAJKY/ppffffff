// Pripraví súbory vydania pre GitHub Release a latest.json pre automatické aktualizácie (Tauri updater).
// Použitie: node scripts/make-release.mjs <priečinok s artefaktmi> <výstupný priečinok>
// Bez podpísaných balíkov (.sig) pre Windows aj macOS nezapíše latest.json a vydanie sa nezverejní.
import fs from 'node:fs';
import path from 'node:path';

const [src = 'artifacts', out = 'files'] = process.argv.slice(2);
const repo = process.env.GH_REPO || process.env.GITHUB_REPOSITORY || 'XXELAJKY/ppffffff';
const version = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
const conf = JSON.parse(fs.readFileSync('src-tauri/tauri.conf.json', 'utf8'));
if (conf.version !== version) {
  console.error(`Verzia v package.json (${version}) a tauri.conf.json (${conf.version}) sa líši.`);
  process.exit(1);
}

const walk = (d) =>
  fs.existsSync(d)
    ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]))
    : [];
const all = walk(src);
const find = (suffix) => all.find((f) => f.endsWith(suffix));

const base = `ViaImagia-PDF-Editor_${version}`;
const parts = {
  win: { file: find('-setup.exe'), name: `${base}_x64-setup.exe` },
  mac: { file: find('.app.tar.gz'), name: `${base}_universal.app.tar.gz` },
  dmg: { file: find('.dmg'), name: `${base}_universal.dmg` },
};

fs.mkdirSync(out, { recursive: true });
for (const p of Object.values(parts)) if (p.file) fs.copyFileSync(p.file, path.join(out, p.name));

const sig = (p) => (p.file && fs.existsSync(p.file + '.sig') ? fs.readFileSync(p.file + '.sig', 'utf8').trim() : null);
const winSig = sig(parts.win);
const macSig = sig(parts.mac);
if (!winSig || !macSig) {
  console.log('::warning::Chýbajú podpísané balíky aktualizácií (secret TAURI_SIGNING_PRIVATE_KEY?), vydanie sa nezverejní.');
  fs.rmSync(out, { recursive: true, force: true });
  process.exit(0);
}

const url = (name) => `https://github.com/${repo}/releases/download/v${version}/${name}`;
const mac = { signature: macSig, url: url(parts.mac.name) };
const latest = {
  version,
  notes: `Via.Imagia PDF Editor ${version}`,
  pub_date: new Date().toISOString(),
  platforms: {
    'windows-x86_64': { signature: winSig, url: url(parts.win.name) },
    'darwin-aarch64': mac,
    'darwin-x86_64': mac,
  },
};
fs.writeFileSync(path.join(out, 'latest.json'), JSON.stringify(latest, null, 2) + '\n');
console.log(fs.readdirSync(out).join('\n'));
