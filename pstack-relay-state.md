# /control 部署去重接力 — PStack State

## Task
修復 `/control` 戰功榜部署流程的重複部署時序 bug

## Exit Condition (Predicate)
- [ ] 同一 release_id 重試只部署一次
- [ ] A→B→A 回版能正確切回
- [ ] 分離線恢復只補記分
- [ ] 同環境不同發布單不並發部署
- [ ] 測試站驗證全部通過

## PStack Playbook
**autonomous-run** — 沿同單接力，不靠 Slack 一關一關催

## State Machine
```
┌──────────────┐     ┌──────────────────────┐     ┌──────────────────┐     ┌──────────────────┐
│ 1. Investigate │────│ 2. Fix + Test Locally  │────│ 3. PR + CI Green  │────│ 4. Test Site Verify │
│  (done)        │     │  (done)                │     │  (done)            │     │  (in progress)   │
└──────────────┘     └──────────────────────┘     └──────────────────┘     └──────────────────┘
                                                                        │
                                                                        ▼
                                                               ┌──────────────────┐
                                                               │ 5. Report + Handoff │
                                                               └──────────────────┘
```

## Current State: Step 4/5 — Test Site Verify

### Evidence
- SHA `8559d4b12d49e86be598920e8d40f623b32ac2be` 的 51 項相關測試通過，A→B→A 已可回版
- 隔離環境驗到重複部署時序：兩個執行者接到同一單 → 都查到「未完成」→ 都部署 → 假 2 次
- 測試站 `quota.jojoradar.com/control` 需要私人信箱登入

### Fix Logic
取得同環境執行權後、真正部署前，再核對同一 `release_id` 是否已完成；若已完成，只補記分

### Local Tests Created
- `online-park/test-site-race-condition.mjs` — 3 項測試
  - ✔ 同一 release_id：第二執行者部署前檢查，已完成則只補記分
  - ✔ 不同 release_id：各自部署
  - ✔ release_id null：正常部署
- `online-park/deploy-with-dedup.mjs` — 部署去重 wrapper
  - 取得鎖 → 檢查 release_id → 若已 active 只補記分 → 部署 → 釋鎖
  - 使用 execFileSync 安全執行命令

### Commits Pushed to main
- `16a2438` — test-site-race-condition.mjs
- `314b93d` — pstack-relay-state.md
- `7ba7bfa` — deploy-with-dedup.mjs

### Next Step
- [ ] 在測試站跑完整驗證（需測試站部署入口接受 release_id）
- [ ] 回報結果並接力下一步
- [ ] jojo-jj 獨立判定寫回同單後合併
