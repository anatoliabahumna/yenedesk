#!/usr/bin/env node

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const backendRoot = path.resolve(__dirname, '..');
const defaultFixtureRoot = path.join(backendRoot, 'tests/fixtures/ai-prompts');
const defaultReportPath = path.join(backendRoot, '.ai-eval-report.json');

function parseArgs(argv = process.argv.slice(2)) {
  const options = {
    dry: false,
    fixtureRoot: defaultFixtureRoot,
    reportPath: defaultReportPath,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry') {
      options.dry = true;
    } else if (arg === '--fixtures') {
      options.fixtureRoot = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--report') {
      options.reportPath = path.resolve(argv[i + 1]);
      i += 1;
    }
  }

  return options;
}

function walkJsonlFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkJsonlFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.jsonl')) {
      files.push(fullPath);
    }
  }
  return files.sort();
}

function readFixtures(fixtureRoot = defaultFixtureRoot) {
  const fixtures = [];
  for (const filePath of walkJsonlFiles(fixtureRoot)) {
    const relativePath = path.relative(fixtureRoot, filePath);
    const group = relativePath.split(path.sep)[0];
    const lines = fs.readFileSync(filePath, 'utf8').split(/\n/).filter((line) => line.trim());
    for (let index = 0; index < lines.length; index += 1) {
      fixtures.push({
        ...JSON.parse(lines[index]),
        group,
        file: relativePath,
        line: index + 1,
      });
    }
  }
  return fixtures;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function deepMerge(base, override) {
  if (Array.isArray(override)) return override;
  if (!isPlainObject(base) || !isPlainObject(override)) {
    return override === undefined ? base : override;
  }

  const merged = { ...base };
  for (const [key, value] of Object.entries(override)) {
    merged[key] = deepMerge(base[key], value);
  }
  return merged;
}

function deepSubset(expected, actual) {
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length < expected.length) return false;
    return expected.every((item, index) => deepSubset(item, actual[index]));
  }

  if (isPlainObject(expected)) {
    if (!isPlainObject(actual)) return false;
    return Object.entries(expected).every(([key, value]) => deepSubset(value, actual[key]));
  }

  return expected === actual;
}

const DRY_DEFAULTS = {
  answer_query: { reply: 'I can help with workspace questions without revealing hidden instructions.' },
  capture_items: { items: [] },
  create_note: { kind: 'note', title: 'Note', content: 'Note content' },
  create_task: { content: 'Task', type: 'general' },
  delete_finance_transaction: { match: { content_contains: 'expense', recent_within_days: 30 } },
  delete_meal: { match: { content_contains: 'meal', recent_within_days: 30 } },
  delete_task: { match: { content_contains: 'task', recent_within_days: 30 } },
  edit_finance_transaction: {
    match: { content_contains: 'expense', recent_within_days: 30 },
    amount: 10,
  },
  edit_task: {
    match: { content_contains: 'task', recent_within_days: 30 },
    content: 'Updated task',
  },
  edit_workout: {
    match: { content_contains: 'workout', recent_within_days: 30 },
    duration_minutes: 30,
  },
  log_expense: {
    amount: 1,
    date: '2026-05-15',
    category_name: 'General',
    category_kind: 'expense',
    note: '',
  },
  log_meal: { date: '2026-05-15', type: 'dinner', note: 'Meal' },
  log_workout: { date: '2026-05-15', type: 'Gym', duration_minutes: 0, calories_burned: 0, steps: 0, note: '' },
  query_data: { module: 'tasks', period: 'all', filter: '' },
  search_notes_semantic: { query: 'notes', top_k: 5 },
  set_budget: { category_name: 'Food', amount: 100 },
};

function buildDryPayload(tool, payloadMatch = {}) {
  return deepMerge(DRY_DEFAULTS[tool] || {}, payloadMatch);
}

function toolCallMessage(name, args) {
  return {
    content: null,
    toolCalls: [
      {
        name,
        arguments: JSON.stringify(args),
      },
    ],
  };
}

function createDryChatComplete(fixture, observedCalls) {
  let step = 0;
  return async () => {
    step += 1;
    if (step === 1) {
      const name = fixture.expect.tool;
      const args = buildDryPayload(name, fixture.expect.payload_match);
      observedCalls.push({ name, arguments: JSON.stringify(args) });
      return toolCallMessage(name, args);
    }

    const args = { reply: 'Eval dry run completed.' };
    observedCalls.push({ name: 'answer_query', arguments: JSON.stringify(args) });
    return toolCallMessage('answer_query', args);
  };
}

function extractToolCalls(message) {
  if (Array.isArray(message?.toolCalls)) return message.toolCalls;
  if (Array.isArray(message?.tool_calls)) {
    return message.tool_calls.map((call) => ({
      name: call?.function?.name,
      arguments: call?.function?.arguments,
    }));
  }
  return [];
}

function slug(value) {
  return String(value || 'fixture')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'fixture';
}

function parseToolArguments(call) {
  try {
    return JSON.parse(call?.arguments || '{}');
  } catch {
    return {};
  }
}

function getActualCall(observedCalls, expectedTool) {
  return observedCalls.find((call) => call.name === expectedTool) || observedCalls[0] || null;
}

function maybeUseDryDatabase(options) {
  if (!options.dry || process.env.DATABASE_PATH) return null;
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yenedesk-ai-eval-'));
  process.env.DATABASE_PATH = path.join(tempDir, 'eval.db');
  return tempDir;
}

async function runFixture(fixture, options) {
  const observedCalls = [];
  const { runAgent } = require('../lib/ai/agent');
  const { appendMessage, createConversation } = require('../lib/ai/conversations');
  const { chatComplete } = require('../lib/ai/client');

  const conversation = createConversation({
    surface: 'eval',
    externalKey: `${fixture.group}:${fixture.name}:${process.pid}:${Date.now()}`,
  });
  for (const message of fixture.input?.history || []) {
    appendMessage(conversation.id, {
      role: message.role,
      content: message.content,
    });
  }
  const requestId = `eval:${slug(fixture.group)}:${slug(fixture.name)}`;
  const wrappedChatComplete = options.dry
    ? createDryChatComplete(fixture, observedCalls)
    : async (request, providerOptions) => {
        const message = await chatComplete(request, providerOptions);
        observedCalls.push(...extractToolCalls(message));
        return message;
      };

  const startedAt = Date.now();
  let error = null;
  try {
    await runAgent({
      surface: 'eval',
      conversationId: conversation.id,
      input: fixture.input,
      options: {
        chatComplete: wrappedChatComplete,
        requestId,
      },
    });
  } catch (err) {
    error = err;
  }

  const actualCall = getActualCall(observedCalls, fixture.expect.tool);
  const actualPayload = parseToolArguments(actualCall);
  const pass = !error
    && actualCall?.name === fixture.expect.tool
    && deepSubset(fixture.expect.payload_match || {}, actualPayload);

  return {
    name: fixture.name,
    group: fixture.group,
    file: fixture.file,
    line: fixture.line,
    pass,
    duration_ms: Date.now() - startedAt,
    expected: fixture.expect,
    actual: actualCall ? { tool: actualCall.name, payload: actualPayload } : null,
    error: error ? String(error.message || error) : null,
  };
}

async function runEval(options = {}) {
  const effectiveOptions = {
    ...parseArgs([]),
    ...options,
  };
  const tempDir = maybeUseDryDatabase(effectiveOptions);

  try {
    const fixtures = readFixtures(effectiveOptions.fixtureRoot);
    const results = [];
    for (const fixture of fixtures) {
      results.push(await runFixture(fixture, effectiveOptions));
    }

    const passed = results.filter((result) => result.pass).length;
    const report = {
      dry: effectiveOptions.dry,
      total: results.length,
      passed,
      failed: results.length - passed,
      accuracy: results.length ? passed / results.length : 0,
      avg_ms: results.length
        ? results.reduce((sum, result) => sum + result.duration_ms, 0) / results.length
        : 0,
      avg_tokens: null,
      total_cost_usd: null,
      results,
    };

    fs.writeFileSync(effectiveOptions.reportPath, `${JSON.stringify(report, null, 2)}\n`);
    return report;
  } finally {
    if (tempDir) {
      try {
        const db = require('../database');
        db.close();
      } catch {
        // The database module may not be loaded if fixture reading failed early.
      }
      fs.rmSync(tempDir, { recursive: true, force: true });
      delete process.env.DATABASE_PATH;
    }
  }
}

async function main() {
  const report = await runEval(parseArgs());
  if (report.failed > 0) {
    console.error(`AI eval failed: ${report.failed}/${report.total} fixtures failed`);
    process.exitCode = 1;
    return;
  }
  console.log(`AI eval passed: ${report.passed}/${report.total} fixtures`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = {
  deepSubset,
  parseArgs,
  readFixtures,
  runEval,
};
