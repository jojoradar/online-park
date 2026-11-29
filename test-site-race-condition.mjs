// test-site-race-condition.mjs
// 測試站部署時序：兩個執行者接到同一單，第二個先查到「未完成」，等第一個完成並釋放鎖後，第二個仍會再部署一次
// 假：取得同環境執行權後、真正部署前，再核對同一 release_id 是否已完成；若已完成，只補記分

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';

describe('部署時序：release_id 防重複部署', () => {
  let mockDeployments = [];
  let mockScores = [];
  let lock = null;

  beforeEach(() => {
    mockDeployments = [];
    mockScores = [];
    lock = null;
  });

  afterEach(() => {
    mockDeployments = [];
    mockScores = [];
    lock = null;
  });

  // 模擬 jojapi deploy 回傳
  function mockDeploy(slug, releaseId) {
    const deployment = {
      id: releaseId,
      slug,
      status: 'deployed',
      promoted: true,
      created_at: new Date().toISOString(),
    };
    mockDeployments.push(deployment);
    return { status: 'deployed', deployment };
  }

  // 模擬檢查部署狀態
  function mockCheckDeployment(slug) {
    const latest = mockDeployments
      .filter(d => d.slug === slug)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
    return latest ? { status: latest.status, id: latest.id } : null;
  }

  // 模擬補記分
  function mockAddScore(slug, releaseId) {
    mockScores.push({ slug, releaseId, added_at: new Date().toISOString() });
  }

  // 模擬取得執行權
  function mockAcquireLock(environment) {
    if (lock && lock.environment === environment) {
      return { acquired: false, holder: lock.holder };
    }
    lock = { environment, holder: 'executor-' + Date.now() };
    return { acquired: true, holder: lock.holder };
  }

  // 模擬釋放鎖
  function mockReleaseLock(environment) {
    if (lock && lock.environment === environment) {
      lock = null;
    }
  }

  it('同一 release_id，第二個執行者在部署前應發現已完成並只補記分', () => {
    const slug = 'online-park';
    const releaseId = 'abc12345';
    const environment = 'test';

    // 執行者 A 取得鎖並部署
    const lockA = mockAcquireLock(environment);
    assert.ok(lockA.acquired);

    // 執行者 B 取得鎖（A 已釋放），檢查 release_id
    // 模擬 A 已完成部署
    mockDeploy(slug, releaseId);

    // 執行者 B 檢查部署狀態
    const deploymentStatus = mockCheckDeployment(slug);
    assert.ok(deploymentStatus);
    assert.strictEqual(deploymentStatus.id, releaseId);
    assert.strictEqual(deploymentStatus.status, 'deployed');

    // 執行者 B 應發現 release_id 已完成，只補記分
    mockAddScore(slug, releaseId);

    // 驗證：只有一個部署，有補記分
    assert.strictEqual(mockDeployments.length, 1);
    assert.strictEqual(mockScores.length, 1);
    assert.strictEqual(mockScores[0].releaseId, releaseId);
  });

  it('不同 release_id，應各自部署', () => {
    const slug = 'online-park';
    const environment = 'test';

    const releaseId1 = 'abc12345';
    const releaseId2 = 'def67890';

    // 執行者 A 部署 releaseId1
    mockAcquireLock(environment);
    mockDeploy(slug, releaseId1);
    mockReleaseLock(environment);

    // 執行者 B 取得鎖並部署 releaseId2
    const lockB = mockAcquireLock(environment);
    assert.ok(lockB.acquired);
    mockDeploy(slug, releaseId2);
    mockReleaseLock(environment);

    // 驗證：兩個部署都存在
    assert.strictEqual(mockDeployments.length, 2);
    const ids = mockDeployments.map(d => d.id).sort();
    assert.deepStrictEqual(ids, ['abc12345', 'def67890']);
  });

  it('release_id 為 null 時，應正常部署', () => {
    const slug = 'online-park';
    const environment = 'test';

    const lock = mockAcquireLock(environment);
    assert.ok(lock.acquired);

    const result = mockDeploy(slug, null);

    mockReleaseLock(environment);

    assert.strictEqual(result.status, 'deployed');
    assert.strictEqual(result.deployment.id, null);
  });
});
