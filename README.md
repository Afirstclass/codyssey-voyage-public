# CODYSSEY 항해

코디세이 네트워킹 세션용 점수판·게임 진행 웹앱. 확정 규칙은 `CLAUDE.md`, 명세에 없어 정한 것은 `docs/decisions.md`. (`docs/spec.md`는 초기 명세라 일부가 낡았다)

> **공개 저장소 안내**: 저작권 때문에 아래 파일은 빠져 있다. 직접 넣어야 해당 게임·장면이 제대로 나온다 (아래 "콘텐츠 넣기" 참고).
> - `public/assets/zoom/` 확대 사진 퀴즈 사진 (01~08)
> - `public/assets/song/` 노래 퀴즈 상업 음원·앨범 표지 (01~09, eomeona.mp3). 애국가(퍼블릭 도메인)만 포함
> - `public/assets/prizes/` 상품 사진 (*.jpg)
> - `public/assets/promo/qr.png` 홍보 장면 QR 코드
>
> 명화·BGM·효과음·폰트는 퍼블릭 도메인/CC0/OFL이라 포함했다 (각 폴더 `SOURCES.md`).

## 준비 (한 번)

```
npm install
npm run build
```

## 행사 당일

1. `start.bat` 더블클릭 (또는 `npm run preview` 후 Chrome에서 아래 두 주소를 연다)
   - 진행자 창: http://localhost:4173/?view=host (노트북 화면)
   - 스크린 창: http://localhost:4173/?view=screen (빔프로젝터로 옮긴 뒤 F11)
   - 서버 창에 포트 4173 사용 중 오류가 나면, 남아 있는 서버 창(검은 cmd 창)을 닫고 다시 실행한다
2. 진행자 창 설정 단계에서 **점검하기**: 파일이 모두 있고 스크린 창이 "연결됨"인지 확인
3. 소리 확인: 진행자 창을 한 번 클릭하거나 키를 누르면 BGM이 시작된다 (소리는 진행자 창에서 나온다. 노트북 출력 장치 확인)
4. 리허설을 했다면 설정 탭 > **진행 초기화** (금화·이벤트·결과·로그만 지움. 팀 이름·인원·문제·설정·지급표·대본은 유지)

인터넷이 없어도 동작한다. 진행자 창은 하나만 연다 (두 개 열면 두 번째 창에 경고가 뜬다).

### 문제가 생기면

| 상황 | 할 일 |
|---|---|
| 잘못 눌렀다 | Ctrl+Z (되돌리기) 또는 이전 단계 |
| 창을 닫았다·새로고침했다 | 그대로 다시 열면 이어진다 |
| 스크린 화면이 이상하다 | 스크린 창 새로고침 (상태는 진행자 창에서 다시 받는다) |
| 진행자 창이 "저장 상태가 깨졌다"고 한다 | 로그 탭 > 백업 불러오기로 마지막 자동 백업 파일(결과 확정 때마다 다운로드 폴더에 저장됨)을 넣는다 |
| 빔프로젝터가 안 된다 | 설정 탭 > 단일 화면 모드 (H 키로 진행자 화면) |
| 단계 바로 이동·금화 직접 수정 | Esc (비상 패널) |

## 콘텐츠 넣기

| 무엇 | 어디에 | 문제 편집 탭 형식 |
|---|---|---|
| 확대 사진 | `public/assets/zoom/` | `assets/zoom/파일명 \| 정답 \| 어려움 x,y,배율 \| 보통 \| 쉬움` (위치는 선택, 문제 편집 탭에서 클릭으로 지정) |
| 노래 | `public/assets/song/` | `assets/song/파일명 \| 시작초 \| 하이라이트초 \| 곡명` (0.1초 단위) |
| 몸으로 말해요 | 문제 편집 탭 | `분야 \| 제시어` |
| OX | 문제 편집 탭 | `O 또는 X \| 문제 \| 해설` |
| BGM 7곡 | `public/assets/bgm/lobby.mp3`(대기), `opening`, `sailing`, `roulette`, `storm`, `fairwind`, `return` | 없으면 무음. -16 LUFS로 맞춰 둠 |
| 섬별 BGM (선택) | `public/assets/bgm/cyclops.mp3`(키클롭스 섬), `circe.mp3`(키르케 섬), `siren.mp3`(세이렌 바위) | 없으면 항해 곡(sailing). 해협은 폭풍 곡 |
| 효과음 | `public/assets/sfx/coin.mp3`, `roulette.mp3`, `horn.mp3`, `tick.mp3`, `thunder.mp3`, `firework.mp3` | 없으면 합성음 |
| 시상식 환호 (선택) | `public/assets/sfx/cheer.mp3` | 없으면 환호 없이 폭죽 소리만 |
| 명화 | `public/assets/art/` | 퍼블릭 도메인 (`SOURCES.md`) |
| 지도 바탕 (선택) | `public/assets/art/map.jpg` | 1600×900 비율 권장 |
| 글꼴 | `public/assets/fonts/` | 송명·고운바탕·Cinzel (OFL, `OFL.txt`) |
| 기본 문제 | `public/data/questions.json` | |

- 사진·음원을 넣은 뒤에는 `npm run build`를 다시 실행한다. 큰 사진은 webp로 바꾸면 빨리 뜬다.
- **문제 파일 반영 주의:** 브라우저에 저장된 문제가 `questions.json`보다 우선한다. `questions.json`을 고친 뒤에는 문제 편집 탭 > **기본 문제 파일 다시 불러오기**를 눌러야 바뀐다. 반대로 문제 편집 탭에서 고친 것은 **문제 파일 내보내기**로 받아 `public/data/questions.json`에 덮어써야 다음 빌드에도 남는다.

## 단축키 (진행자 창)

| 키 | 동작 |
|---|---|
| Space | 다음 (연출 중이면 연출만 끝냄 → 다음 문제·단계) |
| T | 타이머 시작·정지 |
| R | 정답 공개 |
| E | 이벤트 팀 추첨 → 조타륜 |
| D | 스크린 항해 일지 켜기·끄기 |
| 1 / 2 / 3 | 몸으로 말해요 맞힘 / 패스 / 무효 |
| 1~9, 0 | 노래 퀴즈 0.1~0.9초, 1.0초 듣기 |
| P | 노래 다시 듣기 (정답 공개 뒤엔 하이라이트) |
| M | BGM 켜기·끄기 |
| Ctrl+Z | 되돌리기 |
| Esc | 비상 패널 |
| H | 단일 화면 모드에서 진행자 화면 |

## 개발

```
npm test        # 단위 테스트 (Vitest)
npm run dev     # 개발 서버
```
