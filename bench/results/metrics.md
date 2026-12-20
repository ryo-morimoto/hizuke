# corpus: 47 件 (main 35, extra 12)
# traps: 15 件 (曖昧 9, 存在しない日 5, 誤字 1)
# unique dates: 32 件 (仕様の読める入力 26, 読まない入力 6)

## hizuke (D-123 で draft に出す値)
silent wrong: 0/47 (0.0%) / 罠 0/15 (0.0%)
0 件の片側 95% 上限: n=47 で 6.2%、罠 n=15 で 18.1%
false rejection (読める一意入力): 0/26 (0.0%) / 全一意入力 6/32 (18.8%)
候補網羅 k=1 (読める一意入力): 26/26 (100.0%) / k=3: 26/26 (100.0%)
曖昧で確定 (silent): 0/9 (0.0%) / 候補を返した曖昧: 6/9 (66.7%)
確定遅延 (d* は候補にあるが選択中でない): 0/26 (0.0%)
chrono-node ja との McNemar (silent wrong): b=3 c=0 p=0.25

## 件数（正しい / 黙った読み違え / 読まない / 候補として複数 / 罠での黙った読み違え）
| ライブラリ | セット | 件数 | 正しい | 黙った読み違え | 読まない | 候補として複数 | 罠での黙った読み違え |
|---|---|---|---|---|---|---|---|
| hizuke | main | 35 | 22 | 0 | 7 | 6 | 0/11 |
| hizuke | extra | 12 | 4 | 0 | 7 | 1 | 0/4 |
| hizuke | all | 47 | 26 | 0 | 14 | 7 | 0/15 |
| chrono-node ja | main | 35 | 10 | 3 | 22 | 0 | 1/11 |
| chrono-node ja | extra | 12 | 6 | 0 | 6 | 0 | 0/4 |
| chrono-node ja | all | 47 | 16 | 3 | 28 | 0 | 1/15 |
| chrono-node ja (forwardDate) | main | 35 | 10 | 3 | 22 | 0 | 1/11 |
| chrono-node ja (forwardDate) | extra | 12 | 6 | 0 | 6 | 0 | 0/4 |
| chrono-node ja (forwardDate) | all | 47 | 16 | 3 | 28 | 0 | 1/15 |
| Sugar ja | main | 35 | 13 | 8 | 14 | 0 | 6/11 |
| Sugar ja | extra | 12 | 4 | 2 | 6 | 0 | 2/4 |
| Sugar ja | all | 47 | 17 | 10 | 20 | 0 | 8/15 |
| Sugar ja (future) | main | 35 | 14 | 7 | 14 | 0 | 6/11 |
| Sugar ja (future) | extra | 12 | 4 | 2 | 6 | 0 | 2/4 |
| Sugar ja (future) | all | 47 | 18 | 9 | 20 | 0 | 8/15 |
| dateparser ja | main | 35 | 10 | 6 | 19 | 0 | 2/11 |
| dateparser ja | extra | 12 | 4 | 3 | 5 | 0 | 2/4 |
| dateparser ja | all | 47 | 14 | 9 | 24 | 0 | 4/15 |
| dateparser ja (future) | main | 35 | 11 | 5 | 19 | 0 | 2/11 |
| dateparser ja (future) | extra | 12 | 4 | 3 | 5 | 0 | 2/4 |
| dateparser ja (future) | all | 47 | 15 | 8 | 24 | 0 | 4/15 |
| Recognizers JS ja-jp (fallbackあり) | main | 35 | 3 | 1 | 30 | 1 | 0/11 |
| Recognizers JS ja-jp (fallbackあり) | extra | 12 | 0 | 0 | 12 | 0 | 0/4 |
| Recognizers JS ja-jp (fallbackあり) | all | 47 | 3 | 1 | 42 | 1 | 0/15 |
| Recognizers JS ja-jp (fallback無し) | main | 35 | 0 | 0 | 35 | 0 | 0/11 |
| Recognizers JS ja-jp (fallback無し) | extra | 12 | 0 | 0 | 12 | 0 | 0/4 |
| Recognizers JS ja-jp (fallback無し) | all | 47 | 0 | 0 | 47 | 0 | 0/15 |
| Recognizers Python ja-jp (fallbackあり) | main | 35 | 2 | 0 | 31 | 2 | 0/11 |
| Recognizers Python ja-jp (fallbackあり) | extra | 12 | 0 | 0 | 12 | 0 | 0/4 |
| Recognizers Python ja-jp (fallbackあり) | all | 47 | 2 | 0 | 43 | 2 | 0/15 |
| whichtime ja | main | 35 | 11 | 5 | 19 | 0 | 2/11 |
| whichtime ja | extra | 12 | 7 | 1 | 4 | 0 | 1/4 |
| whichtime ja | all | 47 | 18 | 6 | 23 | 0 | 3/15 |
| rosetta-date ja | main | 35 | 10 | 12 | 13 | 0 | 6/11 |
| rosetta-date ja | extra | 12 | 2 | 6 | 4 | 0 | 2/4 |
| rosetta-date ja | all | 47 | 12 | 18 | 17 | 0 | 8/15 |
| ja-timex | main | 35 | 13 | 11 | 11 | 0 | 5/11 |
| ja-timex | extra | 12 | 8 | 3 | 1 | 0 | 3/4 |
| ja-timex | all | 47 | 21 | 14 | 12 | 0 | 8/15 |
| japanese-date | main | 35 | 14 | 6 | 15 | 0 | 5/11 |
| japanese-date | extra | 12 | 4 | 6 | 2 | 0 | 3/4 |
| japanese-date | all | 47 | 18 | 12 | 17 | 0 | 8/15 |
| (参考)Recognizers JS zh-cn | main | 35 | 5 | 1 | 23 | 6 | 0/11 |
| (参考)Recognizers JS zh-cn | extra | 12 | 2 | 1 | 5 | 4 | 0/4 |
| (参考)Recognizers JS zh-cn | all | 47 | 7 | 2 | 28 | 10 | 0/15 |

## 全ライブラリ
| ライブラリ | silent wrong | 罠 silent | false rejection (読める一意) | false rejection (全一意) | 候補網羅 k=1 (読める一意) |
|---|---|---|---|---|---|
| hizuke | 0/47 (0.0%) | 0/15 (0.0%) | 0/26 (0.0%) | 6/32 (18.8%) | 26/26 (100.0%) |
| chrono-node ja | 3/47 (6.4%) | 1/15 (6.7%) | 14/26 (53.8%) | 14/32 (43.8%) | 10/26 (38.5%) |
| chrono-node ja (forwardDate) | 3/47 (6.4%) | 1/15 (6.7%) | 14/26 (53.8%) | 14/32 (43.8%) | 10/26 (38.5%) |
| Sugar ja | 10/47 (21.3%) | 8/15 (53.3%) | 8/26 (30.8%) | 13/32 (40.6%) | 16/26 (61.5%) |
| Sugar ja (future) | 9/47 (19.1%) | 8/15 (53.3%) | 8/26 (30.8%) | 13/32 (40.6%) | 17/26 (65.4%) |
| dateparser ja | 9/47 (19.1%) | 4/15 (26.7%) | 9/26 (34.6%) | 13/32 (40.6%) | 13/26 (50.0%) |
| dateparser ja (future) | 8/47 (17.0%) | 4/15 (26.7%) | 9/26 (34.6%) | 13/32 (40.6%) | 14/26 (53.8%) |
| Recognizers JS ja-jp (fallbackあり) | 1/47 (2.1%) | 0/15 (0.0%) | 22/26 (84.6%) | 27/32 (84.4%) | 3/26 (11.5%) |
| Recognizers JS ja-jp (fallback無し) | 0/47 (0.0%) | 0/15 (0.0%) | 26/26 (100.0%) | 32/32 (100.0%) | 0/26 (0.0%) |
| Recognizers Python ja-jp (fallbackあり) | 0/47 (0.0%) | 0/15 (0.0%) | 23/26 (88.5%) | 28/32 (87.5%) | 2/26 (7.7%) |
| whichtime ja | 6/47 (12.8%) | 3/15 (20.0%) | 11/26 (42.3%) | 11/32 (34.4%) | 12/26 (46.2%) |
| rosetta-date ja | 18/47 (38.3%) | 8/15 (53.3%) | 7/26 (26.9%) | 10/32 (31.2%) | 12/26 (46.2%) |
| ja-timex | 14/47 (29.8%) | 8/15 (53.3%) | 5/26 (19.2%) | 5/32 (15.6%) | 15/26 (57.7%) |
| japanese-date | 12/47 (25.5%) | 8/15 (53.3%) | 10/26 (38.5%) | 10/32 (31.2%) | 15/26 (57.7%) |
| (参考)Recognizers JS zh-cn | 2/47 (4.3%) | 0/15 (0.0%) | 14/26 (53.8%) | 17/32 (53.1%) | 6/26 (23.1%) |
