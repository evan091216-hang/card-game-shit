# 카드 라운지 — Claude Code 작업 규칙

모바일 우선 웹 카드게임(원카드·훌라·블랙잭·텍사스 홀덤 + 슬롯머신 구제). AI 상대와 표정 심리전이 핵심이다.
전체 맥락, 확정된 규칙, 다음 할 일은 **docs/HANDOFF.md**에 있다. 작업 전에 먼저 읽는다.

## 사용자
- 한국어로 대화한다. 답은 짧고 결론부터. 사용자는 주로 휴대폰으로 확인한다.
- 사용자가 정한 규칙(경제, 게임 규칙, 심리전)은 마음대로 바꾸지 않는다. 바꿔야 하면 먼저 묻는다.
- 수치 밸런스(텔 강도, AI 세기, 체력 감소 등)는 사용자가 "Claude가 시뮬레이션해서 정하라"고 위임했다. 근거(시뮬레이션 결과)를 남긴다.

## 기술 원칙
- 정적 사이트: HTML + CSS + 바닐라 JS(클래식 스크립트, 전역 `window.CL` 네임스페이스). 빌드 도구 없음. 예외: 회원가입·관리자 선물용 Firebase(Auth+Firestore, 사용자 승인). `js/firebase-config.js`가 null이면 오프라인으로 동작.
- 배포: GitHub Pages, `main` 브랜치 `/ (root)`. 주소 https://evan091216-hang.github.io/card-game-shit/ . main에 푸시하면 1~2분 뒤 반영.
- 층 분리: 규칙 엔진(순수 함수) / AI / 화면 / 심리전(`js/psych.js`). 엔진은 node 테스트에서 그대로 돌아가야 한다.
- AI는 공개된 정보만 본다(남의 패를 훔쳐보지 않음). 셔플은 `CL.util.rand`(crypto 기반).
- 게임 화면은 가로 기준(사용자 결정): 휴대폰 가로 844×390, 노트북 1366×768에서 확인한다. 세로(390×844)는 '세로로 계속하기'를 고른 경우용으로 계속 깨지지 않게 둔다(e2e가 세로로 돈다). 버튼 높이 44px 이상.
- 저장: localStorage + 저장 코드(`CL1.` 접두 base64).

## 테스트 (변경 후 반드시)
```
node tests/sim.js          # 원카드·블랙잭·슬롯·경제 엔진 검사
node tests/holdem.js 1500  # 홀덤 족보·사이드팟·칩 보존 + 등급별 AI 대전(bb/100)
node tests/holdem-ai.js    # 홀덤 AI: 남의 패 안 보기, 생각 시간 단서, 틸트, 성향(다시 학습: tools/train/README.md)
python3 tests/e2e.py       # Playwright 모바일(390×844) 전체 흐름, JS 오류 0이어야 함
```
온라인(회원가입·관리자) 기능을 건드렸으면 `tests/online.js`도 Firebase 에뮬레이터로 돌린다(방법은 docs/FIREBASE.md).

## 커밋
- 한국어 커밋 메시지, 기능 단위로. 테스트 통과 후 main에 푸시.
