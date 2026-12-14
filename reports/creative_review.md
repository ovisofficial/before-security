# Creative review: website, start page, deck (2026-12-14)

Scope: `apps/web/` (site `/`, start page `/start/`) and `deck/` (source, build, script). Checked against ARCHITECTURE §0, §1, §3, §9, `research/before_evidence.md` and `research/sources.json`. Nothing was committed or pushed.

How I read "verified": `sources.json` lists only help channels such as 112, 1332 and KISA. It has no statistics. So a statistic counts as verified only if `before_evidence.md` tags it **[공식]** (official) or **[복수]** (several outlets agree) and it is not on the §9 "쓰지 말 것" (do-not-use) list. A source must be named next to every number. Test numbers come only from `reports/results.json`.

## 1. Issues found, and what happened to each

| # | Where | Issue | Outcome |
|---|---|---|---|
| H1 | Website, problem 05 headline | "열쇠 하나가, 고객 수천만 명에게로 번져요" says 명 (people), but the fact under it is 쿠팡's 3,367만 **건** (records). Evidence §9 says not to write this figure as 명. | **Fixed**: "열쇠 하나가, 수천만 건의 고객 정보로 번져요." |
| H2 | Deck notes (slide 3) and `SCRIPT.md` | "공무원 인증서 **하나로** 정부망이 열렸습니다" is wrong. Evidence §5 says about 650 GPKI certificates leaked, and the certificate was used together with a password. | **Fixed**: "탈취한 공무원 인증서로, 정부망이 열렸습니다." |
| H3 | Deck slide 3 and read mode | The 온나라 fact sits next to North Korean crypto theft and an analysis line about state-backed attacks, so it reads as an attributed attack. NIS said there is not enough evidence to name who did it. | **Fixed**: the source line now adds "배후는 확정되지 않음" on the slide and in read mode. |
| H4 | Deck read mode | "같은 데이터베이스를 쓰고 양방향으로 실시간 동기화돼요" was stated as a verified fact, but `e2e_live` is `not_run`. | **Fixed**: now says the two apps are built to share one database, describes the flow, and points to the status table for the live sync test result. |
| H5 | Both | Every other number was checked against evidence and found [공식] or [복수], with its source named: 2,383건 (+26.3%, 1,887건); 1조 2,578억 원; 하루 약 6,000건 (MDDR 2023); NIST 2016; Uber 2022; 54.4% / 47.7% / 93.0% / 37.4%; 112·1332·118 (국무조정실 2023.9.26); Verizon 11% and 21s/28s, labelled as phishing-simulation data; 41.6% / 12.7%; 3,367만 3,817건 (잠정); North Korea US$2.02bn (Chainalysis). No §9 item is used. | No change |
| H6 | Both | Searched for "안전합니다", WCAG or certification claims, and claims that BEFORE prevented anything. Every hit is a negation, such as "BEFORE는 '안전합니다'라고 말하지 않아요" or "전면 준수는 주장하지 않아요". The training data is labelled (훈련 시나리오 · 가상 데이터) on the site, the start page, slide 1 and slide 6. | No change |
| C1 | Brand | `shared/brand/` was published during this review. The Pause symbol was drawn three different ways: site header/footer (32-unit box, bar 20 : dot 11), site hero (CSS bar 10×72, dot 34), deck (dot sat low, bar 80 : dot 56, all ink). | **Fixed**: all now follow `shared/brand/symbol.svg`. Bar height is 2× the dot diameter, bar width 0.45×, gap 0.5×. The bar uses the text colour and the dot the accent colour (`--clarity-600` on light, `#7D98FF` on dark). Applies to the site header and footer, the hero and "still" marks, the start page header, and the deck reveal, close and read-mode marks. |
| C2 | Favicons | Site and start page pointed at `symbol.svg`, which had a fixed light palette. The deck had no favicon. | **Fixed**: site and start page use `shared/brand/favicon.svg`, which adapts to dark mode, plus `apple-touch-icon.png`. `deck/build.py` inlines `favicon.svg` as a data URI (the CSP already allows `img-src data:`), so the deck stays a single file. |
| C3 | Start page | Only "BEFORE" appeared. There was no subtitle, slogan or brand message. | **Fixed**: added a quiet footer: "BEFORE · Human-Centered Cyber Defense / 클릭하기 전에, 이해할 권리. / Protecting human judgment in the age of AI." |
| C4 | Website footer | `./legacy/` has no index.html, so it would 404 on GitHub Pages. | **Fixed**: replaced with two snapshot links that work: `./legacy/netlify-before-deck/` and `./legacy/before-prototype/` (both 200). |
| C5 | Deck links | The live slide and read mode use `../start/`, `../m/`, `../command/` and `../`. The QR code is built from `location`. | **Verified, no change**: under a GitHub-Pages-style subpath (`/before-security/deck/`, served locally on port 8093) these resolve to `/before-security/start/`, `/m/`, `/command/` and `/`, all 200. At the root `/deck/`, which is where the Netlify 302 sends visitors, the QR shows `…/start/`. From `file://` the QR falls back to the GitHub Pages address. |
| C6 | Tokens | Site and start page load `shared/tokens.css`. The deck copies the values, and all light and dark hex values match `tokens.css`. The site's dark sections use the token dark palette. | No change |
| A1 | Deck legibility at 1280×720 | Slide text was smaller than the goal: body 26–27px, sources 19px, labels 16–18px on the 1920 stage (at 720p that is 17px, 12.7px and 10.7px). | **Fixed**: a "가독성 하한" (legibility floor) block in `deck.css` sets slide body text to at least 28px on the 1920×1080 stage. Sources and labels are 20–24px. The 사실/분석/가설 badges and act numbers stay at 18–20px. Every slide was screenshotted at 1280×720 and an automatic check found no text overflowing the stage. |
| A2 | Website | axe found 0 violations, but it reports `color-contrast` as "incomplete" on gradient and overlapping areas. | **Checked**: a script compared text and background colours wherever the background is solid, on both pages: 0 pairs below AA. Areas over gradients or images were not measured. That is not a full manual audit. |
| T1 | Timing | Making the slide 3 line more accurate pushed Act II to 20.5s against its 20s target. | **Fixed**: shortened the sentence. Act II is now 9.2s + 10.7s. Total is 722 syllables, about 120s of speech plus 12s of planned silence, so 132s out of 180s. The demo runs 0:50–2:20 (90s: about 45s of talk, 6s of silence, about 39s of taps and sync waits). The `SCRIPT.md` table and totals were updated. |
| D1 | Website og:image | The path is relative, and many link-preview crawlers need an absolute URL. | **Declined**: the contract asks for relative links, and the site is served from two hosts. Noted for the lead. |
| D2 | Website `results.json` in dev | The dev server never serves `/results.json`, so the site always shows '측정 전' (not yet measured) there. `build_all.sh` copies the file for production. | **Declined**: works as designed. In production the site will show `db_local` 358/358 통과 (pass) and '측정 전' for the other 7 suites. |

## 2. Final checks (after the fixes)

| Check | Result |
|---|---|
| `python3 deck/build.py` | Built `dist/index.html` (3.6 MB). Read `results.json`: 8 suites; the proof slide now shows **358/358 통과** for `db_local` and "검증 예정" (to be verified) for the other 7. Screenshots inlined: 0 of 12, so "화면 준비 중" (screen in preparation) frames show. Script: 132s / 180s. |
| `node deck/test-deck.js` | **50/50 pass**, exit 0. Covers navigation at both sizes, presenter view and timer warnings, grid, backup, swipe, read mode, edit mode and its export, 2D fallback, and reduced motion. axe in read mode: 0 violations. |
| `node deck/export-pdf.js` | `deck/dist/BEFORE_deck.pdf`, 13 pages, no errors. |
| Deck slide sweep at 1280×720, `?gl=0` | 10 slides, 0 console errors, no text past the stage edge. |
| `BASE=http://127.0.0.1:8092/ node tests/e2e/web_site.js` | exit 0, failures `[]`. axe (wcag2a/aa/21aa/22aa) found 0 violations on `/` and `/start/` at 1440×900 and 390×844. 0 page errors and 0 unexpected HTTP errors. The only 404s are the expected ones: `results.json` (dev only) and the 7 screenshots that don't exist yet. The favicon 404 is gone. `?join` redirects: 3/3. Internal links all 200, including `./prd/` and both legacy snapshots. |
| Keyboard | `/` has 36 tab stops in a logical order, starting with the skip link, then brand, nav, CTA. `/start/` has 9. Every stop showed a focus ring, and the skip link appears at the top-left when focused. Command tabs: ArrowRight selects the next tab, End jumps to the last. |
| Reduced motion (`reducedMotion: 'reduce'`) | No running animations. All text is visible without scrolling on both pages. |
| Deck links under a subpath | All 4 links and the QR resolve under `/before-security/…` and return 200. |

## 3. Still open (not fixable in apps/web or deck)

1. **Screenshots**: the 12 files in `apps/web/assets/screens/` still don't exist. The site and the deck's backup mode show sized "화면 준비 중" frames. When the files arrive, run `python3 deck/build.py && node deck/export-pdf.js` again.
2. **External sources**: the source links (news, government, Verizon) could not be opened from this environment. The evidence file itself says to open each link and compare the numbers before presenting.
3. **Demo button labels** in `SCRIPT.md` ("검토하기", "안 했어요", "보안팀에 보고", "직원에게 보내기", "했어요") follow ARCHITECTURE §7. They have not been checked against the finished Mobile and Command apps.
4. **3D scene**: tested only on SwiftShader, not on the projector's GPU. The 2D fallback (`?gl=0`) is tested.
5. **Accessibility**: checked only with automated tools (axe plus the contrast script). No expert review, so there is no compliance claim.
