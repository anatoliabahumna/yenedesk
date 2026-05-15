const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('ai eval dry run reads fixtures and writes a passing report', async () => {
  const reportPath = path.join(
    os.tmpdir(),
    `yenedesk-ai-eval-report-${process.pid}-${Date.now()}.json`,
  );
  const { runEval } = require('../scripts/ai-eval');

  try {
    const report = await runEval({ dry: true, reportPath });
    const saved = JSON.parse(fs.readFileSync(reportPath, 'utf8'));

    assert.equal(report.failed, 0);
    assert.equal(report.total >= 15, true);
    assert.equal(saved.total, report.total);
    assert.equal(saved.results.every((result) => result.pass), true);
  } finally {
    fs.rmSync(reportPath, { force: true });
  }
});
