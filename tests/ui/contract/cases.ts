/**
 * UI 契約のケース表（Spec-Driven PBT）。
 *
 * 期待値は data/decisions.yaml・data/policies.yaml・data/review.yaml と、
 * issue RYO-99 が H1〜H3 として挙げた仕様の事実だけから導く。
 * examples や fixture の実装、docs/（削除可能な一時領域）は参照しない。
 *
 * このファイルは「何を確かめるか」だけを持ち、ブラウザ操作や DOM の詳細は持たない。
 * VE-3b のランナーが premise / operation / expected を読み、fixture を操作して
 * expected を確かめる。実装依存の内部構造や見た目を期待値に含めない。
 */

/** 入力欄を置く場面。 */
export type Scene = 'table-cell' | 'form-field'

/** 操作後に画面に出す面。 */
export type Surface = 'closed' | 'candidate-list' | 'calendar-dialog'

/** 操作後にフォーカスがある場所。 */
export type FocusTarget = 'field' | 'calendar-day' | 'table-next-row' | 'host'

/** ケースの分類。網羅の確認に使う。 */
export type CaseArea =
  | 'mode'
  | 'keys'
  | 'commit'
  | 'ime'
  | 'leave'
  | 'calendar'
  | 'accessibility'

/** ケースが根拠とする正本の ID。 */
export type Tag = `D-${string}` | `G-${string}` | `I-${string}` | `policy:${string}`

/** エラー表示の状態。 */
export type ErrorKind = 'none' | 'red-text'

/** 候補 1 行の期待。 */
export interface CandidateSpec {
  kind: 'date' | 'calendar' | 'fuzzy' | 'default'
  /** 読み取った日付（YYYY-MM-DD）。カレンダー行のように日付を持たない行は null。 */
  date: string | null
  /** 候補に出す文字。実装依存の飾りは含めない。 */
  text?: string
}

/** 操作前の前提。 */
export interface Premise {
  scene: Scene
  surface: Surface
  /** 欄に入っている打った文字。 */
  input: string
  /** 生成り値（Esc で戻る先、離脱前の値）。 */
  inputBeforeEdit?: string
  /** 今日（YYYY-MM-DD）。 */
  today: string
  /** 基準日・欄に既に入っている日付（YYYY-MM-DD）。無ければ null。 */
  baseDate: string | null
  /** 候補リストで選択中の位置（0 始まり）。選択中なしは null。 */
  selectedIndex: number | null
  /** 候補リストの内容。日付や行を確かめるケースだけに書く。 */
  candidates?: readonly CandidateSpec[]
  /** カレンダーでフォーカスしている日（YYYY-MM-DD）。 */
  calendarFocusDate?: string | null
  /** ホストが与えた欄の名前。 */
  label?: string
  /** ホストが与えた形式のヒント。 */
  hint?: string
  /** IME の変換中か。 */
  composing?: boolean
}

/** キー入力。key は KeyboardEvent.key の値（例: Enter, Escape, ArrowDown, ' '）。 */
export interface KeyOperation {
  type: 'key'
  key: string
  altKey?: boolean
  shiftKey?: boolean
  isComposing?: boolean
  keyCode?: number
}

/** ランナーが再現する操作。 */
export type Operation =
  | KeyOperation
  | { type: 'type'; text: string; keyCode?: number; isComposing?: boolean }
  | { type: 'focus' }
  | { type: 'blur' }
  | { type: 'compositionstart' }
  | { type: 'compositionend' }
  | { type: 'open-calendar' }

/** アクセシビリティの期待。 */
export interface ExpectedAria {
  fieldRole?: 'combobox'
  fieldName?: string
  listboxRole?: 'listbox'
  listboxName?: string
  optionRole?: 'option'
  optionHasDateText?: boolean
  dialogRole?: 'dialog'
  dialogName?: string
  expanded?: boolean
  haspopup?: 'listbox' | 'dialog' | 'none'
  /** aria-controls が指す先。 */
  controls?: 'calendar-dialog' | 'listbox' | 'other-element' | 'none'
  /** aria-controls の先が実在する要素か。 */
  controlsExists?: boolean
  /** 選択中の候補を指すか、選択中なしは none。 */
  activedescendant?: 'selected-option' | 'none'
  /** aria-describedby にヒントが入るか。 */
  describedbyIncludesHint?: boolean
  /** エラー文を live region で通知するか。 */
  errorLiveRegion?: boolean
}

/** 操作後の期待。 */
export interface Expectation {
  surface: Surface
  /** ホスト（表・フォーム）へ渡ったキー。順に並べる。 */
  hostReceived: readonly string[]
  focus: FocusTarget
  /** 確定・適用した日付（YYYY-MM-DD）。無ければ null。 */
  value: string | null
  /** 欄に残す打った文字。確かめるケースだけに書く。 */
  inputText?: string
  /** 選択中の候補（0 始まり）。選択中なしは null。 */
  selectedIndex?: number | null
  error: { kind: ErrorKind; text?: string }
  /** 読み上げ・通知の文。何も出さないなら null。 */
  announcement: string | null
  /** カレンダーでフォーカスしている日。 */
  calendarFocusDate?: string | null
  candidates?: readonly CandidateSpec[]
  /** 候補に読み取った日付の文字が出るか。 */
  candidateTextIncludesDate?: boolean
  aria?: ExpectedAria
  /** 状態を色や位置だけでなく、ARIA や文字でも伝えるか。 */
  stateConveyedBeyondColorOrPosition?: boolean
  /** 候補が出ても欄が動かない配置か。 */
  layoutStable?: boolean
}

/** ケース表の 1 行。 */
export interface ContractCase {
  id: string
  area: CaseArea
  tags: readonly Tag[]
  premise: Premise
  operation: readonly Operation[]
  expected: Expectation
  note?: string
}

const ALT_DIGIT_DATES = [
  '2026-12-21',
  '2026-12-22',
  '2026-12-23',
  '2026-12-24',
  '2026-12-25',
  '2026-12-26',
  '2026-12-27',
  '2026-12-28',
  '2026-12-29',
] as const

const altDigitCases: readonly ContractCase[] = ALT_DIGIT_DATES.map((date, index) => ({
  id: `open-alt-${index + 1}-commits-and-stays-in-field`,
  area: 'commit',
  tags: ['D-063', 'policy:pick-shortcut'],
  premise: {
    scene: index === ALT_DIGIT_DATES.length - 1 ? 'form-field' : 'table-cell',
    surface: 'candidate-list',
    input: '12',
    today: '2026-12-20',
    baseDate: null,
    selectedIndex: null,
    candidates: ALT_DIGIT_DATES.map((d, i) => ({
      kind: 'date' as const,
      date: d,
      text: String(i + 1),
    })),
  },
  operation: [{ type: 'key', key: String(index + 1), altKey: true }],
  expected: {
    surface: 'closed',
    hostReceived: [],
    focus: 'field',
    value: date,
    error: { kind: 'none' as const },
    announcement: null,
  },
}))

export const contractCases: readonly ContractCase[] = [
  // ── 閉じている（起動モード） ──────────────────────────────────────────
  {
    id: 'closed-focus-does-not-open',
    area: 'mode',
    tags: ['D-012', 'policy:open-trigger'],
    premise: {
      scene: 'table-cell',
      surface: 'closed',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'focus' }],
    expected: {
      surface: 'closed',
      hostReceived: [],
      focus: 'field',
      value: null,
      error: { kind: 'none' },
      announcement: null,
      aria: { expanded: false },
    },
  },
  {
    id: 'closed-tab-passes-to-host',
    area: 'mode',
    tags: ['D-097', 'policy:host-keys'],
    premise: {
      scene: 'table-cell',
      surface: 'closed',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'key', key: 'Tab' }],
    expected: {
      surface: 'closed',
      hostReceived: ['Tab'],
      focus: 'field',
      value: null,
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'closed-enter-passes-to-host',
    area: 'mode',
    tags: ['D-097', 'policy:host-keys'],
    premise: {
      scene: 'table-cell',
      surface: 'closed',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'key', key: 'Enter' }],
    expected: {
      surface: 'closed',
      hostReceived: ['Enter'],
      focus: 'field',
      value: null,
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'closed-arrows-pass-to-host',
    area: 'mode',
    tags: ['D-097', 'policy:host-keys'],
    premise: {
      scene: 'table-cell',
      surface: 'closed',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [
      { type: 'key', key: 'ArrowUp' },
      { type: 'key', key: 'ArrowDown' },
    ],
    expected: {
      surface: 'closed',
      hostReceived: ['ArrowUp', 'ArrowDown'],
      focus: 'field',
      value: null,
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'closed-typing-opens-list',
    area: 'mode',
    tags: ['D-012', 'D-001'],
    premise: {
      scene: 'table-cell',
      surface: 'closed',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'type', text: '明' }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      inputText: '明',
      error: { kind: 'none' },
      announcement: null,
      aria: { expanded: true },
    },
  },
  {
    id: 'closed-space-opens-without-inserting-space',
    area: 'mode',
    tags: ['D-012', 'D-013'],
    premise: {
      scene: 'table-cell',
      surface: 'closed',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'key', key: ' ' }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      inputText: '',
      error: { kind: 'none' },
      announcement: null,
      aria: { expanded: true },
    },
  },
  {
    id: 'form-focus-opens-immediately',
    area: 'mode',
    tags: ['D-001', 'D-096', 'policy:open-trigger'],
    premise: {
      scene: 'form-field',
      surface: 'closed',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'focus' }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      error: { kind: 'none' },
      announcement: null,
      aria: { expanded: true },
    },
    note: 'フォームの欄の open-trigger は focus（data/policies.yaml の choices）',
  },
  {
    id: 'alt-down-opens-table-cell',
    area: 'keys',
    tags: ['D-108', 'policy:open-trigger'],
    premise: {
      scene: 'table-cell',
      surface: 'closed',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'key', key: 'ArrowDown', altKey: true }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      error: { kind: 'none' },
      announcement: null,
      aria: { expanded: true },
    },
  },
  {
    id: 'alt-down-opens-form-field',
    area: 'keys',
    tags: ['D-108', 'policy:open-trigger'],
    premise: {
      scene: 'form-field',
      surface: 'closed',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'key', key: 'ArrowDown', altKey: true }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      error: { kind: 'none' },
      announcement: null,
      aria: { expanded: true },
    },
  },

  // ── 開いているときのキー・選択・確定 ──────────────────────────────────
  {
    id: 'open-arrow-down-moves-selection',
    area: 'keys',
    tags: ['D-061'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: '明日',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: 0,
      candidates: [
        { kind: 'date', date: '2026-12-21', text: '明日' },
        { kind: 'date', date: '2026-12-22', text: '明後日' },
      ],
    },
    operation: [{ type: 'key', key: 'ArrowDown' }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      selectedIndex: 1,
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'open-arrow-up-stops-at-first',
    area: 'keys',
    tags: ['D-061'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: '明日',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: 0,
      candidates: [
        { kind: 'date', date: '2026-12-21', text: '明日' },
        { kind: 'date', date: '2026-12-22', text: '明後日' },
      ],
    },
    operation: [{ type: 'key', key: 'ArrowUp' }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      selectedIndex: 0,
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'open-arrow-down-stops-at-last',
    area: 'keys',
    tags: ['D-061'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: '明日',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: 1,
      candidates: [
        { kind: 'date', date: '2026-12-21', text: '明日' },
        { kind: 'date', date: '2026-12-22', text: '明後日' },
      ],
    },
    operation: [{ type: 'key', key: 'ArrowDown' }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      selectedIndex: 1,
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'open-enter-selected-table-commits-and-passes-enter',
    area: 'commit',
    tags: ['D-050', 'D-054', 'D-097', 'policy:pass-enter-after-commit'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: '明日',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: 0,
      candidates: [{ kind: 'date', date: '2026-12-21', text: '明日' }],
    },
    operation: [{ type: 'key', key: 'Enter' }],
    expected: {
      surface: 'closed',
      hostReceived: ['Enter'],
      focus: 'table-next-row',
      value: '2026-12-21',
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'open-enter-selected-form-commits-and-stays',
    area: 'commit',
    tags: ['D-054', 'D-096', 'policy:pass-enter-after-commit'],
    premise: {
      scene: 'form-field',
      surface: 'candidate-list',
      input: '明日',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: 0,
      candidates: [{ kind: 'date', date: '2026-12-21', text: '明日' }],
    },
    operation: [{ type: 'key', key: 'Enter' }],
    expected: {
      surface: 'closed',
      hostReceived: [],
      focus: 'field',
      value: '2026-12-21',
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'open-enter-no-selection-table-passes-and-leaves-red',
    area: 'commit',
    tags: ['D-051', 'D-080', 'policy:unresolved-enter'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: 'あああ',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
      candidates: [{ kind: 'calendar', date: null, text: 'カレンダー' }],
    },
    operation: [{ type: 'key', key: 'Enter' }],
    expected: {
      surface: 'closed',
      hostReceived: ['Enter'],
      focus: 'table-next-row',
      value: null,
      inputText: 'あああ',
      error: { kind: 'red-text' },
      announcement: null,
    },
  },
  {
    id: 'open-enter-no-selection-form-stays-and-guides',
    area: 'commit',
    tags: ['D-052', 'D-080', 'policy:unresolved-enter'],
    premise: {
      scene: 'form-field',
      surface: 'candidate-list',
      input: 'あああ',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
      candidates: [{ kind: 'calendar', date: null, text: 'カレンダー' }],
    },
    operation: [{ type: 'key', key: 'Enter' }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      inputText: 'あああ',
      error: { kind: 'red-text' },
      announcement: '↓ で選んで Enter',
      aria: { errorLiveRegion: true },
    },
  },
  ...altDigitCases,
  {
    id: 'open-escape-closes-and-restores-before-typing',
    area: 'keys',
    tags: ['D-108'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: '明',
      inputBeforeEdit: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'key', key: 'Escape' }],
    expected: {
      surface: 'closed',
      hostReceived: [],
      focus: 'field',
      value: null,
      inputText: '',
      error: { kind: 'none' },
      announcement: null,
      aria: { expanded: false },
    },
  },
  {
    id: 'open-alt-up-closes-without-passing-to-host',
    area: 'keys',
    tags: ['D-108', 'D-097'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: '明日',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: 0,
      candidates: [{ kind: 'date', date: '2026-12-21', text: '明日' }],
    },
    operation: [{ type: 'key', key: 'ArrowUp', altKey: true }],
    expected: {
      surface: 'closed',
      hostReceived: [],
      focus: 'field',
      value: null,
      error: { kind: 'none' },
      announcement: null,
      aria: { expanded: false },
    },
  },
  {
    id: 'closed-alt-up-is-not-passed-to-host',
    area: 'keys',
    tags: ['D-108', 'D-097'],
    premise: {
      scene: 'table-cell',
      surface: 'closed',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'key', key: 'ArrowUp', altKey: true }],
    expected: {
      surface: 'closed',
      hostReceived: [],
      focus: 'field',
      value: null,
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'open-alt-down-stays-open-without-passing-to-host',
    area: 'keys',
    tags: ['D-108', 'D-097'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: '明日',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: 0,
      candidates: [{ kind: 'date', date: '2026-12-21', text: '明日' }],
    },
    operation: [{ type: 'key', key: 'ArrowDown', altKey: true }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      error: { kind: 'none' },
      announcement: null,
    },
  },

  // ── 決まった候補・読めない入力のカレンダー行 ──────────────────────────
  {
    id: 'open-empty-shows-table-defaults',
    area: 'mode',
    tags: ['D-070', 'D-071', 'D-013'],
    premise: {
      scene: 'table-cell',
      surface: 'closed',
      input: '',
      today: '2026-12-18',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'key', key: ' ' }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      inputText: '',
      selectedIndex: null,
      error: { kind: 'none' },
      announcement: null,
      candidates: [
        { kind: 'default', date: '2026-12-18', text: '今日' },
        { kind: 'default', date: '2026-12-19', text: '明日' },
        { kind: 'default', date: '2026-12-20', text: '明後日' },
        { kind: 'default', date: '2026-12-21', text: '来週の月曜' },
        { kind: 'default', date: '2026-12-25', text: '1週間後' },
        { kind: 'default', date: '2026-12-31', text: '今月末' },
      ],
    },
  },
  {
    id: 'unreadable-input-keeps-calendar-row',
    area: 'calendar',
    tags: ['D-080', 'D-005', 'D-030'],
    premise: {
      scene: 'table-cell',
      surface: 'closed',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'type', text: '読めない' }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      inputText: '読めない',
      selectedIndex: null,
      error: { kind: 'none' },
      announcement: null,
      candidates: [{ kind: 'calendar', date: null, text: 'カレンダー' }],
    },
  },

  // ── 離脱（blur） ──────────────────────────────────────────────────────
  {
    id: 'blur-unique-applies-value',
    area: 'leave',
    tags: ['D-053', 'D-098'],
    premise: {
      scene: 'form-field',
      surface: 'candidate-list',
      input: '明日',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: 0,
      candidates: [{ kind: 'date', date: '2026-12-21', text: '明日' }],
    },
    operation: [{ type: 'blur' }],
    expected: {
      surface: 'closed',
      hostReceived: [],
      focus: 'host',
      value: '2026-12-21',
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'blur-ambiguous-does-not-apply-leaves-red',
    area: 'leave',
    tags: ['D-053', 'D-041', 'D-098', 'D-105'],
    premise: {
      scene: 'form-field',
      surface: 'candidate-list',
      input: '12',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'blur' }],
    expected: {
      surface: 'closed',
      hostReceived: [],
      focus: 'host',
      value: null,
      inputText: '12',
      error: { kind: 'red-text' },
      announcement: null,
    },
  },
  {
    id: 'blur-unreadable-leaves-red-text',
    area: 'leave',
    tags: ['D-053', 'D-098'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: 'あああ',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'blur' }],
    expected: {
      surface: 'closed',
      hostReceived: [],
      focus: 'host',
      value: null,
      inputText: 'あああ',
      error: { kind: 'red-text' },
      announcement: null,
    },
  },

  // ── IME ───────────────────────────────────────────────────────────────
  {
    id: 'ime-composing-enter-does-not-commit',
    area: 'ime',
    tags: ['D-060', 'G-10'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: 'みょうにち',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: 0,
      composing: true,
      candidates: [{ kind: 'date', date: '2026-12-21', text: '明日' }],
    },
    operation: [{ type: 'key', key: 'Enter', isComposing: true }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      selectedIndex: 0,
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'ime-composing-escape-does-not-close',
    area: 'ime',
    tags: ['D-060', 'G-10'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: 'みょうにち',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: 0,
      composing: true,
      candidates: [{ kind: 'date', date: '2026-12-21', text: '明日' }],
    },
    operation: [{ type: 'key', key: 'Escape', isComposing: true }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      selectedIndex: 0,
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'ime-composing-arrows-do-not-move-or-pass',
    area: 'ime',
    tags: ['D-060', 'G-10'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: 'みょうにち',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: 0,
      composing: true,
      candidates: [
        { kind: 'date', date: '2026-12-21', text: '明日' },
        { kind: 'date', date: '2026-12-22', text: '明後日' },
      ],
    },
    operation: [
      { type: 'key', key: 'ArrowDown', isComposing: true },
      { type: 'key', key: 'ArrowUp', isComposing: true },
    ],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      selectedIndex: 0,
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'ime-safari-delayed-enter-keycode-229-does-not-commit',
    area: 'ime',
    tags: ['D-060', 'G-15'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: 'みょうにち',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: 0,
      candidates: [{ kind: 'date', date: '2026-12-21', text: '明日' }],
    },
    operation: [{ type: 'key', key: 'Enter', isComposing: false, keyCode: 229 }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      selectedIndex: 0,
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'ime-safari-delayed-escape-keycode-229-does-not-close',
    area: 'ime',
    tags: ['D-060', 'G-15'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: 'みょうにち',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: 0,
      candidates: [{ kind: 'date', date: '2026-12-21', text: '明日' }],
    },
    operation: [{ type: 'key', key: 'Escape', isComposing: false, keyCode: 229 }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      selectedIndex: 0,
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'ime-android-letter-with-keycode-229-still-enters-text',
    area: 'ime',
    tags: ['D-060', 'D-012', 'G-13'],
    premise: {
      scene: 'table-cell',
      surface: 'closed',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'key', key: 'a', isComposing: false, keyCode: 229 }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      inputText: 'a',
      error: { kind: 'none' },
      announcement: null,
      aria: { expanded: true },
    },
  },
  {
    id: 'ime-android-space-with-keycode-229-still-opens',
    area: 'ime',
    tags: ['D-013', 'D-012', 'G-13'],
    premise: {
      scene: 'table-cell',
      surface: 'closed',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'key', key: ' ', isComposing: false, keyCode: 229 }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      inputText: '',
      error: { kind: 'none' },
      announcement: null,
      aria: { expanded: true },
    },
  },

  // ── カレンダー ────────────────────────────────────────────────────────
  {
    id: 'calendar-open-focuses-field-date',
    area: 'calendar',
    tags: ['D-005', 'D-081', 'D-082', 'G-11'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: '読めない',
      today: '2026-12-20',
      baseDate: '2026-12-25',
      selectedIndex: null,
      candidates: [{ kind: 'calendar', date: null, text: 'カレンダー' }],
    },
    operation: [{ type: 'open-calendar' }],
    expected: {
      surface: 'calendar-dialog',
      hostReceived: [],
      focus: 'calendar-day',
      value: '2026-12-25',
      calendarFocusDate: '2026-12-25',
      error: { kind: 'none' },
      announcement: null,
      aria: {
        haspopup: 'dialog',
        dialogRole: 'dialog',
        controls: 'calendar-dialog',
        controlsExists: true,
      },
    },
  },
  {
    id: 'calendar-open-focuses-today-when-no-field-date',
    area: 'calendar',
    tags: ['D-080', 'D-082'],
    premise: {
      scene: 'form-field',
      surface: 'candidate-list',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
      candidates: [{ kind: 'calendar', date: null, text: 'カレンダー' }],
    },
    operation: [{ type: 'open-calendar' }],
    expected: {
      surface: 'calendar-dialog',
      hostReceived: [],
      focus: 'calendar-day',
      value: null,
      calendarFocusDate: '2026-12-20',
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'calendar-controls-points-to-existing-dialog',
    area: 'calendar',
    tags: ['G-11', 'D-112', 'D-081'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: '読めない',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
      candidates: [{ kind: 'calendar', date: null, text: 'カレンダー' }],
    },
    operation: [{ type: 'open-calendar' }],
    expected: {
      surface: 'calendar-dialog',
      hostReceived: [],
      focus: 'calendar-day',
      value: null,
      calendarFocusDate: '2026-12-20',
      error: { kind: 'none' },
      announcement: null,
      aria: {
        haspopup: 'dialog',
        dialogRole: 'dialog',
        controls: 'calendar-dialog',
        controlsExists: true,
      },
    },
    note: 'カレンダー中は描かれない listbox を aria-controls が指さないこと（G-11）',
  },
  {
    id: 'calendar-arrow-right-moves-day',
    area: 'calendar',
    tags: ['D-081'],
    premise: {
      scene: 'table-cell',
      surface: 'calendar-dialog',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
      calendarFocusDate: '2026-12-15',
    },
    operation: [{ type: 'key', key: 'ArrowRight' }],
    expected: {
      surface: 'calendar-dialog',
      hostReceived: [],
      focus: 'calendar-day',
      value: null,
      calendarFocusDate: '2026-12-16',
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'calendar-arrow-left-moves-day',
    area: 'calendar',
    tags: ['D-081'],
    premise: {
      scene: 'table-cell',
      surface: 'calendar-dialog',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
      calendarFocusDate: '2026-12-15',
    },
    operation: [{ type: 'key', key: 'ArrowLeft' }],
    expected: {
      surface: 'calendar-dialog',
      hostReceived: [],
      focus: 'calendar-day',
      value: null,
      calendarFocusDate: '2026-12-14',
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'calendar-arrow-down-moves-week',
    area: 'calendar',
    tags: ['D-081'],
    premise: {
      scene: 'table-cell',
      surface: 'calendar-dialog',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
      calendarFocusDate: '2026-12-15',
    },
    operation: [{ type: 'key', key: 'ArrowDown' }],
    expected: {
      surface: 'calendar-dialog',
      hostReceived: [],
      focus: 'calendar-day',
      value: null,
      calendarFocusDate: '2026-12-22',
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'calendar-arrow-up-moves-week',
    area: 'calendar',
    tags: ['D-081'],
    premise: {
      scene: 'table-cell',
      surface: 'calendar-dialog',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
      calendarFocusDate: '2026-12-15',
    },
    operation: [{ type: 'key', key: 'ArrowUp' }],
    expected: {
      surface: 'calendar-dialog',
      hostReceived: [],
      focus: 'calendar-day',
      value: null,
      calendarFocusDate: '2026-12-08',
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'calendar-home-moves-to-week-start',
    area: 'calendar',
    tags: ['D-081', 'D-090', 'D-099', 'policy:week-start'],
    premise: {
      scene: 'table-cell',
      surface: 'calendar-dialog',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
      calendarFocusDate: '2026-12-23',
    },
    operation: [{ type: 'key', key: 'Home' }],
    expected: {
      surface: 'calendar-dialog',
      hostReceived: [],
      focus: 'calendar-day',
      value: null,
      calendarFocusDate: '2026-12-20',
      error: { kind: 'none' },
      announcement: null,
    },
    note: 'ja-JP の表示の週は日曜始まり（2026-12-23 は水曜）',
  },
  {
    id: 'calendar-end-moves-to-week-end',
    area: 'calendar',
    tags: ['D-081', 'D-090', 'D-099', 'policy:week-start'],
    premise: {
      scene: 'table-cell',
      surface: 'calendar-dialog',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
      calendarFocusDate: '2026-12-23',
    },
    operation: [{ type: 'key', key: 'End' }],
    expected: {
      surface: 'calendar-dialog',
      hostReceived: [],
      focus: 'calendar-day',
      value: null,
      calendarFocusDate: '2026-12-26',
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'calendar-page-down-moves-month',
    area: 'calendar',
    tags: ['D-081'],
    premise: {
      scene: 'table-cell',
      surface: 'calendar-dialog',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
      calendarFocusDate: '2026-12-15',
    },
    operation: [{ type: 'key', key: 'PageDown' }],
    expected: {
      surface: 'calendar-dialog',
      hostReceived: [],
      focus: 'calendar-day',
      value: null,
      calendarFocusDate: '2027-01-15',
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'calendar-page-up-moves-month',
    area: 'calendar',
    tags: ['D-081'],
    premise: {
      scene: 'table-cell',
      surface: 'calendar-dialog',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
      calendarFocusDate: '2026-12-15',
    },
    operation: [{ type: 'key', key: 'PageUp' }],
    expected: {
      surface: 'calendar-dialog',
      hostReceived: [],
      focus: 'calendar-day',
      value: null,
      calendarFocusDate: '2026-11-15',
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'calendar-shift-page-down-moves-year',
    area: 'calendar',
    tags: ['D-081'],
    premise: {
      scene: 'table-cell',
      surface: 'calendar-dialog',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
      calendarFocusDate: '2026-12-15',
    },
    operation: [{ type: 'key', key: 'PageDown', shiftKey: true }],
    expected: {
      surface: 'calendar-dialog',
      hostReceived: [],
      focus: 'calendar-day',
      value: null,
      calendarFocusDate: '2027-12-15',
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'calendar-shift-page-up-moves-year',
    area: 'calendar',
    tags: ['D-081'],
    premise: {
      scene: 'table-cell',
      surface: 'calendar-dialog',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
      calendarFocusDate: '2026-12-15',
    },
    operation: [{ type: 'key', key: 'PageUp', shiftKey: true }],
    expected: {
      surface: 'calendar-dialog',
      hostReceived: [],
      focus: 'calendar-day',
      value: null,
      calendarFocusDate: '2025-12-15',
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'calendar-enter-commits-and-returns-to-field',
    area: 'calendar',
    tags: ['D-081', 'D-054'],
    premise: {
      scene: 'table-cell',
      surface: 'calendar-dialog',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
      calendarFocusDate: '2026-12-25',
    },
    operation: [{ type: 'key', key: 'Enter' }],
    expected: {
      surface: 'closed',
      hostReceived: [],
      focus: 'field',
      value: '2026-12-25',
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'calendar-space-commits-and-returns-to-field',
    area: 'calendar',
    tags: ['D-081', 'D-054'],
    premise: {
      scene: 'form-field',
      surface: 'calendar-dialog',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
      calendarFocusDate: '2026-12-25',
    },
    operation: [{ type: 'key', key: ' ' }],
    expected: {
      surface: 'closed',
      hostReceived: [],
      focus: 'field',
      value: '2026-12-25',
      error: { kind: 'none' },
      announcement: null,
    },
  },
  {
    id: 'calendar-escape-cancels-and-returns-to-field',
    area: 'calendar',
    tags: ['D-081', 'D-082'],
    premise: {
      scene: 'table-cell',
      surface: 'calendar-dialog',
      input: '',
      today: '2026-12-20',
      baseDate: '2026-12-20',
      selectedIndex: null,
      calendarFocusDate: '2026-12-25',
    },
    operation: [{ type: 'key', key: 'Escape' }],
    expected: {
      surface: 'closed',
      hostReceived: [],
      focus: 'field',
      value: '2026-12-20',
      error: { kind: 'none' },
      announcement: null,
    },
  },

  // ── アクセシビリティ ──────────────────────────────────────────────────
  {
    id: 'aria-combobox-listbox-option-have-roles-and-names',
    area: 'accessibility',
    tags: ['D-112', 'G-12'],
    premise: {
      scene: 'form-field',
      surface: 'candidate-list',
      input: '明日',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: 0,
      label: '日付',
      candidates: [{ kind: 'date', date: '2026-12-21', text: '明日' }],
    },
    operation: [{ type: 'focus' }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      selectedIndex: 0,
      error: { kind: 'none' },
      announcement: null,
      aria: {
        fieldRole: 'combobox',
        fieldName: '日付',
        listboxRole: 'listbox',
        optionRole: 'option',
        expanded: true,
        activedescendant: 'selected-option',
      },
    },
  },
  {
    id: 'aria-expanded-is-false-when-closed',
    area: 'accessibility',
    tags: ['D-112'],
    premise: {
      scene: 'table-cell',
      surface: 'closed',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'focus' }],
    expected: {
      surface: 'closed',
      hostReceived: [],
      focus: 'field',
      value: null,
      error: { kind: 'none' },
      announcement: null,
      aria: { expanded: false },
    },
  },
  {
    id: 'aria-expanded-is-true-when-open',
    area: 'accessibility',
    tags: ['D-112'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: '明日',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: 0,
      candidates: [{ kind: 'date', date: '2026-12-21', text: '明日' }],
    },
    operation: [{ type: 'focus' }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      error: { kind: 'none' },
      announcement: null,
      aria: { expanded: true },
    },
  },
  {
    id: 'aria-activedescendant-points-to-selected-option',
    area: 'accessibility',
    tags: ['D-112'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: '明日',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: 0,
      candidates: [{ kind: 'date', date: '2026-12-21', text: '明日' }],
    },
    operation: [{ type: 'focus' }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      error: { kind: 'none' },
      announcement: null,
      aria: { activedescendant: 'selected-option' },
    },
  },
  {
    id: 'aria-activedescendant-absent-when-nothing-selected',
    area: 'accessibility',
    tags: ['D-112', 'D-041'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: '12',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'focus' }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      error: { kind: 'none' },
      announcement: null,
      aria: { activedescendant: 'none' },
    },
  },
  {
    id: 'aria-describedby-includes-hint',
    area: 'accessibility',
    tags: ['G-12', 'D-112'],
    premise: {
      scene: 'form-field',
      surface: 'closed',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
      label: '日付',
      hint: '例: 明日・4日遅れ',
    },
    operation: [{ type: 'focus' }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      error: { kind: 'none' },
      announcement: null,
      aria: { describedbyIncludesHint: true },
    },
  },
  {
    id: 'aria-error-text-is-in-live-region',
    area: 'accessibility',
    tags: ['G-12', 'D-112'],
    premise: {
      scene: 'form-field',
      surface: 'candidate-list',
      input: 'あああ',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'key', key: 'Enter' }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      inputText: 'あああ',
      error: { kind: 'red-text' },
      announcement: '↓ で選んで Enter',
      aria: { errorLiveRegion: true },
    },
  },
  {
    id: 'candidate-text-includes-date',
    area: 'accessibility',
    tags: ['D-112'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: '明日',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: 0,
      candidates: [{ kind: 'date', date: '2026-12-21', text: '明日' }],
    },
    operation: [{ type: 'focus' }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      error: { kind: 'none' },
      announcement: null,
      candidateTextIncludesDate: true,
      aria: { optionHasDateText: true },
    },
  },
  {
    id: 'state-not-conveyed-by-color-or-position-only',
    area: 'accessibility',
    tags: ['D-112'],
    premise: {
      scene: 'table-cell',
      surface: 'candidate-list',
      input: 'あああ',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'key', key: 'Enter' }],
    expected: {
      surface: 'closed',
      hostReceived: ['Enter'],
      focus: 'table-next-row',
      value: null,
      inputText: 'あああ',
      error: { kind: 'red-text' },
      announcement: null,
      stateConveyedBeyondColorOrPosition: true,
    },
  },
  {
    id: 'layout-stays-stable-when-candidates-open',
    area: 'accessibility',
    tags: ['D-112'],
    premise: {
      scene: 'table-cell',
      surface: 'closed',
      input: '',
      today: '2026-12-20',
      baseDate: null,
      selectedIndex: null,
    },
    operation: [{ type: 'key', key: ' ', altKey: false }],
    expected: {
      surface: 'candidate-list',
      hostReceived: [],
      focus: 'field',
      value: null,
      error: { kind: 'none' },
      announcement: null,
      layoutStable: true,
    },
  },
]

/** VE-3b が読む入口の別名。 */
export const cases: readonly ContractCase[] = contractCases
