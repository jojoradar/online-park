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
│  (done)        │     │  (in progress)         │     │  (pending)         │     │  (pending)         │
└──────────────┘     └──────────────────────┘     └──────────────────┘     └──────────────────┘
                                                                        │
                                                                        ▼
                                                               ┌──────────────────┐
                                                               │ 5. Report + Handoff │
                                                               └──────────────────┘
```

## Current State: Step 2/5 — Fix + Test Locally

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
- Commit: `16a2438` → pushed to `main`

### Next Step
- [ ] 把去重邏輯寫入測試站部署入口
- [ ] 測試站跑完整驗證
- [ ] 回報結果並接力下一步
