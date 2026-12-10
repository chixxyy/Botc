# 血染鐘樓 — 說書人魔典輔助工具

以 **Vue 3 + TypeScript + Pinia + Tailwind CSS + Vite** 建置的《血染鐘樓》三大基礎劇本說書人輔助工具，支援桌機與 iPhone 手機單手操作。


- 線上版：https://botc-grimoire.vercel.app

## 支援劇本（共 72 角色，全面中文化）

- **暗流湧動（Trouble Brewing）**：22 角色（[src/data/troubleBrewing.ts](src/data/troubleBrewing.ts)）
- **夢殞春宵（Sects & Violets）**：25 角色（[src/data/sectsAndViolets.ts](src/data/sectsAndViolets.ts)）
- **黯月初升（Bad Moon Rising）**：25 角色（[src/data/badMoonRising.ts](src/data/badMoonRising.ts)）


## 核心功能與防呆設計

- **7–15 人名單與依序盲抽**：
  - 自動阻擋重複玩家名稱，發牌後鎖定劇本不可更改。
  - 依官方配比（含男爵 +2 外來者修正）洗牌抽籤；酒鬼／瘋子僅顯示假身份。
  - 抽籤中鎖定說書人工具列，最後一位抽完顯示防窺交接畫面。
- **首夜自動化輔助**：
  - 自動產出 **3 個惡魔偽裝身份**（已避開酒鬼／瘋子假身份）。
  - 場上有占卜師時自動配置 **紅鯡魚** 標記（亦支援手動一鍵補設）。
  - 有「間諜」在場時顯示專屬 **間諜只讀魔典** 按鈕（含中毒／醉酒警示與唯讀鎖定）。
- **魔典狀態機與黎明結算**（[src/stores/gameStore.ts](src/stores/gameStore.ts)）：
  - 支援獨立陣營、真死／假死（殭屍）、15 種自動過期標記（`至黃昏`／`至黎明`／`永久`）。
  - 夜間死亡佇列防止重複加入，黎明統一結算免死與連動規則（僧侶、旅店老闆、水手、士兵、弄臣、茶藝師、刺客、祖母陪葬）。
  - 自動彈出 **說書人公開宣讀視窗**（公開台詞與內部判定原因分離，避免爆雷）。
- **防呆資訊計算器**（[src/utils/infoHelper.ts](src/utils/infoHelper.ts)）：
  - 自動檢查中毒、醉酒、瘋狂與渦流全局規則，計算資訊型角色合法提示，並顯示玩家身上所有標記的具體效果說明。
- **操作回溯與本機存檔**：支援 100 步操作復原，並自動同步至 `localStorage`。
- **iPhone RWD 最佳化**：3 欄精簡座位格（藍／紅區分陣營）、點擊開啟底部操作抽屜、底部 4 分頁導覽列與單一原生捲動視窗。

## 開發與部署

```bash
npm install
npm run dev        # 啟動開發伺服器（加 -- --host 可供手機區網連線）
npm run typecheck  # TypeScript 型別檢查 (vue-tsc --noEmit)
npm run build      # 型別檢查並打包正式版本
```

## 專案結構

```text
public/
└── grimoire.svg               # 古書網頁圖示
src/
├── types/game.ts              # 玩家、角色、標記、佇列、公告與快照型別
├── data/
│   ├── troubleBrewing.ts      # 暗流湧動 22 角色
│   ├── sectsAndViolets.ts     # 夢殞春宵 25 角色
│   ├── badMoonRising.ts       # 黯月初升 25 角色
│   └── scripts.ts             # 劇本註冊表與人數配比表
├── utils/infoHelper.ts        # InfoHelper 純函式與標記效果對照表
├── stores/gameStore.ts        # Pinia 核心狀態機、Undo 與 localStorage 持久化
└── App.vue                    # 說書人魔典、抽籤與手機版抽屜介面
```
