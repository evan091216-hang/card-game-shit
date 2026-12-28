# 홀덤 AI 자가 대전 학습

게임은 결과 파일(`js/games/holdem-params.js`)만 읽는다. 학습은 PC(node 18 이상)에서만 돈다. 설치할 것은 없다.

## 다시 학습하기
```
node tools/train/train.js --minutes 60 --workers 2      # 이어서 학습(중간 저장: out/state.json). Ctrl+C로 멈춰도 된다
node tools/train/train.js --minutes 15 --focus short    # 10BB 안팎 올인/폴드
node tools/train/train.js --minutes 10 --focus bubble   # 버블(상금 가치 기준)
node tools/train/build-params.js                        # 결과를 게임 파일로
node tools/train/evaluate.js --hands 100000 --workers 2 # 새 카드로 평가
```
처음부터 다시 하려면 `--fresh`. 평가 카드를 바꾸려면 `--salt 숫자`. 평가 항목은 `--set main,ladder,low,bots,short,stats`.

숫자 하나를 손으로 바꿔 비교: `node tools/train/train.js --try '{"iso":0.3}' --b2 2000` (`--adopt`를 붙이면 채택).

## 파일
| 파일 | 하는 일 |
|---|---|
| `baseline/holdem-engine.js` | 학습 전 기준 버전(고치지 않는다) |
| `defaults.js` | 시작값과 학습 범위 |
| `sim.js` / `worker.js` | 화면 없는 대전기 / 병렬 일꾼 |
| `train.js` | 후보 생성 → 같은 카드로 자리 바꿔 대전 → 새 카드로 챔피언과 재대결 → 이기면 교체 |
| `build-params.js` | 챔피언에 등급별 버릇(실수·눈대중 오차)·성격·틸트·생각 시간을 얹어 게임 파일 생성 |
| `evaluate.js` | 새 카드 평가(95% 오차) |
| `cfr.js` | 프리플랍 CFR 시험 |
| `build-equity.js` | 프리플랍 승률표 생성(다시 만들 필요 없음) |

상대는 현재 챔피언 18%, 과거 챔피언 17%, 기준 버전 37%, 콜만 하는·마구 치는·너무 조심하는 상대 28%.
처음에는 챔피언끼리의 비중이 컸는데(33%), 자기 자신에게만 강해지고 콜만 하는 상대에게 약해져서(100판당 -46BB) 비중을 바꿔 다시 학습했다.
