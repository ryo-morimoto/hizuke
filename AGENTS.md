# AGENTS.md

hizuke は、日本語などの相対日付を「読み違えを黙って通さない候補」として扱う入力のためのライブラリと仕様を置くリポジトリ。現在は pre-alpha で、実装とテストはパッケージ骨組みから増えていく。

## 正本の場所

ここに書いた場所だけが正本。docs・.agents・artifacts・spikes・scripts は削除可能な一時メモで、正本・テンプレート・索引を置かない。

| 何を決めるか | 正本 |
| -- | -- |
| 振る舞いの決定 | `data/decisions.yaml`（ID と scope/area で引く） |
| 人が決める点と決めさせない点 | `data/policies.yaml` |
| 決定を見直す時機と前提の質問 | `data/revisit.yaml` |
| 判断基準 | `data/criteria.yaml` |
| 評価と不足 | `data/review.yaml` |
| 先行研究と資料 | `data/references.yaml` |
| 比べたライブラリ | `data/libraries.yaml` |
| 公開 API の型と契約 | `packages/hizuke/src`・`packages/locale-ja/src`（型と JSDoc）、`packages/hizuke/README.md` |
| 実行可能な仕様と検証 | `tests/`（受け入れシナリオは `tests/acceptance/features/`） |
| 入力欄のつなぎ | [`examples/README.md`](examples/README.md) と `examples/` |
| 比較の台 | `bench/README.md`・`bench/corpus/main.tsv`・`bench/results/matrix.md` |

## タスク種別ごとの読む順

- 振る舞い: `data/decisions.yaml`（area/scope）→ `data/policies.yaml` → `data/revisit.yaml` → `tests/acceptance/features/`
- API: `data/decisions.yaml` → `data/policies.yaml` → `packages/hizuke/src` → `packages/hizuke/README.md`
- UI つなぎ: `data/decisions.yaml`（scope: ui）→ `data/policies.yaml`（ui の policy）→ [`examples/README.md`](examples/README.md) → `examples/`
- bench・評価: `bench/README.md` → `bench/corpus/main.tsv` → `bench/results/matrix.md` → `bench/run_all.sh` → `data/review.yaml`
- 決定の追加・変更: `data/decisions.yaml` → `data/criteria.yaml` → `data/revisit.yaml` → `data/policies.yaml`

## コマンド

- `pnpm verify`（quick）
- `pnpm verify:full`
- `pnpm verify:ui`
- `pnpm check:context`（正本・地図・削除可能領域の整合）
- `pnpm bench`（比較の台）

失敗したら最初の失敗だけ直し、同じコマンドを再実行する。`pnpm check:context` が指したパス・リンク・ID は、正本側か地図側のずれを直す（値は写さない）。チェックは script/CI に寄せ、別の確認手順を増やさない。

## 文書のきまり

- 決定・policy の値をどこにも写さない。ID と正本へのリンクだけで指す。
- docs・.agents・artifacts・spikes・scripts は削除可能な一時領域。正本・テンプレート・索引・恒久スクリプト・テストを置かない。
- 新しく残したい知識は data・packages・tests・bench・README に置く。
- 決まった解き方や冗長なレビュー手順を書かない。チェックは 1 回の script/CI に寄せる。
- context pack は per-task のファイルにせず、Linear issue か gitignore された handoff（skill handoff）に書く。

## context pack の型

- Goal: このタスクで達成すること
- Canonical sources: 読む正本のパスと ID
- Constraints & decisions: 守る制約と効く決定の ID
- Done when: 機械で確かめる完了条件
- Out of scope: やらないこと
- Open questions: 人に決めてほしいこと（無ければ なし）
