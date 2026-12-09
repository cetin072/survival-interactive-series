# 바로대비 예약발행 대기 보관함 (`tools/scheduled-guides/`)

이 폴더는 바로대비 2단계 하이브리드 예약발행 파이프라인의 **비공개 대기 큐**입니다.

- **배포 제외·빌드 절약**: `docs/barodaebi/PAGES_DEPLOYMENT.md`의 Cloudflare Pages 감시 경로 밖이므로, 주말에 다음 주 월·수·금 3편을 적재해도 불필요한 Pages 빌드가 발생하지 않으며 공개 배포물(`archive/web/dist/`)에 포함되지 않습니다.
- **기존 자동화 C와 분리**: 매일 06:00 물품 글 자동화(`knowledge/item-briefs/` · `knowledge-drafts`)와 경로가 분리되어 충돌하지 않습니다.
- **폴더 규칙**: `tools/scheduled-guides/YYYY-MM-DD/<slug>/guide.json`
- **무인 발행**: `.github/workflows/barodaebi-scheduled-publish.yml`이 매일 09:07 KST에 실행되어 오늘(KST) 이하 가장 오래된 1편만 `pillar-guides.mjs`·`home-topics.mjs`·`updates.json`에 반영하고, `npm run build --prefix archive/web` 검증 통과 후 `main`에 푸시하고 `barodaebi-indexnow.yml`을 호출합니다.
- **1일 1편 상한**: `updates.json`, `pillar-guides.mjs`, 당일 병합 예약 PR 중 하나라도 오늘(KST) 발행 이력이 있으면 즉시 건너뜁니다.
