// Safe public-code importer: GitHub blob / raw / jsDelivr links, `owner/repo` shorthand and local files.
// Guards: host allow-list, .py/.js/.ts/.mjs only, 200 KB streaming cap, 8 s timeout, NUL / minified rejection.
// Imported code is treated as plain text only. It is never evaluated. No tokens, GET requests only.
import type { Language } from '../analysis/types';

export const MAX_BYTES = 200 * 1024;
export const TIMEOUT_MS = 8000;
export const ALLOWED_EXT = ['.py', '.js', '.ts', '.mjs'] as const;
const HOSTS = new Set(['github.com', 'www.github.com', 'raw.githubusercontent.com', 'cdn.jsdelivr.net']);

export type ImportErrorKind = 'badUrl' | 'notFound' | 'forbidden' | 'rateLimit' | 'tooLarge' | 'extension' | 'offline' | 'timeout' | 'network' | 'noFiles' | 'binary';

export class ImportError extends Error {
  constructor(
    readonly kind: ImportErrorKind,
    detail = '',
  ) {
    super(detail || kind);
    this.name = 'ImportError';
  }
}

export interface ImportedFile {
  name: string;
  code: string;
  language: Language;
  source: string;
  bytes: number;
}

export type GithubTarget =
  | { kind: 'file'; owner: string; repo: string; ref: string; path: string; rawUrl: string; cdnUrl: string }
  | { kind: 'repo'; owner: string; repo: string; ref: string | null };

const SEG = /^[A-Za-z0-9_.-]+$/;

export function extOf(path: string): string {
  const m = /\.[A-Za-z0-9]+$/.exec(path.split(/[?#]/)[0]!);
  return m ? m[0].toLowerCase() : '';
}

export function isAllowedFile(path: string): boolean {
  return (ALLOWED_EXT as readonly string[]).includes(extOf(path));
}

export function languageFor(path: string): Language {
  const e = extOf(path);
  return e === '.py' ? 'python' : e === '.ts' ? 'typescript' : 'javascript';
}

function fileTarget(owner: string, repo: string, ref: string, path: string): GithubTarget {
  if (!SEG.test(owner) || !SEG.test(repo) || !ref) throw new ImportError('badUrl');
  const clean = path.replace(/^\/+/, '');
  if (!clean || clean.split('/').some((s) => s === '..')) throw new ImportError('badUrl');
  if (!isAllowedFile(clean)) throw new ImportError('extension', clean);
  const enc = clean.split('/').map(encodeURIComponent).join('/');
  return {
    kind: 'file',
    owner,
    repo,
    ref,
    path: clean,
    rawUrl: `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(ref)}/${enc}`,
    cdnUrl: `https://cdn.jsdelivr.net/gh/${owner}/${repo}@${encodeURIComponent(ref)}/${enc}`,
  };
}

/**
 * Parses user input into a GitHub target.
 * - `https://github.com/o/r/blob/<ref>/<path>` -> raw.githubusercontent.com (CORS friendly)
 * - `https://raw.githubusercontent.com/o/r/<ref>/<path>` and `https://cdn.jsdelivr.net/gh/o/r@<ref>/<path>`
 * - `o/r`, `https://github.com/o/r` or `.../tree/<ref>` -> repo (first code file via the Contents API)
 */
export function parseGithubInput(input: string): GithubTarget {
  const s = input.trim();
  const short = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/.exec(s);
  if (short) {
    if (!SEG.test(short[1]!) || !SEG.test(short[2]!)) throw new ImportError('badUrl');
    return { kind: 'repo', owner: short[1]!, repo: short[2]!.replace(/\.git$/, ''), ref: null };
  }
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    throw new ImportError('badUrl');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new ImportError('badUrl');
  const host = url.hostname.toLowerCase();
  if (!HOSTS.has(host)) throw new ImportError('badUrl', host);
  const parts = url.pathname.split('/').filter(Boolean).map((p) => decodeURIComponent(p));
  if (host === 'raw.githubusercontent.com') {
    const [owner, repo, ref, ...rest] = parts;
    if (!owner || !repo || !ref || !rest.length) throw new ImportError('badUrl');
    return fileTarget(owner, repo, ref, rest.join('/'));
  }
  if (host === 'cdn.jsdelivr.net') {
    const [gh, owner, repoRef, ...rest] = parts;
    if (gh !== 'gh' || !owner || !repoRef || !rest.length) throw new ImportError('badUrl');
    const [repo, ref = 'main'] = repoRef.split('@');
    return fileTarget(owner, repo!, ref, rest.join('/'));
  }
  const [owner, repo, mode, ref, ...rest] = parts;
  if (!owner || !repo) throw new ImportError('badUrl');
  if (!mode) return { kind: 'repo', owner, repo: repo.replace(/\.git$/, ''), ref: null };
  if (mode === 'tree' && ref) return { kind: 'repo', owner, repo, ref };
  if ((mode === 'blob' || mode === 'raw') && ref && rest.length) return fileTarget(owner, repo, ref, rest.join('/'));
  throw new ImportError('badUrl');
}

/** Rejects binary (NUL bytes) and minified (average line > 300 chars) content. */
export function validateText(code: string): void {
  if (code.includes('\u0000')) throw new ImportError('binary', 'nul');
  const lines = code.split('\n');
  const avg = code.length / Math.max(1, lines.length);
  if (code.length > 2000 && avg > 300) throw new ImportError('binary', 'minified');
}

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function statusError(res: Response, api: boolean): ImportError {
  const s = res.status;
  if (s === 404) return new ImportError('notFound');
  if (s === 429) return new ImportError('rateLimit');
  if (s === 403) return new ImportError(api && res.headers.get('x-ratelimit-remaining') === '0' ? 'rateLimit' : 'forbidden');
  if (s >= 500) return new ImportError('rateLimit', `http ${s}`);
  return new ImportError('network', `http ${s}`);
}

export interface FetchOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxBytes?: number;
}

/** GET with timeout and a streaming size cap. */
async function getText(url: string, opts: FetchOptions, api = false): Promise<string> {
  const f = opts.fetchImpl ?? fetch;
  const maxBytes = opts.maxBytes ?? MAX_BYTES;
  if (isOffline()) throw new ImportError('offline');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? TIMEOUT_MS);
  try {
    let res: Response;
    try {
      res = await f(url, { method: 'GET', signal: ctrl.signal, headers: api ? { Accept: 'application/vnd.github+json' } : undefined });
    } catch (err) {
      if (ctrl.signal.aborted) throw new ImportError('timeout');
      if (isOffline()) throw new ImportError('offline');
      throw new ImportError('network', String(err));
    }
    if (!res.ok) throw statusError(res, api);
    const declared = Number(res.headers.get('content-length') ?? 0);
    if (!api && declared > maxBytes) throw new ImportError('tooLarge');
    if (!res.body) {
      const text = await res.text();
      if (!api && new TextEncoder().encode(text).length > maxBytes) throw new ImportError('tooLarge');
      return text;
    }
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (!api && total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new ImportError('tooLarge');
      }
      chunks.push(value);
    }
    const buf = new Uint8Array(total);
    let o = 0;
    for (const c of chunks) {
      buf.set(c, o);
      o += c.byteLength;
    }
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buf);
    } catch {
      throw new ImportError('binary', 'utf8');
    }
  } catch (err) {
    if (err instanceof ImportError) throw err;
    if (ctrl.signal.aborted) throw new ImportError('timeout');
    throw new ImportError('network', String(err));
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFile(target: Extract<GithubTarget, { kind: 'file' }>, opts: FetchOptions): Promise<ImportedFile> {
  let code: string;
  try {
    code = await getText(target.rawUrl, opts);
  } catch (err) {
    // Rate limit / 5xx / CORS on raw.githubusercontent.com: retry once through jsDelivr.
    if (err instanceof ImportError && (err.kind === 'rateLimit' || err.kind === 'network')) code = await getText(target.cdnUrl, opts);
    else throw err;
  }
  validateText(code);
  const name = target.path.split('/').pop()!;
  return { name, code, language: languageFor(name), source: `github.com/${target.owner}/${target.repo}/${target.path}`, bytes: new TextEncoder().encode(code).length };
}

interface ContentEntry {
  type: string;
  name: string;
  path: string;
  size: number;
  download_url: string | null;
}

async function listDir(owner: string, repo: string, dir: string, ref: string | null, opts: FetchOptions): Promise<ContentEntry[]> {
  const q = ref ? `?ref=${encodeURIComponent(ref)}` : '';
  const url = `https://api.github.com/repos/${owner}/${repo}/contents/${dir.split('/').map(encodeURIComponent).join('/')}${q}`;
  const text = await getText(url, opts, true);
  try {
    const data = JSON.parse(text) as unknown;
    return Array.isArray(data) ? (data as ContentEntry[]) : [];
  } catch {
    throw new ImportError('network', 'bad json');
  }
}

/** Picks the first importable code file (root first, then `src/`, `lib/`, `app/`). */
export function pickCodeFile(entries: ContentEntry[]): ContentEntry | null {
  const files = entries.filter((e) => e.type === 'file' && isAllowedFile(e.name) && !/\.min\./.test(e.name) && !/\.d\.ts$/.test(e.name));
  const ok = files.filter((e) => e.size > 0 && e.size <= MAX_BYTES);
  ok.sort((a, b) => a.name.localeCompare(b.name));
  return ok[0] ?? null;
}

async function fetchRepo(target: Extract<GithubTarget, { kind: 'repo' }>, opts: FetchOptions): Promise<ImportedFile> {
  const root = await listDir(target.owner, target.repo, '', target.ref, opts);
  let pick = pickCodeFile(root);
  if (!pick) {
    for (const dir of ['src', 'lib', 'app']) {
      if (!root.some((e) => e.type === 'dir' && e.name === dir)) continue;
      pick = pickCodeFile(await listDir(target.owner, target.repo, dir, target.ref, opts));
      if (pick) break;
    }
  }
  if (!pick || !pick.download_url) throw new ImportError('noFiles');
  const u = new URL(pick.download_url);
  if (u.hostname !== 'raw.githubusercontent.com') throw new ImportError('badUrl');
  const code = await getText(pick.download_url, opts);
  validateText(code);
  return { name: pick.name, code, language: languageFor(pick.name), source: `github.com/${target.owner}/${target.repo}/${pick.path}`, bytes: new TextEncoder().encode(code).length };
}

export async function importFromGithub(input: string, opts: FetchOptions = {}): Promise<ImportedFile> {
  const target = parseGithubInput(input);
  return target.kind === 'file' ? fetchFile(target, opts) : fetchRepo(target, opts);
}

/** Reads a local `File`-like object (works offline and from file://). */
export async function importLocalFile(file: { name: string; size: number; text(): Promise<string> }): Promise<ImportedFile> {
  if (!isAllowedFile(file.name)) throw new ImportError('extension', file.name);
  if (file.size > MAX_BYTES) throw new ImportError('tooLarge');
  const code = await file.text();
  validateText(code);
  return { name: file.name, code, language: languageFor(file.name), source: 'local', bytes: file.size };
}
