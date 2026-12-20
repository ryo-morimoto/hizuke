# examples/react-aria-combobox

表のセルとフォームの欄で、React Aria の ComboBox に日付の候補とカレンダーをつなぐ例。
S2 のスパイクで作った最小の入力欄で、候補は `src/suggest.js` のダミー。B3a で hizuke の
読み取り結果に置き換える。採用部品と包み方は D-134。共通の指針（ホストの事実 H1〜H3・4 軸の設定表・キー・IME・ARIA・カレンダー）は
[`examples/README.md`](../README.md) にある。

## 動かす

```sh
pnpm --filter @hizuke/example-react-aria-combobox dev
```

## 使っている部品

- `react-aria-components` 1.23.0（`ComboBox`・`ListBox`・`Dialog`・`Calendar`）
- `@internationalized/date` 3.12.4（日付の値と週の端の計算）
- React 19.3.1 / Vite 8.4.4

## 包み方

`src/DateInput.jsx` の薄いラッパーが、部品だけでは足りない振る舞いを補う。

- `ComboBox` は `menuTrigger="manual"`。開閉と選択中の候補（`selectionManager.focusedKey`）を外から持ち、
  capture の `onKeyDownCapture` で D-108・D-129・D-061・D-063 と、IME・失焦・Enter の透過を扱う。
- IME は `isComposing` に加えて、Enter・Tab・Esc・↑↓ の `keyCode === 229` を止める。
  space などほかの `keyCode === 229` は止めない。
- `ComboBox` の input は `aria-haspopup` を持たない。カレンダーを開いている間だけ
  `aria-haspopup="dialog"` と `aria-controls`（dialog の id）に差し替え、閉じたら元に戻す。
- `Calendar` は `autoFocus` で欄の日（無ければ今日）へフォーカスする。既定の `Home`/`End` は
  月の端へ動くため、capture で週の端へ動くよう直す（`firstDayOfWeek` はロケールから決める）。
- dialog を閉じたら欄へフォーカスを戻す。`DialogTrigger` の既定はトリガーのボタンへ戻るため。
- 外側のエラーと案内の live region には `data-live-announcer="true"` を付ける。React Aria の
  Popover は開いている間、外側の要素を `aria-hidden` にするが、この印がある要素は残す。
- フォームの欄は focus で開く（D-012）。確定や Esc で閉じた直後に Popover がフォーカスを戻しても
  開き直さないよう、直前の close からの時間で抑える。

## S2 で確かめたこと（2026-12-20、Chromium 159）

- Alt+↓ で開く、Esc と Alt+↑ で閉じる、space は空の欄で開き空白を入れない。
- 一意な「明日」は候補が active descendant になり、Enter で確定。表のセルではホストへ Enter を渡し、
  フォームの欄では渡さない。曖昧な「12」は選択中なしで、Enter は表では赤いエラーを残してホストへ渡し、
  フォームでは開いたまま案内を出す。
- IME の合成イベント（`isComposing:false`・`keyCode:229`）の Enter・Esc・↑↓ で閉じたり確定したりしない。
  `keyCode:229` の space で開いても空白が入らない。
- 使わないキー（F2・ArrowLeft・文字）はホストの keydown に届き、通常の `isComposing:true` の
  Enter・Esc・↑↓ も止まる。
- カレンダーは候補の行から開き、フォーカスが日へ移る。Home/End は週の端、PageUp/Down は月、
  Shift+Page は年。Esc は値を変えずに閉じて欄へ戻る。Enter は日を確定して閉じて欄へ戻る。
- この 2 つの例で 102 項目の確認を Chromium で通した（`react-aria-combobox` 分は 51 項目）。

## 確かめていないこと

- Safari・Firefox の実機 IME（合成イベントで代用）。スクリーンリーダーでの読み上げ。
- 実機のタッチ操作と、候補リストが画面の端でどう収まるか。

## D-014 の判断材料

この例は起動の案内文も trigger ボタンも置かず、Alt+↓・space・打ち始めだけで開く。
ComboBox は trigger ボタンを置かなくても動き、部品側から案内文は出ない。
案内も trigger も無い欄で起動の操作に気づけるかは、まだ測っていない。
