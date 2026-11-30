// This script runs after the embedded Skulpt runtime in a dedicated classic Worker.
function usesSorting(node) {
  if (Array.isArray(node)) return node.some(usesSorting);
  if (!node?._astname) return false;
  if (node._astname === 'Name' && node.id.v === 'sorted') return true;
  if (node._astname === 'Attribute' && node.attr.v === 'sort') return true;
  return Object.values(node).some(usesSorting);
}

self.onmessage = ({ data: { code, inputs, optimization } }) => {
  delete Sk.builtins.jseval;
  let sorted;
  const results = inputs.map(input => {
    const lines = input.replace(/\r\n?/g, '\n').split('\n');
    // A final newline terminates the last input line; an additional newline supplies a blank answer.
    if (lines.at(-1) === '') lines.pop();
    let cursor = 0;
    let actual = '';
    Sk.configure({
      __future__: Sk.python3,
      execLimit: 600,
      read(name) {
        const source = Sk.builtinFiles.files[name];
        if (typeof source !== 'string' || !name.endsWith('/sys.js')) throw new Error('Module unavailable');
        return source;
      },
      inputfunTakesPrompt: true,
      inputfun() {
        if (cursor === lines.length) throw new Sk.builtin.EOFError('input()');
        return lines[cursor++];
      },
      output(text) {
        if (actual.length + text.length > 4096) throw new Sk.builtin.ValueError('Output limit');
        actual += text;
      },
    });
    try {
      Sk.importMainWithBody('__main__', false, code, false);
      if (optimization === 'noSort' && sorted === undefined) {
        const parsed = Sk.parse('quiz.py', code);
        sorted = usesSorting(Sk.astFromParse(parsed.cst, 'quiz.py', parsed.flags));
      }
      return { actual, reads: cursor, sorted };
    } catch (err) {
      return { actual, error: String(err).slice(0, 160) };
    }
  });
  self.postMessage(results);
};
