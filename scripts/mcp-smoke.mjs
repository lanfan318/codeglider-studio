// Smoke test: boots the compiled MCP server over stdio, lists tools and calls each one once.
// Run after `npm run build:mcp`:  npm run smoke:mcp
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { existsSync } from 'node:fs';

const SERVER = 'tools/mcp-dna/dist/server.js';
if (!existsSync(SERVER)) {
  console.error(`missing ${SERVER}; run npm run build:mcp first`);
  process.exit(1);
}

const BAD = 'import os\ndef f(x, l=[]):\n    try:\n        return eval(x)\n    except:\n        pass\n';
const GOOD =
  'def parse(text: str) -> int:\n    """Parse an integer safely."""\n    try:\n        return int(text)\n    except ValueError:\n        return 0\n';

const client = new Client({ name: 'codeglider-smoke', version: '0.0.0' });
const transport = new StdioClientTransport({ command: process.execPath, args: [SERVER], stderr: 'pipe' });
const timer = setTimeout(() => {
  console.error('timeout: server did not answer within 15 s');
  process.exit(1);
}, 15000);

try {
  await client.connect(transport);
  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name).sort();
  const expected = ['analyze_code', 'diff_specs', 'explain_module', 'pseudocode_bridge', 'spec_from_code'];
  if (JSON.stringify(names) !== JSON.stringify(expected)) throw new Error(`unexpected tools: ${names.join(', ')}`);

  const parse = (res) => JSON.parse(res.content[0].text);
  const analysis = parse(await client.callTool({ name: 'analyze_code', arguments: { source: BAD } }));
  const spec = parse(await client.callTool({ name: 'spec_from_code', arguments: { source: GOOD } }));
  const diff = parse(await client.callTool({ name: 'diff_specs', arguments: { before: BAD, after: GOOD } }));
  const explain = parse(await client.callTool({ name: 'explain_module', arguments: { source: BAD, module: 'hardware' } }));
  const pseudo = parse(await client.callTool({ name: 'pseudocode_bridge', arguments: { source: GOOD, direction: 'to_pseudo' } }));
  const roundtrip = parse(await client.callTool({ name: 'pseudocode_bridge', arguments: { source: pseudo.converted, direction: 'to_python' } }));

  if (!analysis.findings.some((f) => f.ruleId === 'G-1')) throw new Error('analyze_code: expected a G-1 finding');
  if (spec.spec.schema !== 'codeglider.chimera/v1') throw new Error('spec_from_code: bad schema');
  if (!(diff.totalDelta > 0)) throw new Error('diff_specs: expected a positive total delta');
  if (explain.module !== 'hardware') throw new Error('explain_module: wrong module');
  if (roundtrip.converted !== GOOD) throw new Error('pseudocode_bridge: roundtrip mismatch');

  console.log(`tools: ${names.join(', ')}`);
  console.log(`analyze_code   -> grade ${analysis.grade} (${analysis.total}), ${analysis.findings.length} findings`);
  console.log(`spec_from_code -> grade ${spec.spec.grade}, wings ${spec.spec.base.wings.variant}, specHash ${spec.specHash}`);
  console.log(`diff_specs     -> ${diff.gradeBefore} -> ${diff.gradeAfter}, total +${diff.totalDelta}, detached ${diff.detachedHardware.length}`);
  console.log(`explain_module -> hardware: ${explain.variant}`);
  console.log('MCP smoke test: OK');
} catch (err) {
  console.error('MCP smoke test FAILED:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  clearTimeout(timer);
  await client.close().catch(() => {});
}
