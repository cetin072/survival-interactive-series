# 바로대비 물품 글 운영 전환

운영 전환일은 이 변경을 main에 병합한 날이다. 검수 중에는 기존 운영 스케줄이 실행될 수 있다.

| 계통 | 중지하는 워크플로 (.github/workflows 내 파일 이름) | 기존 진입점 |
|---|---|---|
| A 이야기 | archive-daily, a-wiki-native-handoff | 매일 GitHub 예약, 외부 dispatch, 위키 후속 작업 |
| 옛 Netlify 공개 | archive-production-release | 배포 예약과 외부 dispatch |
| B 삽화 작업 | archive-illustration, archive-illustration-prep, archive-illustration-finalizer, archive-illustration-vault | main push, 예약 서비스의 dispatch |
| B 전달 | archive-illustration-review-handoff, archive-trusted-image-handoff, archive-approved-image-readback, archive-eunchae-signed-upload, archive-site-derivative | 전용 브랜치 및 main push |
| C 이야기 입력·공개 | knowledge-semantic-prep, knowledge-semantic-finalizer, knowledge-review-consumer, knowledge-publish-prepare, knowledge-worker-state, knowledge-worker-gate | 예약, 외부 dispatch, PR·라벨·완료 이벤트 |

각 실행 파일과 기록을 보존한다. 자동 트리거를 제거하고 작업 자체도 꺼서 외부 스케줄러가 수동 호출 API를 불러도 게시하지 못한다. 독립적으로 도는 빌드와 읽기 전용 검사는 계속한다.

Supabase의 별도 시계는 워크플로 병합만으로 정지되지 않는다. 승인 뒤 대상 프로젝트에서 아래 작업명만 조회하고 기존 주기와 활성 상태를 기록한다. 발견된 작업만 비활성화한다. 외부 서비스의 기존 호출 기록은 보관한다.

```sql
select jobid, jobname, schedule, active from cron.job where jobname in
('afterfall-archive-external-dispatch','afterfall-archive-production-external-dispatch',
 'afterfall-illustration-prep-dispatch','afterfall-illustration-retry-prep-dispatch',
 'afterfall-knowledge-semantic-prep-am','afterfall-knowledge-semantic-prep-pm',
 'afterfall-knowledge-semantic-finalizer');
-- 조회한 대상마다 호출: select cron.alter_job(<jobid>, active := false);
```

**재개**는 검수용 PR에서 필요한 계통의 워크플로만 전환 직전 커밋에서 복원한다. 전환 직전 기준은 `ea00c1a5fde65e1a33dc0f878fc63e3f18c5e4f0`이다. 이후 보안 수정도 함께 유지한다. 미리보기 승인 후 병합하고, 위 목록에서 원래 활성 상태였던 대상만 `cron.alter_job(jobid, active := true)`로 재개한다. 이야기와 물품 작업을 동시에 공개 모드로 실행하지 않는다.

Cloudflare Pages의 barodaebi에서 물품 모드를 켜기 전에 감시 경로 Include에 `knowledge/item-briefs/*`를 추가한다. 원고 JSON만 바뀌는 경우에도 빌드해야 한다. 생존가방 로컬 검사 전환 병합 후에는 knowledge-drafts만 미리보기 브랜치로 허용한다. 고정 별칭의 /drafts/ 본문, 헤더 및 deploy-meta.json의 commit_ref가 대기 브랜치와 일치하는지 확인한다. ChatGPT 작성 예약은 전환 승인 후 06:00 KST 한 번으로 정리한다.
