import AxeBuilder from '@axe-core/playwright'
import { test, expect } from './helpers/evidence.js'
import { dispatchImeKey } from './helpers/ime.js'
import type { Locator, Page } from '@playwright/test'

const EXAMPLE_URL = 'http://127.0.0.1:5182/'
// 2026-12-18（金）22:31 JST。既定の 6 候補が重ならない日。
const EXAMPLE_NOW = '2026-12-18T13:31:00Z'

async function openExample(page: Page): Promise<void> {
  await page.clock.setFixedTime(new Date(EXAMPLE_NOW))
  await page.goto(EXAMPLE_URL)
  await page.evaluate(() => {
    const host = window as Window & { __hostKeys?: string[] }
    host.__hostKeys = []
    window.addEventListener('keydown', (event) => {
      if (!event.defaultPrevented) host.__hostKeys?.push(event.key)
    })
  })
}

async function hostKeys(page: Page): Promise<string[]> {
  return page.evaluate(() => [...((window as Window & { __hostKeys?: string[] }).__hostKeys ?? [])])
}

async function clearHostKeys(page: Page): Promise<void> {
  await page.evaluate(() => {
    ;(window as Window & { __hostKeys?: string[] }).__hostKeys = []
  })
}

async function typeInto(locator: Locator, text: string): Promise<void> {
  await locator.focus()
  await locator.evaluate((element, next) => {
    const input = element as HTMLInputElement
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    if (setter) setter.call(input, next)
    else input.value = next
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: next }))
  }, text)
}

async function dispatchKey(
  page: Page,
  key: string,
  options: { altKey?: boolean; shiftKey?: boolean; isComposing?: boolean; keyCode?: number } = {},
): Promise<void> {
  await page.evaluate(
    ({ key, options }) => {
      const code = key === ' ' ? 'Space' : /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key
      const init: KeyboardEventInit = {
        key,
        code,
        bubbles: true,
        cancelable: true,
        isComposing: options.isComposing ?? false,
        altKey: options.altKey ?? false,
        shiftKey: options.shiftKey ?? false,
      }
      const target = (document.activeElement as HTMLElement | null) ?? document.body
      for (const type of ['keydown', 'keyup'] as const) {
        const event = new KeyboardEvent(type, init)
        if (event.isComposing !== init.isComposing) {
          Object.defineProperty(event, 'isComposing', { value: init.isComposing, configurable: true })
        }
        if (options.keyCode !== undefined) {
          Object.defineProperty(event, 'keyCode', { value: options.keyCode, configurable: true })
          Object.defineProperty(event, 'which', { value: options.keyCode, configurable: true })
        }
        target.dispatchEvent(event)
      }
    },
    { key, options },
  )
}

function rootOf(input: Locator): Locator {
  return input.locator('xpath=ancestor::div[@data-date-input]')
}

async function focusedDay(page: Page): Promise<string | null> {
  return page.evaluate(
    () =>
      (document.activeElement as HTMLElement | null)?.closest('[data-day]')?.getAttribute('data-day') ?? null,
  )
}

async function expectNoAxeViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze()
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([])
}

test.describe('example shadcn-baseui-command（hizuke の読み取り）', () => {
  test('既定候補・一意・差分の基準日・存在しない日・曖昧・ぼかしを読む', async ({ page }) => {
    await openExample(page)
    const field = page.locator('#form-date')
    const root = rootOf(field)

    await field.focus()
    await expect(page.getByRole('option')).toHaveText([
      '今日 2026-12-18(金)',
      '明日 2026-12-19(土)',
      '明後日 2026-12-20(日)',
      '来週の月曜 2026-12-21(月)',
      '1週間後 2026-12-25(金)',
      '今月末 2026-12-31(木)',
    ])
    await expect(page.locator('[role="option"][aria-selected="true"]')).toHaveCount(0)
    expect(await field.getAttribute('aria-activedescendant')).toBeNull()

    // 一意に読める入力は選択中で開き、Enter で値を確定する。
    await typeInto(field, '明日')
    await expect(page.getByRole('option')).toHaveText(['明日 2026-12-19(土)'])
    await expect(page.getByRole('option')).toHaveAttribute('aria-selected', 'true')
    await expect(field).toHaveAttribute('aria-activedescendant', 'form-date-option-0')
    await page.keyboard.press('Enter')
    await expect(field).toHaveValue('2026-12-19')
    await expect(root).toHaveAttribute('data-committed', '2026-12-19')
    await expect(field).toHaveAttribute('aria-expanded', 'false')
    await expect(root.locator('[role="status"]')).toHaveText('')

    // 業務の表は差分を「設定してある日」（ここでは 12-19）から数える（D-004）。
    // 今日 12-18 からなら 12-22、設定日からなら 12-23。
    await typeInto(field, '4日遅れ')
    await expect(page.getByRole('option')).toHaveText(['4日遅れ 2026-12-23(水)'])
    await page.keyboard.press('Enter')
    await expect(root).toHaveAttribute('data-committed', '2026-12-23')

    // 存在しない日付は候補にせず、カレンダーだけ残して Enter で赤字にする（I-1・D-051/D-052）。
    await typeInto(field, '2026-02-30')
    await expect(page.getByRole('option')).toHaveText(['カレンダー'])
    await expect(page.locator('[role="option"][aria-selected="true"]')).toHaveCount(0)
    await page.keyboard.press('Enter')
    await expect(root.locator('[role="alert"]')).toHaveText('存在しない日付です。日付を確かめてください。')
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await expect(root.locator('[role="status"]')).toHaveText('↓ で選んで Enter')

    // 曖昧な入力は先頭を選ばず、↑↓ で初めて動く（I-2・D-040・D-061）。
    await typeInto(field, '12')
    await expect(page.getByRole('option')).toHaveText(['12日 2027-01-12(火)', '12日後 2026-12-30(水)'])
    await expect(page.locator('[role="option"][aria-selected="true"]')).toHaveCount(0)
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('option').nth(0)).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('ArrowUp')
    await expect(page.getByRole('option').nth(0)).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('ArrowUp')
    await expect(page.getByRole('option').nth(0)).toHaveAttribute('aria-selected', 'true')

    // Esc は打ち直す前の値へ戻し、エラーも消す（D-129）。
    await page.keyboard.press('Escape')
    await expect(field).toHaveValue('2026-12-23')
    await expect(field).toHaveAttribute('aria-expanded', 'false')
    await expect(root.locator('[role="alert"]')).toHaveText('')

    // 近い候補（もしかして）は選択中にしない（I-3・D-030）。
    await typeInto(field, 'あすた')
    await expect(page.getByRole('option')).toHaveText(['明日 2026-12-19(土)', 'カレンダー'])
    await expect(page.locator('[role="option"][aria-selected="true"]')).toHaveCount(0)

    // 曖昧なまま離れると値を入れず、赤字を残す（D-053）。
    await typeInto(field, '12')
    await field.evaluate((element) => (element as HTMLInputElement).blur())
    await expect(root.locator('[role="alert"]')).toHaveText('日付として読めません。候補から選ぶか、書き直してください。')
    await expect(field).toHaveValue('12')
    await expect(field).toHaveAttribute('aria-invalid', 'true')
  })

  test('表のセルの透過・空白・IME・Esc を扱う', async ({ page }) => {
    await openExample(page)
    const cell1 = page.locator('#cell-1')
    const cell2 = page.locator('#cell-2')

    await cell1.focus()
    await expect(cell1).toHaveAttribute('aria-expanded', 'false')
    await clearHostKeys(page)
    for (const key of ['Tab', 'Enter', 'ArrowUp', 'ArrowDown']) {
      await dispatchKey(page, key)
    }
    expect(await hostKeys(page)).toEqual(['Tab', 'Enter', 'ArrowUp', 'ArrowDown'])

    await clearHostKeys(page)
    await dispatchKey(page, 'ArrowUp', { altKey: true })
    expect(await hostKeys(page)).toEqual([])
    await expect(cell1).toHaveAttribute('aria-expanded', 'false')

    // 空の表のセルでは space が候補を開き、空白を入力しない（D-013）。
    await cell2.focus()
    await clearHostKeys(page)
    await dispatchKey(page, ' ')
    expect(await hostKeys(page)).toEqual([])
    await expect(cell2).toHaveValue('')
    await expect(cell2).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('option').first()).toBeVisible()
    await clearHostKeys(page)
    await dispatchKey(page, 'ArrowUp', { altKey: true })
    expect(await hostKeys(page)).toEqual([])
    await expect(cell2).toHaveAttribute('aria-expanded', 'false')

    // Esc は打ち直す前へ戻す。
    await cell1.focus()
    await typeInto(cell1, '明')
    await expect(cell1).toHaveAttribute('aria-expanded', 'true')
    await dispatchKey(page, 'Escape')
    await expect(cell1).toHaveValue('')
    await expect(cell1).toHaveAttribute('aria-expanded', 'false')

    // 表のセルで一意な候補を Enter 確定すると、Enter を外へ渡して次の行へ移る（D-050）。
    await typeInto(cell1, '明日')
    await expect(page.getByRole('option')).toHaveText(['明日 2026-12-19(土)'])
    await clearHostKeys(page)
    await dispatchKey(page, 'Enter')
    expect(await hostKeys(page)).toEqual(['Enter'])
    await expect(cell1).toHaveValue('2026-12-19')
    await expect(cell2).toBeFocused()
    await expect(cell2).toHaveAttribute('data-host-focus', 'table-next-row')

    // 選択中が無いまま Enter でも、赤字を残して Enter を外へ渡す（D-051）。
    await cell1.focus()
    await typeInto(cell1, 'あああ')
    await expect(page.getByRole('option')).toHaveText(['カレンダー'])
    await clearHostKeys(page)
    await dispatchKey(page, 'Enter')
    expect(await hostKeys(page)).toEqual(['Enter'])
    await expect(rootOf(cell1).locator('[role="alert"]')).toHaveText(
      '日付として読めません。候補から選ぶか、書き直してください。',
    )
    await expect(cell1).toHaveAttribute('aria-invalid', 'true')
    await expect(cell2).toBeFocused()

    // IME 変換中の Enter・Esc・↑↓ は止め、外へも渡さない（D-060・G-10）。
    await openExample(page)
    await typeInto(cell1, '12')
    await expect(page.locator('[role="option"]')).toHaveCount(2)
    await clearHostKeys(page)
    for (const key of ['ArrowDown', 'ArrowUp', 'Enter', 'Escape']) {
      await dispatchKey(page, key, { isComposing: true })
    }
    expect(await hostKeys(page)).toEqual([])
    await expect(cell1).toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator('[role="option"][aria-selected="true"]')).toHaveCount(0)
    await expect(rootOf(cell1).locator('[role="alert"]')).toHaveText('')

    // Safari の遅延 keydown（isComposing:false, keyCode:229）も Enter/Esc を止める（G-15）。
    await clearHostKeys(page)
    await dispatchKey(page, 'Enter', { keyCode: 229 })
    await dispatchKey(page, 'Escape', { keyCode: 229 })
    expect(await hostKeys(page)).toEqual([])
    await expect(cell1).toHaveAttribute('aria-expanded', 'true')
    await expect(rootOf(cell1).locator('[role="alert"]')).toHaveText('')

    // Android 風に通常文字・空白へ keyCode:229 が付いても、入力と起動はできる（G-13）。
    await openExample(page)
    await cell1.focus()
    await clearHostKeys(page)
    await dispatchImeKey(cell1, { key: 'a', code: 'KeyA', isComposing: false, keyCode: 229 })
    expect(await hostKeys(page)).toEqual([])
    await expect(cell1).toHaveValue('a')
    await expect(cell1).toHaveAttribute('aria-expanded', 'true')
    await dispatchKey(page, 'Escape')

    await cell2.focus()
    await clearHostKeys(page)
    await dispatchImeKey(cell2, { key: ' ', code: 'Space', isComposing: false, keyCode: 229 })
    expect(await hostKeys(page)).toEqual([])
    await expect(cell2).toHaveValue('')
    await expect(cell2).toHaveAttribute('aria-expanded', 'true')
  })

  test('カレンダーは選択日か今日にフォーカスし、週・月・年移動と確定・取消を行う', async ({ page }) => {
    await openExample(page)
    const field = page.locator('#form-date')
    const root = rootOf(field)

    // まだ値が無ければ今日にフォーカスする（D-082）。
    await field.focus()
    await typeInto(field, '読めない')
    await page.getByRole('option').filter({ hasText: 'カレンダー' }).click()
    const dialog = page.getByRole('dialog', { name: 'カレンダー' })
    await expect(dialog).toBeVisible()
    expect(await focusedDay(page)).toBe('2026-12-18')
    await expect(page.getByRole('grid', { name: /2026年12月/ })).toBeVisible()
    await expectNoAxeViolations(page)
    await clearHostKeys(page)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(field).toBeFocused()
    await expect(field).toHaveAttribute('aria-expanded', 'false')
    expect(await hostKeys(page)).toEqual([])

    // 値を確定したあとは、その日付にフォーカスする（D-082）。
    await typeInto(field, '明日')
    await page.keyboard.press('Enter')
    await expect(root).toHaveAttribute('data-committed', '2026-12-19')

    await typeInto(field, '読めない')
    await page.getByRole('option').filter({ hasText: 'カレンダー' }).click()
    await expect(dialog).toBeVisible()
    expect(await focusedDay(page)).toBe('2026-12-19')
    const dialogId = await dialog.getAttribute('id')
    expect(dialogId).not.toBeNull()
    await expect(field).toHaveAttribute('aria-haspopup', 'dialog')
    await expect(field).toHaveAttribute('aria-controls', dialogId!)
    await expect(field).toHaveAttribute('aria-expanded', 'true')

    await page.keyboard.press('ArrowRight')
    expect(await focusedDay(page)).toBe('2026-12-20')
    await page.keyboard.press('ArrowDown')
    expect(await focusedDay(page)).toBe('2026-12-27')
    await page.keyboard.press('ArrowUp')
    expect(await focusedDay(page)).toBe('2026-12-20')
    await page.keyboard.press('ArrowRight')
    expect(await focusedDay(page)).toBe('2026-12-21')
    await page.keyboard.press('Home')
    expect(await focusedDay(page)).toBe('2026-12-20') // 表示は日曜始まり（D-099）
    await page.keyboard.press('End')
    expect(await focusedDay(page)).toBe('2026-12-26')
    await page.keyboard.press('PageDown')
    expect(await focusedDay(page)).toBe('2027-01-26')
    await page.keyboard.press('PageUp')
    expect(await focusedDay(page)).toBe('2026-12-26')
    await page.keyboard.press('Shift+PageDown')
    expect(await focusedDay(page)).toBe('2027-12-26')
    await page.keyboard.press('Shift+PageUp')
    expect(await focusedDay(page)).toBe('2026-12-26')
    await page.keyboard.press('Home')
    await page.keyboard.press('ArrowRight')
    expect(await focusedDay(page)).toBe('2026-12-21')

    await clearHostKeys(page)
    await page.keyboard.press('Enter')
    await expect(dialog).toHaveCount(0)
    await expect(field).toHaveValue('2026-12-21')
    await expect(root).toHaveAttribute('data-committed', '2026-12-21')
    await expect(field).toBeFocused()
    await expect(field).toHaveAttribute('aria-expanded', 'false')
    await expect(root.locator('[role="status"]')).toHaveText('')
    expect(await hostKeys(page)).toEqual([])

    // Esc は確定せず閉じて欄へ戻る（D-081）。
    await typeInto(field, '読めない')
    await page.getByRole('option').filter({ hasText: 'カレンダー' }).click()
    await expect(dialog).toBeVisible()
    expect(await focusedDay(page)).toBe('2026-12-21')
    await clearHostKeys(page)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(field).toBeFocused()
    await expect(root).toHaveAttribute('data-committed', '2026-12-21')
    await expect(root.locator('[role="alert"]')).toHaveText('')
    expect(await hostKeys(page)).toEqual([])

    // space でもフォーカス中の日を確定する（D-081）。
    await typeInto(field, '別の読めない')
    await page.getByRole('option').filter({ hasText: 'カレンダー' }).click()
    await expect(dialog).toBeVisible()
    expect(await focusedDay(page)).toBe('2026-12-21')
    await page.keyboard.press('ArrowRight')
    expect(await focusedDay(page)).toBe('2026-12-22')
    await clearHostKeys(page)
    await page.keyboard.press(' ')
    await expect(dialog).toHaveCount(0)
    await expect(field).toHaveValue('2026-12-22')
    await expect(root).toHaveAttribute('data-committed', '2026-12-22')
    await expect(field).toBeFocused()
    await expect(field).toHaveAttribute('aria-expanded', 'false')
    expect(await hostKeys(page)).toEqual([])
  })

  test('ARIA の役割・名前・説明・ライブ領域が axe を通る', async ({ page }) => {
    await openExample(page)
    const field = page.locator('#form-date')
    const root = rootOf(field)

    await field.focus()
    const combobox = page.getByRole('combobox', { name: '日付（フォーム）' })
    await expect(combobox).toBeVisible()
    await expect(combobox).toHaveAttribute('aria-expanded', 'true')
    const describedBy = await combobox.evaluate((element) =>
      (element.getAttribute('aria-describedby') ?? '')
        .split(/\s+/)
        .filter(Boolean)
        .map((id) => document.getElementById(id)?.textContent ?? ''),
    )
    expect(describedBy).toContain('例: 明日・4日遅れ')
    await expect(page.getByRole('listbox', { name: '日付の候補' })).toBeVisible()
    await expect(page.getByRole('option').first()).toHaveAttribute('role', 'option')
    await expectNoAxeViolations(page)

    await page.keyboard.press('Enter')
    await expect(root.locator('[role="status"]')).toHaveText('↓ で選んで Enter')
    await expect(root.locator('[role="alert"]')).toHaveText('日付として読めません。候補から選ぶか、書き直してください。')
    await expect(combobox).toHaveAttribute('aria-invalid', 'true')
    await expect(combobox).toHaveAttribute('aria-expanded', 'true')
    await expect(field).toBeFocused()
    await expectNoAxeViolations(page)
  })
})
