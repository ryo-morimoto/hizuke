import { existsSync, readFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import path from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { dispatchImeKey, withComposition } from './helpers/ime.js'
import {
  EVIDENCE_FILES,
  EVIDENCE_ROOT,
  evidenceDir,
  expect,
  shouldSaveEvidence,
  slugify,
  test,
} from './helpers/evidence.js'

interface FixtureEvent {
  type: string
  key: string | null
  code: string | null
  keyCode: number | null
  isComposing: boolean
  data: string | null
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
}

async function readFixtureEvents(page: Page): Promise<FixtureEvent[]> {
  return page.evaluate(() => {
    const api = (globalThis as unknown as { __uiFixture: { events: FixtureEvent[] } }).__uiFixture
    return api.events.map((event) => ({ ...event }))
  })
}

async function clearFixtureEvents(page: Page): Promise<void> {
  await page.evaluate(() => {
    const api = (globalThis as unknown as { __uiFixture: { clearEvents(): void } }).__uiFixture
    api.clearEvents()
  })
}

const FAILURE_TITLE = '失敗時に5種類の証跡を保存する（意図的な失敗）'

test('fixture の ARIA スナップショットと axe 検査が通る', async ({ page }) => {
  await page.goto('/')
  const combobox = page.getByRole('combobox', { name: '日付' })
  await expect(combobox).toBeVisible()
  await expect(combobox).toHaveAttribute('aria-expanded', 'false')
  await expect(combobox).toHaveAttribute('aria-controls', 'date-listbox')
  await expect(combobox).toHaveAttribute('aria-describedby', 'date-hint date-error')
  await expect(page.getByRole('listbox', { name: '日付の候補' })).toBeHidden()

  await expect(page.locator('main')).toMatchAriaSnapshot(`
    - main:
      - heading "日付の入力（UI fixture）" [level=1]
      - text: 日付
      - combobox "日付"
      - paragraph: 候補を選ぶか、日付を入力して Enter で確定します。
      - alert
      - button "カレンダーを開く"
      - button "確定"
      - status
  `)

  const initial = await new AxeBuilder({ page }).analyze()
  expect(initial.violations).toEqual([])

  await combobox.focus()
  await dispatchImeKey(combobox, { key: 'ArrowDown', code: 'ArrowDown', altKey: true })
  const listbox = page.getByRole('listbox', { name: '日付の候補' })
  await expect(listbox).toBeVisible()
  await expect(combobox).toHaveAttribute('aria-expanded', 'true')
  await expect(combobox).toHaveAttribute('aria-activedescendant', 'date-option-1')
  await expect(page.getByRole('option')).toHaveCount(3)
  await expect(page.getByRole('option', { name: '2026-02-01' })).toHaveAttribute('aria-selected', 'true')

  await expect(page.locator('main')).toMatchAriaSnapshot(`
    - main:
      - heading "日付の入力（UI fixture）" [level=1]
      - text: 日付
      - combobox "日付" [expanded]
      - listbox "日付の候補":
        - option "2026-02-01" [selected]
        - option "2026-02-02"
        - option "2026-02-03"
      - paragraph: 候補を選ぶか、日付を入力して Enter で確定します。
      - alert
      - button "カレンダーを開く"
      - button "確定"
      - status
  `)

  const listOpen = await new AxeBuilder({ page }).analyze()
  expect(listOpen.violations).toEqual([])

  await page.keyboard.press('Escape')
  await expect(listbox).toBeHidden()
  await page.getByRole('button', { name: 'カレンダーを開く' }).click()
  const dialog = page.getByRole('dialog', { name: 'カレンダー 2026年2月' })
  await expect(dialog).toBeVisible()
  await expect(page.getByRole('grid', { name: 'カレンダー 2026年2月' })).toBeVisible()
  await expect(page.getByRole('button', { name: '2026年2月1日' })).toBeFocused()

  const dialogOpen = await new AxeBuilder({ page }).analyze()
  expect(dialogOpen.violations).toEqual([])
})

test('listbox の選択とカレンダー dialog のキーボード操作が動く', async ({ page }) => {
  await page.goto('/')
  const input = page.locator('#date-input')
  await input.focus()
  await dispatchImeKey(input, { key: 'ArrowDown', code: 'ArrowDown', altKey: true })
  const listbox = page.getByRole('listbox', { name: '日付の候補' })
  await expect(listbox).toBeVisible()
  await dispatchImeKey(input, { key: 'ArrowDown', code: 'ArrowDown' })
  await expect(page.getByRole('option', { name: '2026-02-02' })).toHaveAttribute('aria-selected', 'true')
  await dispatchImeKey(input, { key: 'Enter', code: 'Enter' })
  await expect(input).toHaveValue('2026-02-02')
  await expect(listbox).toBeHidden()
  await expect(input).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('status')).toHaveText('2026-02-02 を選びました')

  const open = page.getByRole('button', { name: 'カレンダーを開く' })
  await open.click()
  const dialog = page.getByRole('dialog', { name: 'カレンダー 2026年2月' })
  await expect(dialog).toBeVisible()
  await expect(page.getByRole('button', { name: '2026年2月1日' })).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('button', { name: '2026年2月2日' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(open).toBeFocused()

  await open.click()
  await page.getByRole('button', { name: '2026年2月20日' }).click()
  await expect(input).toHaveValue('2026-02-20')
  await expect(dialog).toBeHidden()
  await expect(input).toBeFocused()

  await input.fill('2026-02-30')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Enter')
  await expect(page.locator('#date-error')).toHaveText('入力された日付は候補にありません')
  await expect(page.getByRole('status')).toHaveText('入力された日付は候補にありません')
  await expect(input).toHaveAttribute('aria-invalid', 'true')
})

test('IME 合成イベントの isComposing と keyCode をページ側で観測できる', async ({ page }) => {
  await page.goto('/')
  const input = page.locator('#date-input')
  const listbox = page.getByRole('listbox', { name: '日付の候補' })
  await input.focus()

  // Safari 遅延パターン: isComposing:false かつ keyCode 229
  await dispatchImeKey(input, { key: 'Enter', code: 'Enter', isComposing: false, keyCode: 229 })
  let events = await readFixtureEvents(page)
  expect(events).toHaveLength(2)
  expect(events[0]).toMatchObject({
    type: 'keydown',
    key: 'Enter',
    code: 'Enter',
    isComposing: false,
    keyCode: 229,
  })
  expect(events[1]).toMatchObject({
    type: 'keyup',
    key: 'Enter',
    code: 'Enter',
    isComposing: false,
    keyCode: 229,
  })
  await expect(page.locator('#date-error')).toHaveText('')

  // 通常 composition: compositionstart → isComposing:true / keyCode 229 → compositionend
  await clearFixtureEvents(page)
  await withComposition(input, { key: 'Enter', code: 'Enter' })
  events = await readFixtureEvents(page)
  expect(events.map((event) => event.type)).toEqual(['compositionstart', 'keydown', 'keyup', 'compositionend'])
  expect(events[1]).toMatchObject({
    type: 'keydown',
    key: 'Enter',
    code: 'Enter',
    isComposing: true,
    keyCode: 229,
  })
  expect(events[2]).toMatchObject({
    type: 'keyup',
    key: 'Enter',
    code: 'Enter',
    isComposing: true,
    keyCode: 229,
  })
  await expect(page.locator('#date-error')).toHaveText('')

  // Android 風: 通常文字にも keyCode 229 が付く（isComposing は false）
  await clearFixtureEvents(page)
  await dispatchImeKey(input, { key: 'a', code: 'KeyA', isComposing: false, keyCode: 229 })
  events = await readFixtureEvents(page)
  expect(events[0]).toMatchObject({
    type: 'keydown',
    key: 'a',
    code: 'KeyA',
    isComposing: false,
    keyCode: 229,
  })

  // 変換中の Enter は候補リストを確定しない
  await dispatchImeKey(input, { key: 'ArrowDown', code: 'ArrowDown', altKey: true })
  await expect(listbox).toBeVisible()
  await withComposition(input, { key: 'Enter', code: 'Enter' })
  await expect(listbox).toBeVisible()
  await expect(input).toHaveValue('')
  await dispatchImeKey(input, { key: 'Enter', code: 'Enter', isComposing: false, keyCode: 229 })
  await expect(listbox).toBeVisible()
  await expect(input).toHaveValue('')
})

test('defect モードで Safari 遅延パターンの Enter を処理してしまう差し替えができる', async ({ page }) => {
  await page.goto('/?defect=ime-enter-leak')
  const input = page.locator('#date-input')
  await input.focus()
  await dispatchImeKey(input, { key: 'ArrowDown', code: 'ArrowDown', altKey: true })
  await expect(page.getByRole('listbox', { name: '日付の候補' })).toBeVisible()
  await dispatchImeKey(input, { key: 'Enter', code: 'Enter', isComposing: false, keyCode: 229 })
  await expect(input).toHaveValue('2026-02-01')
  await expect(page.getByRole('listbox', { name: '日付の候補' })).toBeHidden()
})

test(FAILURE_TITLE, async ({ page }, testInfo) => {
  const dir = evidenceDir(testInfo, slugify(FAILURE_TITLE))
  await rm(dir, { recursive: true, force: true })
  test.fail(true, '証跡保存の自己テスト: 意図的に失敗する')
  await page.goto('/')
  const consoleSeen = page.waitForEvent('console', (message) => message.text() === 'ui-evidence-self-test-console')
  await page.evaluate(() => console.log('ui-evidence-self-test-console'))
  await consoleSeen
  await page.locator('body').evaluate((body) => body.setAttribute('data-evidence-probe', 'intentional-failure'))
  throw new Error('intentional UI evidence self-test failure')
})

test('意図的な失敗で保存された 5 種類の証跡を確かめる', async ({}, testInfo) => {
  const dir = evidenceDir({ title: FAILURE_TITLE, project: testInfo.project }, slugify(FAILURE_TITLE))
  for (const file of EVIDENCE_FILES) {
    expect(existsSync(path.join(dir, file)), `${file} が ${dir} に無い`).toBe(true)
  }
  const png = readFileSync(path.join(dir, 'screenshot.png'))
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  const dom = readFileSync(path.join(dir, 'dom.html'), 'utf8')
  expect(dom).toContain('data-evidence-probe="intentional-failure"')
  const aria = readFileSync(path.join(dir, 'aria.yml'), 'utf8')
  expect(aria).toContain('combobox "日付"')
  const consoleLog = readFileSync(path.join(dir, 'console.log'), 'utf8')
  expect(consoleLog).toContain('ui-evidence-self-test-console')
  const meta = JSON.parse(readFileSync(path.join(dir, 'meta.json'), 'utf8')) as Record<string, unknown>
  expect(meta).toMatchObject({
    browser: testInfo.project.name,
    url: 'http://127.0.0.1:4173/',
    title: 'hizuke UI fixture',
  })
  expect(typeof meta.timestamp).toBe('string')
  expect(Number.isNaN(Date.parse(String(meta.timestamp)))).toBe(false)
  expect(path.relative(process.cwd(), dir).startsWith(`${EVIDENCE_ROOT}/`)).toBe(true)
})

test('UI_EVIDENCE=1 の成功時だけ証跡を保存すると判定する', () => {
  expect(shouldSaveEvidence({ status: 'passed', expectedStatus: 'passed' }, { UI_EVIDENCE: '1' })).toBe(true)
  expect(shouldSaveEvidence({ status: 'passed', expectedStatus: 'passed' }, {})).toBe(false)
  expect(shouldSaveEvidence({ status: 'failed', expectedStatus: 'passed' }, {})).toBe(true)
  expect(shouldSaveEvidence({ status: 'failed', expectedStatus: 'failed' }, {})).toBe(true)
})
