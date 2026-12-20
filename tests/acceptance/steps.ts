/**
 * 受け入れシナリオの手順定義。
 *
 * 手順は日本語の Gherkin の文をそのまま当てる。期待値は data/decisions.yaml・
 * data/policies.yaml と features/*.feature にあり、ここでは値を持たずに比べる。
 */
import type { DateSuggestion, Policy } from '../../packages/hizuke/src/types.js'
import * as calendar from '../verification/oracle/calendar.js'
import type {
  AcceptanceContext,
  AcceptanceFieldObservation,
  AcceptanceFieldSession,
  AcceptanceTarget,
  Awaitable,
} from './target.js'

export interface AcceptanceWorld {
  readonly target: AcceptanceTarget
  readonly policy: Policy
  today: string
  fieldValue: string | null
  input: string | null
  result: DateSuggestion | null
  field: AcceptanceFieldSession | null
  fieldObservation: AcceptanceFieldObservation | null
}

export interface StepDefinition {
  pattern: RegExp
  run(world: AcceptanceWorld, match: RegExpExecArray): Awaitable<void>
}

export function createWorld(target: AcceptanceTarget, policy: Policy, today: string): AcceptanceWorld {
  return {
    target,
    policy,
    today,
    fieldValue: null,
    input: null,
    result: null,
    field: null,
    fieldObservation: null,
  }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function summarize(result: DateSuggestion): string {
  const candidates = result.candidates.map((candidate) => candidate.iso).join(', ')
  return `status=${result.status}, selected=${result.selected}, candidates=[${candidates}]`
}

function requireResult(world: AcceptanceWorld): DateSuggestion {
  assert(
    world.result !== null,
    `候補をまだ読んでいない（入力: ${JSON.stringify(world.input)}）`,
  )
  return world.result
}

function requireField(world: AcceptanceWorld): AcceptanceFieldSession {
  assert(
    world.field !== null,
    '日付欄の場面がまだ用意されていない（前提の手順が先に要る）',
  )
  return world.field
}

function requireObservation(world: AcceptanceWorld): AcceptanceFieldObservation {
  assert(
    world.fieldObservation !== null,
    '候補リストの状態をまだ観測していない（操作の手順が先に要る）',
  )
  return world.fieldObservation
}

function assertFieldListVisible(world: AcceptanceWorld, expected: boolean): void {
  const observation = requireObservation(world)
  assert(
    observation.candidateListVisible === expected,
    `候補リストが${expected ? '出る' : '出ない'}と期待したが、実際は${observation.candidateListVisible ? '出た' : '出なかった'}（focus=${observation.focus}）`,
  )
}

function parseExpectedList(text: string): string[] {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
}

function fieldPremise(
  world: AcceptanceWorld,
  scene: 'table-cell' | 'form-field',
  mode: 'instant' | 'launch',
): AcceptanceFieldSession {
  if (typeof world.target.openField !== 'function') {
    throw new Error('未実装: AcceptanceTarget.openField が無い')
  }
  const premise =
    world.fieldValue === null
      ? { scene, mode, today: world.today }
      : { scene, mode, today: world.today, value: world.fieldValue }
  const field = world.target.openField(premise)
  assert(field !== undefined && field !== null, 'openField が日付欄のセッションを返さない（未実装）')
  world.field = field
  world.fieldObservation = null
  return field
}

async function observe(world: AcceptanceWorld): Promise<AcceptanceFieldObservation> {
  const field = requireField(world)
  const observation = await field.observe()
  assert(
    observation !== undefined && observation !== null,
    '日付欄の observe が観測結果を返さない（未実装）',
  )
  world.fieldObservation = observation
  return observation
}

export function createStepDefinitions(): StepDefinition[] {
  const steps: StepDefinition[] = [
    // ── 読み取りの前提 ──
    {
      pattern: /^今日は\s+(\d{4}-\d{2}-\d{2})(?:（[^）]+）)?$/,
      run(world, match) {
        const today = match[1]!
        assert(calendar.isValid(today), `今日の日付が存在しない: ${today}`)
        world.today = today
      },
    },
    {
      pattern: /^日付欄は空$/,
      run(world) {
        world.fieldValue = null
      },
    },
    {
      pattern: /^日付欄に\s+(\d{4}-\d{2}-\d{2})\s+が入っている$/,
      run(world, match) {
        const value = match[1]!
        assert(calendar.isValid(value), `日付欄の設定日が存在しない: ${value}`)
        world.fieldValue = value
      },
    },

    // ── 読み取りの操作と期待 ──
    {
      pattern: /^利用者が日付欄に「(.+)」と打つ$/,
      async run(world, match) {
        const input = match[1]!
        world.input = input
        const context: AcceptanceContext = {
          today: world.today,
          base: world.fieldValue ?? world.today,
          locale: 'ja-JP',
          policy: world.policy,
        }
        if (typeof world.target.suggest !== 'function') {
          throw new Error('未実装: AcceptanceTarget.suggest が無い')
        }
        const result = await world.target.suggest(input, context)
        assert(
          result !== undefined && result !== null,
          `suggest が結果を返さない（未実装の可能性）: 入力=${JSON.stringify(input)}`,
        )
        assert(
          Array.isArray(result.candidates) && Number.isInteger(result.selected) && typeof result.status === 'string',
          `suggest の結果の形が DateSuggestion でない: 入力=${JSON.stringify(input)} 実際=${JSON.stringify(result)}`,
        )
        world.result = result
      },
    },
    {
      pattern: /^候補の先頭が「([^」]+)」になる$/,
      run(world, match) {
        const expected = match[1]!
        const result = requireResult(world)
        assert(
          result.candidates.length > 0,
          `候補の先頭が「${expected}」になると期待したが、候補が空（${summarize(result)}）`,
        )
        const actual = result.candidates[0]!.iso
        assert(
          actual === expected,
          `候補の先頭が「${expected}」になると期待したが、実際は「${actual}」（${summarize(result)}）`,
        )
      },
    },
    {
      pattern: /^候補の先頭が「([^」]+)」で、選択中になる$/,
      run(world, match) {
        const expected = match[1]!
        const result = requireResult(world)
        assert(
          result.candidates.length > 0,
          `候補の先頭が「${expected}」で選択中になると期待したが、候補が空（${summarize(result)}）`,
        )
        const actual = result.candidates[0]!.iso
        assert(
          actual === expected,
          `候補の先頭が「${expected}」になると期待したが、実際は「${actual}」（${summarize(result)}）`,
        )
        assert(
          result.selected === 0,
          `候補の先頭が選択中になると期待したが、selected=${result.selected}（${summarize(result)}）`,
        )
        assert(
          result.status === 'decided',
          `選択中があるなら status は decided のはず。実際は ${result.status}（${summarize(result)}）`,
        )
      },
    },
    {
      pattern: /^候補に「([^」]+)」が並ぶ$/,
      run(world, match) {
        const expected = parseExpectedList(match[1]!)
        const result = requireResult(world)
        const actual = result.candidates.map((candidate) => candidate.iso)
        assert(
          actual.length === expected.length && actual.every((iso, index) => iso === expected[index]),
          `候補が [${expected.join(', ')}] と並ぶと期待したが、実際は [${actual.join(', ')}]（${summarize(result)}）`,
        )
      },
    },
    {
      pattern: /^選択中の候補は無い$/,
      run(world) {
        const result = requireResult(world)
        assert(
          result.selected === -1,
          `選択中の候補が無いと期待したが、selected=${result.selected}（${summarize(result)}）`,
        )
      },
    },
    {
      pattern: /^候補に「([^」]+)」も出る$/,
      run(world, match) {
        const expected = match[1]!
        const result = requireResult(world)
        const actual = result.candidates.map((candidate) => candidate.iso)
        assert(
          actual.includes(expected),
          `候補に「${expected}」も出ると期待したが、候補は [${actual.join(', ')}]（${summarize(result)}）`,
        )
      },
    },
    {
      pattern: /^(\d{4}-\d{2}-\d{2})（今日 \+ (\d+)）にはならない$/,
      run(world, match) {
        const forbidden = match[1]!
        const offset = Number(match[2])
        const expected = calendar.addDays(world.today, offset)
        assert(
          forbidden === expected,
          `仕様の日付が今日 + ${offset} と食い違う: ${forbidden}（今日 + ${offset} = ${expected}）`,
        )
        const result = requireResult(world)
        const actual = result.candidates.map((candidate) => candidate.iso)
        assert(
          !actual.includes(forbidden),
          `候補に「${forbidden}」が出ないと期待したが、候補は [${actual.join(', ')}]（${summarize(result)}）`,
        )
      },
    },

    // ── 入力欄の前提と操作 ──
    {
      pattern: /^日付欄が即時モードである$/,
      run(world) {
        fieldPremise(world, 'form-field', 'instant')
      },
    },
    {
      pattern: /^表のセルの日付欄が起動モードである$/,
      run(world) {
        fieldPremise(world, 'table-cell', 'launch')
      },
    },
    {
      pattern: /^表のセルの日付欄が起動モードで、候補リストは閉じている$/,
      run(world) {
        fieldPremise(world, 'table-cell', 'launch')
      },
    },
    {
      pattern: /^利用者が日付欄にフォーカスする$/,
      async run(world) {
        await requireField(world).focusField()
        await observe(world)
      },
    },
    {
      pattern: /^利用者が Tab で、その日付欄にフォーカスする$/,
      async run(world) {
        await requireField(world).tabIntoField()
        await observe(world)
      },
    },
    {
      pattern: /^利用者が「(.+)」をする$/,
      async run(world, match) {
        const operation = match[1]!
        const field = requireField(world)
        if (operation === '文字を打ち始める') {
          await field.startTyping()
        } else if (operation === 'space') {
          await field.pressSpace()
        } else {
          throw new Error(`未知の操作: ${operation}`)
        }
        await observe(world)
      },
    },
    {
      pattern: /^候補リストが出る$/,
      run(world) {
        assertFieldListVisible(world, true)
      },
    },
    {
      pattern: /^候補リストは出ない$/,
      run(world) {
        assertFieldListVisible(world, false)
      },
    },
    {
      pattern: /^次の Tab で、右隣のセルへ移れる$/,
      async run(world) {
        const focus = await requireField(world).tabNext()
        assert(
          focus === 'next-cell',
          `次の Tab で右隣のセル（next-cell）へ移ると期待したが、実際のフォーカスは ${focus}`,
        )
        await observe(world)
      },
    },
  ]
  return steps
}
