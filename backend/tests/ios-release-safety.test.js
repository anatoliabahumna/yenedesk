const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '../..');

function read(relPath) {
  return fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
}

test('iOS Release Info.plist has no insecure ATS or local-network exception', () => {
  const releaseInfo = read('ios/YeneDeskNative/Info.plist');
  assert.doesNotMatch(releaseInfo, /NSExceptionAllowsInsecureHTTPLoads/);
  assert.doesNotMatch(releaseInfo, /NSAllowsLocalNetworking/);
  assert.doesNotMatch(releaseInfo, /NSLocalNetworkUsageDescription/);
  assert.doesNotMatch(releaseInfo, /localhost|127\.0\.0\.1|100\.121\.127\.46|tailb8b5c1/i);
});

test('iOS Debug keeps local ATS exceptions out of the Release plist', () => {
  const debugInfo = read('ios/YeneDeskNative/Info-Debug.plist');
  assert.match(debugInfo, /NSAllowsLocalNetworking/);
  assert.match(debugInfo, /NSExceptionAllowsInsecureHTTPLoads/);
});

test('iOS project uses separate Debug and Release plist files', () => {
  const project = read('ios/YeneDeskNative.xcodeproj/project.pbxproj');
  assert.match(project, /INFOPLIST_FILE = "YeneDeskNative\/Info-Debug\.plist";/);
  assert.match(project, /INFOPLIST_FILE = YeneDeskNative\/Info\.plist;/);
});

test('iOS source pins release bearer-token targets to the production API host', () => {
  const configuration = read('ios/YeneDeskNative/App/AppConfiguration.swift');
  const apiClient = read('ios/YeneDeskNative/Networking/APIClient.swift');
  assert.match(configuration, /trustedProductionAPIHosts:[\s\S]*api\.yenedesk\.com/);
  assert.match(configuration, /shouldAttachBearerToken/);
  assert.match(apiClient, /Refusing to send a Supabase bearer token to an untrusted backend host/);
});
