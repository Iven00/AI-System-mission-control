# TI-4.5.4 驗收產物與重跑說明

## 檔案

| 檔案 | 說明 |
| --- | --- |
| `reproduce-ac.mjs` | Playwright 重跑腳本（真實 Panel＋真實交握，關閉 10 秒輪詢） |
| `01-before-*.png` / `02-after-*.png` | 同一 gamma 序列、註冊前後截圖 |
| `ac-result.json` | 最近一次重跑時序與結果 |
| `sse-event-samples.json` | 真實 SSE JSON 與轉接輸出樣本 |
| `sabotage-experiment.md` | 破壞實驗紀錄（拿掉 `scheduleModuleListRefresh` 後 AC 應失敗） |

## 環境變數

| 變數 | 預設 | 說明 |
| --- | --- | --- |
| `HANDSHAKE_SERVER_URL` | `http://127.0.0.1:18765` | 本機交握（每次驗收請全新啟動） |
| `MC_URL` | `http://127.0.0.1:3045` | Panel |
| `MC_USERNAME` / `MC_PASSWORD` | `admin` / `temp-pass-ti454` | 本機臨時帳密，勿提交真實憑證 |
| `OUT_DIR` | 本目錄 | 截圖輸出 |
| `TIMING_RUNS` | `3` | 連續量測次數 |

## 啟動交握（全新）

資料夾名稱必須是 `handshake`：

```bash
# 假設 clone 到 /tmp/parent/handshake 且 checkout origin/main
PYTHONPATH=/tmp/parent HANDSHAKE_API_PORT=18765 PYTHONDONTWRITEBYTECODE=1 \
  python3 -c 'from handshake.api.server import run_server; run_server()'
```

## 啟動 Panel

```bash
MISSION_CONTROL_DATA_DIR=/tmp/mc-ti454 \
HANDSHAKE_SERVER_URL=http://127.0.0.1:18765 \
AUTH_USER=admin AUTH_PASS='temp-pass-ti454' AUTH_SECRET='temp-secret-ti454' \
NEXT_PUBLIC_GATEWAY_OPTIONAL=true PORT=3045 \
pnpm dev
```

## 重跑畫面 AC＋截圖

在 **Panel repo 根目錄**：

```bash
MC_URL=http://127.0.0.1:3045 \
HANDSHAKE_SERVER_URL=http://127.0.0.1:18765 \
MC_USERNAME=admin MC_PASSWORD='temp-pass-ti454' \
node panel-artifacts/TI-4.5.4/reproduce-ac.mjs
```

## 重跑 vitest（含 Playwright AC）

```bash
HANDSHAKE_SERVER_URL=http://127.0.0.1:18765 \
MC_URL=http://127.0.0.1:3045 \
MC_USERNAME=admin MC_PASSWORD='temp-pass-ti454' \
pnpm exec vitest run src/components/panels/handshake/__tests__/handshake-sse-live.test.ts
```

伺服器或 Panel／Chromium 不可用時案例會 **skip**（不算 passed）。
