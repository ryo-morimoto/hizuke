export function classify(value: number): string {
  if (value < 0) return 'negative'
  if (value === 0) return 'zero'
  if (value < 10) return 'small'
  return 'large'
}

export function sumEven(values: readonly number[]): number {
  let total = 0
  for (const value of values) {
    if (value % 2 === 0) total += value
  }
  return total
}
