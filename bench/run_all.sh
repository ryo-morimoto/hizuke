#!/usr/bin/env bash
# 比較の台を走らせ直す。corpus/*.tsv -> results/raw/<main|extra>/*.json -> results/*.tsv, matrix.md
# 前提: runners/ で `npm install`、runners/.venv（Python 3.14: dateparser, recognizers-text-suite, emoji<2）、
#       runners/.venv312（Python 3.12: ja-timex）、cargo。
set -u
BENCH="$(cd "$(dirname "$0")" && pwd)"
export TZ=Asia/Tokyo
cd "$BENCH/runners"
for mode in main extra; do
  export CORPUS="$BENCH/corpus/$mode.tsv" OUT="$BENCH/results/raw/$mode"
  mkdir -p "$OUT"
  node run_chrono.mjs
  node run_sugar.mjs
  node run_recognizers.mjs recognizers_ja ja-jp false
  node run_recognizers.mjs recognizers_ja_fallback ja-jp true
  node run_recognizers.mjs recognizers_zh zh-cn false
  node run_jpdate.mjs
  .venv/bin/python -W ignore run_py.py
  .venv312/bin/python -W ignore run_jatimex.py
  (cd rust-whichtime && cargo run --release -q)
  (cd rust-rosetta && cargo run --release -q)
done
python3 judge.py
