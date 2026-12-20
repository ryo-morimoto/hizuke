import type { Locator } from '@playwright/test'

export interface DispatchImeKeyOptions {
  key: string
  code: string
  /**
   * 合成イベントに載せる keyCode / which。
   * 未指定ならブラウザの既定のままにする。
   */
  keyCode?: number
  /** KeyboardEvent.isComposing。既定は false。 */
  isComposing?: boolean
  bubbles?: boolean
  cancelable?: boolean
  altKey?: boolean
  ctrlKey?: boolean
  metaKey?: boolean
  shiftKey?: boolean
  repeat?: boolean
  location?: number
}

export interface WithCompositionOptions {
  /** composition 中に送るキー。既定は Enter。 */
  key?: string
  /** composition 中に送るキーの code。既定は key と同じ値。 */
  code?: string
  /** compositionstart / compositionend の data。既定は '変換'。 */
  data?: string
  /** composition 中のキーに載せる keyCode。既定は 229。 */
  keyCode?: number
  /** 既定の Enter の代わりに composition 中に実行する処理。 */
  during?: () => Promise<void>
}

/**
 * 合成 KeyboardEvent を keydown → keyup の順で対象要素に発火する。
 *
 * - `isComposing: true` + `keyCode: 229`: 通常の IME composition 中のキー。
 * - `isComposing: false` + `keyCode: 229`: Safari が composition 終了時に送る
 *   遅延 keydown（WebKit bug 311717 系）を再現する。
 * - `isComposing: false` + `keyCode: 229` を通常文字（key: 'a' など）に渡すと、
 *   Android 風に通常文字のキーにも keyCode 229 が付く挙動を再現できる。
 *
 * keyCode / which は KeyboardEventInit で指定できない環境があるため、
 * `Object.defineProperty` で上書きしてページ側から観測できるようにする。
 */
export async function dispatchImeKey(target: Locator, options: DispatchImeKeyOptions): Promise<void> {
  await target.evaluate((element, opts) => {
    const init: KeyboardEventInit = {
      key: opts.key,
      code: opts.code,
      bubbles: opts.bubbles ?? true,
      cancelable: opts.cancelable ?? true,
      isComposing: opts.isComposing ?? false,
      altKey: opts.altKey ?? false,
      ctrlKey: opts.ctrlKey ?? false,
      metaKey: opts.metaKey ?? false,
      shiftKey: opts.shiftKey ?? false,
      repeat: opts.repeat ?? false,
      location: opts.location ?? 0,
    }
    const makeEvent = (type: 'keydown' | 'keyup'): KeyboardEvent => {
      const event = new KeyboardEvent(type, init)
      if (event.isComposing !== init.isComposing) {
        Object.defineProperty(event, 'isComposing', { value: init.isComposing, configurable: true })
      }
      if (opts.keyCode !== undefined) {
        Object.defineProperty(event, 'keyCode', { value: opts.keyCode, configurable: true })
        Object.defineProperty(event, 'which', { value: opts.keyCode, configurable: true })
      }
      return event
    }
    element.dispatchEvent(makeEvent('keydown'))
    element.dispatchEvent(makeEvent('keyup'))
  }, options)
}

async function dispatchCompositionEvent(
  target: Locator,
  type: 'compositionstart' | 'compositionend',
  data: string,
): Promise<void> {
  await target.evaluate(
    (element, payload) => {
      const event = new CompositionEvent(payload.type, {
        bubbles: true,
        cancelable: true,
        data: payload.data,
      })
      element.dispatchEvent(event)
    },
    { type, data },
  )
}

/**
 * 通常の composition を `compositionstart` → `composition 中のキー（既定は
 * isComposing:true, keyCode:229 の Enter）` → `compositionend` の順で再現する。
 * `during` を渡すと、composition 中のキー送信を任意の処理に差し替えられる。
 */
export async function withComposition(target: Locator, options: WithCompositionOptions = {}): Promise<void> {
  const data = options.data ?? '変換'
  await dispatchCompositionEvent(target, 'compositionstart', data)
  try {
    if (options.during) {
      await options.during()
    } else {
      const key = options.key ?? 'Enter'
      await dispatchImeKey(target, {
        key,
        code: options.code ?? key,
        isComposing: true,
        keyCode: options.keyCode ?? 229,
      })
    }
  } finally {
    await dispatchCompositionEvent(target, 'compositionend', data)
  }
}
