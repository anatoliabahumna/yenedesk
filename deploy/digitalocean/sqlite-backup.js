#!/usr/bin/env node

const fs = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');

function loadDatabaseModule() {
  const hintedNodeModules = String(process.env.BACKEND_NODE_MODULES || '').trim();
  if (hintedNodeModules) {
    const packagePath = path.join(hintedNodeModules, 'better-sqlite3', 'package.json');
    if (fs.existsSync(packagePath)) {
      return createRequire(packagePath)('better-sqlite3');
    }
  }

  return require('better-sqlite3');
}

const Database = loadDatabaseModule();

const [, , sourcePath, targetPath] = process.argv;

if (!sourcePath || !targetPath) {
  console.error('Usage: sqlite-backup.js <source-db> <target-db>');
  process.exit(1);
}

fs.mkdirSync(path.dirname(targetPath), { recursive: true });

const db = new Database(sourcePath, { readonly: true });

db.backup(targetPath)
  .then(() => {
    db.close();
  })
  .catch((error) => {
    try {
      db.close();
    } catch {}
    console.error(error?.message || error);
    process.exit(1);
  });
