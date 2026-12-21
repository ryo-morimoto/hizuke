# examples/react-aria-combobox

表のセルとフォームの欄で、React Aria の ComboBox に hizuke の読み取り結果とカレンダーをつなぐ例。
S2 のスパイクで確かめた接続方式（D-134）を土台にし、B3a で候補を hizuke の読み取り結果に置き換えた。
共通の指針（ホストの事実 H1〜H3・4 軸の設定表・キー・IME・ARIA・カレンダー）は
[`examples/README.md`](../README.md) にある。決定と policy の値はそれぞれの正本を指す。

## 動かす

```sh
pnpm --filter @hizuke/example-react-aria-combobox dev
```

- 通常の画面: `http://127.0.0.1:5181/`
- VE-3b UI 契約の確認用: `http://127.0.0.1:5181/contract.html`

契約のテストはリポジトリのルートで次を実行する（Chromium を入れた環境）。

```sh
pnpm test:ui --project=chromium tests/ui/examples/react-aria-combobox.spec.ts
```

## 使っている部品

- `react-aria-components` 1.23.0（`ComboBox`・`ListBox`・`Dialog`・`Calendar`）
- `@internationalized/date` 3.12.4（日付の値）
- `hizuke` と `@hizuke/locale-ja`（workspace）: `createDateReader(jaLocalePack)`
- React 19.3.1 / Vite 8.4.4

## 読み取りと設定

- `vite.config.js` の仮想モジュール `virtual:hizuke-policy` が、`tests/acceptance/policy.ts` の
  `loadBusinessPolicy()` で `data/policies.yaml` の正本から業務の表の policy を読む。
  値は example のコードや文書に写さない。
- `src/DateInput.jsx` は `reader.suggest(input, { today, base, locale: 'ja-JP', policy })` の結果を
  候補にする。候補の文字は `label + ISO 日付 + 曜日` で、`selected` が -1 のときはどれも選ばない。
- 入力が空でないときは候補の最後にカレンダーの行を足す。読めないときもこの行を残す（D-005・D-080）。
- 週の始まりは `reader.resolvePolicy()` の結果から引く（D-090・D-099）。
- 共有の `@hizuke/locale-ja` は変えず、例側の薄い包みで `weekReckoning === 'mon'` のときだけ
  既定候補 `start-of-next-week` の表示を D-071 の言い方に合わせる。

## 包み方

`src/DateInput.jsx` の薄いラッパーが、部品だけでは足りない振る舞いを補う。

- `ComboBox` は `menuTrigger="manual"`・`allowsCustomValue`・`allowsEmptyCollection`。
  部品側のキー処理を避けるため `isReadOnly` を渡し、`Input` 側で `readOnly={false}` に戻す。
  開閉と選択は `ComboBoxStateContext` の `state.setOpen` と `selectionManager.focusedKey` を外から動かし、
  `Input` の capture のキー処理で D-108・D-129・D-061・D-063 と、IME・失焦・Enter の透過を扱う。
- `aria-selected` は `ComboBox` の `selectedKey` を固定しているため、候補の option に直接同期する。
  `aria-activedescendant` は `selectionManager.focusedKey` と option の id を対応させる。
- IME は `isComposing` に加えて、Enter・Tab・Esc・↑↓ の `keyCode === 229` を止める。
  ほかのキーの `keyCode === 229` は止めない（D-060・G-13・G-15）。
- `Input` は `aria-describedby` でヒントとエラーを結び、エラー中は `aria-invalid` を付ける。
  エラーと案内の live region には `data-live-announcer="true"` を付ける。
- 候補リストの `Popover` は `isNonModal` にし、example の wrapper の中へ portal する。
  ComboBox が候補表示中に外側を `aria-hidden` にするため、ページ側の `main` にも
  `data-live-announcer="true"` を付け、外側の操作を残す。
- 候補一覧の `ListBox` は mousedown の既定動作を止め、候補のクリックで欄のフォーカスが外れないようにする。
  入力欄の blur は、フォーカスが候補リストへ移ったときは無視し、外へ出たときだけ D-053 に従う。
- フォームの欄は focus で開く（D-012）。確定や Esc で閉じた直後にフォーカスが戻っても
  開き直さないよう、直前の close からしばらくは focus での再オープンを抑える。
- カレンダーは `Dialog` と `Calendar` を `DialogTrigger` の `Popover`（`isNonModal`）に置く。
  起動の trigger ボタンは画面と支援技術に出さない（D-014）。`DialogTrigger` の位置決め用に、
  画面と支援技術に出さない disabled の `Button` だけを置く。
- `Calendar` は `focusedValue` を外から持ち、開いたら欄の日（無ければ今日）へフォーカスする（D-082）。
  `Home`/`End` は月の端ではなく週の端へ動くよう capture で直す（D-081・D-099）。
  ダイアログを閉じたら `aria-haspopup`・`aria-controls` を戻し、欄へフォーカスを戻す。
  カレンダー表示中だけ `aria-haspopup="dialog"` と実在する dialog の id を `aria-controls` に指す（G-11）。

## 確かめたこと

- `pnpm verify:quick`
- `pnpm test:ui --project=chromium tests/ui/examples/react-aria-combobox.spec.ts`
  （VE-3b の全契約ケース、axe、ARIA スナップショット、role/name、通常画面での読み取りと確定）

## 確かめていないこと

- Chromium 以外のブラウザ（WebKit・Firefox）での実行と実機の Safari IME。Safari 遅延パターンは
  合成イベントで確かめている。
- スクリーンリーダーでの読み上げ、実機のタッチ操作、候補リストが画面の端でどう収まるか。
- `DialogTrigger` の位置決め用の見えない trigger を置いたときの、カレンダーの表示位置の見え方。

## D-014 の判断材料

この例は起動の案内文も画面に見える trigger ボタンも置かず、D-108・D-012 の操作で開く。
案内も trigger も無い欄で起動の操作に気づけるかは、まだ測っていない。
