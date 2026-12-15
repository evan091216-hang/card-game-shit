# 카드 라운지

AI 캐릭터 120명과 원카드·블랙잭·홀덤·훌라를 하는 웹 카드게임입니다. 상대 얼굴에 스치는 미세 표정을 읽는 심리전이 핵심이에요. 서버나 빌드 도구 없이 GitHub Pages에서 바로 실행됩니다.

## 지금 할 수 있는 것

- 원카드 (2~5명, 조커 있음/없음)
- 블랙잭 (딜러와 1대1)
- 텍사스 홀덤 (노리밋, 2~6명, 사이드팟, 등급별 AI)
- 슬롯머신 (파산 구제 + 일반 모드)
- 로비, 코인 랭킹(121명), 능력치·체력, 출석 보너스, 세이브 코드, 설명서, 효과음·배경음악

훌라는 다음 단계에서 추가됩니다.

## GitHub Pages로 올리기

1. GitHub에서 새 저장소를 만듭니다. 무료 계정이면 공개(Public) 저장소여야 Pages를 쓸 수 있어요.
2. 이 폴더의 파일을 모두 올립니다. `index.html`이 저장소 맨 위에 있어야 해요.
3. 저장소의 Settings → Pages에서 Branch를 `main`, 폴더를 `/ (root)`로 고르고 저장합니다.
4. 1~2분 뒤 `https://아이디.github.io/저장소이름/` 에서 실행됩니다.

## 폴더 구조

```
index.html          진입점
css/style.css       화면 스타일
js/faces.js         캐릭터 얼굴 생성기(120명, 표정·미세 표정)
js/core.js          명단·등급·능력치, 저장, 코인, 랭킹, 오프라인 AI 대전
js/cards.js         덱과 카드 그림
js/sound.js         효과음·배경음악(Web Audio 합성)
js/sheets.js        3D 표정 시트 불러오기(없으면 코드 얼굴)
js/psych.js         심리전 엔진: 텔, 이모지, 말풍선, 체력
js/table.js         게임 테이블 공용 화면
js/ui.js            타이틀·로비·설정·랭킹·능력치·설명서
js/games/           slot.js, blackjack.js, onecard.js, holdem-engine.js, holdem.js
assets/chars/       캐릭터 표정 시트 NNN.webp (4×4, 16칸)와 manifest.json
tests/              자동 검증 (node tests/sim.js, node tests/holdem.js)
```

## 저장

진행 상황은 브라우저 저장소(localStorage)에 저장됩니다. 기기마다 따로 저장되니, 다른 기기에서 이어 하려면 설정 화면의 세이브 코드를 쓰세요.

게임 안의 코인은 가상 화폐이며 현금으로 바꿀 수 없습니다.

## 캐릭터 표정 시트

`assets/chars/001.webp`처럼 번호 이름으로 4×4 시트(16칸)를 넣고, `assets/chars/manifest.json`에 번호를 적으면 그 캐릭터는 3D 그림으로 바뀝니다(딜러는 `000`). 목록에 없는 캐릭터는 코드로 그린 얼굴로 보여요.
