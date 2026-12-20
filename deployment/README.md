# 실습실 운영 구성

## 실행

독립 실습은 Node.js 24와 npm으로 실행한다. 이 저장소의 상위 README에 있는 로컬 수업은 메모리에서 동작한다. 브라우저를 두 개 열어 강사와 수강생 세션을 분리한다. 운영 환경에서 로컬 시험용 비밀번호는 사용할 수 없다.

## 웹 배포

| 경로 | 사용 위치 |
|---|---|
| public/ | Next.js 프로젝트의 public/agent-studio/ |
| server/ | services/agent-studio/server/ |
| tests/ | services/agent-studio/tests/ |
| deployment/route.ts | src/app/agent-studio/api/[...action]/route.ts |

서버와 시험 코드의 상대 경로 `../public/lib`를 `../../../public/agent-studio/lib`로 맞춘다. 기존 배포는 Next.js 16.3.5, Node.js 24, @vercel/functions 4.0.5와 ws 8.23.4를 사용한다. /agent-studio, /agent-studio/teacher, /agent-studio/voice를 /agent-studio/index.html로 연결한다. 마이크는 /agent-studio/voice에서만 같은 출처에 허용한다. 별도 서비스 로그인과 캐시를 거치지 않도록 구성한다.

## 수업용 응답

STUDIO_PRACTICE_ENABLED=1로 수업 도구와 예시 응답을 사용한다. 외부 모델 요청과 실시간 음성 전송은 차단한다. 수업용 상품 조회, 가격 계산, 가상 식당의 조건별 빈방 조회, 웹앱 실행, 근거 비교와 파일 저장은 직접 실행한다. 음성 실습에서는 마이크 입력 크기를 확인하고, 문자로 받은 답변을 기기에 설치된 한국어 음성으로 듣는다. 한국어 음성이 없으면 화면에 표시된 대화 기록을 읽는다.

향후 외부 모델 연동은 별도 운영 설정과 시험이 필요하다. 수업을 종료한 상태에서만 설정을 변경한다. STUDIO_PRACTICE_ENABLED가 1이면 외부 호출 설정에 우선한다. 실제 키는 클라이언트나 저장소에 넣지 않는다.

## 수업 저장소

STUDIO_TEACHER_PASSWORD에는 16자 이상의 별도 임의 비밀번호를 설정한다. 서버는 승인한 좌석과 강사 세션을 구분한다. 수강생은 자기 실습만 볼 수 있고, 직접 올린 한 줄 후기만 같은 수업에 공유한다. 작성자와 강사는 해당 글을 삭제할 수 있다. 수업 종료 시 좌석과 후기를 비운다.

운영 저장소는 다음 중 하나를 사용한다.

1. Supabase에서는 classroom-store.sql을 적용한다. 별도 스키마의 테이블에는 행 수준 보안을 활성화하고 일반 역할의 직접 접근을 막는다. 프로젝트 URL과 발행용 키, 40자 이상의 무작위 STUDIO_STORE_SECRET을 설정한다. shared.mjs와 같은 HKDF-SHA256 매개변수로 생성한 RPC 토큰의 SHA-256 검증값만 session_state의 verifier 열에 초기 등록한다. 단일 세션 레코드는 서버에서 암호화하며 갱신 시 버전을 대조한다.
2. Redis를 선택할 때는 STUDIO_REDIS_URL과 STUDIO_REDIS_TOKEN을 설정한다. 다른 서비스와 구분되는 전용 저장소를 사용한다.

배포 후 미인증 상태, 강사 개설, 입장 요청, 승인, 직접 실행, 후기 자동 갱신과 수업 종료를 확인한다. 연습 수업의 외부 AI 사용 금액은 0원이어야 한다.
