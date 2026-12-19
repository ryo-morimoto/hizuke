# AI が使って実装しやすい API

**結論:** AI SDK は、名前の付いた振る舞いを、文字列の選択肢でも文書のコピーでもなく、型の付いた値を返す関数として export している（`isStepCount(5)`・`defaultSettingsMiddleware({ settings })`）。版と一致する文書と skill を npm のパッケージに同梱し、コーディングエージェントに記憶ではなく同梱の文書を読ませている。入力欄の組み合わせ（Q4・D-096）もこの形に寄せるのが近い。

調べた日: 2026-12-20。「確認済み」は一次の出典か実物を読んだもの、「要約のみ」は abstract や検索の要約しか読んでいないもの。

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
