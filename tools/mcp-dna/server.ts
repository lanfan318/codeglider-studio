// codeglider-dna: stdio MCP server exposing the exact same pure-TS DNA engine the browser uses.
// Build: npm run build:mcp  ->  tools/mcp-dna/dist/server.js  (launched by .kiro/settings/mcp.json)
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { pseudoToPython, pythonToPseudo } from '../../src/analysis/index';
import { buildSpecWithFacts, diffSpecs, explainModule, specHash, type ModuleId } from '../../src/spec/index';

export const SERVER_NAME = 'codeglider-dna';
export const SERVER_VERSION = '0.1.0';
const MAX_SOURCE = 200_000;

const languageSchema = z.enum(['python', 'javascript', 'typescript']).optional().describe('Force a language; auto-detected when omitted.');
const sourceSchema = z.string().max(MAX_SOURCE).describe('Source code (Python, JavaScript or TypeScript), at most 200 KB.');

const json = (value: unknown): { content: { type: 'text'; text: string }[] } => ({
  content: [{ type: 'text', text: JSON.stringify(value, null, 2) }],
});

export function analyzeCodeTool(args: { source: string; language?: 'python' | 'javascript' | 'typescript'; filename?: string }): unknown {
  const opts = { ...(args.language ? { language: args.language } : {}), ...(args.filename ? { filename: args.filename } : {}) };
  const { spec, facts } = buildSpecWithFacts(args.source, opts);
  return {
    language: spec.language,
    seed: spec.seed,
    sourceHash: spec.sourceHash,
    total: spec.total,
    grade: spec.grade,
    caps: spec.caps,
    scores: spec.scores,
    paradigm: spec.paradigm,
    dimensions: Object.values(spec.dimensions).map((d) => ({ id: d.id, score: d.score, weight: d.weight, items: d.items })),
    findings: spec.findings.map((f) => ({
      key: f.key,
      ruleId: f.ruleId,
      dimension: f.dimension,
      severity: f.severity,
      line: f.line,
      col: f.col,
      endCol: f.endCol,
      points: f.points,
      messageKey: f.messageKey,
      tipKey: f.tipKey,
      hardwareHint: f.hardwareHint,
    })),
    facts: {
      loc: facts.loc,
      functions: facts.functions.map((fn) => ({ name: fn.name, startLine: fn.startLine, endLine: fn.endLine, bodyLoc: fn.bodyLoc, maxNesting: fn.maxNesting, cyclomatic: fn.cyclomatic, isAsync: fn.isAsync, isRecursive: fn.isRecursive })),
      classes: facts.classes.map((c) => ({ name: c.name, startLine: c.startLine, endLine: c.endLine, methods: c.methodCount })),
      maxNesting: facts.maxNesting,
      maxCyclomatic: facts.maxCyclomatic,
      syntax: facts.syntax,
    },
  };
}

export function specFromCodeTool(args: { source: string; language?: 'python' | 'javascript' | 'typescript'; filename?: string }): unknown {
  const opts = { ...(args.language ? { language: args.language } : {}), ...(args.filename ? { filename: args.filename } : {}) };
  const { spec } = buildSpecWithFacts(args.source, opts);
  return { specHash: specHash(spec), spec };
}

export function diffSpecsTool(args: { before: string; after: string; language?: 'python' | 'javascript' | 'typescript' }): unknown {
  const opts = args.language ? { language: args.language } : {};
  const before = buildSpecWithFacts(args.before, opts).spec;
  const after = buildSpecWithFacts(args.after, opts).spec;
  return diffSpecs(before, after);
}

export function explainModuleTool(args: { source: string; module: ModuleId; language?: 'python' | 'javascript' | 'typescript' }): unknown {
  const opts = args.language ? { language: args.language } : {};
  const { spec } = buildSpecWithFacts(args.source, opts);
  return explainModule(spec, args.module);
}

export function pseudocodeBridgeTool(args: { source: string; direction: 'to_pseudo' | 'to_python' }): unknown {
  const converted = args.direction === 'to_pseudo' ? pythonToPseudo(args.source) : pseudoToPython(args.source);
  const pyCode = args.direction === 'to_pseudo' ? args.source : converted;
  const { spec } = buildSpecWithFacts(pyCode, { language: 'python' });
  return {
    direction: args.direction,
    lineCount: converted.split('\n').length,
    converted,
    grade: spec.grade,
    total: spec.total,
  };
}

export function createServer(): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });

  server.registerTool(
    'analyze_code',
    {
      title: 'Analyze code',
      description: 'Static, deterministic 6-dimension code-standards analysis (structure, modularity, naming, readability, hygiene, guard). Returns scores, grade, paradigm and findings with stable keys. Never executes the code.',
      inputSchema: { source: sourceSchema, language: languageSchema, filename: z.string().max(260).optional().describe('Optional filename used for language detection.') },
    },
    async (args) => json(analyzeCodeTool(args)),
  );

  server.registerTool(
    'spec_from_code',
    {
      title: 'Origami chimera spec from code',
      description: 'Builds the full OrigamiChimeraSpec (base vs appearance, 6 modules: nose, wings, tail, paper, hardware, aeroFx, plus 5 gates). `# @glider` directives only change `appearance`.',
      inputSchema: { source: sourceSchema, language: languageSchema, filename: z.string().max(260).optional() },
    },
    async (args) => json(specFromCodeTool(args)),
  );

  server.registerTool(
    'diff_specs',
    {
      title: 'Diff two versions',
      description: 'Compares two versions of the same code: grade/score deltas, module variant changes, detached hardware, fixed/new findings and gate changes. Use it to explain a refactoring step.',
      inputSchema: { before: sourceSchema, after: sourceSchema, language: languageSchema },
    },
    async (args) => json(diffSpecsTool(args)),
  );

  server.registerTool(
    'explain_module',
    {
      title: 'Explain one glider module',
      description: 'Explains why a module got its variant: driving dimension and score, the matched rule, related findings and module parameters (EN + ZH).',
      inputSchema: {
        source: sourceSchema,
        module: z.enum(['nose', 'wings', 'tail', 'paper', 'hardware', 'aeroFx']),
        language: languageSchema,
      },
    },
    async (args) => json(explainModuleTool(args)),
  );

  server.registerTool(
    'pseudocode_bridge',
    {
      title: 'Classroom Pseudocode <-> Python 1:1 bridge',
      description: 'Converts Python source to 1:1 line-aligned Chinese teaching pseudocode (`to_pseudo`) or back to valid Python (`to_python`) while preserving line numbers and static DNA scores.',
      inputSchema: {
        source: sourceSchema,
        direction: z.enum(['to_pseudo', 'to_python']),
      },
    },
    async (args) => json(pseudocodeBridgeTool(args)),
  );

  return server;
}

async function main(): Promise<void> {
  const server = createServer();
  await server.connect(new StdioServerTransport());
  // stdout is the protocol channel: log to stderr only.
  process.stderr.write(`${SERVER_NAME} ${SERVER_VERSION} ready on stdio\n`);
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  main().catch((err: unknown) => {
    process.stderr.write(`${SERVER_NAME} failed: ${String(err)}\n`);
    process.exit(1);
  });
}
