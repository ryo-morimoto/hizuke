# examples/shadcn-baseui-command

shadcn/Base UI 側の例。表のセルとフォームの欄で、Base UI の Autocomplete に
hizuke が読んだ日付の候補と react-day-picker のカレンダーをつなぐ。ディレクトリ名は
D-120 のまま。採用部品と包み方は D-135。共通の指針（ホストの事実 H1〜H3・4 軸の設定表・
キー・IME・ARIA・カレンダー）は [`examples/README.md`](../README.md) にある。

## 動かす

```sh
pnpm --filter @hizuke/example-shadcn-baseui-command dev
```

## 使っている部品

- `hizuke` と `@hizuke/locale-ja`（`packages/*` を Vite の alias で読む）
- `@base-ui/react` 1.10.0（`Autocomplete` の Root・Input・List・Item と `Dialog`）
- `react-day-picker` 10.0.3（`DayPicker` と `react-day-picker/locale/ja`）
- React 19.3.1 / Vite 8.4.4

## 読み取りのつなぎ（`src/suggest.js`）

`createDateReader` の `suggest` を呼び、`data/policies.yaml` の
「ja・業務の表」の選択（差分は基準日、既定候補は 6 つ、年省略は先頭を選ぶなど）を
policy として渡す。候補は `label` に読んだ言い方・日付・曜日を出し、`date` に ISO の
日付を持つ。読めない・存在しないときもカレンダーの行を残す（D-005・D-080）。
共有の `jaLocalePack` は変えず、例側の薄い包みで `weekReckoning === 'mon'` のときだけ
既定候補 `start-of-next-week` の表示を D-071 の「来週の月曜」に合わせる。

## 包み方（`src/DateInput.jsx`）

- `Autocomplete` は `filter={null}`・`mode="none"`・`autoHighlight={false}` で、候補と
  選択中は hizuke の結果を持つ。選択中は `navIndex` を優先し、候補が未選択の入力では
  `aria-selected` も `aria-activedescendant` も付けない（I-2）。
- `onKeyDown` の先頭で `event.preventBaseUIHandler()` を呼び、欄が扱うキーを Base UI の
  内部処理と二重に処理しない。表のセルで確定・未解決の Enter は preventDefault せず
  ホストへ渡し（D-050・D-051）、フォームの欄では止める（D-052）。↑↓ は開いている間だけ
  自前で移動し、端で止める（D-061）。Alt+数字は開いている間だけ選ぶ（D-063）。
  欄が使わないキーはそのまま外へ通す（D-097）。
- IME は `event.isComposing` と `event.nativeEvent.isComposing` を見て、Enter・Tab・Esc・↑↓ の
  `keyCode === 229` も変換中として止める。Android 風に通常文字・space へ `keyCode === 229` が
  付く場合は、Base UI の Input が早期 return するため、文字入力と space での起動だけを
  ラッパーが補う（G-13・G-15）。
- 候補リストは `Autocomplete.List` を欄の下に置き、Portal・Positioner・Popup は使わない。
  Popup だと Base UI が開いている間だけ外側の要素を `aria-hidden` にし、別の欄の入力や
  見出しがアクセシビリティツリーから外れてしまう。List をそのまま置くことで、role・
  `aria-controls`・option の役割は保ちつつ、外側の要素を隠さない。
- エラーは `role="alert"`、案内は `role="status" aria-live="polite"` に出す。確定後は
  何も通知しない（D-054）。
- カレンダーは `Dialog`（`modal={false}`）の中に置く。開くときは選択日（無ければ今日）の
  ボタンへフォーカスし（D-082）、閉じると欄へ戻す。カレンダーを開いている間だけ input の
  `aria-haspopup` を `dialog`、`aria-controls` を dialog の id、`aria-expanded` を `true` に
  差し替え、閉じたら閉じたリストの状態へ戻す（G-11・D-112）。カレンダーの日の Enter・space は
  Dialog 側で止めて確定し、ホストへ漏らさない（D-081）。
- `DayPicker` に `locale={ja}` とロケールから決めた `weekStartsOn` を渡す。表示は日曜始まり、
  読みの週は月曜始まり（D-090・D-091・D-099）。
- 起動ボタンは置かず、表のセルは打ち始め・space・Alt+↓、フォームの欄は focus で開く
  （D-012・D-014）。カレンダーは読めない・存在しない入力の候補行から開く。

## 確かめたこと

`tests/ui/example-command.spec.ts` が、2026-12-18（金）の固定時刻で実際の hizuke の
読み取り・表のセルとフォームの Enter・IME（合成イベント）・カレンダーの移動と確定/取消・
ARIA と axe を確かめる。

```sh
pnpm exec playwright test tests/ui/example-command.spec.ts --project=chromium
```

## 確かめていないこと

- Safari・Firefox の実機 IME とスクリーンリーダーでの読み上げ（合成イベントで代用）。
- 実機のタッチ操作、画面の狭い幅でのカレンダーと候補リストの収まり。
