import { corpus, refFor, ymd, emit } from './lib.mjs'
const RealDate = Date
let REF = null
globalThis.Date = class extends RealDate {
  constructor(...a) { if (a.length === 0 && REF) super(REF.getTime()); else super(...a) }
  static now() { return REF ? REF.getTime() : RealDate.now() }
}
const { match, getDate } = await import('japanese-date')
const rows = corpus().map((r) => {
  REF = refFor(r)
  try {
    const m = match(r.input)
    const d = getDate(r.input)
    return { id: r.id, matches: m.map((x) => x.elem), dates: d.map((x) => ymd(x)), raw: d.map((x) => x.toString()) }
  } catch (e) { return { id: r.id, error: String(e).slice(0, 150) } }
})
Date = RealDate
emit('japanese_date', rows)
