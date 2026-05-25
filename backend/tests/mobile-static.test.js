const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const repoRoot = path.resolve(__dirname, '../..');

function readRepoFile(relativePath) {
  return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

test('iOS ATS policy keeps Release traffic scoped', () => {
  const plist = readRepoFile('ios/YeneDeskNative/Info.plist');

  assert.doesNotMatch(plist, /NSAllowsArbitraryLoads/);
  assert.match(plist, /NSAllowsLocalNetworking/);
  assert.match(plist, /anatolis-macbook-pro\.tailb8b5c1\.ts\.net/);
  assert.match(plist, /NSExceptionAllowsInsecureHTTPLoads/);
});

test('iOS task and Desk Chat controls expose accessible button labels', () => {
  const today = readRepoFile('ios/YeneDeskNative/Features/Today/TodayView.swift');
  const taskRow = today.match(/struct TaskFocusRow: View \{[\s\S]*?\n\}/)?.[0] || '';
  assert.match(taskRow, /accessibilityLabel\(task\.isCompleted \? "Reopen task/);
  assert.match(taskRow, /accessibilityLabel\("Delete task/);
  assert.doesNotMatch(taskRow, /accessibilityElement\(children: \.combine\)/);

  const deskChat = readRepoFile('ios/YeneDeskNative/Features/Desk/DeskChatView.swift');
  assert.match(deskChat, /accessibilityLabel\("Clear active Desk Chat context"\)/);
  assert.match(deskChat, /accessibilityLabel\("Ask Desk Chat"\)/);
  assert.match(deskChat, /accessibilityLabel\("Stop Desk Chat response"\)/);
  assert.match(deskChat, /accessibilityLabel\("Send Desk Chat message"\)/);
});
