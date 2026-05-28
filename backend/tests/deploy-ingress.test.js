const test = require('node:test');
const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '../..');

function read(relPath) {
  return fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
}

function extractLocationBlock(config, locationPattern) {
  const match = new RegExp(`location ${locationPattern} \\{([\\s\\S]*?)\\n  \\}`, 'm').exec(config);
  assert.ok(match, `missing nginx location ${locationPattern}`);
  return match[1];
}

function runOriginValidatorFixture({ backendEnv = '', nginxExtra = '' } = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yenedesk-origin-validator-'));
  fs.writeFileSync(path.join(tmpDir, 'backend.env'), `INGRESS_MODE=tunnel-only\n${backendEnv}HOST=127.0.0.1\n`);
  fs.writeFileSync(path.join(tmpDir, 'nginx-desk.conf'), `server {\n  listen 127.0.0.1:8080;\n${nginxExtra}\n}`);
  fs.writeFileSync(path.join(tmpDir, 'cloudflared-config.yml'), 'ingress:\n  - hostname: app.example.com\n    service: http://127.0.0.1:8080\n');
  fs.writeFileSync(path.join(tmpDir, 'yenedesk-backend.service'), '[Service]\nEnvironment=NODE_ENV=production\nEnvironment=HOST=127.0.0.1\n');

  return childProcess.spawnSync('bash', ['deploy/digitalocean/validate-origin-config.sh', path.join(tmpDir, 'backend.env')], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
      SYSTEM_CONFIG_DIR: tmpDir,
      REQUIRE_NGINX_CONFIG_TEST: '0',
      REQUIRE_SYSTEMD_VERIFY: '0',
    },
  });
}

function runCloudEdgeVerifierFixture(envOverrides = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yenedesk-edge-verifier-'));
  const mockBin = path.join(tmpDir, 'bin');
  fs.mkdirSync(mockBin);
  const curlPath = path.join(mockBin, 'curl');
  fs.writeFileSync(
    curlPath,
    `#!/usr/bin/env node
const url = process.argv[process.argv.length - 1];
function send(payload) {
  process.stdout.write(JSON.stringify(payload));
}
if (url.includes('/zones?')) {
  send({ result: [{ id: 'zone-1', account: { id: 'account-1' } }] });
} else if (url.includes('/dns_records')) {
  const name = new URL(url).searchParams.get('name');
  const rows = [{ name, type: 'CNAME', content: 'tunnel-1.cfargotunnel.com', proxied: true }];
  if (process.env.MOCK_EDGE_ADD_A_RECORD === '1') {
    rows.push({ name, type: 'A', content: '203.0.113.20', proxied: true });
  }
  send({ result: rows });
} else if (url.includes('/cfd_tunnel/')) {
  send({ result: { id: 'tunnel-1', deleted_at: null } });
} else if (url.includes('/droplets?')) {
  send({
    droplets: [{
      id: 42,
      name: 'origin',
      tags: ['beta'],
      networks: { v4: [{ type: 'public', ip_address: '203.0.113.20' }] },
    }],
  });
} else if (url.includes('/firewalls?')) {
  send({
    firewalls: [{
      id: 'fw-1',
      name: 'beta-firewall',
      droplet_ids: [],
      tags: ['beta'],
      inbound_rules: [{
        protocol: 'tcp',
        ports: process.env.MOCK_EDGE_FIREWALL_PORTS || '8443',
        sources: { addresses: ['0.0.0.0/0'] },
      }],
    }],
  });
} else {
  process.exit(22);
}
`,
    { mode: 0o755 },
  );

  return childProcess.spawnSync('bash', ['deploy/digitalocean/verify-cloud-edge-apis.sh'], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${mockBin}${path.delimiter}${process.env.PATH || ''}`,
      CLOUDFLARE_API_TOKEN: 'test-cloudflare-token',
      DIGITALOCEAN_ACCESS_TOKEN: 'test-digitalocean-token',
      YENEDESK_DOMAIN: 'example.com',
      CF_TUNNEL_ID: 'tunnel-1',
      PUBLIC_ORIGIN_IP: '203.0.113.20',
      DO_DROPLET_NAME: 'origin',
      DO_FIREWALL_NAME: 'beta-firewall',
      ...envOverrides,
    },
  });
}

test('DigitalOcean nginx public beta vhosts bind only to loopback', () => {
  const nginx = read('deploy/digitalocean/nginx-desk.conf');
  assert.match(nginx, /listen 127\.0\.0\.1:8080;/);
  assert.doesNotMatch(nginx, /listen (?:\[::\]:|0\.0\.0\.0:|\*:)?(?:80|443)\b/);
});

test('DigitalOcean nginx sends beta browser security and runtime cache headers', () => {
  const nginx = read('deploy/digitalocean/nginx-desk.conf');
  assert.match(nginx, /add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;/);
  assert.match(nginx, /add_header Content-Security-Policy "default-src 'self'/);
  assert.match(nginx, /script-src 'self' https:\/\/challenges\.cloudflare\.com/);
  assert.match(nginx, /connect-src 'self' https:\/\/api\.yenedesk\.com https:\/\/\*\.supabase\.co wss:\/\/\*\.supabase\.co https:\/\/challenges\.cloudflare\.com/);
  assert.match(nginx, /frame-src https:\/\/challenges\.cloudflare\.com/);
  assert.match(nginx, /font-src 'self' data: https:\/\/fonts\.gstatic\.com/);
  assert.match(nginx, /location = \/env\.js \{[\s\S]*add_header Cache-Control "no-store" always;/);
  for (const block of [
    extractLocationBlock(nginx, '= \\/env\\.js'),
    extractLocationBlock(nginx, '\\/assets\\/'),
  ]) {
    assert.match(block, /add_header X-Frame-Options "DENY" always;/);
    assert.match(block, /add_header X-Content-Type-Options "nosniff" always;/);
    assert.match(block, /add_header Referrer-Policy "same-origin" always;/);
    assert.match(block, /add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;/);
    assert.match(block, /add_header Content-Security-Policy "default-src 'self'/);
    assert.match(block, /add_header Permissions-Policy "camera=\(\), microphone=\(\), geolocation=\(\)" always;/);
  }
  assert.doesNotMatch(nginx, /script-src[^;]*'unsafe-inline'/);
});

test('Cloudflare tunnel routes app and API to loopback nginx', () => {
  const tunnel = read('deploy/digitalocean/cloudflared-config.yml');
  assert.match(tunnel, /service: http:\/\/127\.0\.0\.1:8080/);
  assert.doesNotMatch(tunnel, /service: http:\/\/localhost:80/);
});

test('origin firewall and verification scripts enforce tunnel-only mode', () => {
  const firewall = read('deploy/digitalocean/configure-origin-firewall.sh');
  const cloudFirewall = read('deploy/digitalocean/configure-digitalocean-firewall.sh');
  const cloudflaredService = read('deploy/digitalocean/configure-cloudflared-service.sh');
  const verify = read('deploy/digitalocean/verify-origin-ingress.sh');
  const envValidation = read('deploy/digitalocean/validate-cloud-env.sh');
  const originValidation = read('deploy/digitalocean/validate-origin-config.sh');
  const backendService = read('deploy/digitalocean/yenedesk-backend.service');

  assert.match(firewall, /ufw deny 80\/tcp/);
  assert.match(firewall, /ufw deny 443\/tcp/);
  assert.match(firewall, /SSH_ALLOWED_CIDRS is required/);
  assert.match(cloudFirewall, /DIGITALOCEAN_ACCESS_TOKEN is required/);
  assert.match(cloudFirewall, /SSH_ALLOWED_CIDRS is required/);
  assert.match(cloudFirewall, /PUBLIC_ORIGIN_IP does not match DigitalOcean droplet public IPv4/);
  assert.match(cloudFirewall, /"ports":"22"|ports: '22'/);
  assert.doesNotMatch(cloudFirewall, /ports: '80'|ports: "80"|ports: '443'|ports: "443"/);
  assert.match(cloudFirewall, /droplet_ids: \[Number\(dropletId\)\]/);
  assert.match(cloudFirewall, /PUT "\/firewalls\/\$\{firewall_id\}"/);
  assert.match(cloudflaredService, /CF_TUNNEL_TOKEN_FROM_STDIN/);
  assert.match(cloudflaredService, /CF_TUNNEL_TOKEN_FILE/);
  assert.match(cloudflaredService, /--token-file \$\{CF_TUNNEL_TOKEN_FILE\}/);
  assert.doesNotMatch(cloudflaredService, /run --token /);
  assert.match(cloudflaredService, /systemctl enable --now/);
  assert.match(cloudflaredService, /pkg\.cloudflare\.com\/cloudflared/);
  assert.match(verify, /INGRESS_MODE="\$\{INGRESS_MODE:-tunnel-only\}"/);
  assert.match(verify, /PUBLIC_ORIGIN_IP is required/);
  assert.match(envValidation, /INGRESS_MODE must be tunnel-only/);
  assert.match(envValidation, /YENEDESK_DEV_AUTH_BYPASS must not be enabled/);
  assert.match(envValidation, /DATABASE_URL user must be/);
  assert.match(originValidation, /CLOUDFLARED_SERVICE_FILE/);
  assert.match(originValidation, /--token-file\[\[:space:\]\]\+\/etc\/cloudflared\/yenedesk-tunnel-token/);
  assert.match(originValidation, /cloudflared must use either a placeholder-free loopback config or the yenedesk token-file service/);
  assert.match(originValidation, /nginx desk config must not bind public 80\/443/);
  assert.match(originValidation, /backend systemd unit must bind the app to loopback/);
  assert.match(originValidation, /backend HOST in EnvironmentFile must bind to loopback/);
  assert.ok(
    backendService.indexOf('EnvironmentFile=/opt/yenedesk/shared/backend.env') <
      backendService.indexOf('Environment=HOST=127.0.0.1'),
    'systemd HOST must be set after EnvironmentFile so the unit pins loopback',
  );
});

test('origin validators reject env-file backend HOST overrides and public listeners', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yenedesk-cloud-env-validator-'));
  const unsafeEnv = read('deploy/digitalocean/backend.env.example').replace(/^HOST=.*$/m, 'HOST=0.0.0.0');
  const unsafeEnvPath = path.join(tmpDir, 'backend.env');
  fs.writeFileSync(unsafeEnvPath, unsafeEnv);
  const envValidation = childProcess.spawnSync('bash', ['deploy/digitalocean/validate-cloud-env.sh', 'deploy/digitalocean/backend.env.example'], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: process.env,
  });
  assert.notEqual(envValidation.status, 0);
  assert.doesNotMatch(`${envValidation.stdout}\n${envValidation.stderr}`, /HOST must bind to loopback/);

  const unsafeEnvValidation = childProcess.spawnSync('bash', ['deploy/digitalocean/validate-cloud-env.sh', unsafeEnvPath], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: process.env,
  });
  assert.notEqual(unsafeEnvValidation.status, 0);
  assert.match(`${unsafeEnvValidation.stdout}\n${unsafeEnvValidation.stderr}`, /HOST must bind to loopback in tunnel-only mode/);

  const hostOverride = runOriginValidatorFixture({ backendEnv: 'HOST=0.0.0.0\n' });
  assert.notEqual(hostOverride.status, 0);
  assert.match(hostOverride.stderr, /backend HOST in EnvironmentFile must bind to loopback/);

  for (const listen of [
    '  listen 0.0.0.0:80;',
    '  listen *:443;',
    '  listen [::]:80;',
    '  listen 203.0.113.20:443;',
  ]) {
    const result = runOriginValidatorFixture({ nginxExtra: listen });
    assert.notEqual(result.status, 0, `${listen} should be rejected`);
    assert.match(result.stderr, /nginx desk config must not bind public 80\/443/);
  }
});

test('DigitalOcean deploy enforces cloud env validation before release switch', () => {
  const deploy = read('deploy/digitalocean/deploy.sh');
  const validation = deploy.indexOf('VALIDATE_ENV_SCRIPT_RELATIVE}" "$SHARED_ENV_FILE"');
  const install = deploy.indexOf('npm ci --omit=dev');
  const switchLink = deploy.indexOf('switch_current_link "$NEW_RELEASE"');

  assert.ok(validation !== -1, 'deploy.sh must reference validate-cloud-env.sh');
  assert.ok(validation < install, 'cloud env validation must run before production dependency install');
  assert.ok(validation < switchLink, 'cloud env validation must run before switching current release');
  assert.match(deploy, /BACKEND_ENV_FILE="\$SHARED_ENV_FILE" bash "\$\{TEMP_RELEASE\}\/\$\{VALIDATE_ENV_SCRIPT_RELATIVE\}"/);
});

test('DigitalOcean deploy applies Postgres migrations before release switch', () => {
  const deploy = read('deploy/digitalocean/deploy.sh');
  const validation = deploy.indexOf('VALIDATE_ENV_SCRIPT_RELATIVE}" "$SHARED_ENV_FILE"');
  const originValidation = deploy.indexOf('VALIDATE_ORIGIN_CONFIG_SCRIPT_RELATIVE}" "$SHARED_ENV_FILE"');
  const migration = deploy.indexOf('APPLY_MIGRATIONS_SCRIPT_RELATIVE}" "$SHARED_ENV_FILE"');
  const install = deploy.indexOf('npm ci --omit=dev');
  const switchLink = deploy.indexOf('switch_current_link "$NEW_RELEASE"');

  assert.ok(originValidation !== -1, 'deploy.sh must run validate-origin-config.sh');
  assert.ok(migration !== -1, 'deploy.sh must run apply-postgres-migrations.sh');
  assert.ok(validation < originValidation, 'cloud env validation must run before origin validation');
  assert.ok(originValidation < migration, 'origin validation must run before migrations');
  assert.ok(migration < install, 'migrations must run before production dependency install');
  assert.ok(migration < switchLink, 'migrations must run before switching current release');
  assert.match(deploy, /MIGRATION_ENV_FILE="\$MIGRATION_ENV_FILE"/);
  assert.match(deploy, /ENV_FILE="\$SHARED_ENV_FILE" BOT_HOSTNAME="\$BOT_HOSTNAME" bash "\$\{NEW_RELEASE\}\/\$\{VERIFY_SCRIPT_RELATIVE\}"/);
  assert.match(read('deploy/digitalocean/verify.sh'), /verify-origin-ingress\.sh/);
  assert.match(read('deploy/digitalocean/verify.sh'), /127\.0\.0\.1:8080/);
});

test('bootstrap preserves host-specific Cloudflare Tunnel config', () => {
  const bootstrap = read('deploy/digitalocean/bootstrap-server.sh');
  assert.match(bootstrap, /if \[\[ ! -f "\$\{APP_ROOT\}\/shared\/system\/cloudflared-config\.yml" \]\]/);
  assert.match(bootstrap, /validate-origin-config\.sh/);
  assert.match(bootstrap, /verify-cloud-edge-apis\.sh/);
  assert.match(bootstrap, /cloudflare-tunnel-dns\.sh/);
  assert.match(bootstrap, /configure-cloudflared-service\.sh/);
  assert.match(bootstrap, /configure-digitalocean-firewall\.sh/);
});

test('Postgres migration runner uses a separate admin DSN and records applied files', () => {
  const migration = read('deploy/digitalocean/apply-postgres-migrations.sh');
  const backendEnv = read('deploy/digitalocean/backend.env.example');
  const readme = read('deploy/README.md');

  assert.match(migration, /MIGRATION_ENV_FILE="\$\{MIGRATION_ENV_FILE:-\/opt\/yenedesk\/shared\/migration\.env\}"/);
  assert.match(migration, /MIGRATION_DATABASE_URL is required/);
  assert.match(migration, /must not use the application role/);
  assert.match(migration, /yenedesk_migrations\.schema_migrations/);
  assert.match(migration, /grant usage on schema yenedesk_migrations to/);
  assert.match(migration, /grant select on yenedesk_migrations\.schema_migrations to/);
  assert.match(migration, /--single-transaction/);
  assert.doesNotMatch(backendEnv, /MIGRATION_DATABASE_URL/);
  assert.match(readme, /must not be added to the systemd/);
});

test('cloud env validation makes Supabase Auth beta posture explicit', () => {
  const validation = read('deploy/digitalocean/validate-cloud-env.sh');
  const backendEnv = read('deploy/digitalocean/backend.env.example');

  for (const name of [
    'SUPABASE_REQUIRE_CONFIRMED_EMAIL',
    'SUPABASE_AUTH_EMAIL_CONFIRMATION_REQUIRED',
    'SUPABASE_AUTH_CAPTCHA_ENABLED',
    'SUPABASE_AUTH_PASSWORD_MIN_LENGTH',
    'SUPABASE_AUTH_PASSWORD_REQUIRED_CHARACTERS',
    'SUPABASE_AUTH_LEAKED_PASSWORD_PROTECTION_ENABLED',
    'SUPABASE_AUTH_RESET_RATE_LIMIT_SECONDS',
    'SUPABASE_AUTH_REDIRECT_ALLOWLIST',
    'SUPABASE_AUTH_JWT_EXPIRY_SECONDS',
    'SUPABASE_AUTH_SETTINGS_REVIEWED_AT',
  ]) {
    assert.match(validation, new RegExp(name));
    assert.match(backendEnv, new RegExp(`^${name}=`, 'm'));
  }

  assert.match(validation, /TURNSTILE_SITE_KEY/);
  assert.match(validation, /TURNSTILE_SECRET_KEY/);
  assert.match(validation, /must not contain wildcards/);
  assert.match(validation, /must include the FRONTEND_URL origin/);
  assert.match(validation, /requireNumberBetween\('SUPABASE_AUTH_JWT_EXPIRY_SECONDS', 300, 3600/);
});

test('cloud edge API verifier proves tunnel DNS and blocks direct origin records', () => {
  const verifier = read('deploy/digitalocean/verify-cloud-edge-apis.sh');
  const configure = read('deploy/digitalocean/cloudflare-tunnel-dns.sh');
  const readme = read('deploy/README.md');

  assert.match(verifier, /CLOUDFLARE_API_TOKEN/);
  assert.match(verifier, /CF_TUNNEL_ID/);
  assert.match(verifier, /CF_TUNNEL_ID could not be inferred/);
  assert.match(verifier, /cfargotunnel\.com/);
  assert.match(verifier, /proxied !== true/);
  assert.match(verifier, /row\.type === 'A' \|\| row\.type === 'AAAA'/);
  assert.match(verifier, /Cloudflare tunnel .* is not deleted/);
  assert.match(readme, /verify-cloud-edge-apis\.sh/);
  assert.match(readme, /rejects direct\s+`A`\/`AAAA` records/);
  assert.match(readme, /If `CF_TUNNEL_ID` is omitted/);
  assert.match(configure, /CREATE_CLOUDFLARE_TUNNEL/);
  assert.match(configure, /CONFIGURE_CLOUDFLARE_TUNNEL/);
  assert.match(configure, /CF_TUNNEL_TOKEN_FILE/);
  assert.match(configure, /dns_records\?name=\$\{hostname\}/);
  assert.match(configure, /cf_api DELETE "\/zones\/\$\{CF_ZONE_ID\}\/dns_records\/\$\{record_id\}"/);
  assert.match(configure, /cfargotunnel\.com/);
});

test('cloud edge API verifier rejects public origin and SSH firewall exposure', () => {
  const verifier = read('deploy/digitalocean/verify-cloud-edge-apis.sh');

  assert.match(verifier, /DIGITALOCEAN_ACCESS_TOKEN/);
  assert.match(verifier, /DO_FIREWALL_ID/);
  assert.match(verifier, /DO_FIREWALL_NAME/);
  assert.match(verifier, /const publicCidrs = new Set\(\['0\.0\.0\.0\/0', '::\/0'\]\)/);
  assert.match(verifier, /portTokenExposes\(portToken, watchedPorts\)/);
  assert.match(verifier, /token === 'all'/);
  assert.match(verifier, /rangeMatch/);
  assert.match(verifier, /ruleExposes\(rule, \[80, 443\]\)/);
  assert.match(verifier, /ruleExposes\(rule, \[22\]\)/);
  assert.match(verifier, /appliesToDroplet/);
});

test('cloud edge API verifier executable path accepts safe edge config', () => {
  const result = runCloudEdgeVerifierFixture();
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Cloudflare DNS app\.example\.com points to the configured tunnel/);
  assert.match(result.stdout, /DigitalOcean firewall applies to the droplet and blocks public SSH and 80\/443/);

  const inferredTunnelResult = runCloudEdgeVerifierFixture({ CF_TUNNEL_ID: '' });
  assert.equal(inferredTunnelResult.status, 0, inferredTunnelResult.stderr || inferredTunnelResult.stdout);
  assert.match(inferredTunnelResult.stdout, /Cloudflare tunnel exists and is not deleted/);
});

test('cloud edge API verifier executable path rejects A records and public port ranges', () => {
  const dnsResult = runCloudEdgeVerifierFixture({ MOCK_EDGE_ADD_A_RECORD: '1' });
  assert.notEqual(dnsResult.status, 0);
  assert.match(dnsResult.stderr, /must be exactly one proxied CNAME/);

  const firewallResult = runCloudEdgeVerifierFixture({ MOCK_EDGE_FIREWALL_PORTS: '80-443' });
  assert.notEqual(firewallResult.status, 0);
  assert.match(firewallResult.stderr, /must not allow public inbound SSH or 80\/443/);
});
