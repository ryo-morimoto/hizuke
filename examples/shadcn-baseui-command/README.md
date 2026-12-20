# examples/shadcn-baseui-command

shadcn/Base UI 側の例。表のセルとフォームの欄で、Base UI の Autocomplete に日付の候補と
react-day-picker のカレンダーをつなぐ。ディレクトリ名は D-120 のまま。候補は `src/suggest.js` の
ダミーで、B3b で hizuke の読み取り結果に置き換える。採用部品と包み方は D-135。共通の指針（ホストの事実 H1〜H3・4 軸の設定表・キー・IME・ARIA・カレンダー）は
[`examples/README.md`](../README.md) にある。

## 動かす

```sh
pnpm --filter @hizuke/example-shadcn-baseui-command dev
```

## 使っている部品

- `@base-ui/react` 1.10.0（`Autocomplete`・`Dialog`）
- `react-day-picker` 10.0.3（`DayPicker` と `react-day-picker/locale/ja`）
- React 19.3.1 / Vite 8.4.4

## なぜ Combobox と Command ではないか

- Base UI の `Combobox` は自由入力を受け付けない。打った「あああ」の後に Enter を押すと、
  選んだ項目の文字に input が書き換わり、読めない文字を残せない。
- shadcn の `Command` は cmdk 1.1.1 で、input が最初から `aria-expanded=true`、listbox が常にあり、
  先頭の候補が選択中になる。Esc や Alt+↓ で開閉せず、`aria-haspopup` も無い。
- カレンダーに Ark UI DatePicker も試したが、Home/End が月の端へ動き（D-081 は週の端）、
  dialog の role・`aria-haspopup`・日本語ラベルを自前で補う必要があった。
  react-day-picker は Home/End が週の端で、日本語の locale を同梱する。

## 包み方

`src/DateInput.jsx` の薄いラッパーが補う。

- `Autocomplete` は `filter={null}`・`mode="none"`・`loopFocus={false}` で、候補は hizuke 側が持つ。
  `open`・`value`・`autoHighlight` を制御し、選択なしのときは先頭を自動で選ばせない。
  `onItemHighlighted` で選択中の候補を持ち、capture の `onKeyDownCapture` で D-108・D-129・D-061・D-063 と
  IME・失焦・Enter の透過を扱う。
- IME は `isComposing` に加えて、Enter・Tab・Esc・↑↓ の `keyCode === 229` を止める。Base UI の Input は
  もともと `which === 229` で全キーを早期 return するため、space はラッパーが先に扱う。
- 開いている間、Base UI は外側の要素を `aria-hidden` にする。`aria-live` を明示した要素だけは残るので、
  エラーと案内の live region に `aria-live` を付ける。
- カレンダーは `Dialog`（`modal={false}`）の中に置く。`modal={true}` だと外側の入力欄も `aria-hidden` に
  なり、カレンダー表示中の欄の ARIA を確かめられない。dialog を開いたら選択日（無ければ今日）の
  ボタンへフォーカスし、閉じたら欄へ戻す。
- カレンダーを開いている間だけ、input の `aria-haspopup` と `aria-controls` を dialog 向けに差し替える。
  Base UI が開閉の再描画で属性を戻すため、effect と次の frame で付け直す。
- `DayPicker` に `locale={ja}` と `weekStartsOn`（ロケールから決める）を渡し、Esc は Dialog に任せる。

## S2 で確かめたこと（2026-12-20、Chromium 159）

- React Aria の例と同じ 51 項目を確認し、Alt+↓・Esc・Alt+↑・space、一意・曖昧・未読の Enter、
  IME の `keyCode:229`、失焦、カレンダーのフォーカス・キー・ARIA・確定を満たした。
- 使わないキー（F2・ArrowLeft・文字）はホストの keydown に届き、通常の `isComposing:true` の
  Enter・Esc・↑↓ も止まる。
- 候補の option には `aria-selected` が付かないが、input の `aria-activedescendant` と
  option の `data-highlighted` で選択中の候補を示す。
- 目に見えない `role=button aria-label="Dismiss"` のフォーカスガードがポップアップの内外に置かれる。
  アクセシビリティツリーのボタン一覧には増える。

## 確かめていないこと

- Safari・Firefox の実機 IME（合成イベントで代用）。スクリーンリーダーでの読み上げ。
- 実機のタッチ操作と、候補リスト・ダイアログが画面の端でどう収まるか。

## D-014 の判断材料

この例も起動の案内文も trigger ボタンも置かず、Alt+↓・space・打ち始めだけで開く。
Autocomplete は Trigger を置かずに動き、部品側から案内文は出ない。
案内も trigger も無い欄で起動の操作に気づけるかは、まだ測っていない。
