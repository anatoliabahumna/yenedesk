const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const repoRoot = path.resolve(__dirname, '../..');

function readRepoFile(relativePath) {
  return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

test('iOS ATS policy and build configurations split Debug, TestFlight, and App Store traffic', () => {
  const plist = readRepoFile('ios/YeneDeskNative/Info.plist');
  const debugPlist = readRepoFile('ios/YeneDeskNative/Info-Debug.plist');
  const project = readRepoFile('ios/YeneDeskNative.xcodeproj/project.pbxproj');
  const configuration = readRepoFile('ios/YeneDeskNative/App/AppConfiguration.swift');

  assert.doesNotMatch(plist, /NSAllowsArbitraryLoads/);
  assert.doesNotMatch(plist, /NSAllowsLocalNetworking/);
  assert.doesNotMatch(plist, /anatolis-macbook-pro\.tailb8b5c1\.ts\.net/);
  assert.doesNotMatch(plist, /NSExceptionAllowsInsecureHTTPLoads/);
  assert.match(debugPlist, /NSAllowsLocalNetworking/);
  assert.match(debugPlist, /NSExceptionAllowsInsecureHTTPLoads/);
  assert.match(project, /name = Debug;/);
  assert.match(project, /name = TestFlight;/);
  assert.match(project, /name = "App Store";/);
  assert.match(project, /SWIFT_ACTIVE_COMPILATION_CONDITIONS = TESTFLIGHT;/);
  assert.match(project, /SWIFT_ACTIVE_COMPILATION_CONDITIONS = APPSTORE;/);
  assert.match(configuration, /case testFlight/);
  assert.match(configuration, /case appStore/);
  assert.match(configuration, /distributionChannel != \.debug/);
});

test('iOS auth and settings source keeps production cloud account flows explicit', () => {
  const authGate = readRepoFile('ios/YeneDeskNative/Features/Setup/AuthGateView.swift');
  const authStore = readRepoFile('ios/YeneDeskNative/Security/SupabaseAuthStore.swift');
  const settings = readRepoFile('ios/YeneDeskNative/Features/Settings/SettingsView.swift');
  const connection = readRepoFile('ios/YeneDeskNative/Features/Setup/ConnectionSetupView.swift');

  assert.match(authGate, /openURL\(auth\.authWebURL\)/);
  assert.doesNotMatch(authGate, /await auth\.signUp\(email:/);
  assert.doesNotMatch(authGate, /await auth\.sendPasswordReset\(email:/);
  assert.doesNotMatch(authStore, /path: "\/auth\/v1\/signup"/);
  assert.doesNotMatch(authStore, /path: "\/auth\/v1\/recover"/);
  assert.match(authStore, /path: "\/auth\/v1\/logout"/);
  assert.match(authStore, /URLQueryItem\(name: "scope", value: "global"\)/);

  assert.doesNotMatch(connection, /local YeneDesk backend/);
  assert.doesNotMatch(connection, /development companion/);
  assert.doesNotMatch(settings, /Telegram allowed user/);
  assert.doesNotMatch(settings, /Save Weather Location/);
  assert.match(settings, /Dashboard weather is unavailable during the cloud beta\./);
  assert.match(settings, /Telegram chat binding/);
  assert.match(connection, /YeneDesk Cloud/);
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
