# 論語模擬器：君子養成記｜素材庫

陽明高中國文科 江和育

本倉庫只放遊戲用的公開素材，不含任何學生資料。

| 資料夾 | 內容 | 來源與授權 |
|---|---|---|
| scenes/ | 15 張事件背景插畫（L01–L16，`_s` 為手機小圖） | AI 生成，江和育提供 |
| characters/ | 13 個會動的角色（Idle/Walk/Run/Victory/Defeat/SitDown） | Quaternius Ultimate Animated Character Pack，CC0 |
| models/commercial/ | 商店、街區建築 | Kenney City Kit (Commercial)，CC0 |
| models/suburban/ | 住宅、社區建築 | Kenney City Kit (Suburban)，CC0 |
| models/nature/ | 樹、石、花草、小徑 | Kenney Nature Kit，CC0 |

讀取網址：`https://cdn.jsdelivr.net/gh/hugh4086-glitch/lunyu-game-assets@main/<路徑>`

## 討海人：黑潮圖鑑（`ocean/`）

海洋文化教學遊戲。架構與論語模擬器相同：老師只要貼 `ocean/Code.gs` 到 Apps Script，網頁由 GAS 從本倉庫讀取。

| 檔案 | 內容 |
|---|---|
| ocean/Index.html | 學生遊戲頁（像素風） |
| ocean/Teacher.html | 教師看板（網址加 `?page=teacher`） |
| ocean/content.json | 魚種、台詞、書籍的預設內容；`setup()` 會寫進試算表，之後以試算表為準 |
| ocean/Code.gs | Apps Script 後台程式（備份用，實際使用時貼進 Apps Script） |

圖鑑照片在玩家瀏覽器中即時取自 Wikipedia／Wikimedia Commons，卡片上附作者與授權連結。
