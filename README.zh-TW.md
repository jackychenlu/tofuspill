<div align="center">

<h1>tofuspill ⬜</h1>

<p align="center">
  <img src="https://img.shields.io/badge/%E5%8F%AF%E8%AE%80%E5%8F%96-CSV%20%C2%B7%20TSV%20%C2%B7%20JSON%20%C2%B7%20PO-b8302a?style=for-the-badge" alt="可讀取: CSV · TSV · JSON · PO">
  <img src="https://img.shields.io/badge/%E5%9F%B7%E8%A1%8C-%E5%85%A8%E7%A8%8B%E9%9B%A2%E7%B7%9A-2f6f8f?style=for-the-badge" alt="執行: 全程離線">
  <img src="https://img.shields.io/badge/node-22%2B-339933?style=for-the-badge" alt="node: 22+">
  <img src="https://img.shields.io/badge/%E6%8E%88%E6%AC%8A-MIT-30363d?style=for-the-badge" alt="授權: MIT">
</p>

<h3><a href="README.md">English</a> | 繁體中文</h3>

用你遊戲裡<b>真正的字型</b>，把每一句翻譯都排一次，<br>
在玩家看到之前先找出會壞的地方。

<br>

![五段文字畫在各自的文字框裡：缺字是紅色方塊，超出框的部分是紅底，錯誤的斷行旁邊有紅線](docs/report.png)

</div>

## 功能特色 🎯

- [x] **缺字**：字型畫不出來的字，也就是俗稱豆腐的空方塊
- [x] **超出文字框**：文字比框寬或比框高，並告訴你縮到幾號字才放得下
- [x] **斷行錯誤**：行首出現「。」、行尾留下「「」、單字被切斷，或法文的「!」自己掉到下一行
- [x] **列出需要的每一個字**，可以交給 TextMesh Pro 或縮小字型檔的工具
- [x] **圖片報告**，就是一個 HTML 頁面
- [x] **從 Godot 4 匯出文字框大小**，不用自己填
- [x] **GitHub Action** 會標出有問題的那一行，並讓建置失敗

## 畫面 📺

這個 repo 附的範例，在終端機裡：

![npm run example 在 45 段文字裡列出六個問題，每個都有檔案、行號和原因](docs/run.png)

以及它的報告，可以依語言和檢查項目篩選：

![報告頁面：六張卡片，文字畫在各自的框裡，問題用紅字標出](docs/report-page.png)

終端機和報告的文字目前只有英文。

## 環境需求 📦

| 需要 | 用途 |
| :-- | :-- |
| Node 22 以上 | 全部功能 |
| TTF、OTF 或 TTC 字型 | 量文字大小 |
| CSV、TSV、JSON 或 PO 翻譯檔 | 要檢查的文字 |
| Godot 4 | 只有要匯出文字框大小時才需要 |

## 快速開始 🚀

```
git clone https://github.com/jackychenlu/tofuspill
cd tofuspill
npm install
npm run example
```

範例會找到六個問題，所以結束代碼是 1。打開 `example/report.html` 就能看到。這些問題是真的：那套日文點陣字型確實沒有「你」「檔」「嗎」。

## 運作方式 🧭

```mermaid
flowchart LR
    T["翻譯檔"] --> L["照引擎的方式<br>排好每一段文字"]
    F["你的字型"] --> L
    B["文字框大小"] --> L
    L --> C{"檢查"}
    C --> M["缺字"]
    C --> O["超出文字框"]
    C --> K["斷行錯誤"]
    M --> R["終端機、report.html、<br>給建置用的結束代碼"]
    O --> R
    K --> R
```

沒有文字框大小時，還是可以找缺字。

## 不用設定，先找缺字 🔤

指定字型和翻譯檔，就知道字型少了哪些字：

```
$ node bin/tofuspill.js --font example/fonts/DotGothic16-Regular.ttf example/text/menu.csv --lang en,zh-TW,ja --chars chars

example/text/menu.csv:6  dialog.quit  (zh-TW)
  missing-glyph: no glyph for 你 U+4F60, 檔 U+6A94, 嗎 U+55CE

15 texts checked, 1 with problems. Only missing glyphs were looked for.
Missing in zh-TW: 你嗎檔
Characters: chars/DotGothic16-Regular.txt (151)
```

- 再寫一次 `--font`，就是前一個字型沒有這個字時的備用字型。
- `--chars` 會寫出每個字型要畫的所有字，也包含一般的英數字和符號。可以直接貼進 TextMesh Pro 的 Font Asset Creator，或交給縮小字型檔的工具。搭配設定檔也能用。
- `--atlas "Font SDF.asset"` 會用你實際放進圖集的字來檢查。可以讀存成文字格式的 TextMesh Pro 字型資源、BMFont 的 `.fnt`，或直接列出字的 `.txt`。動態圖集會在遊戲執行時自己加字，所以只看字型本身。

阿拉伯文、印地文這類會連寫的文字，清單裡是單獨的字母，不包含某些外掛要求放進圖集的連寫字形。

## 找出放不下的文字 📏

這要先知道文字框多大。寫一個 `tofuspill.json`，再執行 `node path/to/tofuspill/bin/tofuspill.js tofuspill.json --report report.html`。其他選項請看 `--help`。

## 設定 🔧

```json
{
  "translations": ["text/menu.csv", "text/{lang}/*.po"],
  "source": "en",
  "samples": { "{count}": 125 },
  "fonts": {
    "pixel": { "*": ["Latin.ttf", "Japanese.ttf"], "th": "Thai.ttf" }
  },
  "defaults": { "font": "pixel", "size": 16 },
  "boxes": [
    { "match": "menu.*", "width": 160, "lines": 1, "wrap": "none" },
    { "key": "dialog.quit", "width": 400, "height": 88, "langs": { "de": { "size": 14 } } }
  ]
}
```

路徑從設定檔的位置算起。字型寫成清單時就是備用順序：由第一個有這個字的字型來畫。

| 文字框設定 | 意思 |
| :-- | :-- |
| `key`、`match` | 哪些文字放進這個框，`match` 可以用 `*` |
| `width`、`height`、`lines` | 可用的空間，沒有限制的就不寫 |
| `size`、`lineGap`、`lineHeight` | 字級、行與行之間多加的距離，或固定行高 |
| `wrap` | 你的引擎怎麼斷行，見下表 |
| `breakWords` | 引擎會切開比框還寬的單字時，設為 `true` |
| `engine` | `"godot"` 會照 Godot 自己的習慣排 |
| `markup` | `"html"` 或 `"bbcode"`，量之前先拿掉標籤 |
| `langs` | 某個語言用不同的設定 |

| `wrap` | 哪裡可以換行 |
| :-- | :-- |
| `unicode`（預設） | Unicode 規則允許的地方，泰文、寮文、高棉文和緬甸文用字典斷詞 |
| `cjk` | 空格處，以及任何中日韓文字的前後，不管標點規則 |
| `spaces` | 只在空格 |
| `any` | 任何地方 |
| `none` | 不換行 |

最外層還可以寫：`samples` 用來填入變數，`allowLineStart` 列出你能接受放在行首的字，例如 `"ー"`，`ignore` 用來略過已知問題：`[{ "key": "menu.*", "lang": "fr", "check": "overflow", "why": "..." }]`。

字型可以在 `"file"` 旁邊加上 `"atlas"`，例如 `{ "file": "Font.ttf", "atlas": "Font SDF.asset" }`。可變字型可以寫成 `{ "file": "Font.ttf", "axes": { "wght": 700 } }`，TTC 則加上 `index`。

## 取得文字框大小 📐

**Godot 4（用 4.5 測過）：** 把 `exporters/godot/export_boxes.gd` 複製到專案裡，然後執行

```
godot --headless --path . -s export_boxes.gd -- boxes.json
```

它會打開你的場景，所以場景裡的程式也會執行。它會寫出每個 Label、Button 和 RichTextLabel 的大小、字型和換行方式，並把元件裡的文字當成翻譯鍵。接著設定 `"boxes": ["boxes.json"]` 就可以了。放在容器裡的元件可能會跟著文字變大，請確認匯出的大小真的是你能用的空間。

**其他引擎：** 目前要自己填大小。

## GitHub Action 🤖

```yaml
- uses: actions/checkout@v5
- uses: jackychenlu/tofuspill@main
  with:
    config: tofuspill.json
```

它會標出有問題的那一行，在執行頁面放一張表，並把圖片報告存成附件。其他輸入有 `lang`、`fail-on`、`report`、`artifact`。它會把這個工作的 Node 設成 24 版。

## 由右到左的文字和複雜文字 🌍

字形由 [HarfBuzz](https://github.com/harfbuzz/harfbuzz) 處理，很多引擎和瀏覽器也用它；混合文字的順序照 Unicode 雙向規則。所以阿拉伯文的連寫和印地文的合字，都是用連好之後的樣子來量。

- **和 Godot 比對過：** 阿拉伯文、印地文、泰文。
- **沒有和任何引擎比對：** 希伯來文、孟加拉文、坦米爾文、高棉文、緬甸文，以及其他文字。
- **不會處理連寫的引擎：** 例如 Unity 的 TextMesh Pro 可能需要外掛才能連寫阿拉伯文。這個工具顯示的是連好的結果，不會提醒你少裝外掛。
- **直排文字：** 不支援。

## 怎麼驗證 ✅

`npm test` 會拿結果和這個工具以外的來源比對。

- **Godot 4.5：** 10 種語言、130 種排法，關閉字型微調。130 種的斷行位置和 Label 高度全部相同。寬度相差在一兩個像素內，因為字被換到下一行時，Godot 會保留它和前一個字的字距調整。
- **字型檔：** 寬度、行高和缺字，都和直接從字型檔讀出的資料比對。
- **字型圖集：** 從公開套件裡的 15 個 TextMesh Pro 字型資源和 1 個 BMFont 檔讀出的字數，和檔案裡的字數相同。沒有在 Unity 裡面驗證過。
- **Godot 匯出程式：** 把 `GODOT` 設成 Godot 的路徑時，會用真的 Godot 在小專案上執行。

Godot 預設的字型微調會把每個字的寬度取成整數像素，130 種排法裡有 10 種因此斷在不同的位置。請多留幾個像素。

還沒有驗證的：

- 還沒有真人把它用在自己的遊戲上。這份說明的第一張圖是用 SVG 程式把報告的輸出畫出來的，報告頁面則在 Linux 的 Chromium 158 打開過一次。
- Action 裡的指令執行過，但沒有在 GitHub 的機器上跑過。
- 沒有和 Unity、Unreal、Phaser 或瀏覽器比對過。

## 限制 ⚠️

- 排版要用 TTF、OTF 或 TTC，只有圖集不夠，也不能讀 WOFF。
- 外框、陰影、字距設定、模擬粗體和文字裡的圖片都不會量。
- 豐富文字裡加粗或改變大小的部分，仍用文字框的一般字型來量。
- 彩色表情符號會算成有這個字，但報告畫不出來。
- 不屬於任何文字框的文字會列出數量，但不會檢查。

## 常見問題 🤔

### ❓ 每一段都超出一兩個像素

每種引擎把字寬取成整數像素的方式不同。文字框大小請多留幾個像素。

### ❓ 它一直提醒我能接受的問題

單一段文字用 `ignore` 略過，能放在行首的字寫進 `allowLineStart`，兩者都在[設定](#設定-)裡。

### ❓ 我的字型是 WOFF

請先轉成 TTF 或 OTF，或使用原本的字型檔。

## 授權 📝

MIT。字型有自己的授權，見 [example/fonts](example/fonts/README.md)。
