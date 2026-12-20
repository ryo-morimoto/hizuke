/**
 * 受け入れテストが差し込む実装の口。
 *
 * Gherkin の読み取りシナリオと bench は suggest、候補リストの開き方のシナリオは
 * openField を使う。実装（B1/B2）はこの型に合わせたアダプターを plug.ts から返す。
 */
import type { DateSuggestion, Policy } from '../../packages/hizuke/src/types.js'

export type Awaitable<T> = T | Promise<T>

export interface AcceptanceContext {
  today: string
  base: string
  locale: string
  policy: Policy
}

export type AcceptanceFieldScene = 'table-cell' | 'form-field'
export type AcceptanceFieldMode = 'instant' | 'launch'

export interface AcceptanceFieldPremise {
  scene: AcceptanceFieldScene
  mode: AcceptanceFieldMode
  today: string
  /** 欄に既に入っている日付（YYYY-MM-DD）。空なら undefined。 */
  value?: string
}

export interface AcceptanceFieldObservation {
  candidateListVisible: boolean
  /** 'field' | 'next-cell' | 'host' など、フォーカスがある場所。 */
  focus: string
}

export interface AcceptanceFieldSession {
  focusField(): Awaitable<void>
  tabIntoField(): Awaitable<void>
  /** Tab で次のセルへ移る。移った先のフォーカス名を返す。 */
  tabNext(): Awaitable<string>
  startTyping(): Awaitable<void>
  pressSpace(): Awaitable<void>
  observe(): Awaitable<AcceptanceFieldObservation>
}

export interface AcceptanceTarget {
  readonly name: string
  suggest(input: string, context: AcceptanceContext): Awaitable<DateSuggestion>
  openField(premise: AcceptanceFieldPremise): AcceptanceFieldSession
}

export class AcceptanceUnimplementedError extends Error {
  constructor(api: string) {
    super(`受け入れテストの実装が未接続: ${api}`)
    this.name = 'AcceptanceUnimplementedError'
  }
}
