import * as chrono from 'chrono-node'
import { corpus, refFor, ymd, emit } from './lib.mjs'
function run(opts) {
  return corpus().map((r) => {
    try {
      const res = chrono.ja.parse(r.input, refFor(r), opts)
      return { id: r.id, results: res.map((x) => ({ text: x.text, date: ymd(x.start.date()), hasTime: x.start.isCertain('hour'), certainDay: x.start.isCertain('day'), certainMonth: x.start.isCertain('month'), certainYear: x.start.isCertain('year'), iso: x.start.date().toString() })) }
    } catch (e) { return { id: r.id, error: String(e) } }
  })
}
emit('chrono', run({}))
emit('chrono_fwd', run({ forwardDate: true }))
