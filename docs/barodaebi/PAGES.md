# 바로대비 화면 대장

기준은 운영 홈과 2026년 12월 5일 main의 배포 빌드다. 경로 판정은 Cloudflare Pages 함수, 정적 생성기와 기존 앱의 라우터를 따른다.

| 경로 묶음 | 생성 방식 | 기존 스타일과 글꼴 | 이전 → 개편 | 정리 대상 |
|---|---|---|---|---|
| / · /search/ | 정적 HTML와 검색 스크립트 | site-template-v1, site, Pretendard | 부분 → 공통 | 제목·검색·버튼 |
| /knowledge/ · /knowledge/bag/ | 정적 목록 | 같은 사이트 스타일 | 부분 → 공통 | 목록 글자 크기 |
| /knowledge/{생활 글}/ · /knowledge/bag/{물품}/ | 정적 본문 | 사이트 스타일, guide-visuals | 부분 → 공통 | 본문 폭과 작은 글씨 |
| /bag/ | 정적 소개 | 사이트 스타일과 bag.css | 부분 → 공통 | 버튼과 여백 |
| /bag-lab/alpha.html | 정적 셸과 브라우저 앱 | alpha.css와 앱 전용 테마, Pretendard | 부분 → 공통 | 등록·확인·설정 화면 |
| /bag-lab/ | 기존 시연 주소 | 해당 없음 | 앱으로 301 | /bag-lab/alpha.html |
| /about/ · /privacy/ · /contact/ · /updates/ | 정적 안내 | 사이트 스타일 | 부분 → 공통 | 본문과 링크 |
| /tools/family-contact-card/ | 브라우저 전용 도구 | card.css와 Pretendard | 부분 → 공통 | 입력 및 레이블 |
| /404.html · 공개 종료 글의 410 응답 | 정적 안내와 Pages 함수 | 사이트 스타일 또는 typography만 적용 | 부분 → 공통 | 오류 제목·본문·복귀 링크 |
| /?view=story · chronicle/episode 선택 | React 이야기 목록과 읽기 | archive, storyReader, wikiShell | 미적용 → 공통 | 읽기 폭·제목·가로 여백 |
| /?view=wiki-preview&page=worlds · page=world · 문서 | React 세계관 위키 | wikiShell, worldWikiLobby, survivalDesignLanguage | 미적용 → 공통 | 제목·본문·링크·위키 색 |
| /?view=tools · /?view=media | React 자료실과 미디어 | wikiShell, survivalDesignLanguage | 미적용 → 공통 | 서체·버튼·검색 |
| /?view=archive · /archive-app.html · /#site-search · 기존 지식 진입 화면 | React 아카이브·원문·검색 | archive, wikiShell, survivalDesignLanguage | 미적용 → 공통 | 탐색·본문·입력칸 |
| /operator 및 하위 화면 | 운영 앱 셸 또는 배포 환경의 정적 상태 안내 | 레거시 번들 또는 사이트 스타일 | 부분 → 공통 | 상태 안내와 앱 제목 |

구글 소유권 확인 HTML은 사람이 사용하는 화면이 아니다. 이전 주소의 리디렉션, 공개 상태와 색인 정책은 현행 라우팅 정의를 따른다.
