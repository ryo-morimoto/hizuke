import fs from 'node:fs'
export const TODAY = [2026, 12, 17]
export function corpus() {
  const lines = fs.readFileSync(process.env.CORPUS ? process.env.CORPUS : new URL('../corpus/main.tsv', import.meta.url), 'utf8').split('\n').filter(Boolean)
  lines.shift()
  return lines.map((l) => {
    const [id, input, base, expected, note] = l.split('\t')
    return { id: Number(id), input, base: base || '', expected, note: note || '' }
  })
}
// reference instant: noon JST of base (or today) — TZ=Asia/Tokyo is forced by the caller
export function refFor(row) {
  const [y, m, d] = row.base ? row.base.split('-').map(Number) : TODAY
  return new Date(y, m - 1, d, 12, 0, 0)
}
export const ymd = (dt) =>
  `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
export function emit(lib, rows) {
  fs.writeFileSync(`${process.env.OUT}/${lib}.json`, JSON.stringify(rows, null, 1))
}
