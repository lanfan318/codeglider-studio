// This script runs after the embedded Skulpt runtime in a dedicated classic Worker.
self.onmessage = ({ data: { code, inputs } }) => {
  delete Sk.builtins.jseval;
  const results = inputs.map(input => {
    const lines = input.split('\n');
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
      return { actual: actual.trim() };
    } catch (err) {
      return { actual: actual.trim(), error: String(err).slice(0, 160) };
    }
  });
  self.postMessage(results);
};
