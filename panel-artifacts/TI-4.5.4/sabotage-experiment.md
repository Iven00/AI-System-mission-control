# 破壞實驗（不提交破壞後的程式）

## 作法
暫存修改 `handshake-panel.tsx`：把

```ts
onModuleListRefresh: scheduleModuleListRefresh,
```

改成

```ts
onModuleListRefresh: () => {},
```

（不提交；實驗後還原。）

關閉 Panel「自動更新」（10 秒輪詢），只跑 AC Playwright 案例：

```bash
HANDSHAKE_SERVER_URL=http://127.0.0.1:<埠> MC_URL=http://127.0.0.1:3045 \
  pnpm exec vitest run src/components/panels/handshake/__tests__/handshake-sse-live.test.ts \
  -t "Panel 已連 SSE"
```

## 結果（2026-12-10）
| 狀態 | 結果 |
| --- | --- |
| 正常（有 `scheduleModuleListRefresh`） | AC **passed**；例：`appeared=true elapsed=4.05s` |
| 破壞（`onModuleListRefresh` 空函式） | AC **failed**；例：`appeared=false elapsed=15.19s` |

結論：AC 案例依賴 Panel 的 SSE→名單刷新接線；拿掉後在關閉輪詢時無法於 15 秒內看到 gamma。
