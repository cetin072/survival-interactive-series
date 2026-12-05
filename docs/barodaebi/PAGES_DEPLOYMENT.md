# 바로대비 배포 전환

| 대상 | 기존 | 변경 |
|---|---|---|
| BAG 소개·앱 PR | Netlify PR 주소 고정 | Cloudflare 체크에 게시된 barodaebi 주소 우선, 브랜치 별칭 대체, 15분 동안 preview·SHA 확인 |
| 리더·위키·캐릭터 | PR 및 main에서 원격 브라우저 검사 | 워크플로 원본을 .yml.disabled로 보관 |
| 운영 예약·회귀 검사 | archive-production-release 및 scheduled-release-checks, Netlify 훅 | 워크플로 원본을 비활성 보관 |
| archive-web·archive-daily | Netlify 운영 테스트 및 토큰 | 전용 테스트 호출 해제, daily 공개 시 Pages SHA 확인 |
| 지식 자동 병합 | 운영 예약 상태를 기록 | 병합 SHA가 Pages 운영 메타에 나타난 후 성공 기록 |
| 지식 사람 승인 | Netlify 빌드 훅 및 운영 조회 | Pages 병합 SHA 확인 후 기존 본문·목록·사이트맵·승인 증빙 검증 |

이전 상태의 기준 커밋은 ea00c1a5fde65e1a33dc0f878fc63e3f18c5e4f0이다. 복구 시 이 PR을 revert하면 보관한 네 워크플로 및 검사 호출이 함께 복원된다. Netlify에서 Build status를 Active builds로 되돌린 뒤 기존 운영 예약 변수와 빌드 훅을 확인한다.

## 계정 설정 확인 순서

1. Cloudflare Workers & Pages → barodaebi → Settings → Build에서 Git 저장소와 실제 빌드 설정을 확인한다. 저장소 기준 웹 루트는 archive/web, 빌드는 npm run build, 출력은 dist다. 운영 브랜치는 main, Branch control의 Preview는 All non-Production branches로 설정한다. 이 값은 목표 설정이며 대시보드 현재값은 별도 확인한다.
2. 시험 PR의 landing·model-test 요약에서 미리보기 주소와 SHA를 확인한다. 같은 주소에서 /bag/와 /deploy-meta.json을 연다.
3. Workers & Pages → survival-interactive-series → Settings → Build → Git repository → Disconnect. 프로젝트 단위로 연결을 끊는다.
4. Netlify survival-diary-archive → Project configuration → Developer settings → Continuous deployment → Build settings → Configure → Build status → Stopped builds. 기존 운영 주소와 /bag/의 HTTP 301과 목적지를 다시 확인한다.
5. GitHub Settings → Rules → Rulesets 및 Branches에서 main을 확인한다. 기존 Netlify 상태나 비활성화한 browser·appearance 검사가 등록된 경우 해당 항목만 해제한다. 사전 공개 API에서는 protected=false, required_status_checks.contexts=[], 적용 규칙=[]였다.

PR #652에서 survival-interactive-series 프로젝트의 체크만 확인됐다. barodaebi 브랜치 주소는 404였다. 두 프로젝트의 계정 설정, 빌드 횟수와 403의 과금 원인은 공개 응답으로 확인할 수 없다.
