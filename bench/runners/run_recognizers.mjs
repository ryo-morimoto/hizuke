// usage: node run_recognizers.mjs <tag> <culture> <fallback true|false>
import * as R from '@microsoft/recognizers-text-suite'
import { corpus, refFor, emit } from './lib.mjs'
const [tag, culture, fb] = process.argv.slice(2)
const rows = corpus().map((r) => {
  try {
    const res = R.recognizeDateTime(r.input, culture, R.DateTimeOptions.None, refFor(r), fb === 'true')
    return { id: r.id, results: res.map((x) => ({ text: x.text, typeName: x.typeName, values: x.resolution.values })) }
  } catch (e) { return { id: r.id, error: String(e).slice(0, 200) } }
})
emit(tag, rows)
