const fs = require('node:fs');
const express = require('express');
const db = require('../database');
const {
  createBackup,
  dumpDatabase,
  getBackupFilePath,
  loadBackupFromBuffer,
  restoreDump,
} = require('../lib/backup');

const router = express.Router();

router.post('/snapshot', (req, res, next) => {
  try {
    const snapshot = createBackup({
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
  const filePath = getBackupFilePath(row.file_name);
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
        ? fs.readFileSync(getBackupFilePath(snapshot.file_name))
        : null;
    if (!fileBuffer) return res.status(400).json({ error: 'Backup bundle is required' });

    const before = createBackup({ passphrase: req.body.passphrase, label: 'before-restore' });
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
  writeSnapshot: createBackup,
};
