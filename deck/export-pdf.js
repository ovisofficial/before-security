// PDF 만들기: node deck/export-pdf.js   (먼저 python3 deck/build.py)
// 슬라이드·단계마다 정지 화면(?print=N&step=S, 애니메이션 없음)을 1920×1080으로 찍어
// dist/BEFORE_deck.pdf 한 파일로 묶습니다. 3D는 소프트웨어 렌더러(SwiftShader)로 그립니다.
//   node deck/export-pdf.js --shots   PNG만 만들고(임시 폴더) PDF는 건너뜀(검사용)
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');

const html = path.join(__dirname, 'dist', 'index.html');
const pdfPath = path.join(__dirname, 'dist', 'BEFORE_deck.pdf');
// [print 값, 단계(null = 그 슬라이드의 마지막 단계)]
const PAGES = [
  [1, 1], [1, 2],          // ACT I   02:14 요청 → 질문
  [2, null],               // ACT II  판단 피로
  [3, null],               // ACT II  정보 비대칭 · 국가 안보
  [4, 0], [4, null],       // ACT III 두 평면(어긋남) → BEFORE
  [5, null],               // ACT III 두 제품
  [6, 0],                  // ACT IV  라이브 시연 (QR·링크·9단계)
  ['backup', null],        // ACT IV  백업 시연 캡처 12장 모아 보기
  [7, null],               // ACT V   차별점
  [8, null],               // ACT V   지금의 상태 · 검증 결과
  [9, null],               // ACT V   비전
  [10, null],              // 마무리
];

(async () => {
  if (!fs.existsSync(html)) { console.error('먼저 python3 deck/build.py 를 실행하세요'); process.exit(1); }
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'before-deck-pages-'));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const files = [];
  for (const [n, s] of PAGES) {
    const q = `?print=${n}` + (s === null ? '' : `&step=${s}`);
    await page.goto('file://' + html + q);
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });
    await page.waitForTimeout(400);
    const f = path.join(outDir, `p${String(files.length + 1).padStart(2, '0')}.png`);
    await page.screenshot({ path: f });
    files.push(f);
    process.stdout.write('.');
  }
  console.log(` ${files.length}장`);
  if (!process.argv.includes('--shots')) {
    const imgs = files.map(f => `<div class="p"><img src="data:image/png;base64,${fs.readFileSync(f).toString('base64')}"></div>`).join('');
    await page.setContent(`<!DOCTYPE html><style>@page{size:1920px 1080px;margin:0}html,body{margin:0}.p{width:1920px;height:1080px;page-break-after:always;break-after:page;overflow:hidden}.p:last-child{page-break-after:auto;break-after:auto}img{width:1920px;height:1080px;display:block}</style>${imgs}`);
    await page.waitForTimeout(300);
    await page.pdf({ path: pdfPath, width: '1920px', height: '1080px', printBackground: true });
    console.log('PDF:', pdfPath, `(${PAGES.length}쪽)`);
    for (const f of files) fs.unlinkSync(f);
    fs.rmdirSync(outDir);
  } else console.log('PNG:', outDir);
  if (errors.length) { console.log('콘솔 오류:\n' + [...new Set(errors)].join('\n')); process.exitCode = 1; }
  await browser.close();
})();
