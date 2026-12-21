import type { Page } from '@playwright/test'
import { contractCases, type ContractCase, type Expectation, type Operation, type Premise } from './cases.js'

export type UiContractFocus = 'field' | 'calendar-day' | 'table-next-row' | 'host'
export type UiContractSurface = 'closed' | 'candidate-list' | 'calendar-dialog'

export interface UiContractState {
  /** 確定した値（YYYY-MM-DD）。未確定は null。 */
  value: string | null
  /** カレンダーでフォーカスしている日（カレンダーが開いている間だけ）。 */
  calendarFocusDate: string | null
  focus: UiContractFocus
  errorKind: 'none' | 'red-text'
  errorText: string
}

export interface UiContractTarget {
  name: string
  /** fixture または example の URL。相対 URL は Playwright の baseURL で解決する。 */
  url: string
  /** 前提の反映。省略時はページの window.__uiContract.setup を使う。 */
  setup?: (page: Page, premise: Premise) => Promise<void>
  /** 状態の読み取り。省略時はページの window.__uiContract.getState を使う。 */
  getState?: (page: Page) => Promise<UiContractState>
}

export interface UiContractViolation {
  caseId: string
  message: string
}

type HostWindow = Window & { __uiHostReceived?: string[]; __uiHostKeydownInstalled?: boolean }
type BridgeWindow = Window & {
  __uiContract?: {
    setup: (premise: Premise) => void
    getState: () => UiContractState
  }
}

const DATE_TEXT_PATTERN = /\d{4}-\d{2}-\d{2}|\d{4}年\d{1,2}月\d{1,2}日|\d{1,2}月\d{1,2}日/

function normalizeText(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

async function setupTarget(page: Page, target: UiContractTarget, premise: Premise): Promise<void> {
  if (target.setup) {
    await target.setup(page, premise)
    return
  }
  await page.waitForFunction(() => typeof (window as BridgeWindow).__uiContract?.setup === 'function')
  await page.evaluate((nextPremise) => {
    ;(window as BridgeWindow).__uiContract?.setup(nextPremise)
  }, premise)
}

async function readTargetState(page: Page, target: UiContractTarget): Promise<UiContractState> {
  if (target.getState) return target.getState(page)
  await page.waitForFunction(() => typeof (window as BridgeWindow).__uiContract?.getState === 'function')
  return page.evaluate(() => (window as BridgeWindow).__uiContract!.getState())
}

async function installHostRecorder(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as HostWindow
    w.__uiHostReceived = []
    if (w.__uiHostKeydownInstalled) return
    w.__uiHostKeydownInstalled = true
    window.addEventListener('keydown', (event) => {
      if (!event.defaultPrevented) (w.__uiHostReceived ??= []).push(event.key)
    })
  })
}

async function clearHostReceived(page: Page): Promise<void> {
  await page.evaluate(() => {
    ;(window as HostWindow).__uiHostReceived = []
  })
}

/**
 * ケースの前提を画面に反映した状態で page を開く。
 * テストや axe/ARIA snapshot の自己テストからも使う。
 */
export async function openUiContract(page: Page, target: UiContractTarget, premise: Premise): Promise<void> {
  await page.goto(target.url)
  await installHostRecorder(page)
  await setupTarget(page, target, premise)
  await clearHostReceived(page)
}

async function dispatchKey(page: Page, operation: Extract<Operation, { type: 'key' }>): Promise<void> {
  await page.evaluate((op) => {
    const codeFor = (key: string): string => {
      if (key === ' ') return 'Space'
      if (/^[a-z]$/i.test(key)) return `Key${key.toUpperCase()}`
      if (/^[0-9]$/.test(key)) return `Digit${key}`
      return key
    }
    const target = (document.activeElement as HTMLElement | null) ?? document.body
    const init: KeyboardEventInit = {
      key: op.key,
      code: codeFor(op.key),
      bubbles: true,
      cancelable: true,
      isComposing: op.isComposing ?? false,
      altKey: op.altKey ?? false,
      ctrlKey: false,
      metaKey: false,
      shiftKey: op.shiftKey ?? false,
      repeat: false,
    }
    const fire = (type: 'keydown' | 'keyup') => {
      const event = new KeyboardEvent(type, init)
      if (event.isComposing !== init.isComposing) {
        Object.defineProperty(event, 'isComposing', { value: init.isComposing, configurable: true })
      }
      if (op.keyCode !== undefined) {
        Object.defineProperty(event, 'keyCode', { value: op.keyCode, configurable: true })
        Object.defineProperty(event, 'which', { value: op.keyCode, configurable: true })
      }
      target.dispatchEvent(event)
    }
    fire('keydown')
    fire('keyup')
  }, operation)
}

export async function executeUiContractOperations(page: Page, operations: readonly Operation[]): Promise<void> {
  const combobox = page.getByRole('combobox')
  for (const operation of operations) {
    switch (operation.type) {
      case 'focus':
        await combobox.first().focus()
        break
      case 'blur':
        await combobox.first().evaluate((element) => {
          ;(element as HTMLElement).blur()
        })
        break
      case 'type':
        await combobox.first().focus()
        await combobox.first().evaluate((element, text) => {
          const input = element as HTMLInputElement
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
          if (setter) setter.call(input, input.value + text)
          else input.value += text
          input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }))
        }, operation.text)
        break
      case 'compositionstart':
      case 'compositionend':
        await page.evaluate((type) => {
          const target = (document.activeElement as HTMLElement | null) ?? document.body
          target.dispatchEvent(new CompositionEvent(type, { bubbles: true, cancelable: true, data: '変換' }))
        }, operation.type)
        break
      case 'open-calendar': {
        const option = page.getByRole('option').filter({ hasText: 'カレンダー' })
        if ((await option.count()) > 0 && (await option.first().isVisible())) {
          await option.first().click()
        } else {
          const button = page.getByRole('button', { name: /カレンダー/ })
          await button.first().click()
        }
        break
      }
      case 'key':
        await dispatchKey(page, operation)
        break
    }
  }
}

async function readSurface(page: Page): Promise<UiContractSurface> {
  return page.evaluate(() => {
    const isVisible = (element: Element): boolean => {
      const html = element as HTMLElement
      if (html.hidden) return false
      const style = getComputedStyle(html)
      if (style.display === 'none' || style.visibility === 'hidden') return false
      const rect = html.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0
    }
    const dialog = [...document.querySelectorAll('[role="dialog"]')].find(isVisible)
    if (dialog) return 'calendar-dialog'
    const listbox = [...document.querySelectorAll('[role="listbox"]')].find(isVisible)
    if (listbox) return 'candidate-list'
    return 'closed'
  })
}

async function readVisibleOptionTexts(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const isVisible = (element: Element): boolean => {
      const html = element as HTMLElement
      if (html.hidden) return false
      const style = getComputedStyle(html)
      if (style.display === 'none' || style.visibility === 'hidden') return false
      const rect = html.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0
    }
    return [...document.querySelectorAll('[role="option"]')]
      .filter(isVisible)
      .map((element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim())
  })
}

async function readSelectedIndex(page: Page): Promise<{ index: number | null; multiple: boolean }> {
  return page.evaluate(() => {
    const isVisible = (element: Element): boolean => {
      const html = element as HTMLElement
      if (html.hidden) return false
      const style = getComputedStyle(html)
      if (style.display === 'none' || style.visibility === 'hidden') return false
      const rect = html.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0
    }
    const options = [...document.querySelectorAll('[role="option"]')].filter(isVisible)
    const selected = options
      .map((element, index) => (element.getAttribute('aria-selected') === 'true' ? index : -1))
      .filter((index) => index >= 0)
    return { index: selected[0] ?? null, multiple: selected.length > 1 }
  })
}

async function readAnnouncement(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const isVisible = (element: Element): boolean => {
      const html = element as HTMLElement
      if (html.hidden) return false
      const style = getComputedStyle(html)
      if (style.display === 'none' || style.visibility === 'hidden') return false
      const rect = html.getBoundingClientRect()
      // 1px 幅の live region は画面に出さず読み上げ専用にする部品の慣習。
      return rect.width > 1 && rect.height > 1
    }
    const texts = [...document.querySelectorAll('[role="status"], [aria-live]')]
      .filter(isVisible)
      .map((element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
    return texts.length > 0 ? texts.join(' ') : null
  })
}

async function readAriaInfo(page: Page): Promise<{
  comboboxVisible: boolean
  expanded: string | null
  haspopup: string | null
  controls: string | null
  controlsInfo: { exists: boolean; role: string | null; visible: boolean } | null
  activeDescendant: string | null
  activeDescendantInfo: { exists: boolean; role: string | null; selected: boolean; visible: boolean } | null
  describedbyTexts: string[]
  liveRegionTexts: string[]
  ariaInvalid: string | null
  activeElement: { isCombobox: boolean; inDialog: boolean; isNextRow: boolean }
  calendarFocusInDialog: boolean
}> {
  return page.evaluate(() => {
    const isVisible = (element: Element | null): boolean => {
      if (!element) return false
      const html = element as HTMLElement
      if (html.hidden) return false
      const style = getComputedStyle(html)
      if (style.display === 'none' || style.visibility === 'hidden') return false
      const rect = html.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0
    }
    const combobox = document.querySelector('[role="combobox"]') as HTMLElement | null
    const active = document.activeElement as HTMLElement | null
    const dialog = [...document.querySelectorAll('[role="dialog"]')].find(isVisible) ?? null
    const controls = combobox?.getAttribute('aria-controls') ?? null
    const controlsElement = controls ? document.getElementById(controls) : null
    const activeDescendant = combobox?.getAttribute('aria-activedescendant') ?? null
    const activeOption = activeDescendant ? document.getElementById(activeDescendant) : null
    const tokens = (combobox?.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
    const liveTexts = [...document.querySelectorAll('[role="status"], [role="alert"], [aria-live]')]
      .filter(isVisible)
      .map((element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
    const dayIsButton =
      active !== null &&
      (active.tagName === 'BUTTON' || active.getAttribute('role') === 'button')
    const dayInDialog = active !== null && dialog !== null && dialog.contains(active) && dayIsButton
    return {
      comboboxVisible: isVisible(combobox),
      expanded: combobox?.getAttribute('aria-expanded') ?? null,
      haspopup: combobox?.getAttribute('aria-haspopup') ?? null,
      controls,
      controlsInfo: controls
        ? {
            exists: controlsElement !== null,
            role: controlsElement?.getAttribute('role') ?? null,
            visible: isVisible(controlsElement),
          }
        : null,
      activeDescendant,
      activeDescendantInfo: activeDescendant
        ? {
            exists: activeOption !== null,
            role: activeOption?.getAttribute('role') ?? null,
            selected: activeOption?.getAttribute('aria-selected') === 'true',
            visible: isVisible(activeOption),
          }
        : null,
      describedbyTexts: tokens.map((id) => document.getElementById(id)?.textContent ?? ''),
      liveRegionTexts: liveTexts,
      ariaInvalid: combobox?.getAttribute('aria-invalid') ?? null,
      activeElement: {
        isCombobox: active !== null && active === combobox,
        inDialog: active !== null && dialog !== null && dialog.contains(active),
        isNextRow: active?.getAttribute('data-host-focus') === 'table-next-row',
      },
      calendarFocusInDialog: dayInDialog,
    }
  })
}

async function hasRedText(page: Page, text: string): Promise<boolean> {
  return page.evaluate((needle) => {
    const isVisible = (element: Element): boolean => {
      const html = element as HTMLElement
      if (html.hidden) return false
      const style = getComputedStyle(html)
      if (style.display === 'none' || style.visibility === 'hidden') return false
      const rect = html.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0
    }
    for (const element of document.querySelectorAll('body *')) {
      if (!isVisible(element)) continue
      if ((element.textContent ?? '').replace(/\s+/g, ' ').trim() !== needle) continue
      const match = getComputedStyle(element).color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
      if (!match) continue
      const [r, g, b] = [Number(match[1]), Number(match[2]), Number(match[3])]
      if (r > g + 40 && r > b + 40) return true
    }
    return false
  }, text)
}

async function checkCase(page: Page, target: UiContractTarget, contractCase: ContractCase): Promise<UiContractViolation[]> {
  const violations: UiContractViolation[] = []
  const fail = (message: string) => violations.push({ caseId: contractCase.id, message })
  const expected: Expectation = contractCase.expected
  const premise = contractCase.premise

  await openUiContract(page, target, premise)

  // focus 操作は「まだフォーカスされていない欄」へフォーカスする操作なので、
  // 前提が closed のときは一度 blur して focus イベントが起きるようにする。
  if (premise.surface === 'closed' && contractCase.operation.some((operation) => operation.type === 'focus')) {
    const combobox = page.getByRole('combobox')
    if ((await combobox.count()) > 0) {
      await combobox.first().evaluate((element) => {
        ;(element as HTMLElement).blur()
      })
    }
    await clearHostReceived(page)
  }

  let boxBefore: { x: number; y: number; width: number; height: number } | null = null
  if (expected.layoutStable) {
    boxBefore = await page.getByRole('combobox').first().boundingBox()
  }

  await executeUiContractOperations(page, contractCase.operation)

  const state = await readTargetState(page, target)
  const surface = await readSurface(page)
  const aria = await readAriaInfo(page)
  const optionTexts = await readVisibleOptionTexts(page)
  const selected = await readSelectedIndex(page)
  const announcement = await readAnnouncement(page)
  const combobox = page.getByRole('combobox').first()
  const inputText = aria.comboboxVisible ? await combobox.inputValue() : state.errorText

  // ── 表面・フォーカス・値・入力文字 ──────────────────────────────────
  if (surface !== expected.surface) {
    fail(`surface: expected ${expected.surface}, got ${surface}`)
  }
  if (state.focus !== expected.focus) {
    fail(`focus: expected ${expected.focus}, got ${state.focus}`)
  }
  if (expected.focus === 'field' && !aria.activeElement.isCombobox) {
    fail('focus: activeElement が combobox ではない')
  }
  if (expected.focus === 'calendar-day' && !aria.calendarFocusInDialog) {
    fail('focus: カレンダーの日付ボタンにフォーカスが無い')
  }
  if (expected.focus === 'table-next-row' && !aria.activeElement.isNextRow) {
    fail('focus: 次の行へフォーカスが移っていない')
  }
  if (expected.focus === 'host' && (aria.activeElement.isCombobox || aria.activeElement.inDialog || aria.activeElement.isNextRow)) {
    fail('focus: 欄の外（ホスト）にフォーカスが無い')
  }
  if (state.value !== expected.value) {
    fail(`value: expected ${String(expected.value)}, got ${String(state.value)}`)
  }
  if (expected.value !== null && expected.surface !== 'calendar-dialog') {
    if (inputText !== expected.value) {
      fail(`value: 欄の値が ${expected.value} ではない (${inputText})`)
    }
  }
  if (expected.inputText !== undefined && inputText !== expected.inputText) {
    fail(`inputText: expected ${JSON.stringify(expected.inputText)}, got ${JSON.stringify(inputText)}`)
  }
  if (expected.selectedIndex !== undefined) {
    if (selected.multiple) fail('selectedIndex: 複数の候補が選択中')
    if (selected.index !== expected.selectedIndex) {
      fail(`selectedIndex: expected ${String(expected.selectedIndex)}, got ${String(selected.index)}`)
    }
  }

  // ── ホストへ渡ったキー ──────────────────────────────────────────────
  const hostReceived = await page.evaluate(() => [...((window as HostWindow).__uiHostReceived ?? [])])
  if (JSON.stringify(hostReceived) !== JSON.stringify(expected.hostReceived)) {
    fail(`hostReceived: expected ${JSON.stringify(expected.hostReceived)}, got ${JSON.stringify(hostReceived)}`)
  }

  // ── エラー・通知 ────────────────────────────────────────────────────
  if (state.errorKind !== expected.error.kind) {
    fail(`error: expected ${expected.error.kind}, got ${state.errorKind}`)
  }
  if (expected.error.text !== undefined && state.errorText !== expected.error.text) {
    fail(`error: expected text ${JSON.stringify(expected.error.text)}, got ${JSON.stringify(state.errorText)}`)
  }
  if (expected.error.kind === 'none') {
    if (state.errorText.trim() !== '') fail(`error: kind none なのに文がある (${state.errorText})`)
    if (aria.ariaInvalid === 'true') fail('error: kind none なのに aria-invalid=true')
  } else if (expected.error.kind === 'red-text') {
    if (state.errorText.trim() === '') fail('error: 赤字の文が空')
    if (aria.ariaInvalid !== 'true') fail('error: aria-invalid=true ではない')
    if (state.errorText.trim() !== '' && !(await hasRedText(page, state.errorText.trim()))) {
      fail(`error: ${JSON.stringify(state.errorText)} が赤い文字で表示されていない`)
    }
  }
  if (announcement !== expected.announcement) {
    fail(`announcement: expected ${JSON.stringify(expected.announcement)}, got ${JSON.stringify(announcement)}`)
  }
  if (expected.stateConveyedBeyondColorOrPosition) {
    const describedError =
      state.errorText.trim() !== '' &&
      aria.describedbyTexts.some((text) => normalizeText(text).includes(state.errorText.trim()))
    if (!(aria.ariaInvalid === 'true' && state.errorText.trim() !== '' && describedError)) {
      fail('stateConveyedBeyondColorOrPosition: 色や位置だけでなく ARIA と文字で状態を伝えていない')
    }
  }

  // ── カレンダー ──────────────────────────────────────────────────────
  if (expected.calendarFocusDate !== undefined) {
    if (state.calendarFocusDate !== expected.calendarFocusDate) {
      fail(
        `calendarFocusDate: expected ${String(expected.calendarFocusDate)}, got ${String(state.calendarFocusDate)}`,
      )
    }
    if (expected.calendarFocusDate !== null && !aria.calendarFocusInDialog) {
      fail('calendarFocusDate: カレンダーの日付ボタンにフォーカスが無い')
    }
  }

  // ── 候補 ────────────────────────────────────────────────────────────
  if (expected.candidates !== undefined) {
    if (optionTexts.length !== expected.candidates.length) {
      fail(`candidates: expected ${expected.candidates.length} 件, got ${optionTexts.length} 件 (${JSON.stringify(optionTexts)})`)
    } else {
      for (const [index, candidate] of expected.candidates.entries()) {
        const text = optionTexts[index] ?? ''
        if (candidate.text !== undefined && !text.includes(candidate.text)) {
          fail(`candidates: ${index} 番目に ${JSON.stringify(candidate.text)} が無い (${text})`)
        }
        if (candidate.date !== null && !text.includes(candidate.date)) {
          fail(`candidates: ${index} 番目に日付 ${candidate.date} が無い (${text})`)
        }
      }
    }
  }
  if (expected.candidateTextIncludesDate) {
    const dates = (premise.candidates ?? []).map((candidate) => candidate.date).filter((date): date is string => date !== null)
    if (optionTexts.length === 0) {
      fail('candidateTextIncludesDate: 候補が無い')
    } else {
      for (const [index, text] of optionTexts.entries()) {
        const expectedDate = dates[index]
        if (!DATE_TEXT_PATTERN.test(text) && !(expectedDate && text.includes(expectedDate))) {
          fail(`candidateTextIncludesDate: 候補に日付の文字が無い (${text})`)
        }
      }
    }
  }

  // ── role・アクセシブル名（全ケースで確かめる） ────────────────────
  const expectedFieldName = premise.label ?? '日付'
  const namedCombobox = page.getByRole('combobox', { name: expectedFieldName, exact: true })
  if ((await namedCombobox.count()) !== 1 || !(await namedCombobox.first().isVisible())) {
    fail(`aria.fieldRole: role=combobox name=${JSON.stringify(expectedFieldName)} が 1 つでない`)
  }
  if (surface === 'candidate-list') {
    const listboxes = page.getByRole('listbox')
    if ((await listboxes.count()) !== 1 || !(await listboxes.first().isVisible())) {
      fail('aria.listboxRole: 可視の listbox が 1 つでない')
    }
    if (optionTexts.length === 0) fail('aria.optionRole: 可視の option が無い')
  }
  if (surface === 'calendar-dialog') {
    const dialogs = page.getByRole('dialog')
    if ((await dialogs.count()) !== 1 || !(await dialogs.first().isVisible())) {
      fail('aria.dialogRole: 可視の dialog が 1 つでない')
    }
  }

  // ── ARIA ────────────────────────────────────────────────────────────
  const expectedAria = expected.aria
  if (expectedAria) {
    if (expectedAria.fieldRole === 'combobox' && !aria.comboboxVisible) {
      fail('aria.fieldRole: combobox が可視でない')
    }
    if (expectedAria.fieldName !== undefined) {
      const named = page.getByRole('combobox', { name: expectedAria.fieldName, exact: true })
      if ((await named.count()) !== 1 || !(await named.first().isVisible())) {
        fail(`aria.fieldName: 名前 ${JSON.stringify(expectedAria.fieldName)} の combobox が 1 つでない`)
      }
    }
    if (expectedAria.listboxRole === 'listbox') {
      const listboxes = page.getByRole('listbox')
      if ((await listboxes.count()) !== 1 || !(await listboxes.first().isVisible())) {
        fail('aria.listboxRole: 可視の listbox が 1 つでない')
      }
    }
    if (expectedAria.optionRole === 'option') {
      if (optionTexts.length === 0) fail('aria.optionRole: 可視の option が無い')
    }
    if (expectedAria.expanded !== undefined && aria.expanded !== String(expectedAria.expanded)) {
      fail(`aria.expanded: expected ${String(expectedAria.expanded)}, got ${String(aria.expanded)}`)
    }
    if (expectedAria.haspopup !== undefined && aria.haspopup !== expectedAria.haspopup) {
      fail(`aria.haspopup: expected ${expectedAria.haspopup}, got ${String(aria.haspopup)}`)
    }
    if (expectedAria.controls !== undefined) {
      if (expectedAria.controls === 'none') {
        if (aria.controls !== null) fail(`aria.controls: expected none, got ${String(aria.controls)}`)
      } else if (expectedAria.controls === 'calendar-dialog') {
        if (!aria.controlsInfo?.exists) {
          fail(`aria.controls: ${String(aria.controls)} が実在しない`)
        } else if (!aria.controlsInfo.visible || aria.controlsInfo.role !== 'dialog') {
          fail(`aria.controls: ${String(aria.controls)} が可視の dialog を指していない`)
        }
      } else if (expectedAria.controls === 'listbox') {
        if (!aria.controlsInfo?.exists || aria.controlsInfo.role !== 'listbox') {
          fail(`aria.controls: ${String(aria.controls)} が listbox を指していない`)
        }
      } else if (expectedAria.controls === 'other-element') {
        if (!aria.controlsInfo?.exists) fail(`aria.controls: ${String(aria.controls)} が実在しない`)
      }
    }
    if (expectedAria.controlsExists === true && !aria.controlsInfo?.exists) {
      fail('aria.controlsExists: aria-controls の先が実在しない')
    }
    if (expectedAria.controlsExists === false && aria.controlsInfo?.exists) {
      fail('aria.controlsExists: aria-controls の先が実在する')
    }
    if (expectedAria.activedescendant === 'selected-option') {
      if (
        aria.activeDescendant === null ||
        !aria.activeDescendantInfo?.exists ||
        !aria.activeDescendantInfo.visible ||
        aria.activeDescendantInfo.role !== 'option' ||
        !aria.activeDescendantInfo.selected
      ) {
        fail(`aria.activedescendant: 選択中の option を指していない (${String(aria.activeDescendant)})`)
      }
    } else if (expectedAria.activedescendant === 'none') {
      if (aria.activeDescendant !== null) {
        fail(`aria.activedescendant: 選択中なしなのに ${aria.activeDescendant} を指す`)
      }
    }
    if (expectedAria.describedbyIncludesHint) {
      const hint = premise.hint ?? ''
      if (hint === '' || !aria.describedbyTexts.some((text) => normalizeText(text).includes(hint))) {
        fail('aria.describedbyIncludesHint: aria-describedby にヒントが入っていない')
      }
    }
    if (expectedAria.errorLiveRegion) {
      const errorText = state.errorText.trim()
      if (errorText === '' || !aria.liveRegionTexts.some((text) => text.includes(errorText))) {
        fail('aria.errorLiveRegion: エラー文が live region に入っていない')
      }
    }
    if (expectedAria.optionHasDateText) {
      if (optionTexts.length === 0 || !optionTexts.every((text) => DATE_TEXT_PATTERN.test(text))) {
        fail(`aria.optionHasDateText: 候補に日付の文字が無い (${JSON.stringify(optionTexts)})`)
      }
    }
  }

  // ── 配置 ────────────────────────────────────────────────────────────
  if (expected.layoutStable) {
    const boxAfter = await page.getByRole('combobox').first().boundingBox()
    if (
      !boxBefore ||
      !boxAfter ||
      Math.abs(boxBefore.x - boxAfter.x) > 1 ||
      Math.abs(boxBefore.y - boxAfter.y) > 1 ||
      Math.abs(boxBefore.width - boxAfter.width) > 1 ||
      Math.abs(boxBefore.height - boxAfter.height) > 1
    ) {
      fail('layoutStable: 候補が開いて欄の位置・大きさが変わった')
    }
  }

  return violations
}

/** ケースを実行し、違反を {caseId, message} の一覧で返す。 */
export async function checkUiContract(
  page: Page,
  targetConfig: UiContractTarget,
  testCases: readonly ContractCase[] = contractCases,
): Promise<UiContractViolation[]> {
  const violations: UiContractViolation[] = []
  for (const contractCase of testCases) {
    try {
      violations.push(...(await checkCase(page, targetConfig, contractCase)))
    } catch (error) {
      violations.push({
        caseId: contractCase.id,
        message: `runner: ${error instanceof Error ? error.message : String(error)}`,
      })
    }
  }
  return violations
}

/**
 * VE-3a のケース表を target 上で実行し、違反があれば例外にする。
 * targetConfig には fixture または example の URL を渡す。
 */
export async function runUiContract(
  page: Page,
  targetConfig: UiContractTarget,
  testCases: readonly ContractCase[] = contractCases,
): Promise<void> {
  const violations = await checkUiContract(page, targetConfig, testCases)
  if (violations.length > 0) {
    throw new Error(violations.map((violation) => `${violation.caseId}: ${violation.message}`).join('\n'))
  }
}
