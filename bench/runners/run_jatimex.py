import csv, json, os, time
os.environ['TZ'] = 'Asia/Tokyo'; time.tzset()
import pendulum
from ja_timex import TimexParser
rows = list(csv.DictReader(open(os.environ.get('CORPUS','../corpus.tsv'), encoding='utf-8'), delimiter='\t'))
out = []
for r in rows:
    y, m, d = map(int, (r['base'] or '2026-12-17').split('-'))
    ref = pendulum.datetime(y, m, d, 12, 0, 0, tz='Asia/Tokyo')
    try:
        tags = TimexParser(reference=ref).parse(r['input'])
        res = []
        for t in tags:
            try:
                dt = t.to_datetime()
                date = dt.strftime('%Y-%m-%d') if dt else None
            except Exception as e:
                date = 'ERR ' + repr(e)[:80]
            res.append({'text': t.text, 'type': t.type, 'date': date, 'value': getattr(t, 'value', None)})
        out.append({'id': int(r['id']), 'results': res})
    except Exception as e:
        out.append({'id': int(r['id']), 'error': repr(e)[:200]})
json.dump(out, open(os.environ.get('OUT','out')+'/jatimex.json', 'w'), ensure_ascii=False, indent=1)
