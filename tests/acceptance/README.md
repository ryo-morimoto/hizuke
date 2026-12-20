# 受け入れテストの台

`tests/acceptance/features/*.feature` の Gherkin と `bench/corpus/*.tsv` の 47 件を、
実装から独立した受け入れテストとして走らせる台。`pnpm test` に含まれる。

## 置き場

| ファイル | 役割 |
| -- | -- |
| `gherkin.ts` | 日本語 Gherkin の読み取り。シナリオ・手順・例の行番号を残す |
| `steps.ts` | Gherkin の手順文と `AcceptanceWorld` の対応 |
| `runner.ts` | 1 シナリオを実行し、失敗に仕様行・例の行・入力・落ちた手順を付ける |
| `bench.ts` | `bench/corpus/main.tsv` と `extra.tsv` の期待値を判定に変える |
| `policy.ts` | `data/policies.yaml` の `ja・業務の表` の選択から `Policy` を読む |
| `events/ime.ts` | `isComposing` と `keyCode:229` の合成キーイベントの置き場 |
| `fixtures/` | 台の自己テスト用 fixture（実装の代わりではない） |

## 実装の差し込み

`plug.ts` の `createAcceptanceTarget()` が唯一の差し込み口。
B1/B2 が `hizuke` と `@hizuke/locale-ja` を `target.ts` の `AcceptanceTarget` に
合わせて `plug.ts` から返すと、Gherkin と bench のテストがその実装に対して走る。
未接続の間は `fixtures/fixture-target.ts` の参照 fixture で台を自己テストする。

失敗は `受け入れシナリオが落ちた` か `bench 期待値が落ちた` で始まり、
正本のファイルと行、入力、期待、実際の結果を含む。

## D-128 の入力

元号・時刻つき・期間・営業日の bench 行は、コーパスの理想値（`expectedRaw`）を
残したまま、`data/decisions.yaml` の D-128「今は候補にしない」で判定する。
`expectedRaw` と D-128 の食い違いは `bench.ts` に一覧がある。
