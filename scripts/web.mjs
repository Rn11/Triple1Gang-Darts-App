// Legt dist/ als einzigen Commit auf den Branch gh-pages. GitHub Pages liefert ihn als Web-App für iPhone und iPad aus.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const read = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const source = read('rev-parse', '--short', 'HEAD');
const remote = read('remote', 'get-url', 'origin');
const dir = mkdtempSync(join(tmpdir(), 't1g-web-'));
const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'inherit' });
try {
  cpSync('dist', dir, { recursive: true });
  git('init', '-q', '-b', 'gh-pages');
  git('add', '-A');
  git('-c', 'user.name=Triple 1 Gang', '-c', 'user.email=noreply@github.com', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', `Web-App ${version} (${source})`);
  git('push', '--force', remote, 'gh-pages');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log('Web-App: https://rn11.github.io/Triple1Gang-Darts-App/');
