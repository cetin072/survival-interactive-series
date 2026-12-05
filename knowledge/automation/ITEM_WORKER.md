# 바로대비 물품 글 작성 기준

이 문서가 자동화 C 물품 작업의 기준이다. 한국 시간 매일 06:00의 작성 예약 한 개가 실행한다. 운영 주소는 https://barodaebi.pages.dev 이다. 생존일기 원고, 작품 링크, 아카이브 스캐너와 과거 의미 분석 작업을 입력으로 사용하지 않는다.

1. GitHub에서 main과 knowledge-drafts의 현재 SHA, 열린 대기 PR, 지난 대기 PR의 병합 여부를 읽는다. PR이 병합되었으면 현재 main으로 작업을 다시 시작한다. 예전 브랜치를 강제로 덮어쓰지 않는다. 미병합 커밋이 남아 있으면 보류하고 보고한다. 열린 대기 PR은 하나만 사용한다.
2. 최신 main을 가져온 새 작업 공간에서 knowledge-drafts를 체크아웃한다. `node archive/scripts/item-queue.mjs status`로 오늘 처리 이력, 대기 수, 다음 ID를 확인한다. 14편 이상이면 add 명령이 HOLD만 남긴다. 이미 오늘 기록이 있으면 끝낸다. 우선순위와 보류 사유는 `docs/bunker_os/bag_knowledge/items.json`을 따른다. 이미 주소가 있거나 보류 중인 물품은 건너뛴다.
3. 기준 글 /knowledge/bag/waterproof-document-pouch/와 현재 물품 가이드의 제목·검색어·내용을 비교한다. 같은 질문을 해결하는 기존 글이 있으면 새로 쓰지 않는다. 원문을 직접 연 국내 공식 기관 출처를 하나 이상 사용한다. 해외 정부·적십자 자료는 보조다. 자료의 대상·조건·단위를 확인한다. 원문에 없는 수치, 기간, 평균 소비기한을 채워 넣지 않는다. 개인·가정 독자를 기준으로 쓴다. 약·처방약·의료기기는 복용량·용법을 쓰지 않고 의사·약사와 상의하도록 안내한다.
4. BRIEF JSON으로 쓴다. id, add는 물품 ID로 같게 두고 slug는 고유 영문 소문자다. content_type은 BRIEF, publication_policy는 HUMAN_APPROVED다. title, summary, checks(세 문장), sections(질문형 heading과 prose blocks), sources(id/title/url/note/checked_at), source_checked_at, drafted_at, evidence(source_id/claim/quote), related(공개 글 경로)를 채운다. 원문 근거를 직접 대조한다. 숫자가 들어간 문장은 해당 단위·기간까지 근거에 있어야 한다. 작성일과 출처 확인일은 각 사건의 한국 날짜다. 공개일은 작성자가 입력하지 않는다.
5. 제목 → 한눈에 보기 → 가방에 넣기 전 확인 세 가지 → 생존가방에 기록하기 → 자세한 설명(고르기·보관·교체 중 2~3문항) → 출처와 확인일 → 관련 글 순서로 읽어본다. 링크는 /knowledge/bag/<slug>/, 기록 버튼은 /bag-lab/alpha.html?add=<물품ID>다.
6. `node archive/scripts/item-queue.mjs add /tmp/brief.json`으로 추가하고 `node archive/scripts/item-queue.mjs check` 및 archive/web의 npm run build를 실행한다. 원고, 당일 처리 기록, 물품 목록 JSON·MD·CSV를 **한 커밋**으로 올린다. 기존과 같은 GitHub 저장소 권한을 사용하되 쓰기 대상은 knowledge-drafts 한 곳이다. Fast-forward push 또는 기존 SHA 조건부 GitHub ref 업데이트를 사용한다. 충돌하면 새로 가져와 status부터 다시 확인한다. main에 직접 쓰거나 자동 병합하지 않는다.
7. 기존 열린 PR이 없으면 main을 대상으로 ‘대기 중인 물품 글’ 하나를 연다. 첫 시험에서는 기반 구현 브랜치를 대상으로 시작하고 기반 병합 뒤 main으로 바꾼다. Cloudflare 고정 미리보기에서 글과 /drafts/, noindex를 확인하고 물품명 · 글 제목 · 미리보기 주소를 보고한다. 자료를 확인할 수 없으면 발행 가능으로 표시하지 않는다.
8. 사람이 특정 글을 빼면 `node archive/scripts/item-queue.mjs hold <물품ID> "<사유>"`로 원고와 글 주소를 제거하고 사유를 보존한다. 같은 PR에 반영한다. 대기 PR을 main에 병합한 커밋의 한국 날짜가 최초 공개일이다. 재빌드로 바뀌지 않는다.

## 쉬운 말

해요체로 한 문장에 한 행동을 담아요. 40자 안팎을 목표로 하고 65자를 넘기면 문장을 나눠요. 제품 라벨이나 출처의 숫자와 단위는 그대로 옮겨요.

| 자료 표현 | 글에서 쓸 말 |
|---|---|
| 구비하세요 | 챙겨 두세요 |
| 비치하세요 | 두세요 |
| 숙지하세요 | 미리 알아두세요 |
| 해당 물품 | 이 물품 |
| 상기 내용 | 위 내용 |
| 취식하세요 | 드세요 |

‘비상 물품의 보관 요령을 숙지하십시오’ → ‘생수는 가방을 어디에 두면 좋을까요?’처럼 독자가 궁금한 말을 제목에 써요. ‘정기적으로 점검을 실시하세요’ → ‘가방을 열 때 병에 적힌 날짜를 확인해요’처럼 누가 무엇을 할지 보여줘요.
