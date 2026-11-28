// Kiroween compliance gate: LICENSE, .kiro/ assets present and NOT ignored by git.
// Exit code 1 on any failure.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const failures = [];
const passes = [];
const check = (ok, label) => (ok ? passes : failures).push(label);
const read = (p) => readFileSync(join(root, p), 'utf8');

// 1. LICENSE
check(existsSync(join(root, 'LICENSE')) && /MIT License/.test(read('LICENSE')) && /Chen Haodong/.test(read('LICENSE')), 'LICENSE is MIT (Chen Haodong)');
try {
  check(JSON.parse(read('package.json')).license === 'MIT', 'package.json license = MIT');
} catch {
  check(false, 'package.json parses');
}

// 2. .gitignore must not ignore .kiro
const gitignore = existsSync(join(root, '.gitignore')) ? read('.gitignore') : '';
check(gitignore.length > 0, '.gitignore exists');
const offending = gitignore
  .split(/\r?\n/)
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#') && !l.startsWith('!'))
  .filter((l) => {
    const p = l.replace(/^\/+/, '').replace(/\/+$/, '');
    return p === '.kiro' || p.startsWith('.kiro/') || p === '.*' || p === '.k*' || p === '.ki*' || p === '*' || p === '**';
  });
check(offending.length === 0, `.gitignore does not ignore .kiro/${offending.length ? ` (offending: ${offending.join(', ')})` : ''}`);

// 3. Required .kiro files
const required = [
  '.kiro/steering/product.md',
  '.kiro/steering/tech.md',
  '.kiro/steering/structure.md',
  '.kiro/steering/code-standards-rubric.md',
  '.kiro/steering/visual-craft.md',
  '.kiro/steering/i18n.md',
  '.kiro/hooks/golden-spec-sync.kiro.hook',
  '.kiro/hooks/i18n-parity.kiro.hook',
  '.kiro/hooks/demo-readiness.kiro.hook',
  '.kiro/settings/mcp.json',
];
for (const spec of ['dna-engine', 'origami-assembler', 'wind-tunnel-flight-synth', 'studio-ui-themes-i18n', 'game-academy-pseudocode']) {
  for (const f of ['requirements.md', 'design.md', 'tasks.md']) required.push(`.kiro/specs/${spec}/${f}`);
}
const missing = required.filter((p) => !existsSync(join(root, p)) || statSync(join(root, p)).size === 0);
check(missing.length === 0, `${required.length} required .kiro files present${missing.length ? ` (missing: ${missing.join(', ')})` : ''}`);

// 4. Steering front matter
for (const f of existsSync(join(root, '.kiro/steering')) ? readdirSync(join(root, '.kiro/steering')) : []) {
  if (!f.endsWith('.md')) continue;
  const text = read(`.kiro/steering/${f}`);
  check(/^---\r?\n[\s\S]*?inclusion:\s*\w+[\s\S]*?\r?\n---/.test(text), `steering/${f} has front matter with inclusion`);
}

// 5. Hooks + MCP JSON parse
for (const f of existsSync(join(root, '.kiro/hooks')) ? readdirSync(join(root, '.kiro/hooks')) : []) {
  try {
    const hook = JSON.parse(read(`.kiro/hooks/${f}`));
    check(!!hook.name && !!hook.when && !!hook.then, `hooks/${f} parses (when/then)`);
  } catch {
    check(false, `hooks/${f} parses as JSON`);
  }
}
try {
  const mcp = JSON.parse(read('.kiro/settings/mcp.json'));
  const server = mcp.mcpServers?.['codeglider-dna'];
  check(!!server && server.command === 'node' && (server.args ?? []).includes('tools/mcp-dna/dist/server.js'), 'mcp.json registers codeglider-dna -> tools/mcp-dna/dist/server.js');
} catch {
  check(false, 'mcp.json parses');
}

// 6. Git's own view (when inside a work tree): .kiro must not be ignored
try {
  execFileSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: root, stdio: 'pipe' });
  let ignored = false;
  try {
    execFileSync('git', ['check-ignore', '-q', '.kiro/steering/product.md'], { cwd: root, stdio: 'pipe' });
    ignored = true; // exit 0 = ignored
  } catch {
    ignored = false;
  }
  check(!ignored, 'git check-ignore: .kiro/steering/product.md is not ignored');
} catch {
  passes.push('git work tree not found; skipped git check-ignore (static .gitignore check passed above)');
}

// 7. EN / 中 i18n parity: same keys, same {placeholders}, no empty strings (tests/i18n.test.ts goes deeper).
try {
  const en = JSON.parse(read('src/i18n/en.json'));
  const zh = JSON.parse(read('src/i18n/zh.json'));
  const ph = (s) => [...new Set([...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort().join();
  const missing = Object.keys(en).filter((k) => !(k in zh));
  const extra = Object.keys(zh).filter((k) => !(k in en));
  const empty = [...Object.entries(en), ...Object.entries(zh)].filter(([, v]) => !String(v).trim()).map(([k]) => k);
  const phBad = Object.keys(en).filter((k) => k in zh && ph(en[k]) !== ph(zh[k]));
  check(
    !missing.length && !extra.length && !empty.length && !phBad.length,
    `i18n parity: ${Object.keys(en).length} keys in en.json/zh.json${missing.length ? ` (missing zh: ${missing.slice(0, 5).join(', ')})` : ''}${extra.length ? ` (extra zh: ${extra.slice(0, 5).join(', ')})` : ''}${empty.length ? ` (empty: ${empty.slice(0, 5).join(', ')})` : ''}${phBad.length ? ` (placeholders: ${phBad.slice(0, 5).join(', ')})` : ''}`,
  );
} catch (err) {
  check(false, `i18n dictionaries parse (${err.message})`);
}

// 8. One-click GitHub Pages deployment runs the gates.
const deploy = existsSync(join(root, '.github/workflows/deploy.yml')) ? read('.github/workflows/deploy.yml') : '';
check(/check:kiro/.test(deploy) && /npm test/.test(deploy) && /npm run build\b/.test(deploy) && /deploy-pages/.test(deploy), '.github/workflows/deploy.yml runs check:kiro, npm test, npm run build and deploys Pages');

// 9. Offline single-file builds (when built): no external src= / href=http outside <a> links.
for (const f of ['dist-single/index.html', 'dist-classroom/index.html']) {
  if (!existsSync(join(root, f))) continue;
  const html = read(f).replace(/<a\b[^>]*>/gi, '');
  const ext = html.match(/\s(?:src|href)=["']?(?:https?:)?\/\/[^"'\s>]+/gi) ?? [];
  check(ext.length === 0, `${f} is self-contained${ext.length ? ` (external: ${ext.slice(0, 3).join(' ')})` : ''}`);
}

for (const p of passes) console.log(`  ok   ${p}`);
for (const f of failures) console.log(`  FAIL ${f}`);
console.log(failures.length ? `check:kiro FAILED (${failures.length})` : `check:kiro OK (${passes.length} checks)`);
process.exit(failures.length ? 1 : 0);
