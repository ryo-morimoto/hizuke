/**
 * 受け入れテストが使う実装の差し込み口。
 *
 * B1/B2 が hizuke と @hizuke/locale-ja を AcceptanceTarget に合わせたら、
 * ここで差し替えるだけで Gherkin と bench の受け入れテストがその実装に対して走る。
 * 未接続の間は、台の自己テスト用 fixture を返す。
 */
import { createFixtureAcceptanceTarget } from './fixtures/fixture-target.js'
import type { AcceptanceTarget } from './target.js'

export function createAcceptanceTarget(): AcceptanceTarget {
  return createFixtureAcceptanceTarget()
}
