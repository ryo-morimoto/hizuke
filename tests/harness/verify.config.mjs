// verify-runner.mjs が走らせる stage と profile の定義。
// stage 名は root package.json の script 名に合わせ、profile は実行順に並べる。

export const stages = {
  'check:context': {
    command: 'pnpm',
    args: ['run', 'check:context'],
    fix: '正本と地図のずれを直す（check:context が指したパス・リンク・ID）',
  },
  typecheck: {
    command: 'pnpm',
    args: ['run', 'typecheck'],
    fix: '型エラーを直して pnpm typecheck を再実行する',
  },
  test: {
    command: 'pnpm',
    args: ['run', 'test'],
    fix: '落ちたテストを直して pnpm test を再実行する',
  },
  build: {
    command: 'pnpm',
    args: ['run', 'build'],
    fix: 'ビルドエラーを直して pnpm build を再実行する',
  },
  'check:trace': {
    command: 'pnpm',
    args: ['run', 'check:trace'],
    fix: '決定と検証の対応のずれを直して pnpm check:trace を再実行する',
  },
  mutate: {
    command: 'pnpm',
    args: ['run', 'mutate'],
    fix: 'stryker の設定と生き残った変異を確認する',
  },
  bench: {
    command: 'pnpm',
    args: ['run', 'bench'],
    fix: 'bench の実行環境と失敗したランナーを確認する',
  },
  ui: {
    command: 'pnpm',
    args: ['exec', 'playwright', 'test'],
    fix: 'Playwright の失敗とレポートを確認する',
  },
}

export const profiles = {
  quick: ['check:context', 'typecheck', 'test'],
  ui: ['ui'],
  full: ['check:context', 'typecheck', 'test', 'build', 'check:trace', 'mutate', 'bench', 'ui'],
}

export default { stages, profiles }
