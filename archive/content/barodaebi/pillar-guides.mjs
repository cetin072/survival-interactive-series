// Pillar and seasonal guides built directly into the public Barodaebi site.
export const pillarGuides = [
  {
    id: 'P-001',
    slug: 'survival-bag-checklist',
    category: 'life',
    icon: 'shopping-bag',
    published_at: '2026-12-08',
    updated_at: '2026-12-08',
    source_checked_at: '2026-12-08',
    caption: '3일분 필수 물품과 보관 기준을 한눈에 정리해요.',
    seoTitle: '생존가방 필수 준비물 체크리스트: 3일분 기본 구성과 보관법',
    related_brief_ids: ['K-002', 'K-008', 'K-003'],
    aliases: ['생존가방 필수 준비물', '생존가방 체크리스트', '72시간 생존가방', '비상배낭 리스트', '재난 대비 준비물'],
    guide: {
      icon: 'shopping-bag',
      ogImage: null,
      modified: '2026-12-08',
      sourceCheckedAt: '2026-12-08',
      title: '생존가방 필수 준비물, 무엇부터 어떻게 챙길까요?',
      detailSummary: '이 글에서는 인천시 대피준비물 기준인 최소 3일분을 바탕으로 살펴봐요. 물·식량·조명·서류부터 가족 수에 맞게 채우고, 기한과 작동 상태도 정기적으로 확인하세요.',
      intro: [
        '인천시는 식·의약품과 생활용품을 최소 3일분으로 안내하는 반면, 국민안전24의 민방위 비상물품 기준은 2~3일분이에요.',
        '식수·비상식량·조명·라디오·서류 사본·소액 현금부터 가족 수에 맞게 챙기세요.',
        '꺼내기 쉬운 곳에 두면 필요할 때 바로 집을 수 있어요. 물품의 기한과 작동 상태도 정기적으로 확인하세요.',
      ],
      visuals: [
        {
          type: 'facts',
          title: '생존가방 기본 기준',
          rows: [
            { icon: 'bag', label: '준비 기준', text: '이 글은 인천시 기준 최소 3일분, 가족 수만큼 구성을 안내해요' },
            { icon: 'place', label: '보관 위치', text: '대피할 때 바로 집어 들 수 있게 꺼내기 쉬운 곳에 둬요' },
            { icon: 'calendar', label: '점검 주기', text: '미국 CDC 장애인 비상대비 자료는 6개월마다 점검을 권고해요' },
          ],
        },
        {
          type: 'checklist',
          title: '지금 바로 확인할 것',
          rows: [{ check: 0 }, { check: 1 }, { check: 2 }, { check: 3 }],
        },
      ],
      checks: [
        '불과 물 없이 먹을 수 있는 생수와 식량의 기한을 확인해요.',
        '손전등, 휴대용 라디오, 여분 건전지, 보조배터리가 켜지는지 봐요.',
        '신분증 사본, 종이 비상연락처, 소액 현금이 방수팩에 있는지 봐요.',
        '처방약, 구급용품, 아기·반려동물 용품처럼 우리 집 품목을 더해요.',
      ],
      sources: [
        { title: '행정안전부 국민안전24 · 비상대비 국민행동요령', url: 'https://www.safekorea.go.kr/safekorea-kor/acts/nacts/action-guide.do?category=stateOfEmergency' },
        { title: '인천광역시 · 비상시 대비물품', url: 'https://www.incheon.go.kr/safe/SAFE020501' },
        { title: '서울 강동구 · 비상대비 생존배낭 안내', url: 'https://www.gangdong.go.kr/web/newportal/contents/gdp_005_006_004_001_002' },
        { title: '미국 질병통제예방센터(CDC) · 개인 비상가방 점검', url: 'https://www.cdc.gov/disability-emergency-preparedness/people-with-disabilities/build-a-kit.html' },
        { title: '미국 연방재난관리청(FEMA) · 비상용품 목록', url: 'https://www.ready.gov/sites/default/files/2021-02/ready_checklist.pdf#page=2' },
      ],
      sections: [
        [
          '가장 먼저 챙길 4가지 핵심 물품은 무엇일까요?',
          '인천시는 식·의약품과 위생·생활용품을 최소 3일분으로 안내하는 반면, 국민안전24의 민방위 비상대비 물품 기준은 2~3일분이에요.',
          '물은 바로 마실 수 있는 생수로, 식량은 통조림이나 간편식처럼 조리 없이 먹을 수 있는 것으로 고르세요.',
          '정전과 통신 장애를 대비해 손전등, 휴대용 라디오, 여분 건전지, 보조배터리를 넣어요. 소액 현금, 신분증 사본, 종이 비상연락처는 방수 파우치에 모아 둬요.',
        ],
        [
          '의류·보온·위생용품은 어디까지 넣을까요?',
          '계절에 맞는 여벌 속옷과 양말, 우비, 작은 담요를 챙겨 체온이 떨어지지 않게 막아요. 단수에 대비해 물티슈, 화장지, 마스크, 손소독제도 소분해 넣어요.',
          '강동구 안내처럼 가족 수만큼 각자 들 수 있는 배낭으로 나누면 이동이 수월해요.',
          '가방을 직접 메고 걸어 본 뒤 무거운 비축 물품은 집에 두고 들고 나갈 품목만 남겨요.',
        ],
        [
          '우리 집 구성원에 따라 무엇을 더할까요?',
          '평소 복용하는 처방약이 있다면 여분과 보관 방법을 의사나 약사와 상의해 챙겨요.',
          '아기가 있으면 기저귀와 분유를, 어르신이 계시면 여분 안경이나 보청기 건전지를 더해요.',
          '반려동물과 함께 지낸다면 사료, 물그릇, 이동장, 목줄을 따로 준비해요. 우리 집에서 꼭 필요한 품목부터 채우는 편이 오래 유지돼요.',
        ],
        [
          '어디에 두고 언제 다시 점검할까요?',
          '강동구 안내처럼 생존가방은 비상시 바로 꺼내기 쉬운 곳에 둬요. 미국 CDC의 장애인 비상대비 자료는 6개월마다 물품 기한과 작동 상태를 확인하라고 권고해요.',
          '생존가방 앱에서 경량·표준·확장 구성을 골라 수량과 유통기한을 기록할 수 있어요.',
          '점검일이 다가오면 첫 화면 맨 위에 표시되니 바꿀 물건만 빠르게 확인할 수 있어요.',
        ],
      ],
    },
  },
]
