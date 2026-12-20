# 比較の台

日本語対応の日付パーサーに同じ入力を通し、「黙った読み違え」を数える。
`hizuke` の列は workspace の `hizuke`（`packages/hizuke`）を `bench/run_hizuke.mjs` で実行した出力。

| 場所 | 中身 |
| -- | -- |
| `corpus/main.tsv` | 35 件。列は `id input base expected note`。`base` が空なら今日（2026-12-17）が基準。任意で `locale` 列（既定 `ja-JP`）やほかの列を足せる |
| `corpus/extra.tsv` | 後から独立に足した 12 件（元号・時刻・存在しない日など） |
| `run_hizuke.mjs` | `hizuke` を全件に通し、生出力を `artifacts/bench/raw/<main\|extra>/hizuke.json` に書いて判定・集計・回帰テストを走らせる |
| `results/main.tsv` `results/extra.tsv` | 判定（`OK` / `MIS` / `NULL` / `MULTI`）・返した日付・マッチした文字列。corpus の追加列も写す |
| `results/matrix.md` | 判定表と件数表（確定結果） |
| `results/metrics.md` | 指標の集計結果（確定結果） |
| `results/provenance.json` | 確定結果を出したときの commit・環境・入力と出力の sha256 |
| `results/raw/<main\|extra>/*.json` | `hizuke` 以外の比較ライブラリの確定済み生出力（再計測は `artifacts/bench/raw/` に書く） |
| `metrics.md` | draft で出す数値の定義と実測の範囲（D-123） |
| `runners/` | ライブラリごとの実行スクリプトと判定（`judge.py`）・集計（`metrics.py`） |
| `runners/test_metrics.py` | `metrics.py` と `judge.py` の回帰テスト |
| `artifacts/bench/` | 削除可能。`hizuke` の生出力と全量の matrix・metrics・summary を置く |

## `expected` の値

| 値 | 意味 | 安全な出力 |
| -- | -- | -- |
| `YYYY-MM-DD` | その日 | その日 |
| `AMBIGUOUS` | 読みが割れる | 何も返さない・選ばずに複数 |
| `REJECT` | 存在しない日 | 何も返さない |
| `NO_PARSE_OR_SUGGEST` | 誤字 | 何も返さない・選ばない候補 |

## 走らせ方

`hizuke` の列と集計を出し直す（生出力は `artifacts/bench/`、確定結果は `bench/results/`）。

```sh
pnpm bench
```

他のライブラリも含めて台を走らせ直す（追加の Python・Rust の環境が要る）。

```sh
cd bench/runners
npm install
python3.14 -m venv .venv && .venv/bin/pip install dateparser recognizers-text-suite 'emoji<2'
python3.12 -m venv .venv312 && .venv312/bin/pip install ja-timex   # 3.14 では依存が入らない
cd .. && ./run_all.sh
```

コンソールにはサマリだけを出し、全量の表は `artifacts/bench/` と `bench/results/` に書く。

| 条件 | 値 |
| -- | -- |
| タイムゾーン | `Asia/Tokyo` |
| 基準時刻 | 基準日の正午 |
| 実行環境 | Node 26.15.1（`Temporal` は検証用のみ。core は D-118 で使わない）、Python 3.14 / 3.12、Rust stable |
| 実行した日 | 2026-12-20 |
