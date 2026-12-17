# 회원가입·관리자 기능 켜기 (Firebase)

`js/firebase-config.js`가 `null`이면 예전처럼 계정 없이(휴대폰 저장만) 돌아간다.
아래를 한 번 하면 회원가입·로그인·관리자 화면이 켜진다. 무료 요금제(Spark)로 충분하다.

## 1. 프로젝트 만들기
1. https://console.firebase.google.com → **프로젝트 추가** → 이름 아무거나(예: card-lounge). 애널리틱스는 꺼도 된다.

## 2. 로그인 방식 켜기
1. 왼쪽 **빌드 → Authentication → 시작하기**.
2. **로그인 방법** 탭 → **이메일/비밀번호** → 사용 설정 → 저장. (이메일 링크는 끈 채로)
3. **설정 → 승인된 도메인**에 `evan091216-hang.github.io` 추가.

## 3. 데이터베이스 만들기
1. **빌드 → Firestore Database → 데이터베이스 만들기** → 위치 `asia-northeast3 (서울)` → **프로덕션 모드**.
2. **Firestore Database**(Realtime Database 아님)의 **규칙** 탭에서 기존 글을 **전부 지운 뒤** `tools/firebase/firestore.rules` 내용을 붙여넣고 **게시**.

## 4. 웹 앱 등록
1. 프로젝트 개요 옆 톱니 → **프로젝트 설정** → 아래 **내 앱** → `</>`(웹) → 이름 입력 → 등록(호스팅 체크 안 함).
2. 나오는 `firebaseConfig` 값 중 `apiKey`, `authDomain`, `projectId`, `appId` 네 개를 Claude에게 보내거나 `js/firebase-config.js`에 직접 넣는다:

```js
window.CL_FIREBASE = {
  apiKey: "...",
  authDomain: "....firebaseapp.com",
  projectId: "...",
  appId: "...",
  adminId: "admin"
};
```

이 값들은 비밀번호가 아니다(웹에 공개돼도 되는 값). 지키는 건 3번의 보안 규칙이다.

## 5. 관리자 계정
- 사이트가 반영된 뒤 **아이디 `admin`으로 제일 먼저 회원가입**한다. 이 아이디만 관리자다(규칙에 박혀 있음).
- 다른 사람이 먼저 `admin`을 가져가지 않도록 4번 직후 바로 가입할 것.
- 로비 맨 아래 **관리자** 버튼 → 코인/무료 스핀 선물(전체 또는 한 명), 슬롯 이벤트(×2·×3·×5, 1시간~3일).

## 알아둘 점
- 아이디는 영문 소문자·숫자·`_` 3~16자, 비밀번호 6자 이상. 이메일을 받지 않으므로 **비밀번호 찾기가 없다**. 잊으면 관리자가 Firebase 콘솔 → Authentication에서 비밀번호를 바꿔줘야 한다.
- 코인 계산은 여전히 휴대폰에서 한다. 마음먹고 조작하는 사람은 막지 못한다(친구끼리 쓰는 수준).
- '모든 회원' 선물은 **보낸 시점에 이미 가입한 회원**에게만 간다.
- 계정 없이 하던 기록은 그 자리에서 가입하면 그대로 계정으로 옮겨진다.

## 테스트 (에뮬레이터)
Java 21 + `firebase-tools@13.35.1`, `firebase@13.5.1`(CDN 파일 대신 씀)이 필요하다.
```
cd tools/firebase
FB_DIR=<firebase npm 패키지 경로> npx firebase emulators:exec --only auth,firestore --project demo-cl "node ../../tests/online.js"
```
