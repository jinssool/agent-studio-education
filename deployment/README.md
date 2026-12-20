# 운영 사이트 적용 내역

배포 기준은 운영 저장소의 커밋 6545e4e이다. [졸업프로젝트 전용 저장소](https://github.com/jinssool/agent-studio-education)에는 실습 프로그램과 검증 자료만 포함한다. 제출본은 운영 사이트 없이도 독립적으로 실행할 수 있다.

| 제출본 | 운영 소스의 위치 및 차이 |
|---|---|
| public/ | public/agent-studio/에 같은 파일을 둔다. |
| server/ | services/agent-studio/server/에서 공용 데이터 모듈을 운영 경로로 불러온다. 쇼핑 자료는 public/agent-studio/lib/market.mjs에서 읽는다. |
| tests/ | services/agent-studio/tests/에서 같은 시험을 수행한다. |
| deployment/route.ts | src/app/agent-studio/api/[...action]/route.ts에 배치한 운영 코드다. Next.js 16.3.5, Node.js 24, @vercel/functions 4.0.5, ws 8.23.4를 사용한다. |
| server.mjs | 독립 실행과 모의 검증을 위한 로컬 HTTP·WebSocket 진입점이다. |

## 경로와 권한

수강생 주소 /agent-studio, 강사 주소 /agent-studio/teacher, 음성 주소 /agent-studio/voice를 같은 index.html에 연결한다. 브라우저는 원래 주소로 화면을 구분한다. 음성 경로에만 자기 출처의 마이크 권한을 허용하고 나머지 주소에서는 차단한다.

수업 API는 /agent-studio/api 아래에만 둔다. 외부 모델 키는 서버 환경에만 주입한다. API 요청 자체에서 강사 또는 개인 좌석, 주차, 남은 이용량과 만료 시각을 확인한다. 서버는 수업용 쿠키만 참조한다. 다른 서비스의 로그인 갱신 경로를 거치지 않는다.

## 운영 확인과 복구

1. 사전 시험에서 개설 전 가입 거절, 승인과 좌석 회수, 수업 종료 시 호출 차단을 확인한다.
2. 서버 전용 환경 변수와 저장소를 분리하고 모의 시험 모드를 운영 서버에서 허용하지 않는다.
3. 공개 배포 후 수강생 주소에서 닫힘, 강사 미인증 401, 수업 실행 차단과 기존 서비스 응답을 확인한다.
4. 실제 수업 개시 전 공급자별 가상 자료로 유료 기능을 소량 확인하고 통화 종료와 정산 기록을 대조한다.
5. 장애가 발생하면 강사가 수업을 중지하고 종료한다. 외부 호출을 비활성화하고 필요하면 이전 정상 배포를 복원한다. 수업 자료와 접근 권한은 다시 발급한다.
