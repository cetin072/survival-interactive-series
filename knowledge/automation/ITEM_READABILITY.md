# 대기 원고 가독성 검수

매일 한국 시간 06:30에 오늘 대기 글 한 편을 검수한다. 검수자는 먼저 대기함과 링크된 글의 화면만 보고 첫인상을 기록한다. 이때 본 글의 주소와 미리보기 배포 SHA를 보존한다. 그 뒤에만 GitHub와 원고를 열어 날짜·로그·슬러그·커밋·열린 PR을 대조한다. 운영에 이미 발행한 글은 대상에서 제외한다.

검수 파일은 knowledge/item-briefs/guide-번호.review.json이다. 이 경로는 기존 Pages 빌드 감시 대상이므로 문장 수정 없이 검수 상태만 기록해도 미리보기를 갱신할 수 있다. id, reviewed_at(한국 날짜), reviewed_sha(검수한 원고의 원래 커밋 40자리), verdict(pass 또는 revise), issues, unknown_terms를 기록한다. 각 지적은 where, original, problem, suggestion, applied를 가지며 미반영 사유는 reason에 쓴다. unknown_terms는 term과 where 목록이다. 첫 독해에서 고른 지적은 최대 5개다. 수정할 수 없는 내용도 지적에 남긴다.

한 번만 작업한다. 깨끗한 별도 체크아웃에서 원고 사본을 수정한다. 문장이 evidence.claim과 같으면 유지한다. 수치·단위·조건이 있는 문장도 보존한다. 의미·부정·대상·순서는 직접 대조한다. 허용 범위는 summary, summary_cards의 text, checks 문구, sections의 blocks 안 text이다.

당일 큐 로그의 기존 필드를 유지하고 readability만 pass, applied(n), manual 중 하나로 기록한다. n은 반영한 지적 수다. 가독성 검사는 대기 원고 미리보기 빌드에 포함된다. 원고·검수 파일·로그를 준비한 뒤 다음을 실행한다.

    node archive/scripts/item-queue.mjs check
    CF_PAGES_BRANCH=knowledge-drafts npm --prefix archive/web run build:verified

가드 또는 빌드가 실패하면 수정한 원고만 원래 SHA로 복원한다. 지적을 모두 미반영으로 기록하고 각 사유와 manual 상태로 다시 검사한다. 이 검사도 실패하면 원격에 쓰지 않는다. 검수 기록과 통과한 변경은 한 커밋으로 knowledge-drafts에 올린다. 파일이 이미 있거나 원고가 발행·교체됐으면 건너뛴다. 쓰기 직전에도 열린 PR과 양쪽 브랜치를 확인하고, 검수한 head 기준의 조건부 갱신만 사용한다. main 병합과 발행은 사람이 결정한다.
