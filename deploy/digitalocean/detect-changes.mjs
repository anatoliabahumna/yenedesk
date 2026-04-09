#!/usr/bin/env node

import fs from 'node:fs';

const [, , changedFilesPath = 'changed-files.txt', sha = 'unknown'] = process.argv;

const changedFiles = fs
  .readFileSync(changedFilesPath, 'utf8')
  .split('\n')
  .map((line) => line.trim())
  .filter(Boolean);

const frontendTouched = changedFiles.some((file) => file.startsWith('frontend/'));
const backendTouched = changedFiles.some((file) => file.startsWith('backend/'));
const deployTouched = changedFiles.some(
  (file) =>
    file.startsWith('deploy/digitalocean/') ||
    file.startsWith('.github/workflows/') ||
    file === '.github/workflows/ci.yml' ||
    file === '.github/workflows/deploy-production.yml',
);

const deployNeeded = frontendTouched || backendTouched || deployTouched;
const backendChanged = backendTouched || deployTouched;
const frontendChanged = deployNeeded && frontendTouched && !backendChanged;

process.stdout.write(
  `${JSON.stringify(
    {
      sha,
      changedFiles,
      frontendChanged,
      backendChanged,
      deployNeeded,
    },
    null,
    2,
  )}\n`,
);
