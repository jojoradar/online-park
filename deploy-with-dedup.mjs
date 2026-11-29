#!/usr/bin/env node
// deploy-with-dedup.mjs
// 部署去重 wrapper：取得同環境執行權後、真正部署前，再核對同一 release_id 是否已完成；若已完成，只補記分
//
// Usage: node deploy-with-dedup.mjs <slug> [release_id] [--prod] [--score-only]
//
// Args:
//   slug        - jojapi slug (required)
//   release_id  - deployment id to check against (optional, from previous deploy)
//   --prod      - deploy to production
//   --score-only - if release_id already deployed, only add score (no deploy)

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const LOCK_DIR = join(process.env.HOME || process.env.USERPROFILE || '.', '.jojapi-lock');
const LOCK_FILE = join(LOCK_DIR, `${process.env.JOJAPI_SLUG || 'default'}.lock`);

function acquireLock(slug) {
  const lockId = `${slug}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    writeFileSync(LOCK_FILE, JSON.stringify({ id: lockId, slug, acquired_at: new Date().toISOString() }));
    return { acquired: true, lockId };
  } catch (err) {
    return { acquired: false, error: err.message };
  }
}

function releaseLock() {
  try {
    const lock = JSON.parse(readFileSync(LOCK_FILE, 'utf-8'));
    if (lock.id) {
      writeFileSync(LOCK_FILE, JSON.stringify({ ...lock, released_at: new Date().toISOString() }));
    }
  } catch (err) {
    // Lock file may not exist
  }
}

function checkLatestDeployment(slug) {
  try {
    const output = execFileSync('jojapi', ['deployments', slug, '--json'], { encoding: 'utf-8' });
    const data = JSON.parse(output);
    // Find the latest active deployment
    const deployments = data.deployments || [];
    const latest = deployments.find(d => d.status === 'active' || d.status === 'deployed');
    if (latest) {
      return { id: latest.id, status: latest.status, number: latest.number };
    }
    return null;
  } catch (err) {
    return null;
  }
}

function addScore(slug, releaseId) {
  // Mock score addition - in production, this would call the /control API
  console.error(`[dedup] Adding score for slug=${slug}, release_id=${releaseId}`);
  return { score_added: true };
}

function main() {
  const args = process.argv.slice(2);
  const slug = args[0];
  const releaseId = args[1] || null;
  const isProd = args.includes('--prod');
  const scoreOnly = args.includes('--score-only');

  if (!slug) {
    console.error('Usage: node deploy-with-dedup.mjs <slug> [release_id] [--prod] [--score-only]');
    process.exit(1);
  }

  // Acquire lock
  const lock = acquireLock(slug);
  if (!lock.acquired) {
    console.error(`[dedup] Failed to acquire lock: ${lock.error}`);
    process.exit(1);
  }

  console.error(`[dedup] Lock acquired: ${lock.id}`);

  try {
    // Check if latest deployment has the same release_id and is completed
    if (releaseId) {
      const latest = checkLatestDeployment(slug);
      if (latest && latest.id === releaseId && latest.status === 'active') {
        console.error(`[dedup] Deployment ${releaseId} already active, skipping deploy`);
        // Only add score
        addScore(slug, releaseId);
        return;
      }
    }

    // Deploy
    const deployArgs = ['jojapi', 'deploy', slug];
    if (isProd) deployArgs.push('--prod');
    if (scoreOnly) deployArgs.push('--score-only');

    console.error(`[dedup] Deploying: ${deployArgs.join(' ')}`);
    const output = execFileSync(deployArgs[0], deployArgs.slice(1), { encoding: 'utf-8', stdio: ['inherit', 'pipe', 'pipe'] });

    // Parse deployment response
    try {
      const data = JSON.parse(output);
      if (data.deployment && data.deployment.id) {
        console.error(`[dedup] Deployed: ${data.deployment.id}`);
      }
    } catch (parseErr) {
      // Output may not be JSON
    }
  } finally {
    releaseLock();
    console.error(`[dedup] Lock released`);
  }
}

main();
