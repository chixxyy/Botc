# 血染鐘樓 — 說書人魔典輔助工具

以 **Vue 3 + TypeScript + Pinia + Tailwind CSS + Vite** 建置的《血染鐘樓》三大基礎劇本說書人輔助工具。

## 支援劇本
- **暗流湧動（Trouble Brewing）**：22 角色（[src/data/troubleBrewing.ts](src/data/troubleBrewing.ts)）
- **夢殞春宵（Sects & Violets）**：25 角色（[src/data/sectsAndViolets.ts](src/data/sectsAndViolets.ts)）
- **黯月初升（Bad Moon Rising）**：25 角色（[src/data/badMoonRising.ts](src/data/badMoonRising.ts)）

## 核心功能
- **7–15 人依序盲抽與防窺交接**：輸入玩家名單後依官方人數配比（含男爵 +2 外來者修正）洗牌抽籤；酒鬼／瘋子僅顯示假身份；最後一位抽完顯示交還說書人鎖定畫面。
- **高階狀態模型**：支援獨立陣營 `alignment`、真死／假死（`isAlive` / `apparentAlive`）與自動過期標記（`NEXT_DUSK` / `NEXT_DAWN` / `PERMANENT`）。
- **夜間死亡緩衝佇列（`pendingNightDeaths`）**：黎明統一結算免死與連動規則（僧侶／旅店老闆保護、水手、士兵、弄臣、茶藝師、刺客破防、殭屍首次假死、祖母陪葬）。
- **InfoHelper 防呆計算器**（[src/utils/infoHelper.ts](src/utils/infoHelper.ts)）：自動檢查中毒、醉酒、瘋狂與渦流全局規則，並計算資訊型角色合法提示。
- **操作回溯與本機存檔**（[src/stores/gameStore.ts](src/stores/gameStore.ts)）：關鍵動作自動保存快照（最多 50 步）支援一鍵復原，並自動同步至 `localStorage`。

## 開發與執行

```bash
npm install
npm run dev        # 啟動開發伺服器
npm run typecheck  # TypeScript 型別檢查 (vue-tsc --noEmit)
npm run build      # 型別檢查並打包正式版本
```

## 專案結構

```text
src/
├── types/game.ts              # 玩家、角色、狀態標記、快照與佇列型別
├── data/
│   ├── troubleBrewing.ts      # 暗流湧動 22 角色
│   ├── sectsAndViolets.ts     # 夢殞春宵 25 角色
│   ├── badMoonRising.ts       # 黯月初升 25 角色
│   └── scripts.ts             # 劇本註冊表與人數配比表
├── utils/infoHelper.ts        # InfoHelper 純函式計算器
├── stores/gameStore.ts        # Pinia 核心狀態機、Undo 與 localStorage 持久化
└── App.vue                    # 說書人魔典與抽籤介面
```
