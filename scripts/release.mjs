// Baut die signierte APK lokal und veröffentlicht sie als GitHub-Release (Quelle für Obtainium).
// Voraussetzungen: Android SDK (ANDROID_HOME), JDK 21, für die Veröffentlichung die angemeldete GitHub CLI `gh`.
import { execFileSync, execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const buildOnly = process.argv.includes('--build-only');
const win = process.platform === 'win32';
const run = (cmd, cwd = '.') => execSync(cmd, { stdio: 'inherit', cwd });
const read = (cmd) => execSync(cmd, { encoding: 'utf8' }).trim();
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const tag = `v${version}`;

if (!buildOnly) {
  if (read('git status --porcelain')) throw new Error('Es gibt nicht committete Änderungen.');
  run('git fetch origin main --tags');
  if (read('git rev-parse HEAD') !== read('git rev-parse origin/main')) throw new Error('Releases entstehen nur aus dem aktuellen Stand von main.');
  if (read(`git tag -l ${tag}`)) throw new Error(`${tag} gibt es schon. Erst die Version in package.json erhöhen.`);
}

// Android nimmt Updates nur an, wenn sie mit demselben Schlüssel signiert sind. Er wird einmal erzeugt und nie ersetzt.
const keyDir = join(homedir(), '.triple1gang');
const store = join(keyDir, 'release.p12');
const props = join(keyDir, 'signing.properties');
if (existsSync(store) !== existsSync(props)) throw new Error(`In ${keyDir} fehlt eine der beiden Schlüsseldateien. Bitte aus der Sicherung zurückholen, nicht neu erzeugen.`);
if (!existsSync(store)) {
  if (read('git ls-remote --tags origin')) throw new Error(`Es gibt schon Releases, aber keinen Schlüssel in ${keyDir}. Bitte aus der Sicherung zurückholen.`);
  mkdirSync(keyDir, { recursive: true, mode: 0o700 });
  const password = randomBytes(24).toString('hex');
  const keytool = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', win ? 'keytool.exe' : 'keytool') : 'keytool';
  execFileSync(keytool, ['-genkeypair', '-keystore', store, '-storetype', 'PKCS12', '-alias', 'triple1gang', '-keyalg', 'RSA', '-keysize', '4096',
    '-validity', '36500', '-dname', 'CN=Triple 1 Gang', '-storepass:env', 'T1G_PASS', '-keypass:env', 'T1G_PASS'], { stdio: 'inherit', env: { ...process.env, T1G_PASS: password } });
  writeFileSync(props, `password=${password}\n`, { mode: 0o600 });
  console.log(`\nNeuer Signaturschlüssel in ${keyDir}. Diesen Ordner unbedingt sichern, ohne ihn sind keine Updates mehr möglich.\n`);
}

run('npm ci');
run('npm run ci');
run(`${win ? '.\\gradlew.bat' : './gradlew'} clean assembleRelease`, 'android');

rmSync('release', { recursive: true, force: true });
mkdirSync('release');
const apk = join('release', `triple1gang-darts-${version}.apk`);
const html = join('release', `triple1gang-darts-${version}-windows.html`);
copyFileSync('android/app/build/outputs/apk/release/app-release.apk', apk);
copyFileSync('dist/index.html', html);

if (!buildOnly) {
  const notes = `release-notes/${version}.md`;
  execFileSync('gh', ['release', 'create', tag, apk, html, '--repo', 'Rn11/Triple1Gang-Darts-App', '--target', read('git rev-parse HEAD'), '--title', `TRIPLE 1 GANG Darts App ${version}`, ...(existsSync(notes) ? ['--notes-file', notes] : ['--generate-notes'])], { stdio: 'inherit' });
}
if (!buildOnly) run('node scripts/web.mjs');
console.log(`Fertig: ${apk}`);
