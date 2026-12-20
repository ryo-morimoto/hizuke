import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '../helpers/evidence.js'
import { contractCases, type ContractCase, type Premise } from './cases.js'
import {
  checkUiContract,
  executeUiContractOperations,
  openUiContract,
  runUiContract,
  type UiContractTarget,
} from './runner.js'

const fixtureTarget: UiContractTarget = { name: 'fixture', url: '/contract.html' }

function caseById(id: string): ContractCase {
  const found = contractCases.find((contractCase) => contractCase.id === id)
  if (!found) throw new Error(`contract case not found: ${id}`)
  return found
}

async function expectNoAxeViolations(page: Parameters<typeof openUiContract>[0]): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze()
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([])
}

async function openState(page: Parameters<typeof openUiContract>[0], premise: Premise): Promise<void> {
  await openUiContract(page, fixtureTarget, premise)
}

// traceability（check:trace）が UI ケースのタグを拾えるよう、[D-*] 形式で一覧を持つ。
// 実データとのずれは下のテストで検出する。
const TRACE_TAGS = [
  '[D-001]',
  '[D-005]',
  '[D-012]',
  '[D-013]',
  '[D-030]',
  '[D-041]',
  '[D-050]',
  '[D-051]',
  '[D-052]',
  '[D-053]',
  '[D-054]',
  '[D-060]',
  '[D-061]',
  '[D-063]',
  '[D-070]',
  '[D-071]',
  '[D-080]',
  '[D-081]',
  '[D-082]',
  '[D-090]',
  '[D-096]',
  '[D-097]',
  '[D-098]',
  '[D-099]',
  '[D-105]',
  '[D-108]',
  '[D-112]',
  '[G-10]',
  '[G-11]',
  '[G-12]',
  '[G-13]',
  '[G-15]',
  '[policy:host-keys]',
  '[policy:open-trigger]',
  '[policy:pass-enter-after-commit]',
  '[policy:pick-shortcut]',
  '[policy:unresolved-enter]',
  '[policy:week-start]',
] as const

test.describe('VE-3b UI 契約（fixture conformant）', () => {
  for (const contractCase of contractCases) {
    test(`${contractCase.id} ${contractCase.tags.map((tag) => `[${tag}]`).join(' ')}`, async ({ page }) => {
      await runUiContract(page, fixtureTarget, [contractCase])
    })
  }
})

test('UI 契約ケース表のタグが trace の一覧と一致する', () => {
  const actual = [...new Set(contractCases.flatMap((contractCase) => contractCase.tags.map((tag) => `[${tag}]`)))].sort()
  expect([...TRACE_TAGS].sort()).toEqual(actual)
})

test('example URL を target にして契約ケースを実行できる', async ({ page, baseURL }) => {
  const urlTarget: UiContractTarget = {
    name: 'example-url-target',
    url: new URL('/contract.html', baseURL ?? 'http://127.0.0.1:4173').href,
  }
  await runUiContract(page, urlTarget, [caseById('closed-focus-does-not-open')])
})

test.describe('VE-3b アクセシビリティ（axe・ARIA snapshot・role/name）', () => {
  test('閉じている状態: role/name と axe、小さな ARIA snapshot', async ({ page }) => {
    await openState(page, caseById('closed-focus-does-not-open').premise)
    const combobox = page.getByRole('combobox', { name: '日付' })
    await expect(combobox).toBeVisible()
    await expect(combobox).toHaveAttribute('aria-expanded', 'false')
    await expect(combobox).toHaveAttribute('aria-haspopup', 'dialog')
    await expect(page.getByRole('listbox', { name: '日付の候補' })).toBeHidden()
    await expectNoAxeViolations(page)
    await expect(combobox).toMatchAriaSnapshot('- combobox "日付"')
  })

  test('候補リストを開いた状態: role/name と axe、小さな ARIA snapshot', async ({ page }) => {
    await openState(page, caseById('aria-combobox-listbox-option-have-roles-and-names').premise)
    const combobox = page.getByRole('combobox', { name: '日付' })
    const listbox = page.getByRole('listbox', { name: '日付の候補' })
    const option = page.getByRole('option', { name: /明日 2026-12-21/ })
    await expect(combobox).toHaveAttribute('aria-expanded', 'true')
    await expect(combobox).toHaveAttribute('aria-controls', 'date-listbox')
    await expect(combobox).toHaveAttribute('aria-activedescendant', 'date-option-1')
    await expect(listbox).toBeVisible()
    await expect(option).toBeVisible()
    await expect(option).toHaveAttribute('aria-selected', 'true')
    await expectNoAxeViolations(page)
    await expect(listbox).toMatchAriaSnapshot(`
      - listbox "日付の候補":
        - option "明日 2026-12-21" [selected]
    `)
  })

  test('カレンダー dialog を開いた状態: role/name と axe、小さな ARIA snapshot', async ({ page }) => {
    await openState(page, caseById('calendar-open-focuses-field-date').premise)
    await executeUiContractOperations(page, [{ type: 'open-calendar' }])
    const combobox = page.getByRole('combobox', { name: '日付' })
    const dialog = page.getByRole('dialog', { name: 'カレンダー 2026年12月' })
    const grid = page.getByRole('grid', { name: 'カレンダー 2026年12月' })
    const focusedDay = page.getByRole('button', { name: '2026年12月25日' })
    await expect(combobox).toHaveAttribute('aria-haspopup', 'dialog')
    await expect(combobox).toHaveAttribute('aria-controls', 'date-dialog')
    await expect(dialog).toBeVisible()
    await expect(grid).toBeVisible()
    await expect(focusedDay).toBeFocused()
    await expectNoAxeViolations(page)
    await expect(dialog.getByRole('heading')).toMatchAriaSnapshot('- heading "カレンダー 2026年12月" [level=2]')
  })

  test('選択中なしのエラー状態: role/name と axe、小さな ARIA snapshot', async ({ page }) => {
    await openState(page, caseById('aria-error-text-is-in-live-region').premise)
    await executeUiContractOperations(page, [{ type: 'key', key: 'Enter' }])
    const combobox = page.getByRole('combobox', { name: '日付' })
    const status = page.getByRole('status')
    await expect(combobox).toBeVisible()
    await expect(combobox).toHaveAttribute('aria-expanded', 'true')
    await expect(combobox).toHaveAttribute('aria-invalid', 'true')
    await expect(status).toHaveText('↓ で選んで Enter')
    await expect(page.getByText('↓ で選んで Enter').first()).toBeVisible()
    await expectNoAxeViolations(page)
    await expect(status).toMatchAriaSnapshot('- status: ↓ で選んで Enter')
  })
})

const defectExpectations: ReadonlyArray<{
  defect: string
  cases: ReadonlyArray<{ id: string; messagePrefix: string }>
}> = [
  {
    defect: 'ime-enter-leak',
    cases: [
      { id: 'ime-safari-delayed-enter-keycode-229-does-not-commit', messagePrefix: 'surface' },
      { id: 'ime-composing-enter-does-not-commit', messagePrefix: 'surface' },
    ],
  },
  {
    defect: 'ime-escape-arrow-leak',
    cases: [
      { id: 'ime-composing-escape-does-not-close', messagePrefix: 'surface' },
      { id: 'ime-composing-arrows-do-not-move-or-pass', messagePrefix: 'hostReceived' },
    ],
  },
  {
    defect: 'select-first-on-ambiguous',
    cases: [
      { id: 'aria-activedescendant-absent-when-nothing-selected', messagePrefix: 'aria.activedescendant' },
      { id: 'blur-ambiguous-does-not-apply-leaves-red', messagePrefix: 'value' },
    ],
  },
  {
    defect: 'aria-controls-missing',
    cases: [{ id: 'calendar-controls-points-to-existing-dialog', messagePrefix: 'aria.controls' }],
  },
  {
    defect: 'calendar-escape-commits',
    cases: [{ id: 'calendar-escape-cancels-and-returns-to-field', messagePrefix: 'value' }],
  },
  {
    defect: 'enter-no-selection-wrong',
    cases: [
      { id: 'open-enter-no-selection-table-passes-and-leaves-red', messagePrefix: 'hostReceived' },
      { id: 'open-enter-no-selection-form-stays-and-guides', messagePrefix: 'surface' },
    ],
  },
  {
    defect: 'no-live-region',
    cases: [
      { id: 'open-enter-no-selection-form-stays-and-guides', messagePrefix: 'announcement' },
      { id: 'aria-error-text-is-in-live-region', messagePrefix: 'aria.errorLiveRegion' },
    ],
  },
  {
    defect: 'no-describedby',
    cases: [{ id: 'aria-describedby-includes-hint', messagePrefix: 'aria.describedbyIncludesHint' }],
  },
]

test.describe('VE-3b defect 自己テスト（各違反が対応ケースで落ちる）', () => {
  for (const expectation of defectExpectations) {
    test(`defect ${expectation.defect} を対応ケースで検出する`, async ({ page }) => {
      const target: UiContractTarget = {
        name: `fixture-defect-${expectation.defect}`,
        url: `/contract.html?defect=${expectation.defect}`,
      }
      const cases = expectation.cases.map((entry) => caseById(entry.id))
      const violations = await checkUiContract(page, target, cases)
      for (const entry of expectation.cases) {
        const caseViolations = violations.filter((violation) => violation.caseId === entry.id)
        expect(caseViolations.length, `${expectation.defect} が ${entry.id} で検出されない`).toBeGreaterThan(0)
        expect(
          caseViolations.some((violation) => violation.message.startsWith(entry.messagePrefix)),
          `${expectation.defect} の ${entry.id} で ${entry.messagePrefix} の違反が出ない: ${caseViolations
            .map((violation) => violation.message)
            .join(' | ')}`,
        ).toBe(true)
      }
    })
  }
})
