import { describe, expect, it } from 'vitest'
import {
  createRecordingImeTarget,
  dispatchImeKey,
  withComposition,
} from './ime.js'

describe('受け入れテストのキー・IME 合成イベント [D-060]', () => {
  it('通常の composition の Enter は isComposing:true と keyCode:229 を保つ [G-10]', () => {
    const target = createRecordingImeTarget()
    const events = withComposition(target, { key: 'Enter', code: 'Enter' })
    expect(events.map((event) => event.type)).toEqual([
      'compositionstart',
      'keydown',
      'keyup',
      'compositionend',
    ])
    expect(events[1]).toMatchObject({
      type: 'keydown',
      key: 'Enter',
      code: 'Enter',
      isComposing: true,
      keyCode: 229,
      which: 229,
      defaultPrevented: false,
    })
    expect(events[2]).toMatchObject({
      type: 'keyup',
      key: 'Enter',
      code: 'Enter',
      isComposing: true,
      keyCode: 229,
      which: 229,
    })
    expect(target.received).toHaveLength(4)
  })

  it('Safari の遅延 Enter は isComposing:false でも keyCode:229 で観測できる [G-15]', () => {
    const target = createRecordingImeTarget()
    const events = dispatchImeKey(target, {
      key: 'Enter',
      code: 'Enter',
      isComposing: false,
      keyCode: 229,
    })
    expect(events).toHaveLength(2)
    expect(events[0]).toMatchObject({
      type: 'keydown',
      key: 'Enter',
      code: 'Enter',
      isComposing: false,
      keyCode: 229,
      which: 229,
    })
    expect(events[1]).toMatchObject({
      type: 'keyup',
      isComposing: false,
      keyCode: 229,
    })
  })

  it('Android 風に通常文字へ keyCode:229 が付いても isComposing は false のまま [G-13]', () => {
    const target = createRecordingImeTarget()
    const events = dispatchImeKey(target, {
      key: 'a',
      code: 'KeyA',
      isComposing: false,
      keyCode: 229,
    })
    expect(events[0]).toMatchObject({
      key: 'a',
      code: 'KeyA',
      isComposing: false,
      keyCode: 229,
    })
    const space = dispatchImeKey(target, {
      key: ' ',
      code: 'Space',
      isComposing: false,
      keyCode: 229,
    })
    expect(space[0]).toMatchObject({
      key: ' ',
      code: 'Space',
      isComposing: false,
      keyCode: 229,
    })
  })

  it('Esc・↑↓ の composition 中キーもそのまま観測でき、preventDefault を呼べる', () => {
    const target = createRecordingImeTarget()
    for (const key of ['Escape', 'ArrowUp', 'ArrowDown']) {
      const events = dispatchImeKey(target, {
        key,
        code: key,
        isComposing: true,
        keyCode: 229,
      })
      events[0]!.preventDefault()
      expect(events[0]!.defaultPrevented).toBe(true)
    }
    expect(target.received.filter((event) => event.defaultPrevented)).toHaveLength(3)
    expect(target.received.map((event) => event.key)).toEqual([
      'Escape',
      'Escape',
      'ArrowUp',
      'ArrowUp',
      'ArrowDown',
      'ArrowDown',
    ])
  })

  it('withComposition の during で composition 中の任意のキーを送れる', () => {
    const target = createRecordingImeTarget()
    const events = withComposition(target, {
      during(dispatch) {
        dispatch({ key: 'Tab', code: 'Tab', isComposing: true, keyCode: 229 })
      },
    })
    expect(events.map((event) => event.type)).toEqual([
      'compositionstart',
      'keydown',
      'keyup',
      'compositionend',
    ])
    expect(events[1]).toMatchObject({ key: 'Tab', isComposing: true, keyCode: 229 })
  })
})
