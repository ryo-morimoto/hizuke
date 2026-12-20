import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { loadBusinessPolicy } from './policy.js'
import {
  BENCH_EXPECTATION_TAGS,
  FEATURE_TAGS,
} from './tags.js'
import { loadFeatureDir } from './gherkin.js'

const root = resolve(import.meta.dirname, '../..')

interface DecisionsDoc {
  decisions?: Array<{ id?: string; status?: string }>
}

interface PoliciesDoc {
  invariants?: Array<{ id?: string }>
  policies?: Array<{ id?: string }>
}

interface ReviewDoc {
  criteria?: Array<{ gaps?: Array<{ id?: string }> }>
}

function readYaml<T>(path: string): T {
  return parse(readFileSync(path, 'utf8')) as T
}

describe('受け入れテストと正本の結線', () => {
  it('feature ファイルすべてに根拠タグがあり、タグは正本に実在する', () => {
    const featureFiles = loadFeatureDir(resolve(root, 'tests/acceptance/features'), root).map(
      (feature) => feature.file.split('/').pop() ?? '',
    )
    for (const file of featureFiles) {
      expect(FEATURE_TAGS[file], `FEATURE_TAGS に ${file} が無い`).toBeDefined()
    }

    const decisions = readYaml<DecisionsDoc>(resolve(root, 'data/decisions.yaml')).decisions ?? []
    const policiesDoc = readYaml<PoliciesDoc>(resolve(root, 'data/policies.yaml'))
    const review = readYaml<ReviewDoc>(resolve(root, 'data/review.yaml'))
    const decisionStatus = new Map(decisions.map((item) => [item.id, item.status]))
    const invariantIds = new Set((policiesDoc.invariants ?? []).map((item) => item.id))
    const policyIds = new Set((policiesDoc.policies ?? []).map((item) => item.id))
    const gapIds = new Set(
      (review.criteria ?? []).flatMap((criterion) =>
        (criterion.gaps ?? []).map((gap) => gap.id),
      ),
    )

    const tags = new Set([
      ...Object.values(FEATURE_TAGS).flat(),
      ...Object.values(BENCH_EXPECTATION_TAGS).flat(),
    ])
    for (const tag of tags) {
      const inner = tag.slice(1, -1)
      if (inner.startsWith('D-')) {
        expect(decisionStatus.has(inner), `${tag} が data/decisions.yaml に無い`).toBe(true)
        expect(decisionStatus.get(inner), `${tag} は superseded`).not.toBe('superseded')
      } else if (inner.startsWith('I-')) {
        expect(invariantIds.has(inner), `${tag} が data/policies.yaml の invariants に無い`).toBe(true)
      } else if (inner.startsWith('G-')) {
        expect(gapIds.has(inner), `${tag} が data/review.yaml の gaps に無い`).toBe(true)
      } else if (inner.startsWith('policy:')) {
        const id = inner.slice('policy:'.length)
        expect(policyIds.has(id), `${tag} が data/policies.yaml の policies に無い`).toBe(true)
      } else {
        throw new Error(`未知のタグの形: ${tag}`)
      }
    }
  })

  it('policy は data/policies.yaml の ja・業務の表 の選択から読む', () => {
    const policy = loadBusinessPolicy()
    expect(policy.weekReckoning).toBe('mon')
    expect(policy.monthOverflow).toBe('clamp')
    expect(policy.yearOmitted).toEqual({ order: 'next-first', select: 'first' })
    expect(policy.bareNumber).toEqual(['day-of-month', 'day-offset'])
    expect(policy.nextWeek).toEqual(['start-of-next-week', 'plus-7-days'])
    expect(policy.nextWeekday).toEqual(['weekday-of-next-week', 'coming-weekday'])
    expect(policy.offsetAnchor).toBe('base')
    expect(policy.defaults).toEqual([
      'today',
      'offset:+1d',
      'offset:+2d',
      'start-of-next-week',
      'offset:+7d',
      'end-of-month',
    ])
    expect(policy.fuzzy).toBe('on')
    expect(policy.resolverReasons).toEqual(['unreadable'])
  })
})
