# 🥄 한 숟갈 — 웹 프로토타입

심리전 + 베팅 파티 게임. 각자 폰 브라우저로 접속해 3~8명이 함께 플레이합니다 (앱 설치 없음).

**플레이 주소:** https://hansutgal-game.netlify.app (Netlify 프로젝트 `hansutgal-game`)

재배포: 이 폴더의 게임 파일(`index.html style.css app.js game.js net.js art.js vendor/`)만 Netlify에 올리면 됩니다. 빌드 과정은 없습니다.

## 구조

| 파일 | 역할 |
|---|---|
| `game.js` | 규칙 엔진 (상태 머신, 정산, 봇 AI). 방장 기기에서만 실행 |
| `net.js` | P2P 네트워크 (PeerJS/WebRTC). 방장 기기 = 서버 |
| `app.js` | 화면 렌더링과 조작 |
| `index.html`, `style.css` | 모바일 우선 UI |
| `art.js` | 일러스트 세트 (재료 카드, 냄비, 로고, 셰프·유령·봇 캐릭터). 인라인 SVG라 이미지 파일 없음 |
| `vendor/peerjs.min.js` | PeerJS 1.5.5 (MIT), CDN 없이 동작하도록 포함 |
| `test/sim.test.js` | 규칙 엔진 테스트 |

- **별도 게임 서버가 필요 없습니다.** 정적 호스팅(Vercel, Netlify, GitHub Pages 등)에 올리기만 하면 됩니다.
- 연결 중개에는 PeerJS 공개 시그널링 서버(`0.peerjs.com`)를 쓰고, 연결이 어려우면 PeerJS 공개 TURN 서버로 우회합니다. 무료 공용 서버라 **안정성은 보장되지 않습니다.**
- 방장이 브라우저를 닫으면 게임이 끝납니다 (프로토타입 한계).

## 실행

```bash
cd hansutgal
python3 -m http.server 8080
# 브라우저에서 http://localhost:8080
```

- **혼자 테스트:** "봇이랑 혼자 연습하기" (네트워크 불필요)
- **같이 하기:** 방장이 "방 만들기" → 4글자 코드 또는 초대 링크 공유 → 친구가 코드 입력 후 "참가"
- 폰끼리 하려면 HTTPS 주소에 배포해야 합니다 (WebRTC는 보안 연결이 필요).

## 테스트

```bash
node hansutgal/test/sim.test.js
```

URL 옵션 (개발용):
- `?fast=1`: 모든 단계 타이머를 5~6초로 단축
- `?peerHost=127.0.0.1&peerPort=9000&peerPath=/`: 로컬 PeerJS 서버 사용 (`npx peer` 등)

## 규칙 수치 조정

`game.js` 상단의 `WEIGHTS`(재료 비율)와 `CONFIG`(라운드 수, 시작 점수, 독 피해/보상, 단계별 시간)를 바꾸면 됩니다.
