# 카드 라운지 3D 캐릭터 제작 규격 (GPT·Blender용)

카드 라운지는 캐릭터를 실시간 3D로 움직인다. 표정과 팔 동작을 코드(`js/realchar.js`)가 직접 구동하므로, 아래 규격을 지키지 않은 모델은 게임에서 굳거나 깨진다.

## 가장 쉬운 방법 (추천)
저장소에 이미 캐릭터 생성기가 있다. 새 모델을 처음부터 만들지 말고, 이 생성기에 사람만 추가하면 규격이 자동으로 맞는다.

- 생성기: `tools/blender/make_char.py` (Blender 5.x + MPFB 2.0, MakeHuman CC0 에셋)
- 설정: `tools/blender/chars.json`의 `characters` 배열. 지금 16명.
- GPT에게 할 일: 이 배열에 64명을 더 써 달라고 한다. 항목은 기존과 같다:
  `name`(m_/f_ + 영어 이름), `gender` 0~1, `age` 0~1, `muscle`, `weight`, `height`, `race`(caucasian/asian/african 비율), `skin`, `eyes`, `hair`, `brows`, `clothes`, `colors`.
  `skin`·`hair`·`brows`·`clothes` 값은 PC에 설치된 MPFB 에셋 이름 중에서만 고른다.
- 실행(PC): `blender -b --python tools/blender/make_char.py -- tools/blender/chars.json C:\Blender\out <이름들>`
  한 명 45~120초, 한 번에 4명 이하. 80명이면 약 1.5~2.5시간.
- 압축: `npx gltfpack -i 이름.glb -o 이름.glb -cc -vpf -vtf -vnf -kn -km -ke`

## 직접 만들 경우 지켜야 할 규격

1. **파일**: GLB 하나에 한 사람. 스킨 메시 + 뼈대, 애니메이션 없음. 압축 후 1.5MB 이하(지금 평균 1.1MB). 텍스처 1024px, WebP.
2. **크기와 방향**: 실제 키(미터 단위, 약 1.5~1.9m), 발이 바닥(y=0), 정면이 +Z, 위가 +Y(glTF 기본). 차렷이 아닌 A자세나 T자세로 바인드.
3. **뼈 이름**(Unreal 방식, 대소문자 그대로): `pelvis, spine_01, spine_02, spine_03, neck_01, head, clavicle_l, clavicle_r, upperarm_l, upperarm_r, lowerarm_l, lowerarm_r, hand_l, hand_r, thigh_l, thigh_r, calf_l, calf_r, foot_l, foot_r`. 손가락 뼈는 있어도 되고 없어도 된다.
4. **표정 모프 29개**(얼굴 메시의 셰이프 키, 이름 정확히):
   `eyeBlinkLeft, eyeBlinkRight, eyeWideLeft, eyeWideRight, eyeSquintLeft, eyeSquintRight, browDownLeft, browDownRight, browInnerUp, browOuterUpLeft, browOuterUpRight, mouthSmileLeft, mouthSmileRight, mouthFrownLeft, mouthFrownRight, jawOpen, mouthPucker, mouthPressLeft, mouthPressRight, mouthStretchLeft, mouthStretchRight, mouthRollLower, mouthShrugUpper, noseSneerLeft, noseSneerRight, cheekSquintLeft, cheekSquintRight, mouthLeft, mouthRight`
   (Apple ARKit 이름 규칙). 눈썹·속눈썹·치아 메시도 같은 모프를 따라 움직여야 한다.
5. **눈**: 눈알은 별도 메시, 재질 이름에 `low-poly`가 들어가야 한다(게임이 눈알을 셰이더로 돌린다). 좌우 눈이 x=0을 기준으로 나뉘어 있어야 한다.
6. **옷·머리**: 몸과 같은 뼈대에 가중치가 걸려 있어야 한다(앉는 자세에서 따로 놀지 않게). 옷 재질 이름에 `suit`, `shoes` 등이 들어가면 게임이 색을 입힌다.
7. **의자에 앉힘**: 게임이 코드로 앉힌다. 모델은 서 있는 자세로 준다.

## 함께 줄 것
- 사람마다 초상 1장(정면 상반신, 384×432 jpg, 지금 `assets/chars/portraits/`와 같은 조명)과 전신 1장(1024×2048).
- 이름, 성별, 나이대, 성격 한 줄 목록(로스터 연결용).

## 받는 순서
처음엔 2명만 만들어 보내 주면 게임에 앉혀서 규격이 맞는지 확인하고, 그다음 나머지를 10명씩 받는다.
