const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const express = require('express');
const db = require('../database');

const router = express.Router();
const BACKUP_DIR = process.env.BACKUP_DIR || path.join(os.tmpdir(), 'yenedesk-backups');
const KDF_ITERATIONS = 600000;

function ensureBackupDir() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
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

function tableNames() {
  return db.prepare(`
    SELECT name
    FROM sqlite_master
    WHERE type = 'table'
      AND name NOT LIKE 'sqlite_%'
      AND name NOT LIKE '%_fts%'
      AND name NOT IN ('backup_snapshots')
    ORDER BY name ASC
  `).all().map((row) => row.name);
}

function tableExists(name) {
  return Boolean(db.prepare(`
    SELECT name
    FROM sqlite_master
    WHERE type = 'table' AND name = ?
  `).get(name));
}

function dumpDatabase() {
  const tables = {};
  const counts = {};
  for (const table of tableNames()) {
    const rows = db.prepare(`SELECT * FROM ${table}`).all();
    tables[table] = rows;
    counts[table] = rows.length;
  }

  return {
    version: 1,
    schema_version: Number(db.pragma('user_version', { simple: true })) || 0,
    created_at: new Date().toISOString(),
    counts,
    tables,
  };
}

function writeSnapshot({ passphrase, label = 'manual' }) {
  if (!passphrase && process.env.ALLOW_UNENCRYPTED_BACKUPS !== 'true') {
    const error = new Error('Backup passphrase is required');
    error.status = 400;
    throw error;
  }

  ensureBackupDir();
  const id = crypto.randomUUID();
  const dump = Buffer.from(JSON.stringify(dumpDatabase()), 'utf8');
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
  const filePath = path.join(BACKUP_DIR, fileName);
  fs.writeFileSync(filePath, fileBuffer);

  const digest = sha256(fileBuffer);
  db.prepare(`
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

function loadBackupFromBuffer(buffer, passphrase) {
  const envelope = JSON.parse(buffer.toString('utf8'));
  const compressed = envelope.encrypted
    ? decrypt(envelope.payload, passphrase)
    : Buffer.from(envelope.payload, 'base64');
  return JSON.parse(zlib.gunzipSync(compressed).toString('utf8'));
}

function restoreDump(dump) {
  if (!dump || dump.version !== 1 || typeof dump.tables !== 'object') {
    const error = new Error('Backup format is not supported');
    error.status = 400;
    throw error;
  }

  const names = Object.keys(dump.tables);
  db.pragma('foreign_keys = OFF');
  try {
    const tx = db.transaction(() => {
      for (const table of [...names].reverse()) {
        if (!tableNames().includes(table)) continue;
        db.prepare(`DELETE FROM ${table}`).run();
      }

      for (const table of names) {
        if (!tableNames().includes(table)) continue;
        const rows = dump.tables[table] || [];
        for (const row of rows) {
          const columns = Object.keys(row);
          if (!columns.length) continue;
          const placeholders = columns.map(() => '?').join(', ');
          db.prepare(`
            INSERT INTO ${table} (${columns.join(', ')})
            VALUES (${placeholders})
          `).run(...columns.map((column) => row[column]));
        }
      }
      if (tableExists('notes_fts')) {
        db.prepare("INSERT INTO notes_fts(notes_fts) VALUES('rebuild')").run();
      }
    });
    tx();
  } finally {
    db.pragma('foreign_keys = ON');
  }
}

router.post('/snapshot', (req, res, next) => {
  try {
    const snapshot = writeSnapshot({
      passphrase: req.body?.passphrase,
      label: 'manual',
    });
    res.status(201).json(snapshot);
  } catch (error) {
    next(error);
  }
});

router.get('/list', (_req, res) => {
  const rows = db.prepare(`
    SELECT id, file_name, size_bytes, sha256, created_at
    FROM backup_snapshots
    ORDER BY created_at DESC
  `).all();
  res.json(rows);
});

router.get('/:id/download', (req, res) => {
  const row = db.prepare('SELECT * FROM backup_snapshots WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Backup not found' });
  const filePath = path.join(BACKUP_DIR, row.file_name);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Backup file not found' });
  res.set('Content-Type', 'application/octet-stream');
  res.set('Content-Disposition', `attachment; filename="${row.file_name}"`);
  return res.send(fs.readFileSync(filePath));
});

router.post('/restore', (req, res, next) => {
  try {
    if (req.body?.confirm !== 'RESTORE') {
      return res.status(400).json({ error: 'Type RESTORE to confirm' });
    }
    const snapshot = req.body?.id
      ? db.prepare('SELECT file_name FROM backup_snapshots WHERE id = ?').get(req.body.id)
      : null;
    if (req.body?.id && !snapshot) return res.status(404).json({ error: 'Backup not found' });

    const fileBuffer = req.body?.bundle_base64
      ? Buffer.from(req.body.bundle_base64, 'base64')
      : snapshot
        ? fs.readFileSync(path.join(BACKUP_DIR, snapshot.file_name))
        : null;
    if (!fileBuffer) return res.status(400).json({ error: 'Backup bundle is required' });

    const before = writeSnapshot({ passphrase: req.body.passphrase, label: 'before-restore' });
    const dump = loadBackupFromBuffer(fileBuffer, req.body.passphrase);
    restoreDump(dump);
    return res.json({ restored: true, rollback_snapshot: before });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
module.exports._private = {
  dumpDatabase,
  loadBackupFromBuffer,
  restoreDump,
  writeSnapshot,
};
