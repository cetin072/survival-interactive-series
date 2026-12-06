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

1. Cloudflare Workers & Pages → barodaebi → Settings → Build에서 Git 저장소와 실제 빌드 설정을 확인한다. 저장소 기준 웹 루트는 archive/web, 빌드는 npm run build:verified, 출력은 dist다. 운영 브랜치는 main, Branch control의 Preview는 All non-Production branches로 설정한다. 운영자 확인으로 분기 미리보기를 활성화했다.
2. 시험 PR의 landing·model-test 요약에서 미리보기 주소와 SHA를 확인한다. 같은 주소에서 /bag/와 /deploy-meta.json을 연다. 이 단계는 #655 전환 시험 기록이다.
3. Workers & Pages → survival-interactive-series → Settings → Build → Git repository → Disconnect. 프로젝트 단위로 연결을 끊는다.
4. Netlify survival-diary-archive → Project configuration → Developer settings → Continuous deployment → Build settings → Configure → Build status → Stopped builds. 기존 운영 주소와 /bag/의 HTTP 301과 목적지를 다시 확인한다.
5. GitHub Settings → Rules → Rulesets 및 Branches에서 main을 확인한다. 기존 Netlify 상태나 비활성화한 browser·appearance 검사가 등록된 경우 해당 항목만 해제한다. 사전 공개 API에서는 protected=false, required_status_checks.contexts=[], 적용 규칙=[]였다.

PR #652에서 survival-interactive-series 프로젝트의 체크만 확인됐다. 당시 barodaebi 미리보기는 분기 설정으로 건너뛰었다. 설정 변경 후 #655에서 배포 주소와 commit_ref 일치를 확인했다. 두 프로젝트의 계정 설정, 빌드 횟수와 403의 과금 원인은 공개 응답으로 확인할 수 없다.

## 빌드 감시 경로

Workers & Pages → barodaebi → Settings → Build → Build watch paths. 생존가방 로컬 검사 전환이 main에 병합된 뒤 적용한다. Include의 단독 `*`를 아래 목록으로 교체하고 Exclude는 비워 둔다. 저장소 루트 기준으로 각 줄을 별도 항목으로 입력한다.

```text
archive/web/*
archive/content/*
archive/scripts/*
archive/automation/config.json
archive/automation/release-policy.json
knowledge/content/*
knowledge/item-briefs/*
knowledge/item-reviews/*
knowledge/automation/config.json
knowledge/automation/state.json
knowledge/automation/runtime-state.json
knowledge/automation/worker-policy.json
docs/bunker_os/bag_knowledge/*
seasons_v2/S01/raw_transcript/*
seasons_v2/S02/raw_transcript/*
```

| 범위 | 근거 |
|---|---|
| archive/web | Vite·TypeScript 설정, npm 잠금 파일, 화면·정적 자산·리디렉션 및 Pages Functions와 그 로컬 import를 포함한다. |
| archive/content, archive/scripts | reader:check가 원고와 생성 결과를 비교한다. build는 생성기와 하위 모듈, SVG 아이콘, 스타일 예외 목록까지 읽는다. 새 모듈과 콘텐츠도 포함하도록 디렉터리 단위로 감시한다. 이 때문에 일부 검사 코드만 바꿔도 빌드할 수 있다. |
| archive/automation의 JSON 2개, knowledge/content, knowledge/automation의 JSON 4개 | 지식 검증·스캔이 발행 정책, 상태, 후보·출처·근거·브리프를 읽는다. 검증 실패도 배포에 영향을 준다. |
| docs/bunker_os/bag_knowledge | 공개 글과 미리보기 생성기가 발행 승인 큐와 개별 원고를 읽는다. docs 전체를 제외하면 물품 글 변경을 놓친다. |
| seasons_v2의 두 시즌 원문 | reader-source-catalog.mjs가 S01의 PART 9개와 S02의 PART 1개를 직접 지정한다. AFTERFALL 비교 옵션은 지정된 Git ref의 원문을 읽으며 현재 브랜치의 파일 변경을 읽지 않는다. |
PR 검사는 GitHub Actions가 빌드한 dist를 로컬로 제공한다. 전환 PR 병합 후 Preview branches를 Custom → knowledge-drafts로 제한하고 두 생존가방 워크플로와 bag-mobile/src/native-adapter.mjs를 Include에서 뺀다. 시즌 원문은 build:verified가 reader:check를 실행하는 동안 유지한다. 운영 SHA 확인은 계속 barodaebi.pages.dev에서 수행한다.

운영 조건의 로컬 검증 빌드에서 열어 본 Git 추적 파일 554개를 목록에 대조했다. 조건부 초안 생성기와 Pages Functions는 코드 경로도 확인했다. 루트 AGENTS.md, 일반 운영 문서와 무관한 작업 기록만 수정한 일반 push는 감시 대상 밖이다. 이전 커밋에 대한 미리보기가 있는 PR에 문서만 따로 push하면 최신 SHA 미리보기가 없을 수 있으므로 관련 문서와 구현을 함께 올린다.

[Cloudflare 감시 경로 문법과 예외](https://developers.cloudflare.com/pages/configuration/build-watch-paths/)
