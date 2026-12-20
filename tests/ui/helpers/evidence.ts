import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { test as base, expect, type Page, type TestInfo } from '@playwright/test'

export const EVIDENCE_ROOT = 'artifacts/ui'
export const EVIDENCE_FILES = ['screenshot.png', 'dom.html', 'aria.yml', 'console.log', 'meta.json'] as const

export interface ConsoleRecorder {
  format(): string
}

export interface SaveEvidenceOptions {
  slug?: string
  consoleLog?: string
  /** テスト失敗以外の理由で保存するときの短い要約。 */
  reason?: string
}

export function slugify(value: string): string {
  const slug = value
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}._-]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80)
  return slug || 'test'
}

export function evidenceDir(testInfo: Pick<TestInfo, 'title' | 'project'>, slug = slugify(testInfo.title)): string {
  return path.resolve(process.cwd(), EVIDENCE_ROOT, slug, testInfo.project.name)
}

export function shouldSaveEvidence(
  testInfo: Pick<TestInfo, 'status' | 'expectedStatus'>,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (testInfo.status !== 'passed') return true
  return env.UI_EVIDENCE === '1'
}

export function failureSummary(testInfo: Pick<TestInfo, 'errors' | 'status' | 'expectedStatus'>): string {
  const first = testInfo.errors.find((error) => error.message?.trim())?.message
  if (first) {
    const line = first.split(/\r?\n/).map((part) => part.trim()).find(Boolean) ?? first
    return line.length > 200 ? `${line.slice(0, 197)}...` : line
  }
  return testInfo.status === 'passed' ? '' : `status=${testInfo.status}`
}

export function createConsoleRecorder(page: Page): ConsoleRecorder {
  const lines: string[] = []
  page.on('console', (message) => {
    lines.push(`[${message.type()}] ${message.text()}`)
  })
  page.on('pageerror', (error) => {
    lines.push(`[pageerror] ${error.message}`)
  })
  return {
    format: () => (lines.length > 0 ? `${lines.join('\n')}\n` : ''),
  }
}

/**
 * `artifacts/ui/<slug>/<project>/` に 5 種類の証跡を保存する。
 *
 * - screenshot.png: 全画面スクリーンショット
 * - dom.html: 現在の DOM
 * - aria.yml: body の ARIA スナップショット
 * - console.log: ページのコンソール出力と pageerror
 * - meta.json: browser, url, title, timestamp
 *
 * コンソールには保存先と短い失敗要約だけを出す（DOM やログ全文を出さない）。
 */
export async function saveEvidence(page: Page, testInfo: TestInfo, options: SaveEvidenceOptions = {}): Promise<string> {
  const dir = evidenceDir(testInfo, options.slug)
  await mkdir(dir, { recursive: true })

  const summarySource = options.reason ?? failureSummary(testInfo)
  const summary = summarySource.length > 200 ? `${summarySource.slice(0, 197)}...` : summarySource

  await page.screenshot({ path: path.join(dir, 'screenshot.png'), fullPage: true })
  await writeFile(path.join(dir, 'dom.html'), await page.content(), 'utf8')
  await writeFile(path.join(dir, 'aria.yml'), await page.locator('body').ariaSnapshot(), 'utf8')
  await writeFile(path.join(dir, 'console.log'), options.consoleLog ?? '', 'utf8')
  const meta = {
    browser: testInfo.project.name,
    url: page.url(),
    title: await page.title(),
    timestamp: new Date().toISOString(),
  }
  await writeFile(path.join(dir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8')

  const relativeDir = path.relative(process.cwd(), dir)
  console.log(`[ui-evidence] saved: ${relativeDir}${summary ? ` (${summary})` : ''}`)
  return dir
}

interface EvidenceFixtures {
  _evidenceConsole: ConsoleRecorder
  _evidence: void
}

/**
 * evidence フィクスチャを自動で付けた test。
 * 失敗時（および UI_EVIDENCE=1 の成功時）に 5 種類の証跡を自動保存する。
 */
export const test = base.extend<EvidenceFixtures>({
  _evidenceConsole: async ({ page }, use) => {
    await use(createConsoleRecorder(page))
  },
  _evidence: [
    async ({ page, _evidenceConsole }, use, testInfo) => {
      await use()
      if (!shouldSaveEvidence(testInfo)) return
      const reason = failureSummary(testInfo)
      await saveEvidence(page, testInfo, {
        consoleLog: _evidenceConsole.format(),
        ...(reason ? { reason } : {}),
      })
    },
    { auto: true },
  ],
})

export { expect }
