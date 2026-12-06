# 물품 글 첫 독해와 수정

한국 시간 06:30에 오늘 미발행 글 한 편을 검수한다. 1단계에서 보는 글은 대기함 목록과 링크된 글의 화면뿐이다. 운영 확인용으로 배포 메타데이터와 작성 예약의 성공 여부·원고 SHA만 확인할 수 있다. 원고·규칙·저장소·출처는 아직 열지 않는다.

1. 오늘 날짜, slug, 대기함에 보이는 원고 커밋, 조회 전후 deploy-meta.json의 commit_ref를 확인한다. 아직 검수 대기 중인 새 글에 대해 작성 결과 SHA와 일치하는 배포만 읽는다. 글이 없거나 오래된 경우 5분 간격으로 최대 6번 재확인한다. 작성 결과가 명시적으로 HOLD/무원고이면 ‘오늘 새 글 없음’, 실패면 작성 실패, 일치하는 미리보기를 확보하지 못하면 ‘아직 검수할 수 없음: 미리보기 갱신 대기’로 보고한다. 이미 검수·발행한 글은 재처리하지 않는다.
2. 제목과 카드만 보고 할 일을 한 문장으로 적은 뒤 본문을 읽는다. 다시 읽은 문장 최대 5개와 풀이가 필요한 낱말을 기록한다. 작업 공간 밖 임시 파일에 first_reading을 이 순서로 한 번만 저장한다. five_second_test(문장), issues(위치 where·화면 원문 original·막힌 이유 problem), unknown_terms(term·where)다. 파일을 읽기 전용으로 만들고 저장 당시 해시를 실행 기록에 남긴다. 해시는 UTF-8 JSON.stringify(JSON.parse(파일내용))의 SHA-256이다. 빈 지적 목록도 봉인한다.
3. 그 뒤에만 GitHub를 열고 열린 대기 PR·당일 큐·slug·head·미발행 여부를 확인한다. 같은 브랜치에 이미 검수 기록이 있으면 종료한다. 변경 경합이 있으면 덮어쓰지 않는다. 확인된 read_sha의 깨끗한 별도 체크아웃에서 작업한다.
4. 새 파일 knowledge/item-reviews/<id>.json에 id, slug, reviewed_at(한국 날짜), read_sha, first_reading_sha256, first_reading, fixes, result를 기록한다. first_reading은 임시 파일에서 그대로 읽어 삽입한다. 최초 해시와 대조한다. fixes는 issues와 같은 순서이며 where, before, after, applied, reason_if_not을 갖는다. 미반영이면 before와 after를 같게 두고 사유를 쓴다. 수정할 곳이 없으면 pass, 하나 이상 반영하면 applied, 전부 미반영이면 manual이다.
5. summary, 카드 text, 확인표 문구, 본문 blocks의 text만 수정한다. 의미·부정·대상·조건을 직접 대조한다. 근거에 연결된 문장과 수치·조건 문장은 보수적으로 보존한다. 풀이와 이유의 근거가 부족하면 미반영으로 남긴다. 체크아웃 루트에서 아래 명령으로 검사하고, 검사 실패 시 원고를 read_sha 버전으로 되돌려 manual로 재검사한다.

       node archive/scripts/finalize-item-review.mjs <id> <첫독해-임시파일> <최초-SHA256>

6. 검사 성공 후 GitHub main·대기 PR을 재조회한다. 원래 head가 그대로이고 아직 미발행이면 원고 및 검수 파일만 한 커밋으로 knowledge-drafts에 조건부 fast-forward한다. manual/pass는 검수 파일만 올린다. 별도 큐 로그 쓰기는 필요 없다. 검수 커밋이 반영된 미리보기 SHA, 글·상태·noindex를 확인한다. 형철님에게 5초 테스트 결과, 수정 전후, 못 고친 이유와 미리보기 주소를 보고한다. 발행은 형철님 승인 대상이다.
