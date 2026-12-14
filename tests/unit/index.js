// `node --test tests/unit/` 진입점.
// Node 22는 디렉터리 인자를 테스트 파일 하나로 보고 `node tests/unit`처럼 실행하므로(→ 이 파일),
// 같은 폴더의 *.test.mjs를 모두 불러와 한 프로세스에서 실행한다.
// (`node --test tests/unit/*.test.mjs` 처럼 파일을 직접 줘도 된다.)
import { readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
for (const f of readdirSync(here).filter(n => n.endsWith('.test.mjs')).sort()) {
  await import(pathToFileURL(join(here, f)).href);
}
