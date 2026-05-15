const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const defaultDb = require('../database');

const KDF_ITERATIONS = 600000;

function getBackupDir() {
  return process.env.BACKUP_DIR || path.join(os.tmpdir(), 'yenedesk-backups');
}

function ensureBackupDir() {
  fs.mkdirSync(getBackupDir(), { recursive: true });
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function deriveKey(passphrase, salt) {
  return crypto.pbkdf2Sync(String(passphrase || ''), salt, KDF_ITERATIONS, 32, 'sha256');
}

function encrypt(buffer, passphrase) {
  const salt = crypto.randomBytes(16);
  const nonce = crypto.randomBytes(12);
  const key = deriveKey(passphrase, salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
  const ciphertext = Buffer.concat([cipher.update(buffer), cipher.final()]);
  return {
    salt: salt.toString('base64'),
    nonce: nonce.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  };
}

function decrypt(payload, passphrase) {
  const key = deriveKey(passphrase, Buffer.from(payload.salt, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(payload.nonce, 'base64'));
  decipher.setAuthTag(Buffer.from(payload.tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, 'base64')),
    decipher.final(),
  ]);
}

function tableNames(database = defaultDb) {
  return database.prepare(`
    SELECT name
    FROM sqlite_master
    WHERE type = 'table'
      AND name NOT LIKE 'sqlite_%'
      AND name NOT LIKE '%_fts%'
      AND name NOT IN ('backup_snapshots')
    ORDER BY name ASC
  `).all().map((row) => row.name);
}

function tableExists(name, database = defaultDb) {
  return Boolean(database.prepare(`
    SELECT name
    FROM sqlite_master
    WHERE type = 'table' AND name = ?
  `).get(name));
}

function dumpDatabase(database = defaultDb) {
  const tables = {};
  const counts = {};
  for (const table of tableNames(database)) {
    const rows = database.prepare(`SELECT * FROM ${table}`).all();
    tables[table] = rows;
    counts[table] = rows.length;
  }

  return {
    version: 1,
    schema_version: Number(database.pragma('user_version', { simple: true })) || 0,
    created_at: new Date().toISOString(),
    counts,
    tables,
  };
}

function createBackup({ passphrase, label = 'manual', database = defaultDb } = {}) {
  if (!passphrase && process.env.ALLOW_UNENCRYPTED_BACKUPS !== 'true') {
    const error = new Error('Backup passphrase is required');
    error.status = 400;
    throw error;
  }

  ensureBackupDir();
  const id = crypto.randomUUID();
  const dump = Buffer.from(JSON.stringify(dumpDatabase(database)), 'utf8');
  const compressed = zlib.gzipSync(dump);
  const payload = passphrase
    ? {
        encrypted: true,
        kdf: { name: 'PBKDF2-SHA256', iterations: KDF_ITERATIONS },
        cipher: 'AES-256-GCM',
        payload: encrypt(compressed, passphrase),
      }
    : {
        encrypted: false,
        payload: compressed.toString('base64'),
      };
  const fileBuffer = Buffer.from(JSON.stringify(payload), 'utf8');
  const fileName = `${new Date().toISOString().replace(/[:.]/g, '-')}-${label}-${id}.ydbackup`;
  const filePath = path.join(getBackupDir(), fileName);
  fs.writeFileSync(filePath, fileBuffer);

  const digest = sha256(fileBuffer);
  database.prepare(`
    INSERT OR REPLACE INTO backup_snapshots (id, file_name, size_bytes, sha256, created_at)
    VALUES (?, ?, ?, ?, datetime('now'))
  `).run(id, fileName, fileBuffer.length, digest);

  return {
    id,
    size_bytes: fileBuffer.length,
    sha256: digest,
    created_at: new Date().toISOString(),
  };
}

function getBackupFilePath(fileName) {
  return path.join(getBackupDir(), fileName);
}

function loadBackupFromBuffer(buffer, passphrase) {
  const envelope = JSON.parse(buffer.toString('utf8'));
  const compressed = envelope.encrypted
    ? decrypt(envelope.payload, passphrase)
    : Buffer.from(envelope.payload, 'base64');
  return JSON.parse(zlib.gunzipSync(compressed).toString('utf8'));
}

function restoreDump(dump, database = defaultDb) {
  if (!dump || dump.version !== 1 || typeof dump.tables !== 'object') {
    const error = new Error('Backup format is not supported');
    error.status = 400;
    throw error;
  }

  const names = Object.keys(dump.tables);
  database.pragma('foreign_keys = OFF');
  try {
    const tx = database.transaction(() => {
      for (const table of [...names].reverse()) {
        if (!tableNames(database).includes(table)) continue;
        database.prepare(`DELETE FROM ${table}`).run();
      }

      for (const table of names) {
        if (!tableNames(database).includes(table)) continue;
        const rows = dump.tables[table] || [];
        for (const row of rows) {
          const columns = Object.keys(row);
          if (!columns.length) continue;
          const placeholders = columns.map(() => '?').join(', ');
          database.prepare(`
            INSERT INTO ${table} (${columns.join(', ')})
            VALUES (${placeholders})
          `).run(...columns.map((column) => row[column]));
        }
      }
      if (tableExists('notes_fts', database)) {
        database.prepare("INSERT INTO notes_fts(notes_fts) VALUES('rebuild')").run();
      }
    });
    tx();
  } finally {
    database.pragma('foreign_keys = ON');
  }
}

module.exports = {
  createBackup,
  dumpDatabase,
  getBackupFilePath,
  loadBackupFromBuffer,
  restoreDump,
};
