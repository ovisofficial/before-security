// PDF 만들기: node export-pdf.js  (먼저 python3 build.py)
// 장면마다 마지막 상태를 1920x1080으로 찍어 dist/안보발표.pdf 로 묶습니다.
// node export-pdf.js --shots 만 하면 PNG만 만들고 PDF는 건너뜁니다(검사용).
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const html = path.join(__dirname, 'dist', '안보발표.html');
const outDir = path.join(__dirname, 'dist', 'pages');
const PAGES = [ // [장면 번호, 클릭 단계(null = 마지막)] — 3분판: 숫자 → 가상 예시 → 한번더 → 시연 → 차별점 → 마무리
  [1, null], [2, 1], [2, 2], [3, null], [4, null], [5, null], [6, null],
];

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const files = [];
  for (const [i, s] of PAGES) {
    const q = `?print=${i}` + (s === null ? '' : `&step=${s}`);
    await page.goto('file://' + html + q);
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });
    await page.waitForTimeout(1800);
    const f = path.join(outDir, `p${String(files.length + 1).padStart(2, '0')}.png`);
    await page.screenshot({ path: f });
    files.push(f);
    process.stdout.write('.');
  }
  console.log('');
  if (!process.argv.includes('--shots')) {
    const imgs = files.map(f => `<div class="p"><img src="file://${f}"></div>`).join('');
    await page.setContent(`<style>@page{size:1920px 1080px;margin:0}body{margin:0}.p{width:1920px;height:1080px;page-break-after:always;overflow:hidden}img{width:1920px;height:1080px;display:block}</style>${imgs}`);
    await page.waitForTimeout(500);
    await page.pdf({ path: path.join(__dirname, 'dist', '안보발표.pdf'), width: '1920px', height: '1080px', printBackground: true });
    console.log('PDF:', path.join(__dirname, 'dist', '안보발표.pdf'));
  }
  if (errors.length) console.log('콘솔 에러:\n' + [...new Set(errors)].join('\n'));
  await browser.close();
})();
