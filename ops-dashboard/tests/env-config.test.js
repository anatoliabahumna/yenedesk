import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { getBackendEnvConfig, parseEnv, updateBackendEnvConfig } from '../server/env-config.js'

test('parseEnv reads simple quoted and unquoted values', () => {
  const values = parseEnv('AI_PROVIDER=openai\nAI_MODEL=\"gpt-4o mini\"\nexport APP_BASE_URL=https://desk.example.com\n')
  assert.equal(values.get('AI_PROVIDER'), 'openai')
  assert.equal(values.get('AI_MODEL'), 'gpt-4o mini')
  assert.equal(values.get('APP_BASE_URL'), 'https://desk.example.com')
})

test('backend env config redacts secrets and writes only allowlisted keys', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'yenedesk-admin-env-'))
  const activeRepoPath = path.join(root, 'YeneDesk')
  const backendPath = path.join(activeRepoPath, 'backend')
  await fs.mkdir(backendPath, { recursive: true })
  await fs.writeFile(path.join(backendPath, '.env'), 'AI_PROVIDER=fireworks\nFIREWORKS_API_KEY=fw_secret_value\n')

  const config = { activeRepoPath }
  const initial = await getBackendEnvConfig(config)
  const keyField = initial.fields.find((field) => field.key === 'FIREWORKS_API_KEY')
  assert.equal(keyField.value, '')
  assert.equal(keyField.configured, true)
  assert.equal(keyField.preview, 'configured')

  const updated = await updateBackendEnvConfig(config, {
    AI_PROVIDER: 'openai',
    OPENAI_API_KEY: 'sk-test-value',
    APP_BASE_URL: 'https://desk.example.com',
  })

  assert.equal(updated.activeProvider, 'openai')
  const text = await fs.readFile(path.join(backendPath, '.env'), 'utf8')
  assert.match(text, /AI_PROVIDER=openai/)
  assert.match(text, /OPENAI_API_KEY=sk-test-value/)
  assert.match(text, /APP_BASE_URL=https:\/\/desk.example.com/)

  await assert.rejects(
    () => updateBackendEnvConfig(config, { NOT_ALLOWED: 'x' }),
    /Unsupported configuration key/,
  )
  await assert.rejects(
    () => updateBackendEnvConfig(config, { AI_PROVIDER: 'bad-provider' }),
    /AI_PROVIDER must be one of/,
  )
})
