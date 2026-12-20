/**
 * キー・IME の合成イベントを、ブラウザを使わない受け入れテストからも扱うための置き場。
 *
 * 実機ブラウザでの合成イベントの確認は tests/ui/helpers/ime.ts が持つ。
 * ここでは受け入れテストの target に渡す KeyboardEvent 相当のイベントを作り、
 * isComposing と keyCode（Safari の遅延 Enter は isComposing:false, keyCode:229）を
 * そのまま観測できるようにする。
 */

export type ImeKeyEventType = 'keydown' | 'keyup'

export interface DispatchImeKeyOptions {
  key: string
  code?: string
  /** 合成イベントに載せる keyCode / which。Safari の遅延は 229。 */
  keyCode?: number
  /** KeyboardEvent.isComposing。既定は false。 */
  isComposing?: boolean
  altKey?: boolean
  ctrlKey?: boolean
  metaKey?: boolean
  shiftKey?: boolean
  repeat?: boolean
}

export interface SyntheticKeyboardEvent {
  readonly type: ImeKeyEventType | 'compositionstart' | 'compositionend'
  readonly key: string
  readonly code: string
  readonly keyCode: number | undefined
  readonly which: number | undefined
  readonly isComposing: boolean
  readonly altKey: boolean
  readonly ctrlKey: boolean
  readonly metaKey: boolean
  readonly shiftKey: boolean
  readonly repeat: boolean
  readonly data: string | undefined
  defaultPrevented: boolean
  preventDefault(): void
}

export interface ImeEventTarget {
  handleImeEvent(event: SyntheticKeyboardEvent): void
}

export interface WithCompositionOptions {
  key?: string
  code?: string
  keyCode?: number
  data?: string
  /** composition 中に送る任意の操作。省略時は isComposing:true の Enter を送る。 */
  during?: (dispatch: (options: DispatchImeKeyOptions) => SyntheticKeyboardEvent[]) => void
}

function createEvent(
  type: SyntheticKeyboardEvent['type'],
  init: DispatchImeKeyOptions & { data?: string },
): SyntheticKeyboardEvent {
  const keyCode = init.keyCode
  const event: SyntheticKeyboardEvent = {
    type,
    key: init.key,
    code: init.code ?? init.key,
    keyCode,
    which: keyCode,
    isComposing: init.isComposing ?? false,
    altKey: init.altKey ?? false,
    ctrlKey: init.ctrlKey ?? false,
    metaKey: init.metaKey ?? false,
    shiftKey: init.shiftKey ?? false,
    repeat: init.repeat ?? false,
    data: init.data,
    defaultPrevented: false,
    preventDefault() {
      event.defaultPrevented = true
    },
  }
  return event
}

/**
 * keydown → keyup の合成イベントを順に target へ渡す。
 *
 * - `isComposing: true, keyCode: 229`: 通常の IME 変換中。
 * - `isComposing: false, keyCode: 229`: Safari の遅延 keydown（WebKit 311717 系）。
 * - 通常文字に `isComposing: false, keyCode: 229`: Android 風に通常のキーにも 229 が付く。
 */
export function dispatchImeKey(
  target: ImeEventTarget,
  options: DispatchImeKeyOptions,
): SyntheticKeyboardEvent[] {
  const events = [
    createEvent('keydown', options),
    createEvent('keyup', options),
  ]
  for (const event of events) target.handleImeEvent(event)
  return events
}

function dispatchCompositionEvent(
  target: ImeEventTarget,
  type: 'compositionstart' | 'compositionend',
  data: string,
): SyntheticKeyboardEvent {
  const event = createEvent(type, { key: '', code: '', isComposing: true, data })
  target.handleImeEvent(event)
  return event
}

/** compositionstart → 変換中のキー → compositionend の順で target へ渡す。 */
export function withComposition(
  target: ImeEventTarget,
  options: WithCompositionOptions = {},
): SyntheticKeyboardEvent[] {
  const data = options.data ?? '変換'
  const events: SyntheticKeyboardEvent[] = []
  events.push(dispatchCompositionEvent(target, 'compositionstart', data))
  if (options.during) {
    options.during((keyOptions) => {
      const sent = dispatchImeKey(target, keyOptions)
      events.push(...sent)
      return sent
    })
  } else {
    const key = options.key ?? 'Enter'
    events.push(
      ...dispatchImeKey(target, {
        key,
        code: options.code ?? key,
        isComposing: true,
        keyCode: options.keyCode ?? 229,
      }),
    )
  }
  events.push(dispatchCompositionEvent(target, 'compositionend', data))
  return events
}

/** イベントをそのまま記録する自己テスト用の target。 */
export function createRecordingImeTarget(): ImeEventTarget & {
  readonly received: SyntheticKeyboardEvent[]
} {
  const received: SyntheticKeyboardEvent[] = []
  return {
    received,
    handleImeEvent(event) {
      received.push(event)
    },
  }
}
