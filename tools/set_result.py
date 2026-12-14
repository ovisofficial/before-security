#!/usr/bin/env python3
"""reports/results.json에 실제 실행 결과 한 건을 기록합니다.
사용: python3 tools/set_result.py <suite_id> <passed> <total> [env] [evidence]
숫자는 실제로 실행한 시험의 출력에서만 옮겨 적습니다."""
import json, sys, datetime, pathlib
p = pathlib.Path(__file__).resolve().parent.parent / 'reports' / 'results.json'
d = json.loads(p.read_text(encoding='utf-8'))
sid, passed, total = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
s = next((x for x in d['suites'] if x['id'] == sid), None)
if s is None:
    s = {'id': sid, 'name': sid}; d['suites'].append(s)
s.update(passed=passed, total=total, status='pass' if passed == total else 'fail')
if len(sys.argv) > 4: s['env'] = sys.argv[4]
if len(sys.argv) > 5: s['evidence'] = sys.argv[5]
now = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat()
s['run_at'] = now; d['updated_at'] = now
p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(sid, s['status'], f'{passed}/{total}')
