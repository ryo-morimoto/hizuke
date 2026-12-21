import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '../helpers/evidence.js'
import { contractCases, type ContractCase } from '../contract/cases.js'
import {
  executeUiContractOperations,
  openUiContract,
  runUiContract,
  type UiContractTarget,
} from '../contract/runner.js'

const exampleTarget: UiContractTarget = {
  name: 'example-react-aria-combobox',
  url: 'http://127.0.0.1:5181/contract.html',
}

test.describe('VE-3b UI 契約（examples/react-aria-combobox）', () => {
  for (const contractCase of contractCases) {
    test(`${contractCase.id} ${contractCase.tags.map((tag) => `[${tag}]`).join(' ')}`, async ({ page }) => {
      await runUiContract(page, exampleTarget, [contractCase])
    })
  }
})

test('example のページが表示される', async ({ page }) => {
  await page.goto('http://127.0.0.1:5181/')
  await expect(page.getByRole('heading', { name: /hizuke example/ })).toBeVisible()
})

function caseById(id: string): ContractCase {
  const found = contractCases.find((contractCase) => contractCase.id === id)
  if (!found) throw new Error(`contract case not found: ${id}`)
  return found
}

async function expectNoAxeViolations(page: Parameters<typeof openUiContract>[0]): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze()
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([])
}

test.describe('example のアクセシビリティ（axe・ARIA snapshot・role/name）', () => {
  test('閉じている状態: role/name と axe、小さな ARIA snapshot', async ({ page }) => {
    await openUiContract(page, exampleTarget, caseById('closed-focus-does-not-open').premise)
    const combobox = page.getByRole('combobox', { name: '日付' })
    await expect(combobox).toBeVisible()
    await expect(combobox).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await expectNoAxeViolations(page)
    await expect(combobox).toMatchAriaSnapshot('- combobox "日付"')
  })

  test('候補リストを開いた状態: role/name と axe、小さな ARIA snapshot', async ({ page }) => {
    await openUiContract(
      page,
      exampleTarget,
      caseById('aria-combobox-listbox-option-have-roles-and-names').premise,
    )
    const combobox = page.getByRole('combobox', { name: '日付' })
    const listbox = page.getByRole('listbox', { name: /日付の候補/ })
    const option = page.getByRole('option', { name: '明日 2026-12-21(月)' })
    await expect(combobox).toHaveAttribute('aria-expanded', 'true')
    const listboxId = await listbox.getAttribute('id')
    const optionId = await option.getAttribute('id')
    if (!listboxId || !optionId) throw new Error('候補リストまたは候補の id が無い')
    await expect(combobox).toHaveAttribute('aria-controls', listboxId)
    await expect(combobox).toHaveAttribute('aria-activedescendant', optionId)
    await expect(listbox).toBeVisible()
    await expect(option).toBeVisible()
    await expect(option).toHaveAttribute('aria-selected', 'true')
    await expectNoAxeViolations(page)
    await expect(listbox).toMatchAriaSnapshot(`
      - listbox "日付の候補 日付":
        - option "明日 2026-12-21(月)" [selected]
    `)
  })

  test('カレンダー dialog を開いた状態: role/name と axe、小さな ARIA snapshot', async ({ page }) => {
    await openUiContract(
      page,
      exampleTarget,
      caseById('calendar-open-focuses-field-date').premise,
    )
    await executeUiContractOperations(page, [{ type: 'open-calendar' }])
    const combobox = page.getByRole('combobox', { name: '日付' })
    const dialog = page.getByRole('dialog', { name: 'カレンダー' })
    const grid = page.getByRole('grid', { name: 'カレンダー, 2026年12月' })
    const focusedDay = page.getByRole('button', { name: /2026年12月25日/ })
    await expect(combobox).toHaveAttribute('aria-haspopup', 'dialog')
    const dialogId = await dialog.getAttribute('id')
    if (!dialogId) throw new Error('カレンダー dialog の id が無い')
    await expect(combobox).toHaveAttribute('aria-controls', dialogId)
    await expect(dialog).toBeVisible()
    await expect(grid).toBeVisible()
    await expect(focusedDay).toBeFocused()
    await expectNoAxeViolations(page)
    await expect(dialog.getByRole('heading')).toMatchAriaSnapshot(
      '- heading "カレンダー, 2026年12月" [level=2]',
    )
  })

  test('選択中なしのエラー状態: role/name と axe、小さな ARIA snapshot', async ({ page }) => {
    await openUiContract(
      page,
      exampleTarget,
      caseById('aria-error-text-is-in-live-region').premise,
    )
    await executeUiContractOperations(page, [{ type: 'key', key: 'Enter' }])
    const combobox = page.getByRole('combobox', { name: '日付' })
    const status = page.getByRole('status')
    await expect(combobox).toBeVisible()
    await expect(combobox).toHaveAttribute('aria-expanded', 'true')
    await expect(combobox).toHaveAttribute('aria-invalid', 'true')
    await expect(status).toHaveText('↓ で選んで Enter')
    await expect(page.getByRole('alert')).toHaveText('↓ で選んで Enter')
    await expectNoAxeViolations(page)
    await expect(status).toMatchAriaSnapshot('- status: ↓ で選んで Enter')
  })
})

test('example の画面で hizuke の読み取り結果が候補になり、Enter で確定する', async ({ page }) => {
  await page.goto('http://127.0.0.1:5181/')
  const first = page.getByRole('combobox', { name: '日付1' })
  await expect(first).toBeVisible()
  await first.fill('明日')
  const listbox = page.getByRole('listbox', { name: /日付の候補/ })
  await expect(listbox).toBeVisible()
  await expect(page.getByRole('option', { name: /^明日 \d{4}-\d{2}-\d{2}\(/ })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await first.press('Enter')
  await expect(listbox).toBeHidden()
  await expect(first).toHaveValue(/^\d{4}-\d{2}-\d{2}$/)
})
