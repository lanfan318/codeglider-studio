// Pure-TS 1:1 line-preserving bidirectional Python <-> Chinese Classroom Pseudocode bridge.
// Designed so secondary-school students can read & edit intuitive Chinese pseudocode in Classroom Mode
// while preserving exact 1-based line numbers, 4-space indentation, string literals, comments, and static analysis scores.
// Zero DOM / Three / Web Audio dependencies.

const MASK_PREFIX = '\uE000';
const MASK_SUFFIX = '\uE001';

interface MaskedLine {
  masked: string;
  literals: string[];
}

/**
 * Masks string literals (`"""..."""`, `'''...'''`, `"..."`, `'...'` with optional f/r/b/u prefix)
 * and `# ...` comments on a single line, tracking multi-line triple-quoted strings across lines.
 */
function maskLine(line: string, openTriple: '"""' | "'''" | null): { res: MaskedLine; nextTriple: '"""' | "'''" | null } {
  const literals: string[] = [];
  const stash = (raw: string): string => {
    const id = literals.length;
    literals.push(raw);
    return `${MASK_PREFIX}${id}${MASK_SUFFIX}`;
  };

  let out = '';
  let i = 0;

  if (openTriple) {
    const closeIdx = line.indexOf(openTriple);
    if (closeIdx < 0) {
      return { res: { masked: stash(line), literals }, nextTriple: openTriple };
    }
    out += stash(line.slice(0, closeIdx + 3));
    i = closeIdx + 3;
    openTriple = null;
  }

  while (i < line.length) {
    const ch = line[i]!;
    if (ch === '#') {
      out += stash(line.slice(i));
      break;
    }

    // Check optional string prefix (f, r, b, u, fr, rf, br, rb) followed by quote
    let prefixLen = 0;
    const prev = i > 0 ? line[i - 1]! : '';
    if (!/[A-Za-z0-9_]/.test(prev)) {
      const two = line.slice(i, i + 2).toLowerCase();
      const one = ch.toLowerCase();
      if ((two === 'fr' || two === 'rf' || two === 'br' || two === 'rb') && (line[i + 2] === '"' || line[i + 2] === "'")) {
        prefixLen = 2;
      } else if ((one === 'f' || one === 'r' || one === 'b' || one === 'u') && (line[i + 1] === '"' || line[i + 1] === "'")) {
        prefixLen = 1;
      }
    }

    const qPos = i + prefixLen;
    const qChar = line[qPos];
    if (qChar === '"' || qChar === "'") {
      const triple = line.slice(qPos, qPos + 3);
      if (triple === '"""' || triple === "'''") {
        const closeIdx = line.indexOf(triple, qPos + 3);
        if (closeIdx < 0) {
          out += stash(line.slice(i));
          return { res: { masked: out, literals }, nextTriple: triple };
        }
        out += stash(line.slice(i, closeIdx + 3));
        i = closeIdx + 3;
        continue;
      }
      let j = qPos + 1;
      while (j < line.length && line[j] !== qChar) {
        j += line[j] === '\\' ? 2 : 1;
      }
      const end = j < line.length ? j + 1 : line.length;
      out += stash(line.slice(i, end));
      i = end;
      continue;
    }

    out += ch;
    i++;
  }

  return { res: { masked: out, literals }, nextTriple: null };
}

function unmaskLine(text: string, literals: string[]): string {
  if (!literals.length) return text;
  return text.replace(/\uE000(\d+)\uE001/g, (_m, idx) => literals[Number(idx)] ?? '');
}

function exprPyToPseudo(expr: string): string {
  return expr
    .replace(/\bis\s+not\b/g, '不是')
    .replace(/\bnot\s+in\b/g, '不属于')
    .replace(/(?<![\w.])is(?![\w])/g, '是')
    .replace(/(?<![\w.])and(?![\w])/g, '且')
    .replace(/(?<![\w.])or(?![\w])/g, '或')
    .replace(/(?<=^|[\s(\[,:=])not\s+/g, '非 ')
    .replace(/(?<![\w.])None(?![\w])/g, '空值')
    .replace(/(?<![\w.])True(?![\w])/g, '真')
    .replace(/(?<![\w.])False(?![\w])/g, '假')
    .replace(/(?<![\w.])eval\(/g, '危险求值(')
    .replace(/(?<![\w.])print\(/g, '输出(');
}

function exprPseudoToPy(expr: string): string {
  return expr
    .replace(/(?<![A-Za-z0-9_.])危险求值\s*\(/g, 'eval(')
    .replace(/(?<![A-Za-z0-9_.])输出\s*\(/g, 'print(')
    .replace(/(?<![A-Za-z0-9_])空值(?![A-Za-z0-9_])/g, 'None')
    .replace(/(?<![A-Za-z0-9_])真(?![A-Za-z0-9_])/g, 'True')
    .replace(/(?<![A-Za-z0-9_])假(?![A-Za-z0-9_])/g, 'False')
    .replace(/\s*不是\s*/g, ' is not ')
    .replace(/\s*不属于\s*/g, ' not in ')
    .replace(/(?<=\S)\s+是\s+(?=\S)/g, ' is ')
    .replace(/(?<=\S)\s+且\s+(?=\S)/g, ' and ')
    .replace(/(?<=\S)\s+或\s+(?=\S)/g, ' or ')
    .replace(/(?<=^|[\s(\[,:=])非\s+/g, 'not ');
}

function splitTrailingCommentPlaceholder(body: string): { stmt: string; tail: string } {
  const m = /^(.*?)(\s*\uE000\d+\uE001\s*)$/.exec(body);
  if (!m) return { stmt: body, tail: '' };
  return { stmt: m[1]!, tail: m[2]! };
}

function translateStmtPyToPseudo(stmtRaw: string, literals: string[]): string {
  // Only strip trailing placeholder if that literal is actually a `#` comment!
  let stmt = stmtRaw;
  let commentTail = '';
  const cm = /^(.*?)(\s*)(\uE000(\d+)\uE001)(\s*)$/.exec(stmtRaw);
  if (cm && (literals[Number(cm[4])] ?? '').startsWith('#')) {
    stmt = cm[1]!;
    commentTail = `${cm[2]}${cm[3]}${cm[5]}`;
  }

  const lead = /^[\t ]*/.exec(stmt)?.[0] ?? '';
  const core = stmt.slice(lead.length);
  if (!core) return stmt + commentTail;

  // Check exact `if __name__ == "__main__":` (unmasked check)
  const unmaskedCore = unmaskLine(core, literals).trim();
  if (/^if\s+__name__\s*==\s*["']__main__["']\s*:$/.test(unmaskedCore)) {
    return `${lead}程序主入口:${commentTail}`;
  }

  let m: RegExpExecArray | null;
  if (core === '@dataclass') return `${lead}@数据类${commentTail}`;
  if ((m = /^async\s+def\s+(.+):(\s*)$/.exec(core))) return `${lead}异步定义函数 ${exprPyToPseudo(m[1]!)}:${m[2]}${commentTail}`;
  if ((m = /^def\s+(.+):(\s*)$/.exec(core))) return `${lead}定义函数 ${exprPyToPseudo(m[1]!)}:${m[2]}${commentTail}`;
  if ((m = /^class\s+(.+):(\s*)$/.exec(core))) return `${lead}定义类 ${exprPyToPseudo(m[1]!)}:${m[2]}${commentTail}`;
  if ((m = /^from\s+([\w.]+)\s+import\s+\*(\s*)$/.exec(core))) return `${lead}通配符导入 ${m[1]} 全部内容 *${m[2]}${commentTail}`;
  if ((m = /^from\s+([\w.]+)\s+import\s+(.+)$/.exec(core))) return `${lead}从 ${m[1]} 导入 ${m[2]}${commentTail}`;
  if ((m = /^import\s+(.+)$/.exec(core))) return `${lead}导入模块 ${m[1]}${commentTail}`;
  if ((m = /^global\s+(.+)$/.exec(core))) return `${lead}声明全局变量 ${m[1]}${commentTail}`;
  if ((m = /^nonlocal\s+(.+)$/.exec(core))) return `${lead}声明外层变量 ${m[1]}${commentTail}`;
  if (/^while\s+True\s*:(\s*)$/.test(core)) return `${lead}死循环:${commentTail}`;
  if ((m = /^while\s+(.+):(\s*)$/.exec(core))) return `${lead}当 ${exprPyToPseudo(m[1]!)} 时:${m[2]}${commentTail}`;
  if ((m = /^for\s+(.+?)\s+in\s+(.+):(\s*)$/.exec(core))) return `${lead}遍历 ${exprPyToPseudo(m[2]!)} 中的每个 ${m[1]}:${m[3]}${commentTail}`;
  if ((m = /^if\s+(.+):(\s*)$/.exec(core))) return `${lead}如果 ${exprPyToPseudo(m[1]!)}:${m[2]}${commentTail}`;
  if ((m = /^elif\s+(.+):(\s*)$/.exec(core))) return `${lead}否则如果 ${exprPyToPseudo(m[1]!)}:${m[2]}${commentTail}`;
  if (/^else\s*:(\s*)$/.test(core)) return `${lead}否则:${commentTail}`;
  if (/^try\s*:(\s*)$/.test(core)) return `${lead}尝试执行:${commentTail}`;
  if (/^finally\s*:(\s*)$/.test(core)) return `${lead}最终执行:${commentTail}`;
  if (/^except\s*:(\s*)$/.test(core)) return `${lead}捕获所有异常:${commentTail}`;
  if ((m = /^except\s+(.+?)\s+as\s+([A-Za-z_]\w*)\s*:(\s*)$/.exec(core))) return `${lead}捕获异常 ${m[1]} 记为 ${m[2]}:${m[3]}${commentTail}`;
  if ((m = /^except\s+(.+?)\s*:(\s*)$/.exec(core))) return `${lead}捕获异常 ${m[1]}:${m[2]}${commentTail}`;
  if (/^pass(\s*)$/.test(core)) return `${lead}忽略跳过${commentTail}`;
  if (/^continue(\s*)$/.test(core)) return `${lead}跳过本次继续${commentTail}`;
  if (/^break(\s*)$/.test(core)) return `${lead}跳出循环${commentTail}`;
  if (/^return(\s*)$/.test(core)) return `${lead}返回${commentTail}`;
  if ((m = /^return\s+(.+)$/.exec(core))) return `${lead}返回 ${exprPyToPseudo(m[1]!)}${commentTail}`;
  if ((m = /^assert\s+(.+)$/.exec(core))) return `${lead}断言验证 ${exprPyToPseudo(m[1]!)}${commentTail}`;
  if ((m = /^raise\s+(.+)$/.exec(core))) return `${lead}抛出异常 ${exprPyToPseudo(m[1]!)}${commentTail}`;

  return `${lead}${exprPyToPseudo(core)}${commentTail}`;
}

function translateStmtPseudoToPy(stmtRaw: string, literals: string[]): string {
  let stmt = stmtRaw;
  let commentTail = '';
  const cm = /^(.*?)(\s*)(\uE000(\d+)\uE001)(\s*)$/.exec(stmtRaw);
  if (cm && (literals[Number(cm[4])] ?? '').startsWith('#')) {
    stmt = cm[1]!;
    commentTail = `${cm[2]}${cm[3]}${cm[5]}`;
  } else {
    void splitTrailingCommentPlaceholder;
  }

  const lead = /^[\t ]*/.exec(stmt)?.[0] ?? '';
  // Normalize Chinese fullwidth colon `：` at end of control headers if typed by a student
  const core = stmt.slice(lead.length).replace(/：(\s*)$/, ':$1');
  if (!core) return stmt + commentTail;

  let m: RegExpExecArray | null;
  if (/^程序主入口\s*:(\s*)$/.test(core)) return `${lead}if __name__ == "__main__":${commentTail}`;
  if (core === '@数据类') return `${lead}@dataclass${commentTail}`;
  if ((m = /^异步定义函数\s+(.+):(\s*)$/.exec(core))) return `${lead}async def ${exprPseudoToPy(m[1]!)}:${m[2]}${commentTail}`;
  if ((m = /^定义函数\s+(.+):(\s*)$/.exec(core))) return `${lead}def ${exprPseudoToPy(m[1]!)}:${m[2]}${commentTail}`;
  if ((m = /^定义类\s+(.+):(\s*)$/.exec(core))) return `${lead}class ${exprPseudoToPy(m[1]!)}:${m[2]}${commentTail}`;
  if ((m = /^通配符导入\s+([\w.]+)\s+全部内容\s*\*(\s*)$/.exec(core))) return `${lead}from ${m[1]} import *${m[2]}${commentTail}`;
  if ((m = /^从\s+([\w.]+)\s+导入\s+(.+)$/.exec(core))) return `${lead}from ${m[1]} import ${m[2]}${commentTail}`;
  if ((m = /^导入模块\s+(.+)$/.exec(core))) return `${lead}import ${m[1]}${commentTail}`;
  if ((m = /^声明全局变量\s+(.+)$/.exec(core))) return `${lead}global ${m[1]}${commentTail}`;
  if ((m = /^声明外层变量\s+(.+)$/.exec(core))) return `${lead}nonlocal ${m[1]}${commentTail}`;
  if (/^死循环\s*:(\s*)$/.test(core)) return `${lead}while True:${commentTail}`;
  if ((m = /^当\s+(.+?)\s+时\s*:(\s*)$/.exec(core))) return `${lead}while ${exprPseudoToPy(m[1]!)}:${m[2]}${commentTail}`;
  if ((m = /^当\s+(.+):(\s*)$/.exec(core))) return `${lead}while ${exprPseudoToPy(m[1]!)}:${m[2]}${commentTail}`;
  if ((m = /^遍历\s+(.+)\s+中的每个\s+(.+?)\s*:(\s*)$/.exec(core))) return `${lead}for ${m[2]} in ${exprPseudoToPy(m[1]!)}:${m[3]}${commentTail}`;
  if ((m = /^如果\s+(.+):(\s*)$/.exec(core))) return `${lead}if ${exprPseudoToPy(m[1]!)}:${m[2]}${commentTail}`;
  if ((m = /^否则如果\s+(.+):(\s*)$/.exec(core))) return `${lead}elif ${exprPseudoToPy(m[1]!)}:${m[2]}${commentTail}`;
  if (/^否则\s*:(\s*)$/.test(core)) return `${lead}else:${commentTail}`;
  if (/^尝试执行\s*:(\s*)$/.test(core)) return `${lead}try:${commentTail}`;
  if (/^最终执行\s*:(\s*)$/.test(core)) return `${lead}finally:${commentTail}`;
  if (/^捕获所有异常\s*:(\s*)$/.test(core)) return `${lead}except:${commentTail}`;
  if ((m = /^捕获异常\s+(.+?)\s+记为\s+([A-Za-z_]\w*)\s*:(\s*)$/.exec(core))) return `${lead}except ${m[1]} as ${m[2]}:${m[3]}${commentTail}`;
  if ((m = /^捕获异常\s+(.+?)\s*:(\s*)$/.exec(core))) return `${lead}except ${m[1]}:${m[2]}${commentTail}`;
  if (/^忽略跳过(\s*)$/.test(core)) return `${lead}pass${commentTail}`;
  if (/^跳过本次继续(\s*)$/.test(core)) return `${lead}continue${commentTail}`;
  if (/^跳出循环(\s*)$/.test(core)) return `${lead}break${commentTail}`;
  if (/^返回(\s*)$/.test(core)) return `${lead}return${commentTail}`;
  if ((m = /^返回\s+(.+)$/.exec(core))) return `${lead}return ${exprPseudoToPy(m[1]!)}${commentTail}`;
  if ((m = /^断言验证\s+(.+)$/.exec(core))) return `${lead}assert ${exprPseudoToPy(m[1]!)}${commentTail}`;
  if ((m = /^抛出异常\s+(.+)$/.exec(core))) return `${lead}raise ${exprPseudoToPy(m[1]!)}${commentTail}`;

  return `${lead}${exprPseudoToPy(core)}${commentTail}`;
}

/** Converts Python source into 1:1 line-aligned Chinese teaching pseudocode. */
export function pythonToPseudo(pySource: string): string {
  const lines = pySource.replace(/\r\n?/g, '\n').split('\n');
  let triple: '"""' | "'''" | null = null;
  const out: string[] = [];
  for (const line of lines) {
    const { res, nextTriple } = maskLine(line, triple);
    triple = nextTriple;
    if (res.masked === `${MASK_PREFIX}0${MASK_SUFFIX}` && (res.literals[0]?.startsWith('"""') || res.literals[0]?.startsWith("'''") || triple !== null)) {
      out.push(unmaskLine(res.masked, res.literals));
      continue;
    }
    const translated = translateStmtPyToPseudo(res.masked, res.literals);
    out.push(unmaskLine(translated, res.literals));
  }
  return out.join('\n');
}

/** Converts Chinese teaching pseudocode (or mixed pseudocode + Python) back into valid 1:1 line-aligned Python. */
export function pseudoToPython(pseudoSource: string): string {
  const lines = pseudoSource.replace(/\r\n?/g, '\n').split('\n');
  let triple: '"""' | "'''" | null = null;
  const out: string[] = [];
  for (const line of lines) {
    const { res, nextTriple } = maskLine(line, triple);
    triple = nextTriple;
    if (res.masked === `${MASK_PREFIX}0${MASK_SUFFIX}` && (res.literals[0]?.startsWith('"""') || res.literals[0]?.startsWith("'''") || triple !== null)) {
      out.push(unmaskLine(res.masked, res.literals));
      continue;
    }
    const translated = translateStmtPseudoToPy(res.masked, res.literals);
    out.push(unmaskLine(translated, res.literals));
  }
  return out.join('\n');
}
