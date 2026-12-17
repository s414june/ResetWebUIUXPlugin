# Reset · 自訂網站後台

以 Chrome 擴充功能將各網站的 API 整合成各自的自訂管理系統。每個網域可建立一套管理系統，Vue SPA 自動管理系統中的多個頁面路由，使用者可直接修改匯入欄位的顯示名稱。

## 安裝

環境需求為 Node.js 20.19+ 或 22.12+。

```bash
npm install
npm run build
```

1. 開啟 Chrome 的 `chrome://extensions/`，啟用開發人員模式。
2. 選擇「載入未封裝項目」，載入本專案建置後的 `dist/` 資料夾。
3. 開啟要改造的網站，點選 Reset 擴充功能。

## 快速建立管理系統

1. 在 Reset 彈窗按下「開始偵測」。
2. 回到原網站，執行平常的查詢、新增、修改、刪除等操作。若要擷取網站載入時的請求，可在偵測中按下「重新整理網站」。
3. 再點選 Reset 彈窗，選取偵測到的 API，系統依 HTTP Method 自動辨識查詢、新增、完整更新、部分更新或刪除。
4. 選擇要匯入的頁面（首次匯入會自動建立管理系統）。預設採合併，亦可選擇取代，再按下「匯入並設定欄位名稱」。
5. 在設計器查看本次 API 真實回傳的預覽資料並修改欄位顯示名稱。若同一次偵測有其他 API，可按「再匯入 API」繼續設定目前頁面的操作。
6. 按下「儲存系統」，回原網站分頁開啟 Reset，點選已儲存的系統即可在新分頁操作。

目標網站由目前網站自動偵測並綁定，設計器中的目標網站為唯讀。擴充功能彈窗會依目前網域選擇對應管理系統，其他已建立系統也可從彈窗或設計器切換編輯。不同子網域分別建立管理系統，同一網域的路徑、通訊協定與連接埠不會各自建立新系統。執行 API 時需使用原先綁定的網站 Origin。新分頁使用左側可收合的漢堡選單。系統自動安排 `/page1`、`/page2` 等路由，使用者只要設定選單顯示名稱。每個頁面具備 CRUD 查詢、列表及新增修改表單。原網站分頁需保持開啟以提供 API 請求環境。

## 自動匯入內容

| HTTP Method | 自動用途 | 自動匯入 |
| --- | --- | --- |
| GET | 查詢 | Request Payload（網址查詢參數）建立查詢表單；Response 陣列建立資料表格 |
| GET | 查詢明細 | 偵測到符合請求識別值的單筆回應時，可匯入作為修改表單的資料來源 |
| POST | 新增 | Request Payload 建立新增表單 |
| PUT | 完整更新 | Request Payload 建立完整修改表單；保留未變更欄位值 |
| PATCH | 部分更新 | Request Payload 建立部分修改表單；只傳送有變更的欄位 |
| DELETE | 刪除 | 自動利用選中資料列的識別值及請求欄位 |

同一頁可以同時匯入 PUT 與 PATCH；資料列表會提供對應的完整修改與部分修改操作。

若原網站開啟修改畫面時會發送單筆 GET，請將偵測到的「查詢明細」匯入目前頁面。系統開啟修改表單時會自動取得該筆完整資料，保留原始空值及擷取到的請求資料型態。API 回傳 HTTP 錯誤時，操作畫面會顯示伺服器提供的驗證訊息。

查詢欄位自動使用本次 GET 的 Query 值作為預設值。偵測時有實際填值的查詢、新增和修改欄位會預設為必填，可在設計器個別調整。數字 0 與布林 false 視為已填值。

## Azure Translator 欄位翻譯

1. 將 `.env.example` 複製為 `.env`，填入 Azure Translator 的金鑰、區域和端點（目前預設區域為 `eastasia`）。
2. 執行 `npm run translator` 啟動本機翻譯服務，並保持服務執行。
3. 執行 `npm run build`，從 Chrome 擴充功能管理重新載入 `dist`。

匯入 API 時自動將英文欄位名稱翻成繁體中文，也可在個別查詢、表單、表格欄位的「進階設定」中按「重新翻譯欄位」。翻譯結果會保留於管理系統，使用者手動修改過的欄位名稱優先沿用。送往 Azure 的內容只有拆分後的欄位名稱，例如 `mobilePhone` 轉為 `mobile Phone`，查詢值、資料列及網站認證資訊均保留於原本的資料流程。

翻譯服務僅監聽本機，Azure 金鑰由後端讀取 `.env`，擴充功能的建置檔不包含金鑰。服務離線時仍可手動命名、儲存或使用管理系統。若需更改本機連接埠，可修改 `.env` 的 `TRANSLATOR_PORT` 後重新建置與啟動服務。

## 匯入及欄位設定

合併會保留同一端點先前偵測的欄位與自訂設定，補充新偵測的欄位；查詢的自動預設值採此次偵測內容。取代則以本次偵測的請求與回應欄位為準，舊有欄位設定仍保留，未使用的欄位隱藏。

偵測支援網站的 Fetch/XHR、JSON 及 URL encoded 表單；會自動辨識文字、數字、布林值、日期及多筆值。若列表回應為空，擷取不到資料列欄位，可先讓原網站查詢出資料再偵測。若 API 的識別值無法自動判斷，可以在頁面設定選擇資料列的辨識欄位，並在進階 API 設定調整網址。

API 偵測使用 Chrome Debugger Network API。Chrome 在偵測期間會顯示瀏覽器提示，使用者可隨時停止偵測。偵測從開始按鈕點擊後生效，停止或匯入時結束。偵測記錄暫存於瀏覽器工作階段，保存 HTTP method、端點路徑、欄位類型和結構；匯入後，選定 GET API 的查詢預設值與回應前最多五筆真實資料會隨管理系統保留在本機 Chrome 儲存空間，方便辨識欄位與預覽；認證類參數、Cookie 及密碼等資訊不會作為預設值或預覽內容。新增和修改的 Payload 只記錄欄位是否有實際填值，原始內容不作為表單預設。原請求的應用程式 Headers（如 Authorization）只暫存在 Chrome 的工作階段記憶體，限定原網站分頁與相同 API 使用，分頁關閉或擴充功能重載時清除。重新偵測相同 API 可更新認證，並沿用已設定的欄位名稱。

## 欄位顯示設定

- 所有欄位皆由 API Request／Response 匯入，欄位可個別隱藏，API 綁定與原有資料維持有效。
- 巢狀物件與陣列預設放在每筆資料的可展開明細。其中陣列會以內嵌表格呈現，可獨立勾選「優先查看」，讓指定欄位顯示於主表格。
- 編輯過的欄位顯示名稱會記憶於管理系統，後續匯入時優先比對相同完整欄位路徑；同名且無衝突時也會自動帶入名稱。
- 布林值預設顯示「是／否」。每個欄位的「進階設定」皆可勾選顯示民國年，可解析的日期值會轉換顯示；編輯日期時維持 API 原始日期表示法。

## 進階設定

設計器提供檢視 HTTP Method 與設定 API 的 URL、Headers、Body、Credentials 及回應路徑的功能。

例如目標網站為 `https://example.com`。

| 動作 | Method | URL |
| --- | --- | --- |
| 查詢 | GET | `/api/employees` |
| 新增 | POST | `/api/employees` |
| 完整更新 | PUT | `/api/employees/{{row.id}}` |
| 部分更新 | PATCH | `/api/employees/{{row.id}}` |
| 刪除 | DELETE | `/api/employees/{{row.id}}` |

若列表 API 回傳 `{"items":[{"id":123,"name":"王小姐"}]}`，回應陣列路徑為 `items`，表格欄位路徑為 `id` 以及 `name`。

新增或更新的 JSON Body 可在進階設定調整。PUT 送出完整 Payload，PATCH 會依資料變更篩選 Payload。

```json
{
  "id": "{{row.id}}",
  "name": "{{form.name}}"
}
```

| 變數 | 用途 |
| --- | --- |
| `{{form.name}}` | 目前表單欄位值 |
| `{{search.keyword}}` | 查詢條件 |
| `{{row.id}}` | 修改、刪除時的資料列 |
| `{{site.origin}}` | 目標網站 Origin |

相對 API URL 以原網站 Origin 為基準。請求透過原網站分頁執行，擷取時依原請求是否實際攜帶跨網域 Cookie 自動選擇 Credentials。跨 Origin API 可在開啟管理系統時授權該 API 網域；原網站的 GET 請求因網路或 CORS 限制無法讀取時，會嘗試使用已授權的擴充功能連線。寫入型請求失敗後不會自動重送，避免重複異動。

## 開發

```bash
npm run dev
npm test
npm run build
```

`npm run dev` 可預覽設計器；偵測功能及實際 API 操作需載入 Chrome 擴充功能。

- Vue 3、Vue Router 4（Hash History）。
- Vite 7、Chrome Manifest V3。
- Tailwind CSS 4 與官方 Vite 整合。
- Chrome activeTab、scripting、storage、debugger 權限；跨網域 API 在使用時請求該網域的個別存取權限。

### 固定主題色

| 色彩語意 | 色碼 |
| --- | --- |
| Primary | `#2563eb` |
| Success | `#15803d` |
| Warning | `#b45309` |
| Danger | `#dc2626` |

集中定義於 `src/styles.css` 的 Tailwind `@theme` 設定。

### 專案結構

```text
public/manifest.json          Chrome 擴充功能設定
src/
  background.js              API 網路偵測及暫存
  capture.js                 擷取的欄位結構及自動匯入
  replay.js                  API 網域權限與工作階段 Header 對應
  components/                設計器、執行頁面、共用元件
  crud.js                    CRUD 設定資料、驗證、API 請求
  field-labels.js             欄位顯示名稱記憶
  table.js                    巢狀表格分組與資料欄位顯示
  dates.js                    民國與西元日期轉換
  bridge.js                  新分頁與原網站分頁 API 通訊
  content.js                 原網站分頁的 API 請求處理器
  designer.js                設計器 SPA 進入點
  runtime.js                 CRUD SPA 進入點
  popup.js                   擴充功能彈出選單
  styles.css                 Tailwind CSS 主題
tests/                       CRUD 與擷取匯入單元測試
dist/                        建置完成的 Chrome 擴充功能
```
