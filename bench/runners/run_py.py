import csv, json, os, sys
from datetime import datetime
os.environ['TZ'] = 'Asia/Tokyo'
import time; time.tzset()
import dateparser
from recognizers_date_time import recognize_datetime

rows = list(csv.DictReader(open(os.environ.get('CORPUS','../corpus.tsv'), encoding='utf-8'), delimiter='\t'))
def ref(r):
    y, m, d = map(int, (r['base'] or '2026-12-17').split('-'))
    return datetime(y, m, d, 12, 0, 0)

def dp(settings_extra):
    out = []
    for r in rows:
        try:
            s = {'RELATIVE_BASE': ref(r), 'TIMEZONE': 'Asia/Tokyo', 'RETURN_AS_TIMEZONE_AWARE': False}
            s.update(settings_extra)
            d = dateparser.parse(r['input'], languages=['ja'], settings=s)
            out.append({'id': int(r['id']), 'date': d.strftime('%Y-%m-%d') if d else None, 'iso': d.isoformat() if d else None})
        except Exception as e:
            out.append({'id': int(r['id']), 'error': repr(e)[:200]})
    return out

def rec(fb):
    out = []
    for r in rows:
        try:
            res = recognize_datetime(r['input'], 'ja-jp', reference=ref(r), fallback_to_default_culture=fb) if False else recognize_datetime(r['input'], 'ja-jp', 0, ref(r), fb)
            out.append({'id': int(r['id']), 'results': [{'text': x.text, 'values': x.resolution.get('values') if x.resolution else None} for x in res]})
        except Exception as e:
            out.append({'id': int(r['id']), 'error': repr(e)[:200]})
    return out

json.dump(dp({}), open(os.environ.get('OUT','out')+'/dateparser.json', 'w'), ensure_ascii=False, indent=1)
json.dump(dp({'PREFER_DATES_FROM': 'future'}), open(os.environ.get('OUT','out')+'/dateparser_future.json', 'w'), ensure_ascii=False, indent=1)
json.dump(rec(True), open(os.environ.get('OUT','out')+'/recognizers_py_ja_fallback.json', 'w'), ensure_ascii=False, indent=1)
json.dump(rec(False), open(os.environ.get('OUT','out')+'/recognizers_py_ja.json', 'w'), ensure_ascii=False, indent=1)
