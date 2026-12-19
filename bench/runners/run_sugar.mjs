import Sugar from 'sugar'
import 'sugar/locales/ja.js'
import { corpus, refFor, ymd, emit } from './lib.mjs'
Sugar.Date.setLocale('ja')
function run(opts) {
  return corpus().map((r) => {
    try {
      const ref = refFor(r)
      Sugar.Date.setOption('newDateInternal', () => new Date(ref.getTime()))
      const d = Sugar.Date.create(r.input, { locale: 'ja', ...opts })
      const ok = d instanceof Date && !isNaN(d.getTime())
      return { id: r.id, valid: ok, date: ok ? ymd(d) : null, iso: ok ? d.toString() : String(d) }
    } catch (e) { return { id: r.id, error: String(e) } }
  })
}
emit('sugar', run({}))
emit('sugar_future', run({ future: true }))
