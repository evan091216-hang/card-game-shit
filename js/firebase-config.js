// 온라인 계정(회원가입·관리자) 설정. 비워 두면(null) 지금처럼 이 기기에만 저장하는 게임으로 동작한다.
// 만드는 방법: docs/FIREBASE.md — Firebase 콘솔의 "웹 앱 구성" 값을 아래에 붙여 넣는다.
// apiKey 등은 공개돼도 되는 값이다(보안은 서버 규칙 tools/firebase/firestore.rules가 맡는다).
window.CL_FIREBASE = {
  apiKey: "AIzaSyCSQE4chBILzJzLstcjZJAZP9_JELdS6Lg",
  authDomain: "card-game-46bb8.firebaseapp.com",
  projectId: "card-game-46bb8",
  appId: "1:94329969902:web:00f19a51de388f0a28a7ff",
  adminId: "admin"
};
/* 예시:
window.CL_FIREBASE = {
  apiKey: "AIza...",
  authDomain: "내프로젝트.firebaseapp.com",
  projectId: "내프로젝트",
  appId: "1:1234:web:abcd",
  adminId: "admin"   // 이 아이디로 가입한 계정이 관리자 (규칙 파일의 관리자 아이디와 같아야 한다)
};
*/
