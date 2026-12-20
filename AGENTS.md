# AGENTS.md

hizuke: 打った相対日付（`明日`・`4日遅れ`）を、読み違えを黙って通さない候補にする読み取りのロジック（TypeScript）。

**今の状態:** pre-alpha。milestone は draft release（`data/revisit.yaml` の `milestones`）。npm には出していない。

このファイルは地図。中身は下の正本にあり、ここには写さない。

## 正本の場所

| 知りたいこと | 正本 |
| -- | -- |
| 振る舞いで決まったこと（1 項目 1 決定、`scope`・`area`・`status` つき） | `data/decisions.yaml` |
| 人が決める点（policy）と決めさせない点（invariant `I-*`） | `data/policies.yaml` |
| 決定の見直しの時機（`CP-*`）・milestone・人に確かめる質問 | `data/revisit.yaml` |
| 判断基準（決定から抽象化したもの） | `data/criteria.yaml` |
| 査読の基準での評価と不足（`G-*`） | `data/review.yaml` |
| 先行研究・資料と確度 | `data/references.yaml` |
| 比べた日付パーサー | `data/libraries.yaml` |
| 公開 API の型と契約 | `packages/hizuke/src`（型と JSDoc）、`packages/hizuke/README.md` |
| 日本語の束 | `packages/locale-ja/src` |
| 実行できる仕様と検証 | `tests/`（受け入れシナリオは `tests/acceptance/features/`） |
| 既存の combobox へのつなぎ方 | `examples/README.md` |
| 先行実装との比較 | `bench/README.md`、`bench/results/matrix.md` |

docs/ は正本ではない。消してよい一時メモで、そこにある内容と正本が食い違ったら正本が正しい。

## タスクごとの読む順

各ファイルは、ID と `area`・`scope` で絞ってから読む。全体は読まない。

- **振る舞い（読み方・候補・存在しない日・policy）**
  1. `data/policies.yaml`: 関わる invariant（`I-*`）と policy
  2. `data/decisions.yaml`: 同じ `area` の決定（`status: superseded` は読み飛ばす）
  3. `tests/acceptance/features/`: そのシナリオ
  4. `packages/hizuke/src`（日本語の語なら `packages/locale-ja/src`）
- **公開 API（型・配布・ビルド）**
  1. `packages/hizuke/src` の型と JSDoc
  2. `packages/hizuke/README.md`
  3. `data/decisions.yaml` の `scope: project` の決定
- **入力欄とのつなぎ（UI）**
  1. `data/decisions.yaml` の `scope: ui` の決定と、`data/policies.yaml` の ui の policy
  2. `examples/README.md`
  3. `examples/` の該当する例
- **bench・評価**
  1. `bench/README.md`: corpus の列と `expected` の値
  2. `bench/results/matrix.md`
  3. `data/libraries.yaml`・`data/review.yaml`・`data/references.yaml`
- **決定を足す・変える**
  1. `data/criteria.yaml`: 当てはまる基準
  2. `data/decisions.yaml`: 同じ `area` の決定と、ファイルの先頭にある書き方の説明
  3. `data/revisit.yaml`: `revisit_when` に書く `CP-*`

## コマンド

| コマンド | いつ | 落ちたら |
| -- | -- | -- |
| `pnpm verify` | 変更のたび（quick） | 出力の先頭に出た失敗だけを直す。テストを消したり緩めたりしない |
| `pnpm verify:full` | PR を出す前 | `pnpm verify` で再現させてから直す |
| `pnpm verify:ui` | `examples/` や UI の決定を変えたとき | 保存された証跡（スクリーンショット・ログ）のパスを開く |
| `pnpm check:context` | このファイル・README・`data/` を変えたとき | エラーに出たファイルパスと直し方に従う |
| `pnpm bench` | 読み方を変えたとき | `bench/results/matrix.md` の差分を見る。黙った読み違えが 1 件でも増えたら戻す |

scripts/ 配下を呼ぶコマンドは作らない。恒久のスクリプトは `tests/`・`bench/`・`packages/` に置く。

## 文書のきまり

- 決定や policy の値を、どこにも写さない。`D-*`・`I-*`・policy の id・`CP-*` を書いて正本を指す。
- docs/・.agents/・artifacts/・spikes/・scripts/ は消してよい一時領域（gitignore する）。正本・テンプレート・索引・恒久のスクリプト・テストを置かない。
- 残したい知識は、種類ごとに次へ置く: 決定と根拠は `data/`、型と契約は `packages/*/src`、実行できる仕様は `tests/`、比較は `bench/`、利用者向けの要点は各 README。
- このファイルには、コードやテストを読めば分かることを書かない。検証の決まった手順や、解き方の型も書かない。確かめることは 1 回の script か CI に寄せる。
- このファイルは 150 行以下に保つ（`pnpm check:context` で検査する）。

## context pack（タスクを渡すときの型）

ファイルにはしない。Linear の issue の本文か、gitignore された handoff（.agents/handoff/）に書く。

```text
Goal:                    なぜやるか（1 行）
Canonical sources:       読む正本のパスと ID（D-*・I-*・CP-*）
Constraints & decisions: 守ることと、その決定の ID
Done when:               通すコマンドかテスト
Out of scope:            やらないこと、別の issue
Open questions:          人に聞くこと（無ければ なし）
```
