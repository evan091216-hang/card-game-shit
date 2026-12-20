# 카드 라운지 인수인계 (최신, 2026-12-19)

새 대화에서 이 문서부터 읽는다. `docs/HANDOFF.md`(12-17)는 훌라 이전 내용이라 오래됐다. 규칙·사용자 성향은 `CLAUDE.md`.

## 1. 한 줄 요약
원카드·훌라·블랙잭·텍사스 홀덤 + 슬롯(파산 구제)을 AI 상대와 하는 웹 카드게임. **4게임 모두 완성**, Three.js 실시간 3D(실사 캐릭터) + 표정 심리전이 핵심. 회원가입·관리자(Firebase) 켜짐. 화면은 **가로 기준**(휴대폰 가로·노트북).

- 사이트: https://evan091216-hang.github.io/card-game-shit/
- 저장소: evan091216-hang/card-game-shit, 배포는 `main` 루트(GitHub Pages)
- 개발 브랜치: `claude/laughing-hawking-haib8a` (main과 같은 커밋 `11ca3d4`까지 반영됨)
- main 푸시는 **매번 사용자에게 묻고** 한다.

## 2. 지금 상태
| 영역 | 상태 | 파일 |
|---|---|---|
| 4게임 엔진·AI·화면 | 완료 | `js/games/*.js` |
| 심리전(연속 표정·미세 텔·이모지·체력) | 완료 | `js/psych.js`, `js/faces.js` |
| 3D 무대(테이블·칩·카드 날리기·카메라) | 완료 | `js/stage3d.js` |
| 실사 캐릭터 16명(MPFB, ARKit 29 모프, 스킨드 GLB) | 완료 | `js/realchar.js`, `assets/chars/*.glb` |
| 정적 초상 16장 384×432(로비·랭킹·통계) | 완료 | `assets/chars/portraits/*.jpg` |
| 회원가입·로그인·관리자(코인·무료 스핀 선물, 슬롯 배수 이벤트) | 완료·운영 중 | `js/online.js`, `js/firebase-config.js`, `tools/firebase/firestore.rules`, `docs/FIREBASE.md` |
| 가로 배치(3D 왼쪽, 패·버튼 오른쪽 패널), 휴대폰 세로면 "가로로 돌려 주세요" | 완료 | `css/style.css` 끝부분, `js/ui.js` `rotateGuide()`, `manifest.webmanifest` |

### 최근 작업(이번 대화)
1. 홀덤 실사 다듬기(얼굴 16명 중복 없이 배정, 피부·옷·머리색·입), 다른 화면에 초상 적용.
2. Firebase 회원가입/관리자: 프로젝트 `card-game-46bb8`, 관리자 아이디 `admin`(가입 완료). 아이디는 `<id>@players.cardlounge.local` 가짜 이메일. 코인은 클라이언트 계산(조작 방지 아님). 비밀번호 찾기 없음.
3. 훌라 등록 카드 크게(아래 칸 38px, 3D 1.3배).
4. 노트북 가로 배치 → 카메라를 테이블 쪽으로 당김(관찰 창 아래 머리만 피함), 카드 전반 확대.
5. 휴대폰도 가로 전용: 폭 640px 이상 가로면 가로 배치, 높이 560px 이하면 촘촘 패널. 세로는 '세로로 계속하기'로 예전 화면.

## 3. 테스트
```
node tests/sim.js
node tests/holdem.js 1500
CHROME=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome python3 tests/e2e.py   # 세로 390×844, JS 오류 0
```
- e2e는 Firebase 설정을 null로 바꿔 오프라인으로 돈다(`offline()` 헬퍼).
- 온라인 기능은 `tests/online.js`를 에뮬레이터로(방법 `docs/FIREBASE.md`). firebase-tools 13.35.1(Java 21).
- 가로 화면 확인은 e2e에 없음: `tests/e2e.py`의 `serve/offline/route_three/start_player`를 import해서 844×390, 1366×768로 스크린샷 찍어 확인했다.

## 4. Blender(사용자 PC) 파이프라인
- PC: `desktop-uj1ki3v`, Windows, **i3-1115G4(2코어) · Intel UHD(Cycles GPU 불가) · RAM 8GB**. Cycles는 CPU만.
- Blender 5.3, MPFB2 설치됨(`%APPDATA%\Blender Foundation\Blender\5.3\extensions\user_default\mpfb`).
- 폴더: `C:\Blender\repo`(저장소 클론, **현재 2b01ab1로 오래됨 → 작업 전 `git pull` 필요**), `C:\Blender\work`, `C:\Blender\out`.
- 캐릭터 빌드: `"/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --python tools/blender/make_char.py -- tools/blender/chars.json /c/Blender/out <이름들>` (1명 45~120초, 한 번에 4명 이하 — 도구 제한 10분).
- PC 명령에는 한글·변수·루프를 피한다(승인 프롬프트). 푸시는 PC의 git으로.
- Blender MCP 커넥터(execute_blender_code)는 이 세션에 **없음**. 헤드리스 스크립트 → 렌더 이미지 직접 보고 수정하는 방식으로 대신한다.

## 5. 진행 중이던 요청: Blender로 모든 비주얼 실사 렌더
사용자가 긴 프롬프트로 요청(테이블 3종·칩·카드·로비·UI 3상태·슬롯·캐릭터 4~6명 × 9포즈 × 상반신/전신, Cycles 256~512샘플, AgX, PNG+WebP, `assets/ui/...`, `assets/characters/<이름>/<포즈>.png`, `blender_scripts/*.py`, 카테고리마다 보여주고 승인, 캐릭터 1명 먼저, push는 사용자 확인 후).

0단계 점검 결과(사용자에게 보고함, **답 대기 중**):
1. **커넥터 없음** → PC 헤드리스 Blender로 대체.
2. **사양 부족**: CPU 렌더라 캐릭터 1장(1024², SSS·헤어, 512샘플) 20~40분 추정, 108장이면 40~70시간. 대안: 128~192샘플+디노이즈, 또는 GPU PC에서 최종 렌더.
3. **구조 충돌**: 게임은 실시간 3D + 연속 미세 표정 심리전. 2D 사전 렌더 이미지로 바꾸면 심리전 방식이 바뀜(사용자 규칙 → 먼저 물어야 함). 제안: **3D 유지**, Blender로는 배경·칩/카드 텍스처·UI·슬롯·캐릭터 초상/전신(로비·결과·랭킹·관찰 창)을 만들고, 표정 이미지는 지금 7종 이름(poker·confident·excited·sad·surprised·nervous·annoyed)에 맞춘다.
4. **HDRI**: 클라우드에서 dl.polyhaven.org 차단. 사용자가 직접 `C:\Blender\repo\assets_src\hdri\`에 넣거나, PC에서 받아도 되는지 허락 필요. HDRI는 .gitignore(약 120MB).

사용자에게 물은 것: 구조(3D 유지+이미지 보강 / 2D 전환), 품질(샘플 줄여 PC / 다른 PC), HDRI(직접 / PC에서 받기).

### 교체 대상 정리
| 분류 | 지금 | Blender 결과물 |
|---|---|---|
| 테이블 3종 | 3D 코드 생성(`stage3d.js` 반지름 0.95) | 블랙잭 반원/홀덤 타원/원형 2560×1440 |
| 칩 | 3D 원기둥(`chipStack`) | 6색 낱개·스택 512² |
| 카드 | SVG(`cards.js` `cardSVG`) + 3D 텍스처(`setCardFace`) | 뒷면 + 앞면 프레임 |
| 로비 | 3D 홀 회전 카메라 | 카지노 홀 2560×1440 DOF |
| UI 버튼·패널 | CSS 그라데이션(황동·가죽 디자인 시스템) | 9분할 이미지 3상태 |
| 슬롯 | CSS + SVG 심볼 5종(7·BAR·벨·레몬·체리) | 정면 + 심볼 + 코인 |
| 캐릭터 | GLB 16명 + 초상 jpg | 상반신 1024², 전신 1024×2048 |

## 5.5 개편 2단계(모션) — 완료, dev 브랜치에만 (main 반영은 사용자 승인 필요)
- 테마: js/theme.js, 게임마다 montecarlo/vegas/noir 중 무작위(?theme=로 고정).
- 모션 2(js/realchar.js): ?motion=all(기본)|one|off.
  - 노이즈 흔들림, 사람마다 숨 주기, 버릇(고쳐 앉기), 관절은 덜 감쇠 스프링(ζ0.72), 탁 치기는 3Hz 출렁임.
  - 눈알 회전: 눈 메시를 꼭짓점 셰이더로(eyeU 유니폼). 시선 대상 전환(focus·cards·center·player·away), 눈이 먼저·머리가 뒤따름, 미세 사카드.
  - 표정: 부위별 시차(눈썹 0 → 눈 0.12s → 입 0.26s), 좌우 비대칭, 깜빡임은 face2에서(psych는 a._pRaw로 깜빡임 전 값만 넘김).
  - 기분 몸짓: excited 앞으로, confident 턱, nervous 시선 회피·침 삼킴.
- 동작 클립(CLIPS, realchar.js): 예비→본 동작→넘침. 손 IK(solveArm, 감쇠 최소제곱, 동작당 ~1ms). 성격(pers.aggr, trait)별 크기·빠르기·반응 시간.
  - stage3d.js의 act(c, clip, 예전 순서, {target,target2})로 부른다. 홀덤 체크는 T.fx.check(연출만).
  - Blender GLB 클립을 쓰지 않은 이유: 관절을 코드로 구동하는 구조라 AnimationMixer와 충돌, 용량 0KB.
- 개발용: CL.stage._char(i|'dealer'), CL.stage._handPts, CL.stage._peek.
- 3단계(카드·칩·카메라, stage3d.js):
  - flyCard: 수평은 한 곡선, 높이는 0.8에 닿고 남은 거리 미끄러짐 + 3.5mm 톡. 출발 들림, 공중 미세 기울기, 방향 살짝 지나쳤다 복귀, 뒤집기는 닿기 전 끝. 궤적 그래프 docs/art/motion3_card_curve.png.
  - 칩: 낱개마다 길이·높이·시간차 다름, 착지 후 settleChip(톡 튀고 기우뚱, 인스턴스 기울기). 팟 가져가기는 낮게 쓸어 오기.
  - 카메라: 임계 감쇠 스프링(camVel), camFx 연출(myturn·showdown·allin·win, 우선순위), 3mm 손떨림, 쾅은 노이즈 흔들림. 홀덤 올인은 T.fx.allin(연출만).
- 4단계(UI, 용량 +약 10KB: css +130줄, js +180줄, 새 파일 없음):
  - 모션 토큰(--dur-fast/--dur/--dur-emph, --ease-*) + 테마별 값, html.reduced. JS: CL.motion, CL.countUp, 화면 들어올 때 MutationObserver로 .enter.
  - 가로 레이아웃: 타이틀(.title-left 유리판 + 실사 초상), 로비, 테이블 고르기(.setup-main/.setup-side), 슬롯(.slot-main/.slot-side).
  - 슬롯: 띠 릴(STRIP_HTML, translateY), 기대감→감속→반동, 당첨 줄 반짝, 코인 카운트업. 확률·로직 그대로.
  - 설정: 그래픽(auto/high/low, localStorage cl.gfx), 모션(full/reduced, cl.motion). 저장 구조는 안 건드림.
- 심리전 표현(사용자 요청, 근거 tests/psych_sim.js):
  - 표정 연기 버튼 쿨다운 5초(EMOJI_COOL). 연타하면 AI 읽기 점수가 77% 포화·실패 누적 → 4초부터 포화 28%(1번 누를 때와 같음), 5초면 결정 한 번에 2번까지.
  - 숨은 속마음: 패 수준(trueVal) → 자신감/불안/담담함(baseOf). 화면엔 안 보이고, 표정 관리 실패 때 그게 드러난다(문구도 그에 맞춤). 성공 확률 공식(0.3+0.7·포커/100)은 그대로.
  - AI 겉 표정(Psych.cover): 홀덤 레이즈 때 자신만만/무표정/초조 중 하나를 연기. 표시만, tellLog에 안 남김(AI 밸런스 불변). 겉 표정만으로 맞히는 비율 등급0 74% → 등급2·3 60%(=찍기).
  - 미세 표정 최소 보이는 세기 0.35 → 0.55(VIS0, 표시만).
  - 관찰 대상 바꾸기: 이름표 누르기 또는 3D에서 사람 누르기(CL.stage.pick: 머리~가슴 화면 투영). 딜러도 관찰 가능. 블랙잭은 시작부터 딜러 얼굴을 관찰 창에.

## 5.6 로딩 최적화
- 캐릭터 GLB를 meshopt로 압축(gltfpack -cc -vpf -vtf -vnf -kn -km -ke): 16개 39MB → 18MB, 한 명 2.5MB → 1.1MB. 위치·UV·노멀은 실수 그대로(눈 셰이더 기준점, 표정 29개 유지).
  - realchar.js가 MeshoptDecoder를 붙여 읽는다. Blender에서 다시 내보내면 같은 명령으로 다시 압축할 것(npx gltfpack).
- 실사를 받는 동안 예전 절차 캐릭터를 숨긴다(c.waitReal). 끝내 못 받으면 showWaiting으로 절차 캐릭터를 보인다. ?proc는 예전처럼 절차만.
- 첫 화면 뒤 쉬는 동안 남은 모델을 하나씩 미리 받는다(Real.prefetchAll, 데이터 절약·2G면 안 함).

## 5.7 홀덤 레이즈 금액 직접 입력
- 사람: 레이즈 버튼 대신 금액 칸(T.ask의 b.amount) + 아래에 '최소 ~ 최대' 범위. 범위 밖이면 빨간 테두리, 누르면 범위 안으로 맞춤. 처음 값은 팟 절반쯤.
- AI: decide의 sizeTo가 고정 비율 대신 ±18% 흔들림(공격성 반영), 스몰 블라인드 단위. holdem.js 1500판 전 141.7/36.9/2.0/25.0 → 후 134.6/32.6/5.2/34.9 bb/100(등급 순서 유지, 오차 범위).

## 5.8 홀덤 탈락제·정복 보너스(사용자 결정)
- 칩을 다 잃은 AI는 떠나고 다른 사람으로 채우지 않는다(removeBusted → T.removeSeat → CL.stage.remove).
- AI가 모두 떠나면 '테이블 정복': 5명 이상으로 시작한 테이블만 보너스(CONQUER_BONUS) Beginner 2,000 / Amateur 3,000 / Professional 5,000 / Master 10,000. 4명 이하는 정복해도 보너스 없음. 내가 칩을 잃으면 예전처럼 다시 사거나 일어나기.

## 6. 남은 자잘한 것
- (해결) 이름표 겹침 → 옆으로 밀고 엇갈리게. 블랙잭 딜러 손 → 테이블 가장자리에 손바닥을 얹음(IK + 아래팔 비틀기).
- f_zola 땋은 머리: 눈 근처 문제는 재현 안 됨. 두피가 성기게 비치는 건 머리 그림 자체(불투명 컷·밑머리 시도는 더 나빠서 원래대로).
- 여성 정장(female_elegant) 줄무늬가 아직 조금 보임.
- 실제 휴대폰 확인은 사용자 몫(캡처 요청).
- `docs/HANDOFF.md`는 오래됨 — 이 문서로 대체하거나 합칠 것.
