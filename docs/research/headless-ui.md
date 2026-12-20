# headless の型・ARIA・IME・公開の作法

**結論:** headless のライブラリはどれも「ホストへキーを渡す」概念を持たないので、そこは自前の型にする。開く契機は React Aria の `menuTrigger` に寄せられる。IME は `isComposing || keyCode === 229` の併用が今も要る。

調べた日: 2026-12-20。

## headless のライブラリ

| ライブラリ | 版（公開日） | 型 | 状態遷移の差し替え | 開く契機 |
| -- | -- | -- | -- | -- |
| Downshift `useCombobox` | 9.6.0（2026-12-12） | prop getters | `stateReducer(state, { type, changes })` | `openMenu()` |
| React Aria `useComboBox` | 3.54.0（2026-12-02） | hooks（aria と stately を分ける） | 命令的（`open` `commit` `revert`） | `menuTrigger: focus \| input \| manual` |
| Ariakit | 0.4.44（2026-11-22・0.x） | components ＋ store | store の接続 | `showOnChange` `showOnKeyPress` `showOnClick` |
| Base UI | 1.10.0（2026-12-18） | components ＋ `render` | `eventDetails.cancel()` | `openOnInputClick`。自由入力は `Autocomplete` |
| Headless UI | 2.2.10（2026-04-07） | components | なし | `immediate` |
| Zag.js | 1.49.5（2026-12-18） | 状態機械 ＋ `connect` | machine の props | `openOnChange` `openOnKeyPress` `openOnClick`。date-picker に `parse(text)` |
| Radix・TanStack | — | combobox は無い | — | — |

## 今の部品（参照実装）が満たしていない要件

| 要件 | 内容 | 出典 |
| -- | -- | -- |
| IME の変換中のキー | Enter と Tab しか止めず、Esc と ↑↓ がホストへ漏れる | — |
| `keyCode === 229` | 全キーに効く。Enter のゲートの下に置く | Chrome の IME ガイド |
| `aria-controls` | カレンダー表示中も、描かれていない listbox を指す | APG Combobox |
| `aria-haspopup` | popup が dialog（カレンダー）になるのに宣言していない | APG Combobox |
| 名前 | `aria-label` / `aria-labelledby` を受ける口が無い | APG |
| 形式のヒント | `aria-describedby` で結んでいない | APG Date Picker Dialog |
| エラー文 | live region が無い | WCAG 4.1.3 |
| Alt+↑↓ | APG の任意キー（Alt+↓ で開く）を行の入れ替えに使う。意図した逸脱として文書に書く | APG Combobox |

参照実装は、元のアプリの `DateSuggestInput.tsx`（shadcn の Popover・Calendar に依存）。このリポジトリには入れていない。

## IME（2026-12）

| ブラウザ | 状況 |
| -- | -- |
| Safari | 確定の Enter の `keydown` が `isComposing === false` で届く（WebKit bug 165004）。正しい順序を既定にする修正（bug 311717）は 2026-04 に入り、差し戻された |
| Chrome | `isComposing \|\| keyCode === 229` を勧める。229 の判定は Enter に限る。代わりに `compositionend` から約 50 ms 以内の Enter を無視する方法も |
| Android | 仮想キーボードは通常の文字にも 229 を使うことがある |

| ライブラリの対処 | 内容 |
| -- | -- |
| Base UI | composition 中の値を別に持ち、Android では composition を追わない |
| React Aria | `isComposing` だけで除外（229 は見ない） |
| Ariakit | 2026-12 の PR #8868 で composing を早期 return |
| Downshift | 制御 `inputValue` で日本語 IME が壊れる Issue #1452 が 2022 から open |

## 公開の作法（2026-12）

| 項目 | 状況 |
| -- | -- |
| ビルド | tsup は保守停止（tsdown を勧める）。tsdown 0.23.11 は 0.x。unbuild は 2025-08 から更新なし |
| 検査 | publint 0.3.25、`@arethetypeswrong/cli` 0.18.6 |
| ESM only | Node 22.12 / 20.19 以降は `require(esm)` がフラグなし。top-level await を含むと失敗する。主要ライブラリは今も dual が多い |
| 公開 | npm の trusted publishing（OIDC）。npm CLI 11.5.1 以上・Node 22.14.0 以上・GitHub Actions の `id-token: write`。最初の公開は設定から 2 日以内 |
| JSR | ESM のみ、slow types は既定で禁止 |
| 名前 | `hizuke`・`kotoba-date`・`ja-date` は npm で空き（2026-12-20、404）。スコープ `@hizuke` の空きは未確認 |

## 候補を開く・閉じるキーの慣習（2026-12-20）

○ 公式に確認、△ 任意・限定的、✕ 別の用途、－ 記載なし。

| キー | Excel（Win・Mac） | Excel（Web） | Google スプレッドシート | APG combobox | APG grid | ネイティブ select（Win） | AG Grid | MUI X | Handsontable | Airtable |
| -- | -- | -- | -- | -- | -- | -- | -- | -- | -- | -- |
| Alt+↓ で開く | ○（Mac は Option+↓） | ○ | ✕（次のシート） | ○（任意） | － | ○（要約のみ） | ✕（列のメニュー） | ✕（行の並べ替えを有効にしたとき行を動かす） | ✕ | ✕（行を動かす） |
| Alt+↑ で閉じる | － | ○ | ✕（前のシート） | ○（任意） | － | ○（要約のみ） | － | ✕ | － | ✕ |
| Esc で閉じる・取り消す | ○ | ○ | － | ○ | ○ | － | △ | ○ | ○ | － |
| Enter で確定 | ○ | ○ | － | ○ | △ | － | ○ | ○ | ○ | － |
| Enter・F2 で編集を始める | ○（F2） | ○（F2） | － | － | ○ | － | ○ | △（Enter だけ） | ○ | － |

出典: support.microsoft.com の Excel のショートカット、support.google.com/docs/answer/181110、w3.org/WAI/ARIA/apg の combobox・grid・combobox-datepicker、ag-grid.com、mui.com/x、handsontable.com、support.airtable.com。

分かったこと:

- いちばん共有されているのは、閉じる Esc、開く Alt+↓（Excel・APG・Windows のネイティブ select）。Alt+↑ で閉じるのは APG の任意と Excel の Web 版だけ。
- Alt+↑↓ を行の移動に使うのは Airtable と MUI X（行の並べ替えを有効にしたとき）で、少数。Excel はセルで Alt+↓ を候補を開くのに使う。

