// 학습 결과(out/state.json)에 등급별 버릇을 얹어 게임용 설정 파일을 만든다
// node tools/train/build-params.js [state 파일] → js/games/holdem-params.js
'use strict';
const fs = require('fs'), path = require('path');
const { BASE } = require('./defaults.js');
const clone = x => JSON.parse(JSON.stringify(x));
const mul = (a, f) => a.map(v => +(v * f).toFixed(4)), add = (a, d) => a.map((v, i) => +(v + (Array.isArray(d) ? d[i] : d)).toFixed(4));

function tiers(champ) {
  const c = Object.assign(clone(BASE), champ), t = f => Object.assign(clone(c), f);
  return [
    // Beginner: 자기 패만 본다. 약한 패로 콜, 드로우 집착, 블러핑 겁냄, 좋은 패도 소극적
    t({ aware: 0.1, adapt: 0, noise: 0.1, samples: 80, tell: 0, temp: 0.05, styleK: 1, open: [0.36, 0.3, 0.2, 0.16, 0.14], openTo: 2.6, limp: [0.3, 0.27, 0.24], steal: 0, passive: 0.6, trap: 0.1,
      cm: [0.05, 0.02, 0.02], bl3: [0, 0, 0], r3: add(c.r3, 0.05), jamBB: 5, drawLove: 0.2, station: 0.14, bluff: -0.35, timid: 0.06, realE: 0.1, icm: 0, press: 0 }),
    // Amateur: 상대 범위를 어렴풋이 안다. 같은 실수를 덜 한다
    t({ aware: 0.55, adapt: 0, noise: 0.06, samples: 100, tell: 0, temp: 0.045, styleK: 0.8, open: mul(c.open, 0.8), limp: [0.12, 0.12, 0.06], steal: 0.02, passive: 0.25,
      cm: add(c.cm, -0.02), bl3: mul(c.bl3, 0.3), drawLove: 0.08, station: 0.06, bluff: c.bluff - 0.12, timid: 0.02, icm: c.icm * 0.4, press: 0 }),
    // Pro: 학습 결과를 쓰되 눈대중이 조금 틀리고, 습관 대응이 절반
    t({ aware: 0.88, adapt: +(c.adapt * 0.4).toFixed(3), noise: 0.05, samples: 200, tell: 0.06, temp: Math.max(c.temp, 0.035), styleK: 0.6 }),
    // Master: 학습 결과 그대로
    t({ samples: 400, tell: 0.1, styleK: 0.35, noise: 0 }),
  ];
}
// 성격(core.js의 trait)별 홀덤 성향. aggr·bluff는 core.js 값과 같고, loose(느슨함)·stick(끈기)을 더했다
const TRAITS = {
  '조용한': { loose: .35, aggr: .4, bluff: .3, stick: .4 }, '웃는': { loose: .7, aggr: .5, bluff: .4, stick: .6 }, '차가운': { loose: .3, aggr: .6, bluff: .5, stick: .35 },
  '느긋한': { loose: .65, aggr: .3, bluff: .3, stick: .75 }, '날쌘': { loose: .65, aggr: .8, bluff: .5, stick: .4 }, '엉뚱한': { loose: .85, aggr: .5, bluff: .8, stick: .6 },
  '신중한': { loose: .15, aggr: .3, bluff: .2, stick: .3 }, '대담한': { loose: .75, aggr: .9, bluff: .7, stick: .7 }, '졸린': { loose: .4, aggr: .3, bluff: .2, stick: .65 },
  '수상한': { loose: .5, aggr: .5, bluff: .9, stick: .45 }, '다정한': { loose: .6, aggr: .3, bluff: .2, stick: .8 }, '까칠한': { loose: .35, aggr: .7, bluff: .4, stick: .8 },
};
// 등급 순서: Beginner, Amateur, Pro, Master
const TILT = { from: 20, span: 60, beat: 1.35, gain: [0.9, 0.65, 0.35, 0.18], max: [0.9, 0.7, 0.4, 0.2], cool: [0.86, 0.8, 0.7, 0.55] };
const TIME = { base: 400, pub: 2200, mind: [1.1, 0.95, 0.8, 0.6], spread: 0.32, tank: 0.07, min: 400, max: 3800 };

function make(champ, meta) { return { meta: meta || {}, traits: TRAITS, tilt: TILT, time: TIME, tiers: tiers(champ) }; }
module.exports = { make, tiers };
if (require.main === module) {
  const f = process.argv[2] || path.join(__dirname, 'out/state.json'), st = JSON.parse(fs.readFileSync(f));
  const P = make(st.champ, { gen: st.gen, wins: st.wins || 0 });
  const body = JSON.stringify(P, null, 1).replace(/\[\s+([^\[\]{}]*?)\s+\]/g, (m, x) => '[' + x.replace(/\s+/g, ' ') + ']');
  fs.writeFileSync(path.join(__dirname, '../../js/games/holdem-params.js'), `// 홀덤 AI 숫자 설정(자동 생성: tools/train/build-params.js, 학습 ${st.gen}세대). 손으로 고치지 말고 다시 만들 것\nwindow.CL.holdemParams = ${body};\n`);
  console.log('js/games/holdem-params.js 저장, 세대', st.gen);
}
