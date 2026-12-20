/**
 * 受け入れテストが使う実装の差し込み口。
 *
 * 読み取りは hizuke（層 1）と @hizuke/locale-ja（層 2）に接続する。
 * 入力欄の開き方（openField）は層 3 の実装（B3）が入るまで、台の fixture を使う。
 */
import { createDateReader } from 'hizuke'
import { jaLocalePack } from '@hizuke/locale-ja'
import { createFixtureAcceptanceTarget } from './fixtures/fixture-target.js'
import type { AcceptanceTarget } from './target.js'

export function createAcceptanceTarget(): AcceptanceTarget {
  const reader = createDateReader(jaLocalePack)
  const fixture = createFixtureAcceptanceTarget()
  return {
    name: 'hizuke-core',
    suggest(input, context) {
      return reader.suggest(input, context)
    },
    openField(premise) {
      return fixture.openField(premise)
    },
  }
}
