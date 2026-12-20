# AI が使って実装しやすい API

**結論:** 「名前を export すれば間違えにくい」が効くのは、存在しない名前を書く間違い（E1）だけで、それも型検査を走らせたときに限る。hizuke に固有で大きいのは、値の意味の取り違え（E2）と、似たライブラリの語彙からの推測（E4）。Vercel の 2 つの SDK（AI SDK・UI SDK）から取り入れるものは、どの間違いを防ぐかで選ぶ。

調べた日: 2026-12-20。「確認済み」は一次の出典か実物（npm の tarball）を読んだもの。「要約のみ」は abstract や検索の要約しか読んでいないもの。

## 目的: 防ぎたいエージェントの間違い

CLI のエージェント（Claude Code など）にはエディタの補完が出ない。効くのは、型検査のエラーと、エージェントが読みに行く `.d.ts`・JSDoc・同梱の文書。

| # | 間違い | 例 | 型で捕まるか | 防ぐもの |
| -- | -- | -- | -- | -- |
| E1 | 存在しない名前を書く | `preset: "spreadsheet"`、`gridPreset()` | 捕まる（型検査を走らせたとき） | export した名前。union 型の文字列 |
| E2 | 名前は正しいが値の意味を取り違える | フォームで `unresolvedEnter: "pass"` を書き、読めない値のまま送信される | 捕まらない | 場面から値を選ぶ表。場面の関数。省略させない（必須にする） |
| E3 | 記憶にある古い版の API を書く | v6 の `stepCountIs` を v7 で書く | 名前が消えていれば捕まる | 版と一致する文書の同梱 |
| E4 | 似たライブラリの語彙で推測する | `menuTrigger`・`stateReducer` を、あるものとして書く | 名前が無ければ捕まる | 隣のライブラリと同じ語彙。同梱の文書を読ませる |
| E5 | 安定でないものに頼る | 変わりうる値に依存したまま版を上げる | 捕まらない | 名前の印（`experimental_`）・`@experimental` |
| E6 | 用意された部品を使わず、下の層で作り直す | 場面の関数があるのに軸を手で並べ、1 つ書き漏らす | 捕まらない | skill の決まり（UI SDK の「出しているものを手で作らない」） |

hizuke はまだ世に出ていないので、モデルの記憶に hizuke は無い。当分 E3 は起きず、E4 が主になる（推測）。

## 取り入れるものと、その意図

| 取り入れるもの | 出どころでの目的 | hizuke で防ぐ間違い | 根拠 |
| -- | -- | -- | -- |
| 値を返す export 関数 | 組み合わせ・引数・tree-shake（AI SDK `isStepCount()`） | E1。引数を足しても破壊的変更にならない | E1 を型が捕まえるのは確か |
| 呼ぶ側の指定が勝つ | 上書きの規則を 1 つにする（AI SDK `defaultSettingsMiddleware`、UI SDK の `modal` は preset に勝つ） | 新しい概念を覚えさせない | 規則。実測なし |
| 名前・JSDoc の安定の印 | 安定かを識別子に載せる（AI SDK `experimental_`、UI SDK `@experimental`） | E5 | 識別子に載るので文書を読まずに分かる |
| 版と一致する文書と skill の同梱 | 古い記憶で書かれるのを防ぐ（両 SDK） | E3・E4 | 両 SDK が実際に入れている。効果の数値は無い |
| 部品を選ぶ表（UI SDK の「Use It For」） | 場面から部品を選ばせる | E2・E6 | UI SDK の skill の決まり |
| 「出しているものを手で作らない」の決まり | 下の層での作り直しを防ぐ（UI SDK） | E6 | UI SDK の skill の決まり |
| 実装を `ChatTransport` のように渡す | 入出力を差し替える（AI SDK） | — | `DateResolver`（層 4）は同じ形 |

## AI SDK（`ai` 7.1.15）

| 事実 | 確度 | 出典 |
| -- | -- | -- |
| 最新は 7.1.15。v6・v5 も別の dist-tag で保守している | 確認済み（npm） | `npm view ai dist-tags` |
| パッケージに `docs/`・`skills/`・`src/` を同梱する | 確認済み（`npm pack` の中身） | npm の `ai@7.1.15` |
| `skills/ai-sdk/SKILL.md` は、記憶で書かずに同梱の文書を読むよう指示する | 確認済み | github.com/vercel/ai `skills/ai-sdk/SKILL.md` |
| 層は `@ai-sdk/provider`（仕様の型）→ `@ai-sdk/provider-utils` → `ai`。UI は `@ai-sdk/react` などに分かれる。v7 でブラウザ向けを `ai/ui` に分けた | 確認済み | `AGENTS.md`・`packages/ai/package.json` |
| `useChat` は options のオブジェクトを受け、通信は `ChatTransport` インターフェースの実装（`DefaultChatTransport` など）を渡す | 確認済み | `packages/ai/src/ui/chat-transport.ts` |
| 停止の条件・middleware は、値を返す export 関数（`isStepCount`・`hasToolCall`・`defaultSettingsMiddleware`・`extractReasoningMiddleware`）。配列で組み合わせる | 確認済み（`isStepCount` は型定義で確認） | `stop-condition.ts`・`middleware/index.ts` |
| `defaultSettingsMiddleware` は、呼ぶ側の指定が既定に勝つ形で合わせる | 確認済み | 同上 |
| 文字列の選択肢を使うのは 1 つの軸の小さな閉じた集合だけで、関数による逃げ道を併せて持つ（`smoothStream` の `chunking: 'word' \| 'line' \| RegExp \| 関数`） | 確認済み | `smooth-stream.ts` |
| 印のない名前は安定。`experimental_` はどの版でも変わりうる。廃止は次の major で消す。v7 で `stepCountIs` を `isStepCount` に改名した | 確認済み | `00-versioning.mdx`・`migrate-ai-sdk-v6-to-v7/SKILL.md` |
| 方針: 後方互換が最優先。export は最小。3 つの実装が揃うまで一般化しない。名前は長くても明示的にする（開発者とコーディングエージェントの両方のため）。エージェントが作り出した存在しない API は「そう動くべきだった」の合図として検討する | 確認済み | `contributing/project-philosophies.md` |

## AI が使いやすいライブラリの根拠

| 事実 | 確度 | 出典 |
| -- | -- | -- |
| 文書のうちコード例が精度に最も効く。あまり知られていないライブラリで 83〜220% 改善 | 要約のみ | arXiv 2503.15231 |
| LLM 向けに書いた文書を付けると精度が上がる | 要約のみ | arXiv 2504.09798 |
| 存在しない API・引数を作る誤りが続いている | 要約のみ | arXiv 2503.22821 |
| llms.txt は AI のボットにほとんど読まれていない。コーディングエージェントでの効果を測った対照実験は無い | 要約のみ | Ahrefs の調査 |
| TanStack は、コピーした rules ファイルは版と更新経路を持たずにずれるとして、skill を npm に同梱して入れた版に合わせる（`@tanstack/intent`、alpha） | 確認済み | tanstack.com/blog/from-docs-to-agents |
| React Aria・Ark UI は、llms.txt・MCP・ページごとの .md を出している | 確認済み | react-aria.adobe.com/ai・ark-ui.com/docs/ai/mcp-server |
| Downshift は、振る舞いの変更を `stateReducer` と名前付きの定数（`stateChangeTypes`）で行う | 確認済み | downshift の README |
| shadcn/ui は、コードを利用者のリポジトリへ写す。利用者が直す前提の見た目とマークアップを配る | 確認済み | ui.shadcn.com/docs |

「export した名前」と「文字列の選択肢」を直接比べた実証の研究は見つからなかった。

## hizuke への当てはめ

| AI SDK の形 | hizuke で当たるもの |
| -- | -- |
| `ChatTransport` を実装して渡す | `DateResolver`（層 4）を実装して渡す。設計案は同じ形になっている |
| `isStepCount(5)` のような、値を返す export 関数 | 入力欄の組み合わせ（`grid`・`form`）。4 つの軸の値を全部明示して返す |
| 呼ぶ側の指定が既定に勝つ | `useDateInput({ ...grid(), openOn: "focus" })` |
| `docs/`・`skills/`・`src/` の同梱 | 同じ形で同梱する。llms.txt・MCP は後でよい |
| 3 つ揃うまで一般化しない | 場面は表のセルとフォームの欄の 2 つ。安定と約束するかが論点になる |

## UI SDK（`@ui-sdk/*` 0.1.0-beta.26、Vercel Labs）

| 事実 | 確度 | 出典 |
| -- | -- | -- |
| headless の振る舞い（キー操作・フォーカス・選択・ポップアップ・ドラッグ）の部品集。core と、React・Vue・Svelte・Solid・Web Components・Angular の adapter。Apache-2.0・beta。2026-11 公開、2026-12-18 に beta.26 | 確認済み | npm の `@ui-sdk/core`・`@ui-sdk/react` |
| 2 つの層: アプリを作る人は部品（`Popover`・`Dialog`）を選ぶ。部品に無いものを作る人は core の振る舞い（`createPopup`）と `definePrimitive` で作る | 確認済み | `docs/agents.md`・skill |
| 場面の組み合わせ（preset）は core の層にだけある。`createPopup(context, { preset: popoverPreset })`。preset は 4 つ（popover・dialog・tooltip・hoverCard）。部品が使う preset と同じ | 確認済み | `docs/core.md` の createPopup |
| preset は型の付いた値（`PopupPreset`）で、`@experimental`。中身は振る舞いの名前・role・modal・遅延と、振る舞いの部品 | 確認済み | `dist/foundation/popups/popup-presets.d.ts` |
| preset は、その部品の入口から export する（`@ui-sdk/core/popover`）。表に「Use It For」の列がある。option（`modal` など）は preset に勝つ | 確認済み | `docs/core.md` |
| skill の決まり: 部品ごとの入口から import する。値は `defaultValue` か `value`＋`onValueChange(value, details)`。`details` に `reason`・`source`・`cancel()`。`role=` を書く前に部品の表を見る。「出しているものを手で作らない」 | 確認済み | `skills/ui-sdk/SKILL.md` |
| 文書は各パッケージに同梱し、`docs/llms.txt` を目次にする。必要なページだけ読ませ、`dist/*.js` は読ませない。「文書と `.d.ts` が API」 | 確認済み | 同上 |
| もう 1 つの「エージェントが使う」: 動いている画面を `createAgent()` で読み書きさせる（`snapshot()`・`act()`）。変更は `source: "agent"` で届き、取り消せる。同じ画面の操作で、ブラウザを操作させるより tool の呼び出しが 88% 少ない（Sonnet・Claude Code・3 回の中央値） | 確認済み（自社の測定） | `docs/agents.md` の Benchmark |
| 日付: `DateInput` は区切った欄に数字を打つ形。`DatePicker` は Enter か離脱で解釈し、ロケールの並び・ISO・月の名前を読む。読めない文字は残して `aria-invalid` にする。**相対の日付はアプリが計算する**と書いてある | 確認済み | `docs/components/date-input.md`・`date-picker.md` |

## 場面ごとの関数を見直す判断の材料

懸念: 場面ごとに関数が増えると、エージェントが知るべき API が増える。どれを使うかの選び違い（E2）や、関数を使わずに軸を手で並べる（E6）が起きうる。

| 観点 | UI SDK | hizuke の今の案（D-101・D-102） |
| -- | -- | -- |
| 場面の違いは何の事実か | 部品そのものの事実（ダイアログか、ツールチップか。APG のパターンが違う） | 外（ホスト）の事実（外の Enter が「次へ移る」か「送信する」か） |
| 場面の組み合わせを出す層 | 部品を作る人の層（core）だけ。アプリを作る人は部品を選ぶ | アプリを作る人の層（`@hizuke/react`） |
| 安定の印 | `@experimental` | `experimental_` |
| 選び違い・作り直しへの手当て | 部品を選ぶ表と、skill の決まり | まだ無い |

4 つの軸のうち 3 つ（開く契機・確定した Enter・選択中なしの Enter）は、場面が表のセルかフォームの欄かで決まり、1 打で選ぶキーはどちらも同じ（D-096 の表）。

## エージェントが入力欄を使う入口（2026-12-20）

決定は D-111〜D-113。

### WebMCP

| 事実 | 確度 | 出典 |
| -- | -- | -- |
| WebML Community Group のドラフト（2026-12-18 版）。W3C の標準でも、標準化の道（Standards Track）でもない | 確認済み | webmachinelearning.github.io/webmcp |
| 実装は Chrome 149 以降の Origin Trial（フラグ `#enable-webmcp-testing` でも試せる）と Edge 150 の Origin Trial だけ。Firefox・Safari は立場を問う issue があるだけ | 確認済み | github.com/webmachinelearning/webmcp の implementation-status.md、developer.chrome.com/blog/ai-webmcp-origin-trial |
| API は版ごとに壊れている。147 で `provideContext` を、148 で `unregisterTool` を消した（解除は `registerTool(tool, {signal})` の abort）。150 で `navigator.modelContext` を非推奨にし、152 で消した。今は `document.modelContext`。159 で `outputSchema`、160 で `waitForToolsUntil` が入った | 確認済み | developer.chrome.com/docs/ai/webmcp/updates |
| 登録の口は、Chrome の文書では `document.modelContext.registerTool()`、仕様の最新の IDL では `window.toolManager.registerTool()` で、食い違っている | 確認済み | 同上・仕様 |
| 登録はページ単位。ライブラリ用の口は仕様に無い | 確認済み | 仕様 |
| tool は名前・説明・入力の JSON Schema・`execute(input, {signal})`。結果は JSON にできる値。モデルに変換させない入力（ISO の日付・自己説明的な enum）にし、コードの側でも確かめる。結果は実際のアプリの状態と合ったときだけ成功にする | 確認済み | developer.chrome.com/docs/ai/webmcp/best-practices・imperative-api |
| フォームを宣言で tool にする形もある（`<form toolname tooldescription>`）。欄の説明は `toolparamdescription`、無ければ `<label>`、次に `aria-description` を使う | 確認済み | developer.chrome.com/docs/ai/webmcp/declarative-api |
| 取り返しのつかない操作には `annotations.consequentialHint` を付ける。利用者の確認の仕組みは議論中 | 確認済み（注釈）・要約のみ（確認） | developer.chrome.com/docs/ai/webmcp/secure-tools |

### browser use と computer use

| 対象 | 頼るもの | 確度 | 出典 |
| -- | -- | -- | -- |
| Playwright MCP | アクセシビリティツリーの写し（role・名前・ref）。座標は `--caps=vision` のときだけ | 確認済み | playwright.dev/mcp/introduction |
| Claude の browser use | アクセシビリティツリーと、画面の写真・座標 | 確認済み | platform.claude.com の browser-use-tool |
| Claude の computer use | 画面の写真と座標。ドロップダウンやスクロールバーはマウスでは難しく、キーボードを勧める。操作ごとに写真で確かめる | 確認済み | platform.claude.com の computer-use-tool |
| web.dev の指針 | `<button>`・`<label for>`・role を使う。透明な重ねを避ける。配置を安定させる。アクセシビリティツリーを確かめる | 確認済み | web.dev/articles/ai-agent-site-ux |

分かったこと:

- browser use と computer use に要るのは、人とスクリーンリーダーに要るものと同じ（role・名前・見える文字・キーボード・動かない配置）。専用の口は要らない。
- WebMCP は標準ではなく API が動いている。hizuke は登録せず、アプリに tool の定義を渡す。API が変わっても hizuke の公開 API は変わらない。
- 日付の入力を名指しした、エージェント向けの公式の指針は見つからなかった。

