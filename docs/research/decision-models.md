# decision モデル

**結論:** decision モデルは自由な文字列を返さず、型のついた質問（はい・いいえ / 選択肢 / 段階）に確率つきで答える。日付は「候補から選ぶ」か「部品を選択肢で読む」形でだけ使い、暦の計算はコードに残す。

調べた日: 2026-12-20。API は呼んでいない（キーを使っていない）。出典の確度は [`data/references.yaml`](../../data/references.yaml)。

## 3 社の API

| 項目 | TypeSafe systemone（Jev） | OpenAI Decisions API | Google Gemini Decisions API |
| -- | -- | -- | -- |
| エンドポイント | `POST /v1/systemone`（OpenCode Go 経由は `/inference/go/systemone/v1/systemone`） | `POST /v1/decisions` | — |
| モデル | `jev-1.14`・`jev-1.16`（LTS、2028-12-16 まで） | `gpt-6-luna` | `gemini-decision-1` |
| 質問の型 | `noul`・`choice`（1〜255）・`score`（1〜10）・`box`（画像） | predicate・choice（2〜255）・score（2〜10） | — |
| 答えの順 | 質問名をキーにした object | 質問と同じ順の配列。質問ごとに refusal | — |
| temperature・seed | 無い | 記述なし | 記述なし |
| 料金（ベンダーの表示） | 入力のみ。`jev-1.14` $0.042 / 100 万トークン | — | $0.10 / 100 万トークン |
| 遅延（ベンダーの主張） | 70〜500 ms | Responses API の最大 10 倍速い | 150〜250 ms |

OpenCode は 3 社を `type: decision`（predicate / choice / score）に揃えている（`anomalyco/opencode` の `packages/ai/src/decision.ts`・`protocols/system-one.ts`）。答えのキーが質問名と一致しないと応答全体を不正として落とす。上流が断ると `{ type: "refusal" }` が返る。

## 日付に使うときの公式の方針

| 方針 | 出典 |
| -- | -- |
| 日付の比較・相対表現はモデルに任せない。部品を Choice で読み、暦の計算はコード | TypeSafe Model jaggedness（原文で確認） |
| 7 個の Choice で日付の種類と部品を読む。`none`・`out_of_range` の逃げ道を置く。信頼度 0.60 未満は人に回す | TypeSafe Date extraction cookbook（6 例のデモ。精度評価ではない） |
| 選択肢の順序が答えに効き、先頭に寄る | TypeSafe Model jaggedness |
| 入力に命令文が混じると答えが動く | 同上 |

## 独立した評価（要旨のみ）

| 論文 | 結果 |
| -- | -- |
| arXiv:2610.29217 | 人間の意見が割れる問題でも、モデルは 1 つに確率を集中させる |
| arXiv:2612.12159 | Jev は誤答の 63.4% しか拒否しない（97 問） |
| arXiv:2610.03935 | 最有力の答えは当てるが、その確率を過大に出す |
| arXiv:2611.40528 | 13 システム中 3 つが基準率の推測より誤る。確率の形は常に正しいので 1 件では失敗が見えない |

## LLM と規則の比較

| 研究 | 対象 | 結果 |
| -- | -- | -- |
| jaROTE（arXiv:2609.09569） | 日本語ニュースの省略された日付の復元。範囲を与えた正規化 | 規則 0.971 / GPT-4o 0.992。規則は 0.01 秒、LLM は 2〜6 秒 |
| MESSY DATETIMES（arXiv:2612.09501） | Web の非標準の日時。相対表現は対象外 | 規則の最高 91.4%、LLM 99.3%。strict の規則 → LLM のカスケードは 99.1%・回送 24.1%・310 ms |
| 日本語の相対日付そのもの | — | **見つからなかった** |

## 設計への含意

[`docs/design/api.md`](../design/api.md) の「守ること」にまとめた。要点:

| 含意 | 根拠 |
| -- | -- |
| 送るのは規則が読めなかった入力だけ（既定） | カスケードの先例。曖昧な入力はモデルが 1 つに寄せる |
| 答えは候補として足し、選択中にしない | 型は壊れないが中身は誤りうる。拒否は 63.4% |
| モデルの ID（バージョンつき）を残す | 決定性が無い。別名の先が変わる |
| core に `fetch` を入れない | 依存なし。入力を外へ出すのは利用者の判断 |
| キーを同梱しない | 提供元の規約は、キーを第三者に使わせることを禁じうる。判断は利用者 |
