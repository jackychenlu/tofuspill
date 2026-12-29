<div align="center">

<h1>tofuspill ⬜</h1>

<p align="center">
  <img src="https://img.shields.io/badge/reads-CSV%20%C2%B7%20TSV%20%C2%B7%20JSON%20%C2%B7%20PO-b8302a?style=for-the-badge" alt="reads: CSV · TSV · JSON · PO">
  <img src="https://img.shields.io/badge/runs-offline-2f6f8f?style=for-the-badge" alt="runs: offline">
  <img src="https://img.shields.io/badge/node-22%2B-339933?style=for-the-badge" alt="node: 22+">
  <img src="https://img.shields.io/badge/license-MIT-30363d?style=for-the-badge" alt="license: MIT">
</p>

<h3>English | <a href="README.zh-TW.md">繁體中文</a></h3>

Lays out every translation of your game with <b>your real fonts</b>,<br>
and shows what breaks before a player sees it.

<br>

![Five texts drawn in their boxes: missing characters as red squares, text past the box shaded red, bad line breaks marked with a red bar](docs/report.png)

</div>

## Features 🎯

- [x] **Missing glyphs:** characters your font cannot draw, the empty squares known as tofu
- [x] **Overflow:** text wider or taller than its box, with the largest font size that would fit
- [x] **Bad line breaks:** a line that starts with 。 or ends with 「, a cut word, a lone "!" in French
- [x] **A list of every character you need**, ready for TextMesh Pro or a font subsetter
- [x] **A picture report** in one HTML page
- [x] **Box sizes exported from Godot 4**, so you don't have to type them
- [x] **A GitHub Action** that marks the lines at fault and fails the build

## What it looks like 📺

The example in this repository, in the terminal:

![npm run example lists six problems in 45 texts, each with the file, the line and the reason](docs/run.png)

And its report, where you can filter by language and by check:

![The report page: six cards, each with the text drawn in its box and the problem in red](docs/report-page.png)

## Requirements 📦

| You need | For |
| :-- | :-- |
| Node 22 or newer | Everything |
| Your fonts as TTF, OTF or TTC | Measuring the text |
| Your translations as CSV, TSV, JSON or PO | The texts |
| Godot 4 | Only if you want to export the box sizes |

## Quick start 🚀

```
git clone https://github.com/jackychenlu/tofuspill
cd tofuspill
npm install
npm run example
```

The example ends with exit code 1, because it finds six problems. Open `example/report.html` to see them. They are real: that Japanese pixel font has no 你, 檔 or 嗎.

## How it works 🧭

```mermaid
flowchart LR
    T["Translations"] --> L["Lay out every text<br>like the engine would"]
    F["Your fonts"] --> L
    B["Box sizes"] --> L
    L --> C{"Check"}
    C --> M["Missing glyphs"]
    C --> O["Overflow"]
    C --> K["Bad line breaks"]
    M --> R["Terminal, report.html,<br>exit code for your build"]
    O --> R
    K --> R
```

Without box sizes it can still find the missing characters.

## Missing characters, without settings 🔤

Name your font and your translations, and you know which characters the font lacks:

```
$ node bin/tofuspill.js --font example/fonts/DotGothic16-Regular.ttf example/text/menu.csv --lang en,zh-TW,ja --chars chars

example/text/menu.csv:6  dialog.quit  (zh-TW)
  missing-glyph: no glyph for 你 U+4F60, 檔 U+6A94, 嗎 U+55CE

15 texts checked, 1 with problems. Only missing glyphs were looked for.
Missing in zh-TW: 你嗎檔
Characters: chars/DotGothic16-Regular.txt (151)
```

- `--font` a second time gives the font to fall back on.
- `--chars` writes the characters that each font has to draw, printable ASCII included. Paste the file into TextMesh Pro's Font Asset Creator, or give it to a font subsetter. It works with a settings file too.
- `--atlas "Font SDF.asset"` checks against the characters you really packed. It reads a TextMesh Pro font asset saved as text, a BMFont `.fnt`, or a `.txt` with the characters. A dynamic atlas adds characters while the game runs, so there only the font counts.

For Arabic, Hindi and other joined scripts the list has the letters, not the joined shapes that some plugins want in the atlas.

## Text that does not fit 📏

This needs to know your boxes. Write a `tofuspill.json` and run `node path/to/tofuspill/bin/tofuspill.js tofuspill.json --report report.html`. Add `--help` for the other options.

## Settings 🔧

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

Paths start from the settings file. A list of fonts is a fallback list: the first font that has the character draws it.

| Box setting | Meaning |
| :-- | :-- |
| `key`, `match` | The texts that go in the box. `match` takes `*` |
| `width`, `height`, `lines` | The room there is. Leave out what has no limit |
| `size`, `lineGap`, `lineHeight` | Font size, extra space between lines, or a fixed line height |
| `wrap` | How your engine breaks lines, see below |
| `breakWords` | `true` when your engine cuts a word that is wider than the box |
| `engine` | `"godot"` copies Godot's own habits |
| `markup` | `"html"` or `"bbcode"` removes tags before measuring |
| `langs` | Different settings for one language |

| `wrap` | A line may break |
| :-- | :-- |
| `unicode` (default) | Where the Unicode rules allow it, with a dictionary for Thai, Lao, Khmer and Burmese |
| `cjk` | At spaces and beside any Chinese, Japanese or Korean character, with no rules |
| `spaces` | Only at spaces |
| `any` | Anywhere |
| `none` | Never |

At the top level, `samples` fills placeholders, `allowLineStart` lists characters you accept at the start of a line, such as `"ー"`, and `ignore` skips known problems: `[{ "key": "menu.*", "lang": "fr", "check": "overflow", "why": "..." }]`.

A font can have an `"atlas"` beside its `"file"`, as in `{ "file": "Font.ttf", "atlas": "Font SDF.asset" }`. It can also be `{ "file": "Font.ttf", "axes": { "wght": 700 } }` for a variable font, or have an `index` for a TTC.

## Getting the box sizes 📐

**Godot 4 (tested with 4.5):** copy `exporters/godot/export_boxes.gd` into your project and run

```
godot --headless --path . -s export_boxes.gd -- boxes.json
```

It opens your scenes, so their scripts run. It writes the size, font and wrapping of every Label, Button and RichTextLabel, with the text typed in the control as the key. Then use `"boxes": ["boxes.json"]`. A control inside a container can grow with its text, so check that the exported size is the room you really have.

**Other engines:** type the sizes in by hand for now.

## GitHub Action 🤖

```yaml
- uses: actions/checkout@v5
- uses: jackychenlu/tofuspill@main
  with:
    config: tofuspill.json
```

It marks the lines at fault, puts a table on the run's page and keeps the picture report as an artifact. Other inputs: `lang`, `fail-on`, `report`, `artifact`. It sets the job's Node to version 24.

## Right-to-left and complex scripts 🌍

Shaping is done by [HarfBuzz](https://github.com/harfbuzz/harfbuzz), which many engines and browsers use, and the order of mixed text follows the Unicode bidirectional rules. Joined Arabic letters and Hindi conjuncts are therefore measured as joined.

- **Compared with Godot:** Arabic, Hindi and Thai.
- **Not compared with any engine:** Hebrew, Bengali, Tamil, Khmer, Burmese and the rest.
- **An engine that does not join letters:** Unity with TextMesh Pro, for example, may need a plugin for Arabic. This tool shows the joined result, so it will not warn you that the plugin is missing.
- **Vertical text:** not supported.

## How it is checked ✅

`npm test` compares the results with sources outside this tool.

- **Godot 4.5:** 130 layouts in 10 languages, with hinting off. All 130 have the same line breaks and the same Label height. Widths agree to within a pixel or two, because Godot keeps the kerning with a letter that moved to the next line.
- **The font files:** widths, line heights and missing characters are compared with the tables read straight from the font.
- **Font atlases:** the number of characters read from 15 TextMesh Pro assets in public packages and one BMFont file is the number they hold. No check was made inside Unity.
- **The Godot exporter:** run on a small project with the real Godot, when `GODOT` is set to its path.

With Godot's default hinting, letters are rounded to whole pixels, and 10 of the 130 layouts broke in a different place. Leave a few pixels to spare.

Not checked:

- No person has used this tool on a game yet. The first picture in this README was drawn from the report's own output by an SVG program. The report page was opened once, in headless Chromium 158 on Linux.
- The Action's commands were run, but not on a GitHub runner.
- No result was compared with Unity, Unreal, Phaser or a browser.

## Limits ⚠️

- Text is laid out with a TTF, OTF or TTC. An atlas alone is not enough, and WOFF cannot be read.
- Outlines, shadows, letter spacing, fake bold and pictures inside text are not measured.
- Bold or resized parts of a rich text are measured in the box's normal font.
- A colour emoji counts as present, but the report cannot draw it.
- Texts that belong to no box are counted and listed, not checked.

## Questions 🤔

### ❓ Everything overflows by a pixel or two

Engines round letters to whole pixels in their own way. Leave a few pixels to spare in the box size.

### ❓ It complains about something I accept

Use `ignore` for single texts, or `allowLineStart` for characters that may start a line. Both are in [Settings](#settings-).

### ❓ My font is a WOFF

Convert it to TTF or OTF first, or use the file it was made from.

## License 📝

MIT. The fonts have their own licence, see [example/fonts](example/fonts/README.md).
