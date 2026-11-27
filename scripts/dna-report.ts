// Dev helper: prints the DNA of every preset (or of a file passed as argument).
// Run: npm run report   (bundled with esbuild, then executed with node)
import { readFileSync } from 'node:fs';
import { PRESETS } from '../src/presets/index';
import { buildSpecWithFacts } from '../src/spec/index';

const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
const inputs = file ? [{ id: file, code: readFileSync(file, 'utf8') }] : PRESETS.map((p) => ({ id: p.id, code: p.code }));
const verbose = process.argv.includes('--verbose') || !!file;

for (const { id, code } of inputs) {
  const t0 = performance.now();
  const { spec, facts } = buildSpecWithFacts(code);
  const ms = (performance.now() - t0).toFixed(2);
  const b = spec.base;
  const s = spec.scores;
  const hw = b.hardware.items.map((i) => (i.count > 1 ? `${i.kind}x${i.count}` : i.kind)).join(',');
  const passed = spec.gates.filter((g) => g.result === 'pass').length;
  console.log(
    `${id.padEnd(22)} ${spec.grade} ${String(spec.total).padStart(5)} | S${s.structure} M${s.modularity} N${s.naming} R${s.readability} H${s.hygiene} G${s.guard} | ` +
      `${b.nose.variant}/${b.wings.variant}/${b.tail.variant}/${b.paper.variant}/${b.aeroFx.trailStyle} | ${spec.paradigm.primary} | gates ${passed}/5 | ${hw} | ${ms}ms`,
  );
  if (verbose) {
    console.log('  caps:', spec.caps.join(',') || '-', '| nest', facts.maxNesting, '| cc', facts.maxCyclomatic, '| types', spec.stats.typeCoverage, '| docs', spec.stats.docCoverage);
    console.log('  paradigm:', JSON.stringify(spec.paradigm.scores));
    for (const d of Object.values(spec.dimensions)) {
      if (d.items.length) console.log(`  ${d.id}: ${d.items.map((i) => `${i.ruleId}x${i.count}=${i.points}`).join(' ')}`);
    }
  }
}
