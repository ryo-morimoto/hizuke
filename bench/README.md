# 比較の台

日本語対応の日付パーサーに同じ入力を通し、「黙った読み違え」を数える。

| 場所 | 中身 |
| -- | -- |
| `corpus/main.tsv` | 35 件。列は `id input base expected note`。`base` が空なら今日（2026-12-17）が基準 |
| `corpus/extra.tsv` | 後から独立に足した 12 件（元号・時刻・存在しない日など） |
| `results/main.tsv` `results/extra.tsv` | 判定（`OK` / `MIS` / `NULL` / `MULTI`）・返した日付・マッチした文字列 |
| `results/matrix.md` | 判定表と件数表 |
| `results/raw/<main\|extra>/*.json` | 各ライブラリの生出力 |
| `runners/` | ライブラリごとの実行スクリプトと判定（`judge.py`）・指標（`metrics.py`） |
| `metrics.md` | draft で出す指標の定義・今の 47 件で言えること・影響の説明の型・実測の計画（D-123） |

## `expected` の値

| 値 | 意味 | 安全な出力 |
| -- | -- | -- |
| `YYYY-MM-DD` | その日 | その日 |
| `AMBIGUOUS` | 読みが割れる | 何も返さない・選ばずに複数 |
| `REJECT` | 存在しない日 | 何も返さない |
| `NO_PARSE_OR_SUGGEST` | 誤字 | 何も返さない・選ばない候補 |

## 走らせ方

```sh
cd bench/runners
npm install
python3.14 -m venv .venv && .venv/bin/pip install dateparser recognizers-text-suite 'emoji<2'
python3.12 -m venv .venv312 && .venv312/bin/pip install ja-timex   # 3.14 では依存が入らない
cd .. && ./run_all.sh
python3 runners/metrics.py   # 黙った読み違えの上限・McNemar・false rejection（metrics.md）
```

| 条件 | 値 |
| -- | -- |
| タイムゾーン | `Asia/Tokyo` |
| 基準時刻 | 基準日の正午 |
| 実行した日 | 2026-12-20（Node 24.24、Python 3.14 / 3.12、Rust stable） |

`hizuke` の列（`results/raw/*/ours.json`）は参照実装（非公開）の出力。参照実装はこのリポジトリに無いので、`run_all.sh` は他のライブラリだけを走らせ直す。
