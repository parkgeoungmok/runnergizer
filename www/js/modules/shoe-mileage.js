/**
 * RUNNERGIZER — 워커 6: 신발 마일리지 & 글로벌 신상 DB 매니저
 * 마운트 슬롯: #slot-gear-shoes
 * 이벤트:
 *   - 수신: rg:workout-synced, rg:state-changed, rg:tab-changed
 *   - 발행: rg:shoe-updated
 */
(function () {
  'use strict';

  var CATALOG_CACHE_KEY = 'rg_shoes_catalog_cache_v1';
  var CATALOG_URL = 'data/shoes-catalog.json';

  var BRANDS = [
    '나이키', '아디다스', '아식스', '호카', '뉴발란스',
    '써코니', '온(On)', '푸마', '브룩스', '미즈노'
  ];

  var CATEGORIES = ['레이싱(카본)', '템포', '데일리', '맥스쿠션'];

  // 내장 글로벌 최신 러닝화 폴백 카탈로그 (87종 — shoes-catalog.json과 동일)
  var BUILTIN_CATALOG = [
    { id: 'nike-alphafly-4', brand: '나이키', model: '알파플라이 4', category: '레이싱(카본)', defaultLife: 350, releaseTag: '2026 NEW', note: '차세대 에어 줌 포드·줌X 풀마라톤 최상위 레이서' },
    { id: 'nike-alphafly-3', brand: '나이키', model: '알파플라이 3', category: '레이싱(카본)', defaultLife: 350, releaseTag: '인기', note: '연결형 아웃솔과 폭발적 반발력의 마라톤 세계기록화' },
    { id: 'nike-vaporfly-4', brand: '나이키', model: '베이퍼플라이 4', category: '레이싱(카본)', defaultLife: 350, releaseTag: '2026 NEW', note: '초경량 어퍼와 경쾌한 롤링감의 5K~풀코스 레이싱화' },
    { id: 'nike-zoom-fly-6', brand: '나이키', model: '줌 플라이 6', category: '템포', defaultLife: 550, releaseTag: '인기', note: '줌X 폼 + 카본 플레이트, 포인트 훈련용 슈퍼트레이너' },
    { id: 'nike-pegasus-42', brand: '나이키', model: '페가수스 42', category: '데일리', defaultLife: 750, releaseTag: '2026 NEW', note: '리액트X 쿠션 업그레이드, 믿고 신는 전천후 데일리화' },
    { id: 'nike-pegasus-plus', brand: '나이키', model: '페가수스 플러스', category: '템포', defaultLife: 600, releaseTag: '인기', note: '풀 줌X 폼의 경쾌한 탄력, 조깅부터 템포런까지' },
    { id: 'nike-pegasus-premium', brand: '나이키', model: '페가수스 프리미엄', category: '맥스쿠션', defaultLife: 700, releaseTag: '2026 NEW', note: '전장 스컬프티드 에어 + 줌X 삼중 쿠셔닝 플래그십' },
    { id: 'nike-vomero-plus', brand: '나이키', model: '보메로 플러스', category: '맥스쿠션', defaultLife: 750, releaseTag: '2026 NEW', note: '두툼한 풀 줌X 미드솔, 장거리 회복주·LSD 특화' },
    { id: 'nike-vomero-18', brand: '나이키', model: '보메로 18', category: '맥스쿠션', defaultLife: 750, releaseTag: '인기', note: '줌X와 리액트X 듀얼 폼의 안정적인 푹신함' },
    { id: 'nike-structure-26', brand: '나이키', model: '스트럭처 26', category: '데일리', defaultLife: 750, releaseTag: '2026 NEW', note: '과내전 러너의 발목을 부드럽게 잡아주는 안정화' },
    { id: 'nike-invincible-4', brand: '나이키', model: '인빈서블 4', category: '맥스쿠션', defaultLife: 700, releaseTag: '2026 NEW', note: '최대 두께 줌X 쿠션으로 거친 아스팔트 충격을 완벽 차단' },

    { id: 'adidas-adios-pro-5', brand: '아디다스', model: '아디오스 프로 5', category: '레이싱(카본)', defaultLife: 380, releaseTag: '2026 NEW', note: '진화한 라이트스트라이크 프로·에너지로드 최정상 레이서' },
    { id: 'adidas-adios-pro-4', brand: '아디다스', model: '아디오스 프로 4', category: '레이싱(카본)', defaultLife: 400, releaseTag: '인기', note: '부드러워진 폼과 강력한 앞발 로커의 마라톤 간판화' },
    { id: 'adidas-adios-pro-evo-2', brand: '아디다스', model: '아디오스 프로 에보 2', category: '레이싱(카본)', defaultLife: 200, releaseTag: '2026 NEW', note: '138g 초극경량 엘리트 전용 원데이 레이스 머신' },
    { id: 'adidas-evo-sl', brand: '아디다스', model: '아디제로 에보 SL', category: '템포', defaultLife: 650, releaseTag: '인기', note: '노플레이트 풀 라이트스트라이크 프로, 압도적 가성비 만능화' },
    { id: 'adidas-boston-13', brand: '아디다스', model: '보스턴 13', category: '템포', defaultLife: 650, releaseTag: '2026 NEW', note: '더 부드러운 착화감 + 에너지로드 2.0, 마라톤 훈련의 정석' },
    { id: 'adidas-takumi-sen-11', brand: '아디다스', model: '타쿠미 센 11', category: '레이싱(카본)', defaultLife: 400, releaseTag: '2026 NEW', note: '5K·10K 단거리 로드와 트랙 인터벌을 지배하는 스피드화' },
    { id: 'adidas-prime-x-3-strung', brand: '아디다스', model: '프라임 X 3 스트렁', category: '맥스쿠션', defaultLife: 550, releaseTag: '2026 NEW', note: '50mm 초고스택 바운스, 장거리 다리 피로 최소화' },
    { id: 'adidas-adizero-sl2', brand: '아디다스', model: '아디제로 SL2', category: '데일리', defaultLife: 700, releaseTag: '인기', note: '가볍고 경쾌한 데일리 조깅·입문용 만능 트레이너' },
    { id: 'adidas-supernova-prima-2', brand: '아디다스', model: '슈퍼노바 프리마 2', category: '맥스쿠션', defaultLife: 750, releaseTag: '2026 NEW', note: '드림스트라이크+ 맥스 쿠션, 편안한 매일의 조깅 파트너' },

    { id: 'asics-metaspeed-sky-tokyo', brand: '아식스', model: '메타스피드 스카이 도쿄', category: '레이싱(카본)', defaultLife: 350, releaseTag: '2026 NEW', note: 'FF 리프 폼 탑재, 보폭형 러너를 위한 초경량 레이싱화' },
    { id: 'asics-metaspeed-edge-tokyo', brand: '아식스', model: '메타스피드 엣지 도쿄', category: '레이싱(카본)', defaultLife: 350, releaseTag: '2026 NEW', note: '고케이던스 피치형 러너에게 최적화된 빠른 회전력' },
    { id: 'asics-metaspeed-ray', brand: '아식스', model: '메타스피드 레이', category: '레이싱(카본)', defaultLife: 250, releaseTag: '2026 NEW', note: '129g 초경량 미니멀 카본, 기록 경신 전용 스페셜 모델' },
    { id: 'asics-superblast-3', brand: '아식스', model: '슈퍼블라스트 3', category: '템포', defaultLife: 700, releaseTag: '2026 NEW', note: '진화한 슈퍼트레이너 왕좌, 노카본으로 LSD부터 레이스까지' },
    { id: 'asics-superblast-2', brand: '아식스', model: '슈퍼블라스트 2', category: '템포', defaultLife: 700, releaseTag: '인기', note: 'FF 터보+ 폼과 안정적 접지력의 국민 슈퍼트레이너' },
    { id: 'asics-megablast', brand: '아식스', model: '메가블라스트', category: '템포', defaultLife: 650, releaseTag: '2026 NEW', note: 'FF 터보 스퀘어드 풀미드솔, 폭발적 바운스의 신상 트레이너' },
    { id: 'asics-novablast-6', brand: '아식스', model: '노바블라스트 6', category: '데일리', defaultLife: 700, releaseTag: '2026 NEW', note: '더 경쾌해진 트램펄린 반발력, 데일리 러닝 베스트셀러' },
    { id: 'asics-novablast-5', brand: '아식스', model: '노바블라스트 5', category: '데일리', defaultLife: 700, releaseTag: '인기', note: 'FF 블라스트 맥스의 쫀득한 쿠션, 입문~중급 만능화' },
    { id: 'asics-magic-speed-4', brand: '아식스', model: '매직 스피드 4', category: '템포', defaultLife: 550, releaseTag: '인기', note: '풀 카본 플레이트 탑재, 합리적 가격의 스피드·인터벌화' },
    { id: 'asics-gel-nimbus-28', brand: '아식스', model: '젤 님버스 28', category: '맥스쿠션', defaultLife: 800, releaseTag: '2026 NEW', note: '구름 위를 걷는 듯한 퓨어젤 맥스쿠션, 무릎 보호 최강' },
    { id: 'asics-gel-kayano-32', brand: '아식스', model: '젤 카야노 32', category: '맥스쿠션', defaultLife: 800, releaseTag: '2026 NEW', note: '4D 가이던스 시스템, 장거리에도 흔들림 없는 대표 안정화' },

    { id: 'hoka-cielo-x1-2', brand: '호카', model: '씨엘로 X1 2.0', category: '레이싱(카본)', defaultLife: 380, releaseTag: '2026 NEW', note: '무게 감량과 공격적 메타로커, 호카 최상위 마라톤 레이서' },
    { id: 'hoka-rocket-x-3', brand: '호카', model: '로켓 X3', category: '레이싱(카본)', defaultLife: 380, releaseTag: '2026 NEW', note: '듀얼 PEBA 폼과 날개형 카본, 안정감 있는 3시간대 레이서' },
    { id: 'hoka-mach-x-3', brand: '호카', model: '마하 X 3', category: '템포', defaultLife: 600, releaseTag: '2026 NEW', note: 'PEBAX 플레이트 + 경쾌한 추진력의 매일 신는 템포화' },
    { id: 'hoka-mach-6', brand: '호카', model: '마하 6', category: '데일리', defaultLife: 650, releaseTag: '인기', note: '초임계 EVA 단일 폼, 가볍고 쫀득한 올라운더 트레이너' },
    { id: 'hoka-clifton-11', brand: '호카', model: '클리프톤 11', category: '데일리', defaultLife: 700, releaseTag: '2026 NEW', note: '더 매끄러운 힐투토 전환, 호카 시그니처 데일리 쿠션화' },
    { id: 'hoka-clifton-10', brand: '호카', model: '클리프톤 10', category: '데일리', defaultLife: 700, releaseTag: '인기', note: '8mm 드롭과 넉넉한 쿠션, 초보~고수 모두 찾는 스테디셀러' },
    { id: 'hoka-bondi-9', brand: '호카', model: '본디 9', category: '맥스쿠션', defaultLife: 750, releaseTag: '2026 NEW', note: '초임계 폼으로 확 가벼워진 극강의 맥스쿠션 회복화' },
    { id: 'hoka-skyflow', brand: '호카', model: '스카이플로우', category: '데일리', defaultLife: 700, releaseTag: '인기', note: '클리프톤과 본디 사이, 매끄러운 데일리 마일리지 빌더' },
    { id: 'hoka-arahi-8', brand: '호카', model: '아라히 8', category: '데일리', defaultLife: 700, releaseTag: '2026 NEW', note: 'H-프레임으로 무겁지 않게 발을 지지하는 데일리 안정화' },

    { id: 'nb-sc-elite-v5', brand: '뉴발란스', model: '퓨얼셀 SC 엘리트 v5', category: '레이싱(카본)', defaultLife: 380, releaseTag: '2026 NEW', note: '더 가벼워진 풀 PEBA 폼, 편안하면서도 빠른 풀코스 레이서' },
    { id: 'nb-sc-elite-v4', brand: '뉴발란스', model: '퓨얼셀 SC 엘리트 v4', category: '레이싱(카본)', defaultLife: 400, releaseTag: '인기', note: '발볼 넉넉하고 안정적인 서브4·서브3.5 인기 카본화' },
    { id: 'nb-sc-trainer-v3', brand: '뉴발란스', model: '퓨얼셀 SC 트레이너 v3', category: '템포', defaultLife: 650, releaseTag: '인기', note: '에너지 아크 카본 + 고쿠션, 장거리 템포·마라톤 페이스주' },
    { id: 'nb-rebel-v5', brand: '뉴발란스', model: '퓨얼셀 레벨 v5', category: '템포', defaultLife: 600, releaseTag: '2026 NEW', note: '초경량 210g대 경쾌한 바운스, 데일리와 스피드를 한 번에' },
    { id: 'nb-rebel-v4', brand: '뉴발란스', model: '퓨얼셀 레벨 v4', category: '템포', defaultLife: 600, releaseTag: '인기', note: '넓은 베이스와 말랑한 반발력의 가성비 스피드 데일리화' },
    { id: 'nb-1080-v15', brand: '뉴발란스', model: '프레시폼 1080 v15', category: '맥스쿠션', defaultLife: 750, releaseTag: '2026 NEW', note: '인피니온 폼으로 새로워진 뉴발란스 간판 프리미엄 쿠션화' },
    { id: 'nb-1080-v14', brand: '뉴발란스', model: '프레시폼 1080 v14', category: '맥스쿠션', defaultLife: 750, releaseTag: '인기', note: '폭신하고 안정적인 착화감, 데일리·장거리 모두 무난' },
    { id: 'nb-more-v6', brand: '뉴발란스', model: '프레시폼 모어 v6', category: '맥스쿠션', defaultLife: 800, releaseTag: '2026 NEW', note: '극강의 두꺼운 쿠션, 회복 조깅과 과체중 러너 강력 추천' },
    { id: 'nb-balos', brand: '뉴발란스', model: '프레시폼 발로스', category: '템포', defaultLife: 650, releaseTag: '인기', note: 'PEBA 블렌드 로커 지오메트리, 부드럽고 빠른 장거리 크루저' },

    { id: 'saucony-endorphin-elite-2', brand: '써코니', model: '엔돌핀 엘리트 2', category: '레이싱(카본)', defaultLife: 350, releaseTag: '2026 NEW', note: '인크레디런 신소재 폼의 미친 트램펄린 반발력, 최상위 레이서' },
    { id: 'saucony-endorphin-pro-4', brand: '써코니', model: '엔돌핀 프로 4', category: '레이싱(카본)', defaultLife: 400, releaseTag: '인기', note: '누구나 편하게 적응하는 가장 균형 잡힌 풀코스 카본화' },
    { id: 'saucony-endorphin-speed-5', brand: '써코니', model: '엔돌핀 스피드 5', category: '템포', defaultLife: 650, releaseTag: '2026 NEW', note: '나일론 플레이트 + 스피드롤, 인터벌·템포·레이스 만능 명작' },
    { id: 'saucony-endorphin-trainer', brand: '써코니', model: '엔돌핀 트레이너', category: '템포', defaultLife: 650, releaseTag: '2026 NEW', note: '인크레디런 폼과 카본 플레이트 조합의 고스택 슈퍼트레이너' },
    { id: 'saucony-triumph-23', brand: '써코니', model: '트라이엄프 23', category: '맥스쿠션', defaultLife: 800, releaseTag: '2026 NEW', note: '더 부드러워진 PWRRUN PB 폼, 내구성 뛰어난 데일리 맥스쿠션' },
    { id: 'saucony-ride-18', brand: '써코니', model: '라이드 18', category: '데일리', defaultLife: 750, releaseTag: '인기', note: '군더더기 없는 가볍고 탄탄한 매일의 기준점 데일리화' },
    { id: 'saucony-hurricane-25', brand: '써코니', model: '허리케인 25', category: '맥스쿠션', defaultLife: 800, releaseTag: '2026 NEW', note: '이중 쿠셔닝과 넓은 지지력으로 발목이 편안한 맥스 안정화' },
    { id: 'saucony-tempus-2', brand: '써코니', model: '템퍼스 2', category: '데일리', defaultLife: 700, releaseTag: '인기', note: '스피드와 안정성을 동시에 잡은 경량 스테빌리티 트레이너' },

    { id: 'on-cloudboom-strike', brand: '온(On)', model: '클라우드붐 스트라이크', category: '레이싱(카본)', defaultLife: 350, releaseTag: '2026 NEW', note: '바운스보드 착탈 인솔 + 헬리온 HF, 온의 최상위 마라톤 레이서' },
    { id: 'on-cloudboom-max', brand: '온(On)', model: '클라우드붐 맥스', category: '레이싱(카본)', defaultLife: 450, releaseTag: '2026 NEW', note: '4시간대 러너를 위한 고쿠션·안정감 중심의 카본 레이싱화' },
    { id: 'on-cloudmonster-hyper', brand: '온(On)', model: '클라우드몬스터 하이퍼', category: '템포', defaultLife: 650, releaseTag: '인기', note: '노플레이트 PEBA 듀얼 폼, 장거리 템포와 LSD의 쾌적한 추진력' },
    { id: 'on-cloudmonster-3', brand: '온(On)', model: '클라우드몬스터 3', category: '데일리', defaultLife: 700, releaseTag: '2026 NEW', note: '3중 클라우드텍 쿠션, 스타일과 데일리 러닝 퍼포먼스 겸비' },
    { id: 'on-cloudsurfer-2', brand: '온(On)', model: '클라우드서퍼 2', category: '데일리', defaultLife: 700, releaseTag: '2026 NEW', note: '클라우드텍 페이즈의 매끄러운 도미노 착지, 부드러운 조깅화' },
    { id: 'on-cloudsurfer-max', brand: '온(On)', model: '클라우드서퍼 맥스', category: '맥스쿠션', defaultLife: 750, releaseTag: '2026 NEW', note: '이중 클라우드텍 페이즈, 장거리 회복 러닝용 초부드러운 쿠션' },
    { id: 'on-cloudeclipse', brand: '온(On)', model: '클라우드이클립스', category: '맥스쿠션', defaultLife: 750, releaseTag: '인기', note: '더블 레이어 맥스 쿠셔닝으로 충격을 부드럽게 흡수' },
    { id: 'on-cloudrunner-3', brand: '온(On)', model: '클라우드러너 3', category: '데일리', defaultLife: 750, releaseTag: '2026 NEW', note: '입문 러너에게 발목을 탄탄히 받쳐주는 깔끔한 데일리 안정화' },

    { id: 'puma-fast-r-3', brand: '푸마', model: '패스트-R 나이트로 엘리트 3', category: '레이싱(카본)', defaultLife: 320, releaseTag: '2026 NEW', note: '170g 초경량·분리형 카본 파워플레이트, 극강의 러닝 효율' },
    { id: 'puma-deviate-nitro-elite-3', brand: '푸마', model: '디비에이트 나이트로 엘리트 3', category: '레이싱(카본)', defaultLife: 380, releaseTag: '인기', note: '빗길 최강 푸마그립 + 초경량 폼, 올라운드 마라톤 카본화' },
    { id: 'puma-deviate-nitro-4', brand: '푸마', model: '디비에이트 나이트로 4', category: '템포', defaultLife: 650, releaseTag: '2026 NEW', note: '더 경쾌해진 나이트로 폼과 카본 플레이트, 만능 데일리 템포화' },
    { id: 'puma-deviate-nitro-3', brand: '푸마', model: '디비에이트 나이트로 3', category: '템포', defaultLife: 650, releaseTag: '인기', note: '탄탄한 반발력과 찰떡 접지력의 가성비 카본 트레이너' },
    { id: 'puma-velocity-nitro-4', brand: '푸마', model: '벨로시티 나이트로 4', category: '데일리', defaultLife: 750, releaseTag: '2026 NEW', note: '풀 나이트로 폼으로 업그레이드된 전천후 데일리 조깅화' },
    { id: 'puma-magmax-nitro', brand: '푸마', model: '매그맥스 나이트로', category: '맥스쿠션', defaultLife: 750, releaseTag: '인기', note: '46mm 초고스택 나이트로 폼, 탱글탱글한 바운스의 회복 쿠션화' },
    { id: 'puma-foreverrun-nitro-2', brand: '푸마', model: '포에버런 나이트로 2', category: '데일리', defaultLife: 750, releaseTag: '2026 NEW', note: '런가이드 림이 발을 감싸주는 쫀득한 쿠션형 안정화' },

    { id: 'brooks-hyperion-elite-4-pb', brand: '브룩스', model: '하이페리온 엘리트 4 PB', category: '레이싱(카본)', defaultLife: 380, releaseTag: '2026 NEW', note: 'DNA 골드 100% PEBA 폼으로 확 달라진 브룩스 최상위 레이서' },
    { id: 'brooks-hyperion-max-3', brand: '브룩스', model: '하이페리온 맥스 3', category: '템포', defaultLife: 650, releaseTag: '2026 NEW', note: 'DNA 골드+플래시 이중 폼과 플레이트, 장거리 빠른 페이스 특화' },
    { id: 'brooks-hyperion-3', brand: '브룩스', model: '하이페리온 3', category: '템포', defaultLife: 600, releaseTag: '2026 NEW', note: '가볍고 민첩한 접지감, 인터벌과 빠른 조깅에 최적화' },
    { id: 'brooks-glycerin-max', brand: '브룩스', model: '글리세린 맥스', category: '맥스쿠션', defaultLife: 800, releaseTag: '인기', note: 'DNA 튠드 이중 셀 폼, 뒤꿈치 보호와 앞발 탄력을 동시에' },
    { id: 'brooks-glycerin-22', brand: '브룩스', model: '글리세린 22', category: '맥스쿠션', defaultLife: 800, releaseTag: '2026 NEW', note: '호불호 없는 극강의 발볼 편안함과 내구성의 프리미엄 쿠션화' },
    { id: 'brooks-ghost-17', brand: '브룩스', model: '고스트 17', category: '데일리', defaultLife: 800, releaseTag: '2026 NEW', note: 'DNA 로프트 v3, 초보 러너부터 베테랑까지 가장 무난한 데일리화' },
    { id: 'brooks-ghost-max-3', brand: '브룩스', model: '고스트 맥스 3', category: '맥스쿠션', defaultLife: 800, releaseTag: '2026 NEW', note: '낮은 드롭과 글라이드롤 로커로 발바닥·무릎 부담 최소화' },
    { id: 'brooks-adrenaline-gts-24', brand: '브룩스', model: '아드레날린 GTS 24', category: '데일리', defaultLife: 800, releaseTag: '인기', note: '가이드레일이 무릎 흔들림을 자연스럽게 잡아주는 베스트 안정화' },

    { id: 'mizuno-wave-rebellion-pro-3', brand: '미즈노', model: '웨이브 리벨리온 프로 3', category: '레이싱(카본)', defaultLife: 380, releaseTag: '2026 NEW', note: '에너자이 XP 폼과 독창적 스무스 스피드 어시스트, 폭발적 추진력' },
    { id: 'mizuno-wave-rebellion-pro-low', brand: '미즈노', model: '웨이브 리벨리온 프로 로우', category: '레이싱(카본)', defaultLife: 380, releaseTag: '2026 NEW', note: '리벨리온 프로의 완만한 각도 버전, 안정적인 힐~미드풋 레이서' },
    { id: 'mizuno-wave-rebellion-flash-3', brand: '미즈노', model: '웨이브 리벨리온 플래시 3', category: '템포', defaultLife: 600, releaseTag: '2026 NEW', note: '글래스파이버 웨이브 플레이트, 경쾌한 템포·하프마라톤용' },
    { id: 'mizuno-neo-vista-2', brand: '미즈노', model: '네오 비스타 2', category: '맥스쿠션', defaultLife: 700, releaseTag: '2026 NEW', note: '질소주입 에너자이 NXT 폼, 부드럽고 탱글한 슈퍼트레이너' },
    { id: 'mizuno-neo-zen', brand: '미즈노', model: '네오 젠', category: '데일리', defaultLife: 700, releaseTag: '2026 NEW', note: '플레이트 없이 초경량·고탄력, 매일 신기 좋은 미즈노 신작' },
    { id: 'mizuno-wave-rider-29', brand: '미즈노', model: '웨이브 라이더 29', category: '데일리', defaultLife: 800, releaseTag: '2026 NEW', note: '에너자이 NXT로 한층 부드러워진 클래식 데일리 트레이너' },
    { id: 'mizuno-wave-sky-9', brand: '미즈노', model: '웨이브 스카이 9', category: '맥스쿠션', defaultLife: 800, releaseTag: '2026 NEW', note: '둥둥 떠가는 듯한 푹신한 감각, 장거리 조깅·회복주 특화' }
  ];

  // 모듈 내부 UI 상태
  var catalog = [];
  var catalogMeta = { updatedAt: '2026-12-04', version: '2026.12.1', syncedAt: null };
  var uiState = {
    view: 'closet', // 'closet' | 'catalog'
    expandedShoeIds: {},
    catalogBrand: '전체',
    catalogCategory: '전체',
    catalogQuery: '',
    isRefreshing: false
  };
  var isInitialized = false;

  // ---------- 유틸 ----------
  function rg() {
    return window.RG || null;
  }

  function round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  function round1(n) {
    return Math.round((Number(n) || 0) * 10) / 10;
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getMascotSrc() {
    var R = rg();
    if (R && typeof R.mascot === 'function') {
      return R.mascot('shoe');
    }
    return 'assets/mascots/shoe.webp';
  }

  function toast(msg) {
    var R = rg();
    if (R && typeof R.toast === 'function') {
      R.toast(msg);
    }
  }

  function catalogKey(item) {
    return (String(item.brand || '').trim() + '::' + String(item.model || '').trim()).toLowerCase();
  }

  function getWorkoutDist(w) {
    if (!w) return 0;
    var v = w.distance != null ? w.distance : (w.distanceKm != null ? w.distanceKm : w.km);
    var n = Number(v);
    return isFinite(n) && n > 0 ? round2(n) : 0;
  }

  function getWorkoutDate(w) {
    if (!w) return '';
    return String(w.date || w.dateStr || w.createdAt || '').slice(0, 10);
  }

  function getWorkoutPace(w) {
    if (!w) return '-';
    if (w.avgPace || w.pace) return String(w.avgPace || w.pace);
    var dist = getWorkoutDist(w);
    var sec = Number(w.durationSec || w.duration || 0);
    if (dist > 0 && sec > 0) {
      var p = Math.round(sec / dist);
      var m = Math.floor(p / 60);
      var s = p % 60;
      return m + "'" + (s < 10 ? '0' : '') + s + '"';
    }
    return '-';
  }

  function getWorkoutTitle(w) {
    if (!w) return '러닝 기록';
    return w.title || w.name || w.course || w.source || '러닝';
  }

  function formatShoeName(shoe) {
    if (!shoe) return '미지정';
    var main = [shoe.brand, shoe.model].filter(Boolean).join(' ').trim();
    return shoe.nickname ? main + ' (' + shoe.nickname + ')' : main;
  }

  function getWeightAdjustment() {
    var R = rg();
    var w = Number(R && R.state && R.state.profile ? R.state.profile.weight : 0);
    if (!isFinite(w) || w <= 0) {
      return { weight: null, factor: 1.0, badge: '표준 수명', deltaText: '기본 100%', tone: 'neutral' };
    }
    if (w < 65) {
      return { weight: w, factor: 1.1, badge: '체중 보정 +10%', deltaText: w + 'kg · 수명 +10%', tone: 'plus' };
    }
    if (w > 75) {
      return { weight: w, factor: 0.85, badge: '체중 보정 -15%', deltaText: w + 'kg · 수명 -15%', tone: 'minus' };
    }
    return { weight: w, factor: 1.0, badge: '표준 수명', deltaText: w + 'kg · 표준 수명', tone: 'neutral' };
  }

  function getBaseLife(shoe) {
    var v = Number(shoe && (shoe.baseLife || shoe.defaultLife || shoe.maxMileage));
    return isFinite(v) && v >= 100 ? Math.round(v) : 650;
  }

  function getEffectiveLife(shoe) {
    if (shoe && Number(shoe.customLife) >= 100) {
      return Math.round(Number(shoe.customLife));
    }
    var adj = getWeightAdjustment();
    return Math.max(150, Math.round(getBaseLife(shoe) * adj.factor));
  }

  function getCatalogEffectiveLife(item) {
    var adj = getWeightAdjustment();
    return Math.max(150, Math.round((Number(item.defaultLife) || 650) * adj.factor));
  }

  function getStateShoes() {
    var R = rg();
    if (!R || !R.state) return [];
    if (!Array.isArray(R.state.shoes)) R.state.shoes = [];
    return R.state.shoes;
  }

  function getStateWorkouts() {
    var R = rg();
    if (!R || !R.state) return [];
    if (!Array.isArray(R.state.workouts)) R.state.workouts = [];
    return R.state.workouts;
  }

  function getLinkedWorkouts(shoeId) {
    var workouts = getStateWorkouts();
    return workouts.filter(function (w) {
      return w && w.shoeId && String(w.shoeId) === String(shoeId);
    });
  }

  function sumLinkedMileage(shoeId) {
    var list = getLinkedWorkouts(shoeId);
    var sum = 0;
    for (var i = 0; i < list.length; i++) {
      sum += getWorkoutDist(list[i]);
    }
    return round2(sum);
  }

  // 기존 core.js 샘플 신발과도 완벽 호환되도록 안전 정규화 + 마일리지 재계산
  function normalizeAndRecalculateShoes() {
    var shoes = getStateShoes();
    var hasDefault = false;

    for (var i = 0; i < shoes.length; i++) {
      var s = shoes[i];
      if (!s) continue;
      if (!s.id) s.id = 'shoe_' + Date.now() + '_' + i;
      if (!s.brand && s.name) {
        s.brand = s.name.split(' ')[0] || '기타';
        s.model = s.name.split(' ').slice(1).join(' ') || s.name;
      }
      if (!s.category) s.category = '데일리';
      if (!s.baseLife) {
        s.baseLife = Number(s.defaultLife || s.maxMileage) || 650;
      }
      var linkedKm = sumLinkedMileage(s.id);
      if (typeof s.manualMileage !== 'number' || !isFinite(s.manualMileage)) {
        var existingTotal = Number(s.currentMileage != null ? s.currentMileage : (s.mileage || 0));
        if (!isFinite(existingTotal)) existingTotal = 0;
        s.manualMileage = round2(Math.max(0, existingTotal - linkedKm));
      }
      s.currentMileage = round2(Math.max(0, s.manualMileage + linkedKm));
      s.maxMileage = getEffectiveLife(s);
      s.history = getLinkedWorkouts(s.id).map(function (w) {
        return {
          workoutId: w.id,
          date: getWorkoutDate(w),
          km: getWorkoutDist(w),
          title: getWorkoutTitle(w)
        };
      });
      if (s.isDefault) hasDefault = true;
    }

    if (shoes.length > 0 && !hasDefault) {
      shoes[0].isDefault = true;
    }
  }

  function findShoeById(id) {
    if (!id) return null;
    var shoes = getStateShoes();
    for (var i = 0; i < shoes.length; i++) {
      if (String(shoes[i].id) === String(id)) return shoes[i];
    }
    return null;
  }

  function findWorkoutById(id) {
    if (!id) return null;
    var list = getStateWorkouts();
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].id) === String(id)) return list[i];
    }
    return null;
  }

  function emitShoeUpdated(detail) {
    window.dispatchEvent(new CustomEvent('rg:shoe-updated', { detail: detail || {} }));
  }

  // ---------- 핵심: 운동 기록 <-> 신발 마일리지 안전 연결/재계산 ----------
  function assignWorkoutShoe(workoutOrId, newShoeId, options) {
    options = options || {};
    var R = rg();
    if (!R || !R.state) return false;

    normalizeAndRecalculateShoes();

    var workout = typeof workoutOrId === 'object' ? workoutOrId : findWorkoutById(workoutOrId);
    if (!workout) return false;

    var dist = getWorkoutDist(workout);
    var prevShoeId = workout.shoeId ? String(workout.shoeId) : null;
    var targetShoeId = newShoeId ? String(newShoeId) : null;

    var prevShoe = prevShoeId ? findShoeById(prevShoeId) : null;
    var newShoe = targetShoeId ? findShoeById(targetShoeId) : null;

    if (prevShoeId === targetShoeId) {
      if (!options.silent) {
        toast(newShoe ? '이미 ' + formatShoeName(newShoe) + '에 연결된 기록입니다.' : '신발 연결이 해제된 상태입니다.');
      }
      return true;
    }

    // 기록의 신발 ID 갱신
    workout.shoeId = newShoe ? newShoe.id : null;
    workout.shoeName = newShoe ? formatShoeName(newShoe) : '';

    // 이전 신발에서 차감 & 새 신발에 합산 (manualMileage + 연결된 모든 운동 거리 재합산으로 오차/중복 원천 차단)
    if (prevShoe) {
      prevShoe.currentMileage = round2(Math.max(0, prevShoe.manualMileage + sumLinkedMileage(prevShoe.id)));
      prevShoe.maxMileage = getEffectiveLife(prevShoe);
      prevShoe.history = getLinkedWorkouts(prevShoe.id).map(function (w) {
        return { workoutId: w.id, date: getWorkoutDate(w), km: getWorkoutDist(w), title: getWorkoutTitle(w) };
      });
    }
    if (newShoe) {
      newShoe.currentMileage = round2(Math.max(0, newShoe.manualMileage + sumLinkedMileage(newShoe.id)));
      newShoe.maxMileage = getEffectiveLife(newShoe);
      newShoe.history = getLinkedWorkouts(newShoe.id).map(function (w) {
        return { workoutId: w.id, date: getWorkoutDate(w), km: getWorkoutDist(w), title: getWorkoutTitle(w) };
      });
    }

    if (typeof R.save === 'function') R.save();

    emitShoeUpdated({
      action: prevShoe ? (newShoe ? 'reassign' : 'unassign') : 'assign',
      shoe: newShoe,
      prevShoe: prevShoe,
      workout: workout,
      distanceDelta: dist
    });

    render();

    if (!options.silent) {
      if (prevShoe && newShoe) {
        toast('👟 신발 변경 완료! ' + prevShoe.model + '(-' + dist.toFixed(2) + 'km) → ' + newShoe.model + '(+' + dist.toFixed(2) + 'km)');
      } else if (newShoe) {
        var life = getEffectiveLife(newShoe);
        var pct = Math.round((newShoe.currentMileage / life) * 100);
        var warn = pct >= 100 ? ' · 교체 권장!' : (pct >= 85 ? ' · 교체 임박' : '');
        toast('👟 ' + newShoe.model + ' +' + dist.toFixed(2) + 'km 적립! (누적 ' + newShoe.currentMileage.toFixed(1) + 'km' + warn + ')');
      } else if (prevShoe) {
        toast('👟 ' + prevShoe.model + '에서 ' + dist.toFixed(2) + 'km 차감되었습니다.');
      }
    }

    return true;
  }

  // ---------- 카탈로그 로드 & 실시간 업데이트 ----------
  function loadInitialCatalog() {
    catalog = BUILTIN_CATALOG.slice();
    try {
      var raw = localStorage.getItem(CATALOG_CACHE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.shoes) && parsed.shoes.length >= BUILTIN_CATALOG.length) {
          catalog = parsed.shoes;
          if (parsed.meta) catalogMeta = parsed.meta;
        }
      }
    } catch (e) {
      // 캐시 파싱 실패 시 내장 카탈로그 유지
    }
  }

  function saveCatalogCache() {
    try {
      localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify({
        shoes: catalog,
        meta: catalogMeta
      }));
    } catch (e) {
      // 스토리지 한도 초과 무시
    }
  }

  function mergeCatalogList(incoming) {
    var map = {};
    var merged = [];
    for (var i = 0; i < catalog.length; i++) {
      var k = catalogKey(catalog[i]);
      map[k] = i;
      merged.push(catalog[i]);
    }
    var added = 0;
    var updated = 0;
    for (var j = 0; j < incoming.length; j++) {
      var item = incoming[j];
      if (!item || !item.brand || !item.model) continue;
      var normalized = {
        id: item.id || ('cat_' + j + '_' + Date.now()),
        brand: String(item.brand).trim(),
        model: String(item.model).trim(),
        category: CATEGORIES.indexOf(item.category) >= 0 ? item.category : '데일리',
        defaultLife: Number(item.defaultLife) >= 150 ? Math.round(Number(item.defaultLife)) : 650,
        releaseTag: item.releaseTag === '2026 NEW' ? '2026 NEW' : '인기',
        note: String(item.note || '').trim()
      };
      var key = catalogKey(normalized);
      if (map[key] == null) {
        map[key] = merged.length;
        merged.push(normalized);
        added++;
      } else {
        var prev = merged[map[key]];
        if (prev.defaultLife !== normalized.defaultLife || prev.note !== normalized.note || prev.releaseTag !== normalized.releaseTag) {
          merged[map[key]] = normalized;
          updated++;
        }
      }
    }
    catalog = merged;
    return { added: added, updated: updated, total: merged.length };
  }

  function refreshCatalogFromServer(silent) {
    if (uiState.isRefreshing) return Promise.resolve();
    uiState.isRefreshing = true;
    render();

    var url = CATALOG_URL + '?t=' + Date.now();
    return fetch(url, { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        var list = Array.isArray(data) ? data : (data && Array.isArray(data.shoes) ? data.shoes : []);
        if (!list.length) throw new Error('빈 카탈로그');

        var result = mergeCatalogList(list);
        var now = new Date();
        var hh = String(now.getHours()).padStart(2, '0');
        var mm = String(now.getMinutes()).padStart(2, '0');
        catalogMeta = {
          version: (data && data.version) || catalogMeta.version || '2026.12',
          updatedAt: (data && data.updatedAt) || catalogMeta.updatedAt,
          syncedAt: hh + ':' + mm
        };
        saveCatalogCache();

        if (!silent) {
          var newTagCount = catalog.filter(function (c) { return c.releaseTag === '2026 NEW'; }).length;
          if (result.added > 0) {
            toast('✨ 신상 신발 DB 업데이트 완료! 신규 ' + result.added + '종 추가 (총 ' + result.total + '종)');
          } else if (result.updated > 0) {
            toast('🔄 신상 신발 DB ' + result.updated + '종 정보 갱신 (총 ' + result.total + '종)');
          } else {
            toast('✅ 글로벌 신상 DB 최신 상태 · 총 ' + result.total + '종 (2026 NEW ' + newTagCount + '종)');
          }
        }
      })
      .catch(function () {
        // file:// 환경이나 오프라인일 때도 내장 최신 카탈로그로 안전 폴백
        var result = mergeCatalogList(BUILTIN_CATALOG);
        var now = new Date();
        catalogMeta.syncedAt = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
        saveCatalogCache();
        if (!silent) {
          toast('📦 내장 글로벌 신상 DB 최신 적용 완료 (총 ' + result.total + '종)');
        }
      })
      .finally(function () {
        uiState.isRefreshing = false;
        render();
      });
  }

  // ---------- 스타일 주입 (스트라바 오렌지 #FC4C02 미니멀 디자인) ----------
  function injectStyles() {
    if (document.getElementById('rg-shoe-styles')) return;
    var style = document.createElement('style');
    style.id = 'rg-shoe-styles';
    style.textContent = [
      '.rg-sh-wrap{display:flex;flex-direction:column;gap:14px;padding-bottom:24px;}',
      '.rg-sh-hero{background:linear-gradient(135deg,rgba(252,76,2,0.12) 0%,rgba(252,76,2,0.03) 65%,var(--rg-surface,#ffffff) 100%);border:1px solid var(--rg-orange-border,rgba(252,76,2,0.22));border-radius:20px;padding:16px;position:relative;overflow:hidden;}',
      '.rg-sh-hero-top{display:flex;align-items:center;gap:12px;margin-bottom:14px;}',
      '.rg-sh-mascot{width:54px;height:54px;border-radius:16px;object-fit:contain;background:var(--rg-orange-soft,rgba(252,76,2,0.1));padding:4px;flex-shrink:0;}',
      '.rg-sh-hero-title{font-size:18px;font-weight:800;letter-spacing:-0.02em;color:var(--rg-ink,#111827);margin:0 0 4px;}',
      '.rg-sh-weight-pill{display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:rgba(252,76,2,0.12);color:var(--rg-orange,#FC4C02);}',
      '.rg-sh-weight-pill.plus{background:var(--rg-green-soft,rgba(16,185,129,0.12));color:#059669;}',
      '.rg-sh-weight-pill.minus{background:var(--rg-yellow-soft,rgba(245,158,11,0.14));color:#D97706;}',
      '.rg-sh-kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px;}',
      '.rg-sh-kpi{background:var(--rg-surface,#ffffff);border:1px solid var(--rg-border-soft,rgba(15,23,42,0.08));border-radius:14px;padding:10px 8px;text-align:center;}',
      '.rg-sh-kpi-val{font-family:var(--rg-font-display,inherit);font-size:20px;font-weight:900;font-variant-numeric:tabular-nums;color:var(--rg-ink,#111827);line-height:1.1;}',
      '.rg-sh-kpi-val.warn{color:var(--rg-red,#EF4444);}',
      '.rg-sh-kpi-val.orange{color:var(--rg-orange,#FC4C02);}',
      '.rg-sh-kpi-lbl{font-size:11px;font-weight:600;color:var(--rg-muted,#6B7280);margin-top:4px;}',
      '.rg-sh-hero-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;}',
      '.rg-sh-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:none;border-radius:12px;padding:11px 12px;font-size:13px;font-weight:700;cursor:pointer;transition:transform .12s ease,opacity .12s ease,background .15s ease;}',
      '.rg-sh-btn:active{transform:scale(0.97);}',
      '.rg-sh-btn-primary{background:var(--rg-orange,#FC4C02);color:#ffffff;box-shadow:var(--rg-shadow-orange,0 6px 16px rgba(252,76,2,0.28));}',
      '.rg-sh-btn-secondary{background:var(--rg-surface,#ffffff);color:var(--rg-ink,#111827);border:1px solid var(--rg-border,#E5E7EB);}',
      '.rg-sh-btn-ghost{background:transparent;color:var(--rg-muted,#6B7280);border:1px solid var(--rg-border,#E5E7EB);padding:7px 10px;font-size:12px;border-radius:10px;}',
      '.rg-sh-btn-danger{background:var(--rg-red-soft,rgba(239,68,68,0.1));color:var(--rg-red,#EF4444);border:none;padding:7px 10px;font-size:12px;border-radius:10px;}',
      '.rg-sh-unassigned{display:flex;align-items:center;justify-content:space-between;gap:10px;background:var(--rg-orange-soft,rgba(252,76,2,0.08));border:1px dashed rgba(252,76,2,0.45);border-radius:14px;padding:11px 14px;}',
      '.rg-sh-unassigned-txt{font-size:13px;font-weight:700;color:var(--rg-ink,#111827);}',
      '.rg-sh-unassigned-sub{font-size:11px;color:var(--rg-muted,#6B7280);margin-top:2px;}',
      '.rg-sh-seg{display:grid;grid-template-columns:1fr 1fr;background:var(--rg-border-soft,rgba(15,23,42,0.06));padding:4px;border-radius:14px;gap:4px;}',
      '.rg-sh-seg-btn{border:none;background:transparent;padding:9px 10px;border-radius:10px;font-size:13px;font-weight:700;color:var(--rg-muted,#6B7280);cursor:pointer;transition:all .15s ease;}',
      '.rg-sh-seg-btn.active{background:var(--rg-surface,#ffffff);color:var(--rg-orange,#FC4C02);box-shadow:0 2px 8px rgba(0,0,0,0.06);}',
      '.rg-sh-list{display:flex;flex-direction:column;gap:12px;}',
      '.rg-sh-card{background:var(--rg-surface,#ffffff);border:1px solid var(--rg-border-soft,rgba(15,23,42,0.08));border-radius:18px;padding:15px;box-shadow:var(--rg-shadow-sm,0 4px 14px rgba(15,23,42,0.04));}',
      '.rg-sh-card.is-default{border-color:rgba(252,76,2,0.45);box-shadow:0 6px 20px rgba(252,76,2,0.09);}',
      '.rg-sh-card-top{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:10px;}',
      '.rg-sh-badges{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:5px;}',
      '.rg-sh-badge{font-size:10px;font-weight:800;padding:3px 7px;border-radius:6px;letter-spacing:-0.01em;}',
      '.rg-sh-badge-brand{background:var(--rg-surface-2,#F3F4F6);color:var(--rg-ink,#111827);}',
      '.rg-sh-badge-cat{background:var(--rg-orange-soft,rgba(252,76,2,0.1));color:var(--rg-orange,#FC4C02);}',
      '.rg-sh-badge-new{background:var(--rg-dark,#111827);color:#FF7A3D;}',
      '.rg-sh-badge-default{background:var(--rg-orange,#FC4C02);color:#ffffff;}',
      '.rg-sh-badge-warn{background:var(--rg-yellow-soft,rgba(245,158,11,0.16));color:#D97706;}',
      '.rg-sh-badge-danger{background:var(--rg-red-soft,rgba(239,68,68,0.16));color:var(--rg-red,#EF4444);}',
      '.rg-sh-model{font-size:16px;font-weight:800;color:var(--rg-ink,#111827);margin:0;line-height:1.25;}',
      '.rg-sh-nick{font-size:12px;color:var(--rg-muted,#6B7280);margin-top:2px;}',
      '.rg-sh-km-row{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:7px;}',
      '.rg-sh-km-big{font-family:var(--rg-font-display,inherit);font-size:24px;font-weight:900;font-variant-numeric:tabular-nums;color:var(--rg-ink,#111827);letter-spacing:-0.03em;}',
      '.rg-sh-km-unit{font-size:12px;font-weight:600;color:var(--rg-muted,#6B7280);margin-left:2px;}',
      '.rg-sh-km-rem{font-size:12px;font-weight:700;color:var(--rg-muted,#6B7280);}',
      '.rg-sh-km-rem strong{color:var(--rg-ink,#111827);}',
      '.rg-sh-bar-bg{width:100%;height:10px;border-radius:999px;background:var(--rg-border-soft,rgba(15,23,42,0.08));overflow:hidden;margin-bottom:8px;}',
      '.rg-sh-bar-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,#FC4C02,#FF7A3D);transition:width .35s ease;}',
      '.rg-sh-bar-fill.warn{background:linear-gradient(90deg,#F59E0B,#FBBF24);}',
      '.rg-sh-bar-fill.danger{background:linear-gradient(90deg,#DC2626,#EF4444);}',
      '.rg-sh-life-meta{display:flex;justify-content:space-between;font-size:11px;color:var(--rg-muted,#6B7280);margin-bottom:12px;}',
      '.rg-sh-actions{display:flex;flex-wrap:wrap;gap:6px;}',
      '.rg-sh-actions .rg-sh-btn-ghost{flex:1;min-width:74px;white-space:nowrap;}',
      '.rg-sh-history{margin-top:12px;padding-top:12px;border-top:1px solid var(--rg-border,#E5E7EB);display:flex;flex-direction:column;gap:8px;}',
      '.rg-sh-hist-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:10px;background:var(--rg-surface-2,#F9FAFB);font-size:12px;}',
      '.rg-sh-hist-title{font-weight:700;color:var(--rg-ink,#111827);}',
      '.rg-sh-hist-sub{font-size:11px;color:var(--rg-muted,#6B7280);margin-top:2px;}',
      '.rg-sh-empty{text-align:center;padding:30px 16px;background:var(--rg-surface,#ffffff);border:1px solid var(--rg-border-soft,rgba(15,23,42,0.08));border-radius:20px;}',
      '.rg-sh-empty img{width:84px;height:84px;object-fit:contain;margin:0 auto 10px;}',
      '.rg-sh-search{width:100%;box-sizing:border-box;padding:11px 14px;border-radius:12px;border:1px solid var(--rg-border,#E5E7EB);background:var(--rg-surface,#ffffff);color:var(--rg-ink,#111827);font-size:14px;outline:none;}',
      '.rg-sh-search:focus{border-color:var(--rg-orange,#FC4C02);}',
      '.rg-sh-chips{display:flex;gap:6px;overflow-x:auto;padding:2px 0 4px;-webkit-overflow-scrolling:touch;scrollbar-width:none;}',
      '.rg-sh-chips::-webkit-scrollbar{display:none;}',
      '.rg-sh-chip{flex-shrink:0;border:1px solid var(--rg-border,#E5E7EB);background:var(--rg-surface,#ffffff);color:var(--rg-muted,#6B7280);border-radius:999px;padding:6px 12px;font-size:12px;font-weight:700;cursor:pointer;}',
      '.rg-sh-chip.active{background:var(--rg-orange,#FC4C02);color:#ffffff;border-color:var(--rg-orange,#FC4C02);}',
      '.rg-sh-cat-card{display:flex;justify-content:space-between;align-items:center;gap:10px;background:var(--rg-surface,#ffffff);border:1px solid var(--rg-border-soft,rgba(15,23,42,0.08));border-radius:14px;padding:12px 13px;}',
      '.rg-sh-cat-note{font-size:11.5px;color:var(--rg-muted,#6B7280);margin-top:4px;line-height:1.35;}',
      '.rg-sh-modal{display:flex;flex-direction:column;gap:14px;}',
      '.rg-sh-modal-hdr{display:flex;align-items:center;gap:12px;}',
      '.rg-sh-modal-title{font-size:18px;font-weight:900;color:var(--rg-ink,#111827);margin:0;letter-spacing:-0.02em;}',
      '.rg-sh-modal-sub{font-size:12.5px;color:var(--rg-muted,#6B7280);margin-top:3px;}',
      '.rg-sh-pick-list{display:flex;flex-direction:column;gap:8px;max-height:52vh;overflow-y:auto;}',
      '.rg-sh-pick-item{width:100%;text-align:left;border:1.5px solid var(--rg-border,#E5E7EB);background:var(--rg-surface,#ffffff);border-radius:14px;padding:12px 13px;cursor:pointer;transition:border-color .15s ease,transform .1s ease;}',
      '.rg-sh-pick-item:hover,.rg-sh-pick-item.is-default{border-color:var(--rg-orange,#FC4C02);}',
      '.rg-sh-pick-item:active{transform:scale(0.985);}',
      '.rg-sh-form-group{display:flex;flex-direction:column;gap:5px;}',
      '.rg-sh-form-lbl{font-size:12px;font-weight:700;color:var(--rg-muted,#6B7280);}',
      '.rg-sh-input,.rg-sh-select{width:100%;box-sizing:border-box;padding:10px 12px;border-radius:11px;border:1px solid var(--rg-border,#E5E7EB);background:var(--rg-surface,#ffffff);color:var(--rg-ink,#111827);font-size:14px;}',
      '.rg-sh-catalog-mini{max-height:220px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding-right:2px;}',
      '.rg-sh-catalog-opt{display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;text-align:left;padding:9px 11px;border-radius:11px;border:1px solid var(--rg-border,#E5E7EB);background:var(--rg-surface,#ffffff);cursor:pointer;}',
      '.rg-sh-catalog-opt.selected{border-color:var(--rg-orange,#FC4C02);background:var(--rg-orange-soft,rgba(252,76,2,0.08));}',
      '.rg-sh-db-footer{display:flex;justify-content:space-between;align-items:center;font-size:11px;color:var(--rg-muted,#6B7280);padding:2px 4px;}'
    ].join('\n');
    document.head.appendChild(style);
  }

  // ---------- 메인 렌더링 (#slot-gear-shoes) ----------
  function render() {
    var slot = document.getElementById('slot-gear-shoes');
    if (!slot) return;

    injectStyles();
    normalizeAndRecalculateShoes();

    var shoes = getStateShoes();
    var workouts = getStateWorkouts();
    var weightAdj = getWeightAdjustment();

    var totalKm = 0;
    var alertCount = 0;
    for (var i = 0; i < shoes.length; i++) {
      var km = Number(shoes[i].currentMileage) || 0;
      var life = getEffectiveLife(shoes[i]);
      totalKm += km;
      if (life > 0 && (km / life) >= 0.85) alertCount++;
    }

    var unassignedWorkouts = workouts.filter(function (w) {
      return w && getWorkoutDist(w) > 0 && !w.shoeId;
    });

    var html = [];
    html.push('<div class="rg-sh-wrap">');

    // 1) 상단 요약 카드
    html.push('<div class="rg-sh-hero">');
    html.push('  <div class="rg-sh-hero-top">');
    html.push('    <img class="rg-sh-mascot" src="' + esc(getMascotSrc()) + '" alt="신발 마스코트" onerror="this.style.display=\'none\'">');
    html.push('    <div style="flex:1;min-width:0;">');
    html.push('      <h3 class="rg-sh-hero-title">스마트 신발장</h3>');
    html.push('      <span class="rg-sh-weight-pill ' + esc(weightAdj.tone) + '">⚖️ ' + esc(weightAdj.deltaText) + '</span>');
    html.push('    </div>');
    html.push('  </div>');

    html.push('  <div class="rg-sh-kpis">');
    html.push('    <div class="rg-sh-kpi"><div class="rg-sh-kpi-val">' + shoes.length + '<span style="font-size:12px;font-weight:700;">켤레</span></div><div class="rg-sh-kpi-lbl">보유 신발</div></div>');
    html.push('    <div class="rg-sh-kpi"><div class="rg-sh-kpi-val orange">' + round1(totalKm).toFixed(1) + '<span style="font-size:11px;font-weight:700;">km</span></div><div class="rg-sh-kpi-lbl">총 주행거리</div></div>');
    html.push('    <div class="rg-sh-kpi"><div class="rg-sh-kpi-val ' + (alertCount > 0 ? 'warn' : '') + '">' + alertCount + '<span style="font-size:12px;font-weight:700;">켤레</span></div><div class="rg-sh-kpi-lbl">교체 임박</div></div>');
    html.push('  </div>');

    html.push('  <div class="rg-sh-hero-actions">');
    html.push('    <button type="button" class="rg-sh-btn rg-sh-btn-primary" data-sh-action="open-add">+ 신발 추가</button>');
    html.push('    <button type="button" class="rg-sh-btn rg-sh-btn-secondary" data-sh-action="refresh-db"' + (uiState.isRefreshing ? ' disabled' : '') + '>' + (uiState.isRefreshing ? '⏳ 동기화 중...' : '🔄 신상 DB 업데이트') + '</button>');
    html.push('  </div>');
    html.push('</div>');

    // 2) 신발 미연결 운동 배너
    if (unassignedWorkouts.length > 0) {
      var latestUn = unassignedWorkouts[0];
      html.push('<div class="rg-sh-unassigned">');
      html.push('  <div>');
      html.push('    <div class="rg-sh-unassigned-txt">👟 신발 미지정 기록 ' + unassignedWorkouts.length + '건</div>');
      html.push('    <div class="rg-sh-unassigned-sub">최근 ' + getWorkoutDist(latestUn).toFixed(2) + 'km (' + esc(getWorkoutDate(latestUn) || '오늘') + ')</div>');
      html.push('  </div>');
      html.push('  <button type="button" class="rg-sh-btn rg-sh-btn-primary" style="padding:8px 12px;font-size:12px;" data-sh-action="pick-workout-shoe" data-workout-id="' + esc(latestUn.id) + '">지금 연결</button>');
      html.push('</div>');
    }

    // 3) 서브 세그먼트: 내 신발장 / 신상 DB 둘러보기
    html.push('<div class="rg-sh-seg">');
    html.push('  <button type="button" class="rg-sh-seg-btn ' + (uiState.view === 'closet' ? 'active' : '') + '" data-sh-action="switch-view" data-view="closet">내 신발장 (' + shoes.length + ')</button>');
    html.push('  <button type="button" class="rg-sh-seg-btn ' + (uiState.view === 'catalog' ? 'active' : '') + '" data-sh-action="switch-view" data-view="catalog">2026 신상 DB (' + catalog.length + ')</button>');
    html.push('</div>');

    if (uiState.view === 'closet') {
      html.push(renderClosetView(shoes, weightAdj));
    } else {
      html.push(renderCatalogView(weightAdj));
    }

    html.push('</div>');
    slot.innerHTML = html.join('');
    bindSlotEvents(slot);
  }

  function renderClosetView(shoes, weightAdj) {
    if (!shoes.length) {
      return [
        '<div class="rg-sh-empty">',
        '  <img src="' + esc(getMascotSrc()) + '" alt="신발 마스코트" onerror="this.style.display=\'none\'">',
        '  <div style="font-size:16px;font-weight:800;margin-bottom:6px;">아직 등록된 러닝화가 없어요</div>',
        '  <div style="font-size:12.5px;color:var(--text-muted,#64748B);margin-bottom:14px;">2026 신상 ' + catalog.length + '종 DB에서 내 신발을 1초 만에 추가하세요.</div>',
        '  <button type="button" class="rg-sh-btn rg-sh-btn-primary" data-sh-action="open-add">+ 첫 러닝화 추가하기</button>',
        '</div>'
      ].join('');
    }

    // 기본 신발 최상단 정렬 (원본 배열 순서 보존)
    var sorted = shoes.slice().sort(function (a, b) {
      return (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0);
    });

    var out = ['<div class="rg-sh-list">'];
    for (var i = 0; i < sorted.length; i++) {
      var s = sorted[i];
      var life = getEffectiveLife(s);
      var baseLife = getBaseLife(s);
      var cur = round1(s.currentMileage);
      var rem = round1(Math.max(0, life - cur));
      var pct = life > 0 ? Math.round((cur / life) * 100) : 0;
      var barPct = Math.min(100, Math.max(0, pct));
      var statusTone = pct >= 100 ? 'danger' : (pct >= 85 ? 'warn' : '');
      var linked = getLinkedWorkouts(s.id);
      var expanded = !!uiState.expandedShoeIds[s.id];

      out.push('<div class="rg-sh-card ' + (s.isDefault ? 'is-default' : '') + '">');
      out.push('  <div class="rg-sh-card-top">');
      out.push('    <div style="min-width:0;flex:1;">');
      out.push('      <div class="rg-sh-badges">');
      if (s.isDefault) out.push('<span class="rg-sh-badge rg-sh-badge-default">★ 기본 신발</span>');
      out.push('        <span class="rg-sh-badge rg-sh-badge-brand">' + esc(s.brand || '브랜드') + '</span>');
      out.push('        <span class="rg-sh-badge rg-sh-badge-cat">' + esc(s.category || '데일리') + '</span>');
      if (s.releaseTag === '2026 NEW') out.push('<span class="rg-sh-badge rg-sh-badge-new">2026 NEW</span>');
      if (pct >= 100) {
        out.push('<span class="rg-sh-badge rg-sh-badge-danger">교체 권장</span>');
      } else if (pct >= 85) {
        out.push('<span class="rg-sh-badge rg-sh-badge-warn">교체 임박</span>');
      }
      out.push('      </div>');
      out.push('      <h4 class="rg-sh-model">' + esc(s.model || '러닝화') + '</h4>');
      if (s.nickname) out.push('<div class="rg-sh-nick">' + esc(s.nickname) + '</div>');
      out.push('    </div>');
      out.push('    <div style="text-align:right;flex-shrink:0;">');
      out.push('      <div style="font-size:16px;font-weight:900;color:' + (pct >= 100 ? '#EF4444' : (pct >= 85 ? '#D97706' : '#FC4C02')) + ';">' + pct + '%</div>');
      out.push('    </div>');
      out.push('  </div>');

      out.push('  <div class="rg-sh-km-row">');
      out.push('    <div><span class="rg-sh-km-big">' + cur.toFixed(1) + '</span><span class="rg-sh-km-unit">/ ' + life + ' km</span></div>');
      out.push('    <div class="rg-sh-km-rem">' + (pct >= 100 ? '<strong style="color:#EF4444;">수명 초과 +' + round1(cur - life).toFixed(1) + 'km</strong>' : '잔여 <strong>' + rem.toFixed(1) + ' km</strong>') + '</div>');
      out.push('  </div>');

      out.push('  <div class="rg-sh-bar-bg"><div class="rg-sh-bar-fill ' + statusTone + '" style="width:' + barPct + '%;"></div></div>');

      out.push('  <div class="rg-sh-life-meta">');
      out.push('    <span>' + (s.customLife ? '직접 설정 수명 ' + life + 'km' : '기본 ' + baseLife + 'km → ' + weightAdj.badge + ' ' + life + 'km') + '</span>');
      out.push('    <span>착용 ' + linked.length + '회</span>');
      out.push('  </div>');

      out.push('  <div class="rg-sh-actions">');
      out.push('    <button type="button" class="rg-sh-btn rg-sh-btn-ghost" data-sh-action="set-default" data-shoe-id="' + esc(s.id) + '">' + (s.isDefault ? '★ 기본 지정됨' : '☆ 기본 지정') + '</button>');
      out.push('    <button type="button" class="rg-sh-btn rg-sh-btn-ghost" data-sh-action="adjust-mileage" data-shoe-id="' + esc(s.id) + '">± 거리 보정</button>');
      out.push('    <button type="button" class="rg-sh-btn rg-sh-btn-ghost" data-sh-action="toggle-history" data-shoe-id="' + esc(s.id) + '">기록 ' + linked.length + (expanded ? ' ▴' : ' ▾') + '</button>');
      out.push('    <button type="button" class="rg-sh-btn rg-sh-btn-danger" data-sh-action="delete-shoe" data-shoe-id="' + esc(s.id) + '">삭제</button>');
      out.push('  </div>');

      if (expanded) {
        out.push('  <div class="rg-sh-history">');
        if (!linked.length) {
          out.push('    <div style="font-size:12px;color:var(--text-muted,#64748B);text-align:center;padding:6px 0;">아직 이 신발로 연동된 러닝 기록이 없어요.</div>');
        } else {
          for (var k = 0; k < linked.length; k++) {
            var w = linked[k];
            out.push('    <div class="rg-sh-hist-row">');
            out.push('      <div style="min-width:0;">');
            out.push('        <div class="rg-sh-hist-title">' + esc(getWorkoutTitle(w)) + ' · ' + getWorkoutDist(w).toFixed(2) + ' km</div>');
            out.push('        <div class="rg-sh-hist-sub">' + esc(getWorkoutDate(w) || '-') + ' · 페이스 ' + esc(getWorkoutPace(w)) + '</div>');
            out.push('      </div>');
            out.push('      <button type="button" class="rg-sh-btn rg-sh-btn-ghost" style="flex:none;padding:5px 9px;font-size:11px;" data-sh-action="pick-workout-shoe" data-workout-id="' + esc(w.id) + '">신발 변경</button>');
            out.push('    </div>');
          }
        }
        out.push('  </div>');
      }

      out.push('</div>');
    }
    out.push('</div>');
    return out.join('');
  }

  function renderCatalogView(weightAdj) {
    var q = uiState.catalogQuery.trim().toLowerCase();
    var filtered = catalog.filter(function (item) {
      if (uiState.catalogBrand !== '전체' && item.brand !== uiState.catalogBrand) return false;
      if (uiState.catalogCategory === '2026 NEW') {
        if (item.releaseTag !== '2026 NEW') return false;
      } else if (uiState.catalogCategory !== '전체' && item.category !== uiState.catalogCategory) {
        return false;
      }
      if (q) {
        var hay = (item.brand + ' ' + item.model + ' ' + item.category + ' ' + item.note).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    var out = [];
    out.push('<input type="search" class="rg-sh-search" id="rg-sh-cat-search" placeholder="브랜드·모델명 검색 (예: 알파플라이, 에보 SL, 슈퍼블라스트)" value="' + esc(uiState.catalogQuery) + '">');

    // 브랜드 칩
    out.push('<div class="rg-sh-chips">');
    var brandOptions = ['전체'].concat(BRANDS);
    for (var b = 0; b < brandOptions.length; b++) {
      var br = brandOptions[b];
      out.push('<button type="button" class="rg-sh-chip ' + (uiState.catalogBrand === br ? 'active' : '') + '" data-sh-action="filter-brand" data-val="' + esc(br) + '">' + esc(br) + '</button>');
    }
    out.push('</div>');

    // 카테고리 칩
    out.push('<div class="rg-sh-chips">');
    var catOptions = ['전체', '2026 NEW'].concat(CATEGORIES);
    for (var c = 0; c < catOptions.length; c++) {
      var ct = catOptions[c];
      out.push('<button type="button" class="rg-sh-chip ' + (uiState.catalogCategory === ct ? 'active' : '') + '" data-sh-action="filter-cat" data-val="' + esc(ct) + '">' + esc(ct) + '</button>');
    }
    out.push('</div>');

    out.push('<div class="rg-sh-db-footer">');
    out.push('  <span>검색 결과 <strong>' + filtered.length + '</strong>종 / 전체 ' + catalog.length + '종</span>');
    out.push('  <span>' + (catalogMeta.syncedAt ? '동기화 ' + catalogMeta.syncedAt : 'DB ' + catalogMeta.updatedAt) + '</span>');
    out.push('</div>');

    if (!filtered.length) {
      out.push('<div class="rg-sh-empty" style="padding:24px 12px;"><div style="font-weight:700;margin-bottom:8px;">조건에 맞는 모델이 없어요</div><button type="button" class="rg-sh-btn rg-sh-btn-primary" data-sh-action="open-add-custom">직접 입력으로 추가</button></div>');
      return out.join('');
    }

    out.push('<div class="rg-sh-list">');
    for (var i = 0; i < filtered.length; i++) {
      var item = filtered[i];
      var adjLife = getCatalogEffectiveLife(item);
      out.push('<div class="rg-sh-cat-card">');
      out.push('  <div style="min-width:0;flex:1;">');
      out.push('    <div class="rg-sh-badges">');
      out.push('      <span class="rg-sh-badge rg-sh-badge-brand">' + esc(item.brand) + '</span>');
      out.push('      <span class="rg-sh-badge rg-sh-badge-cat">' + esc(item.category) + '</span>');
      if (item.releaseTag === '2026 NEW') out.push('<span class="rg-sh-badge rg-sh-badge-new">2026 NEW</span>');
      out.push('    </div>');
      out.push('    <div style="font-size:14.5px;font-weight:800;color:var(--text,#111827);">' + esc(item.model) + '</div>');
      out.push('    <div class="rg-sh-cat-note">' + esc(item.note) + ' · 권장 ' + adjLife + 'km' + (weightAdj.factor !== 1 ? ' (' + weightAdj.badge + ')' : '') + '</div>');
      out.push('  </div>');
      out.push('  <button type="button" class="rg-sh-btn rg-sh-btn-primary" style="padding:8px 11px;font-size:12px;flex-shrink:0;" data-sh-action="quick-add-catalog" data-cat-id="' + esc(item.id) + '">+ 담기</button>');
      out.push('</div>');
    }
    out.push('</div>');
    return out.join('');
  }

  function bindSlotEvents(slot) {
    var searchEl = slot.querySelector('#rg-sh-cat-search');
    if (searchEl) {
      searchEl.addEventListener('input', function (e) {
        uiState.catalogQuery = e.target.value || '';
        var pos = e.target.selectionStart;
        render();
        var next = document.getElementById('rg-sh-cat-search');
        if (next) {
          next.focus();
          try { next.setSelectionRange(pos, pos); } catch (_) {}
        }
      });
    }

    slot.onclick = function (e) {
      var btn = e.target.closest('[data-sh-action]');
      if (!btn) return;
      var action = btn.getAttribute('data-sh-action');
      var shoeId = btn.getAttribute('data-shoe-id');
      var workoutId = btn.getAttribute('data-workout-id');
      var catId = btn.getAttribute('data-cat-id');

      if (action === 'open-add') {
        openAddShoeModal(null, null);
      } else if (action === 'open-add-custom') {
        openAddShoeModal(null, { customMode: true });
      } else if (action === 'refresh-db') {
        refreshCatalogFromServer(false);
      } else if (action === 'switch-view') {
        uiState.view = btn.getAttribute('data-view') || 'closet';
        render();
      } else if (action === 'filter-brand') {
        uiState.catalogBrand = btn.getAttribute('data-val') || '전체';
        render();
      } else if (action === 'filter-cat') {
        uiState.catalogCategory = btn.getAttribute('data-val') || '전체';
        render();
      } else if (action === 'quick-add-catalog') {
        var found = catalog.find(function (c) { return String(c.id) === String(catId); });
        if (found) openAddShoeModal(found, null);
      } else if (action === 'set-default') {
        setDefaultShoe(shoeId);
      } else if (action === 'adjust-mileage') {
        openAdjustMileageModal(shoeId);
      } else if (action === 'toggle-history') {
        uiState.expandedShoeIds[shoeId] = !uiState.expandedShoeIds[shoeId];
        render();
      } else if (action === 'delete-shoe') {
        openDeleteShoeModal(shoeId);
      } else if (action === 'pick-workout-shoe') {
        var w = findWorkoutById(workoutId);
        if (w) openPostWorkoutShoeModal(w, { isChangeMode: !!w.shoeId });
      }
    };
  }

  // ---------- 신발 기본 지정 / 보정 / 삭제 ----------
  function setDefaultShoe(shoeId) {
    var R = rg();
    var shoes = getStateShoes();
    var target = null;
    for (var i = 0; i < shoes.length; i++) {
      var match = String(shoes[i].id) === String(shoeId);
      shoes[i].isDefault = match;
      if (match) target = shoes[i];
    }
    if (target && R && typeof R.save === 'function') R.save();
    emitShoeUpdated({ action: 'default', shoe: target });
    render();
    if (target) toast('★ ' + target.model + '을(를) 기본 신발로 지정했어요.');
  }

  function openAdjustMileageModal(shoeId) {
    var R = rg();
    var shoe = findShoeById(shoeId);
    if (!R || !shoe) return;
    var linkedKm = sumLinkedMileage(shoe.id);
    var curKm = round1(shoe.currentMileage);
    var curLife = getEffectiveLife(shoe);

    var html = [
      '<div class="rg-sh-modal">',
      '  <div class="rg-sh-modal-hdr">',
      '    <div>',
      '      <h3 class="rg-sh-modal-title">마일리지 · 수명 보정</h3>',
      '      <div class="rg-sh-modal-sub">' + esc(shoe.brand + ' ' + shoe.model) + ' (연동 기록 ' + linkedKm.toFixed(1) + 'km)</div>',
      '    </div>',
      '  </div>',
      '  <div class="rg-sh-form-group">',
      '    <label class="rg-sh-form-lbl">현재 총 누적 거리 (km)</label>',
      '    <input type="number" step="0.1" min="0" class="rg-sh-input" id="rg-sh-adj-km" value="' + curKm + '">',
      '  </div>',
      '  <div class="rg-sh-form-group">',
      '    <label class="rg-sh-form-lbl">권장 교체 수명 (km · 비우면 체중 보정 자동)</label>',
      '    <input type="number" step="10" min="150" max="2000" class="rg-sh-input" id="rg-sh-adj-life" placeholder="자동 ' + curLife + 'km" value="' + (shoe.customLife || '') + '">',
      '  </div>',
      '  <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:4px;">',
      '    <button type="button" class="rg-sh-btn rg-sh-btn-secondary" id="rg-sh-adj-cancel">취소</button>',
      '    <button type="button" class="rg-sh-btn rg-sh-btn-primary" id="rg-sh-adj-save">저장하기</button>',
      '  </div>',
      '</div>'
    ].join('');

    R.openModal(html);
    var cancelBtn = document.getElementById('rg-sh-adj-cancel');
    var saveBtn = document.getElementById('rg-sh-adj-save');
    if (cancelBtn) cancelBtn.onclick = function () { R.closeModal(); };
    if (saveBtn) {
      saveBtn.onclick = function () {
        var newTotal = Number(document.getElementById('rg-sh-adj-km').value);
        var customLifeRaw = document.getElementById('rg-sh-adj-life').value.trim();
        if (!isFinite(newTotal) || newTotal < 0) {
          toast('올바른 거리를 입력해 주세요.');
          return;
        }
        shoe.manualMileage = round2(newTotal - sumLinkedMileage(shoe.id));
        shoe.currentMileage = round2(Math.max(0, shoe.manualMileage + sumLinkedMileage(shoe.id)));
        if (customLifeRaw) {
          var cl = Math.round(Number(customLifeRaw));
          if (isFinite(cl) && cl >= 150) shoe.customLife = cl;
        } else {
          delete shoe.customLife;
        }
        shoe.maxMileage = getEffectiveLife(shoe);
        if (typeof R.save === 'function') R.save();
        emitShoeUpdated({ action: 'adjust', shoe: shoe });
        R.closeModal();
        render();
        toast('✅ ' + shoe.model + ' 마일리지(' + shoe.currentMileage.toFixed(1) + 'km) 반영 완료');
      };
    }
  }

  function openDeleteShoeModal(shoeId) {
    var R = rg();
    var shoe = findShoeById(shoeId);
    if (!R || !shoe) return;
    var linked = getLinkedWorkouts(shoe.id);

    var html = [
      '<div class="rg-sh-modal">',
      '  <div>',
      '    <h3 class="rg-sh-modal-title">신발을 삭제할까요?</h3>',
      '    <div class="rg-sh-modal-sub" style="margin-top:6px;"><strong>' + esc(shoe.brand + ' ' + shoe.model) + '</strong> (' + round1(shoe.currentMileage).toFixed(1) + 'km)</div>',
      linked.length ? '    <div class="rg-sh-modal-sub">연결된 러닝 기록 ' + linked.length + '건은 삭제되지 않고 미지정으로 남아요.</div>' : '',
      '  </div>',
      '  <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:4px;">',
      '    <button type="button" class="rg-sh-btn rg-sh-btn-secondary" id="rg-sh-del-cancel">취소</button>',
      '    <button type="button" class="rg-sh-btn rg-sh-btn-primary" style="background:#EF4444;box-shadow:none;" id="rg-sh-del-confirm">삭제</button>',
      '  </div>',
      '</div>'
    ].join('');

    R.openModal(html);
    var cancelBtn = document.getElementById('rg-sh-del-cancel');
    var confirmBtn = document.getElementById('rg-sh-del-confirm');
    if (cancelBtn) cancelBtn.onclick = function () { R.closeModal(); };
    if (confirmBtn) {
      confirmBtn.onclick = function () {
        var shoes = getStateShoes();
        R.state.shoes = shoes.filter(function (s) { return String(s.id) !== String(shoeId); });
        var workouts = getStateWorkouts();
        for (var i = 0; i < workouts.length; i++) {
          if (workouts[i] && String(workouts[i].shoeId) === String(shoeId)) {
            workouts[i].shoeId = null;
            workouts[i].shoeName = '';
          }
        }
        normalizeAndRecalculateShoes();
        if (typeof R.save === 'function') R.save();
        emitShoeUpdated({ action: 'delete', shoeId: shoeId });
        R.closeModal();
        render();
        toast('🗑️ ' + shoe.model + ' 삭제 완료');
      };
    }
  }

  // ---------- 신발 추가 모달 (카탈로그 검색 + 직접 입력) ----------
  function openAddShoeModal(preselectedCatalogItem, opts) {
    var R = rg();
    if (!R || typeof R.openModal !== 'function') return;
    opts = opts || {};

    var selectedItem = preselectedCatalogItem || catalog[0];
    var isCustom = !!opts.customMode;
    var pendingWorkout = opts.pendingWorkout || null;
    var modalBrand = selectedItem ? selectedItem.brand : '전체';
    var modalQuery = '';
    var weightAdj = getWeightAdjustment();

    function renderModalBody() {
      var filtered = catalog.filter(function (item) {
        if (modalBrand !== '전체' && item.brand !== modalBrand) return false;
        if (modalQuery) {
          var h = (item.brand + ' ' + item.model + ' ' + item.category).toLowerCase();
          if (h.indexOf(modalQuery.toLowerCase()) === -1) return false;
        }
        return true;
      }).slice(0, 40);

      var defaultAdjusted = selectedItem ? getCatalogEffectiveLife(selectedItem) : Math.round(650 * weightAdj.factor);

      var html = [];
      html.push('<div class="rg-sh-modal">');
      html.push('  <div class="rg-sh-modal-hdr">');
      html.push('    <img class="rg-sh-mascot" style="width:44px;height:44px;" src="' + esc(getMascotSrc()) + '" alt="신발" onerror="this.style.display=\'none\'">');
      html.push('    <div>');
      html.push('      <h3 class="rg-sh-modal-title">새 러닝화 추가</h3>');
      html.push('      <div class="rg-sh-modal-sub">' + (pendingWorkout ? '등록 즉시 오늘 ' + getWorkoutDist(pendingWorkout).toFixed(2) + 'km가 적립돼요!' : '글로벌 ' + catalog.length + '종 DB · ' + weightAdj.deltaText) + '</div>');
      html.push('    </div>');
      html.push('  </div>');

      html.push('  <div class="rg-sh-seg">');
      html.push('    <button type="button" class="rg-sh-seg-btn ' + (!isCustom ? 'active' : '') + '" id="rg-sh-mode-cat">카탈로그 선택</button>');
      html.push('    <button type="button" class="rg-sh-seg-btn ' + (isCustom ? 'active' : '') + '" id="rg-sh-mode-custom">직접 입력</button>');
      html.push('  </div>');

      if (!isCustom) {
        html.push('  <input type="search" class="rg-sh-input" id="rg-sh-m-search" placeholder="모델명 검색 (예: 알파플라이 4, 보스턴 13)" value="' + esc(modalQuery) + '">');
        html.push('  <div class="rg-sh-chips" id="rg-sh-m-brands">');
        var brList = ['전체'].concat(BRANDS);
        for (var b = 0; b < brList.length; b++) {
          html.push('<button type="button" class="rg-sh-chip ' + (modalBrand === brList[b] ? 'active' : '') + '" data-m-brand="' + esc(brList[b]) + '">' + esc(brList[b]) + '</button>');
        }
        html.push('  </div>');

        html.push('  <div class="rg-sh-catalog-mini" id="rg-sh-m-list">');
        for (var i = 0; i < filtered.length; i++) {
          var it = filtered[i];
          var active = selectedItem && selectedItem.id === it.id;
          html.push('    <button type="button" class="rg-sh-catalog-opt ' + (active ? 'selected' : '') + '" data-m-cat-id="' + esc(it.id) + '">');
          html.push('      <div style="min-width:0;">');
          html.push('        <div style="font-size:13px;font-weight:800;color:var(--text,#111827);">' + esc(it.brand + ' ' + it.model) + (it.releaseTag === '2026 NEW' ? ' <span style="color:#FC4C02;font-size:10px;">NEW</span>' : '') + '</div>');
          html.push('        <div style="font-size:11px;color:var(--text-muted,#64748B);">' + esc(it.category) + ' · 권장 ' + getCatalogEffectiveLife(it) + 'km</div>');
          html.push('      </div>');
          html.push('      <span style="font-size:12px;font-weight:800;color:' + (active ? '#FC4C02' : 'var(--text-muted,#94A3B8)') + ';">' + (active ? '선택됨' : '선택') + '</span>');
          html.push('    </button>');
        }
        if (!filtered.length) {
          html.push('<div style="font-size:12px;color:var(--text-muted,#64748B);text-align:center;padding:12px;">검색 결과 없음 — 직접 입력 탭을 이용하세요.</div>');
        }
        html.push('  </div>');
      } else {
        html.push('  <div style="display:grid;grid-template-columns:1fr 1.4fr;gap:8px;">');
        html.push('    <div class="rg-sh-form-group"><label class="rg-sh-form-lbl">브랜드</label><input type="text" class="rg-sh-input" id="rg-sh-c-brand" placeholder="예: 나이키"></div>');
        html.push('    <div class="rg-sh-form-group"><label class="rg-sh-form-lbl">모델명</label><input type="text" class="rg-sh-input" id="rg-sh-c-model" placeholder="예: 알파플라이 4"></div>');
        html.push('  </div>');
        html.push('  <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">');
        html.push('    <div class="rg-sh-form-group"><label class="rg-sh-form-lbl">용도</label><select class="rg-sh-select" id="rg-sh-c-cat">' + CATEGORIES.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + '</option>'; }).join('') + '</select></div>');
        html.push('    <div class="rg-sh-form-group"><label class="rg-sh-form-lbl">기본 수명(km)</label><input type="number" class="rg-sh-input" id="rg-sh-c-life" value="650" min="150" max="1500"></div>');
        html.push('  </div>');
      }

      html.push('  <div style="display:grid;grid-template-columns:1.2fr 1fr;gap:8px;">');
      html.push('    <div class="rg-sh-form-group"><label class="rg-sh-form-lbl">별칭 / 컬러 (선택)</label><input type="text" class="rg-sh-input" id="rg-sh-add-nick" placeholder="예: 대회용 오렌지"></div>');
      html.push('    <div class="rg-sh-form-group"><label class="rg-sh-form-lbl">기존 주행거리 (km)</label><input type="number" step="0.1" min="0" class="rg-sh-input" id="rg-sh-add-init" value="0"></div>');
      html.push('  </div>');

      if (!isCustom && selectedItem) {
        html.push('  <div style="font-size:11.5px;color:var(--text-muted,#64748B);background:var(--bg-soft,rgba(15,23,42,0.04));padding:9px 11px;border-radius:10px;">');
        html.push('    선택 모델: <strong style="color:var(--text,#111827);">' + esc(selectedItem.brand + ' ' + selectedItem.model) + '</strong> · 권장 수명 <strong style="color:#FC4C02;">' + defaultAdjusted + 'km</strong>');
        html.push('  </div>');
      }

      html.push('  <label style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;cursor:pointer;">');
      html.push('    <input type="checkbox" id="rg-sh-add-default" ' + (getStateShoes().length === 0 ? 'checked' : '') + '> 기본 신발로 지정');
      html.push('  </label>');

      html.push('  <div style="display:grid;grid-template-columns:1fr 1.6fr;gap:8px;">');
      html.push('    <button type="button" class="rg-sh-btn rg-sh-btn-secondary" id="rg-sh-add-cancel">취소</button>');
      html.push('    <button type="button" class="rg-sh-btn rg-sh-btn-primary" id="rg-sh-add-submit">' + (pendingWorkout ? '등록하고 마일리지 적립' : '신발장에 추가') + '</button>');
      html.push('  </div>');
      html.push('</div>');

      R.openModal(html.join(''));
      bindModalEvents();
    }

    function bindModalEvents() {
      var modeCat = document.getElementById('rg-sh-mode-cat');
      var modeCus = document.getElementById('rg-sh-mode-custom');
      if (modeCat) modeCat.onclick = function () { isCustom = false; renderModalBody(); };
      if (modeCus) modeCus.onclick = function () { isCustom = true; renderModalBody(); };

      var mSearch = document.getElementById('rg-sh-m-search');
      if (mSearch) {
        mSearch.oninput = function (e) {
          modalQuery = e.target.value || '';
          var pos = e.target.selectionStart;
          renderModalBody();
          var next = document.getElementById('rg-sh-m-search');
          if (next) {
            next.focus();
            try { next.setSelectionRange(pos, pos); } catch (_) {}
          }
        };
      }

      var mBrands = document.getElementById('rg-sh-m-brands');
      if (mBrands) {
        mBrands.onclick = function (e) {
          var b = e.target.closest('[data-m-brand]');
          if (!b) return;
          modalBrand = b.getAttribute('data-m-brand');
          renderModalBody();
        };
      }

      var mList = document.getElementById('rg-sh-m-list');
      if (mList) {
        mList.onclick = function (e) {
          var opt = e.target.closest('[data-m-cat-id]');
          if (!opt) return;
          var id = opt.getAttribute('data-m-cat-id');
          selectedItem = catalog.find(function (c) { return String(c.id) === String(id); }) || selectedItem;
          renderModalBody();
        };
      }

      var cancelBtn = document.getElementById('rg-sh-add-cancel');
      if (cancelBtn) cancelBtn.onclick = function () { R.closeModal(); };

      var submitBtn = document.getElementById('rg-sh-add-submit');
      if (submitBtn) {
        submitBtn.onclick = function () {
          var brand, model, category, baseLife, releaseTag, note;
          if (isCustom) {
            brand = (document.getElementById('rg-sh-c-brand').value || '').trim();
            model = (document.getElementById('rg-sh-c-model').value || '').trim();
            category = document.getElementById('rg-sh-c-cat').value || '데일리';
            baseLife = Number(document.getElementById('rg-sh-c-life').value) || 650;
            releaseTag = '인기';
            note = '';
            if (!brand || !model) {
              toast('브랜드와 모델명을 입력해 주세요.');
              return;
            }
          } else {
            if (!selectedItem) {
              toast('신발 모델을 선택해 주세요.');
              return;
            }
            brand = selectedItem.brand;
            model = selectedItem.model;
            category = selectedItem.category;
            baseLife = selectedItem.defaultLife;
            releaseTag = selectedItem.releaseTag;
            note = selectedItem.note || '';
          }

          var nickname = (document.getElementById('rg-sh-add-nick').value || '').trim();
          var initKm = Math.max(0, Number(document.getElementById('rg-sh-add-init').value) || 0);
          var makeDefault = !!document.getElementById('rg-sh-add-default').checked;

          var shoes = getStateShoes();
          if (makeDefault) {
            for (var i = 0; i < shoes.length; i++) shoes[i].isDefault = false;
          }

          var newShoe = {
            id: 'shoe_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
            brand: brand,
            model: model,
            nickname: nickname,
            category: category,
            baseLife: Math.round(baseLife),
            defaultLife: Math.round(baseLife),
            releaseTag: releaseTag,
            note: note,
            manualMileage: round2(initKm),
            currentMileage: round2(initKm),
            isDefault: makeDefault || shoes.length === 0,
            addedAt: new Date().toISOString()
          };
          newShoe.maxMileage = getEffectiveLife(newShoe);

          shoes.unshift(newShoe);
          if (typeof R.save === 'function') R.save();
          emitShoeUpdated({ action: 'add', shoe: newShoe });
          R.closeModal();

          if (pendingWorkout) {
            assignWorkoutShoe(pendingWorkout, newShoe.id);
          } else {
            uiState.view = 'closet';
            render();
            toast('👟 ' + brand + ' ' + model + ' 신발장에 추가 완료!');
          }
        };
      }
    }

    renderModalBody();
  }

  // ---------- 핵심 연동: 운동 종료 직후 신발 즉시 선택 팝업 ----------
  function openPostWorkoutShoeModal(workout, opts) {
    var R = rg();
    if (!R || typeof R.openModal !== 'function' || !workout) return;
    opts = opts || {};

    normalizeAndRecalculateShoes();
    var shoes = getStateShoes();
    var dist = getWorkoutDist(workout);
    var dateStr = getWorkoutDate(workout) || '오늘';
    var paceStr = getWorkoutPace(workout);
    var currentShoeId = workout.shoeId ? String(workout.shoeId) : null;

    var html = [];
    html.push('<div class="rg-sh-modal">');
    html.push('  <div class="rg-sh-modal-hdr">');
    html.push('    <img class="rg-sh-mascot" src="' + esc(getMascotSrc()) + '" alt="신발 선택" onerror="this.style.display=\'none\'">');
    html.push('    <div style="flex:1;min-width:0;">');
    html.push('      <div style="display:inline-block;font-size:11px;font-weight:800;color:#FC4C02;background:rgba(252,76,2,0.12);padding:3px 8px;border-radius:999px;margin-bottom:4px;">' + (opts.isChangeMode ? '러닝화 변경' : '러닝 동기화 완료!') + '</div>');
    html.push('      <h3 class="rg-sh-modal-title">오늘 뛴 <span style="color:#FC4C02;">' + dist.toFixed(2) + ' km</span>, 어떤 신발을 신으셨나요?</h3>');
    html.push('      <div class="rg-sh-modal-sub">' + esc(getWorkoutTitle(workout)) + ' · ' + esc(dateStr) + ' · 페이스 ' + esc(paceStr) + '</div>');
    html.push('    </div>');
    html.push('  </div>');

    if (!shoes.length) {
      html.push('  <div style="text-align:center;padding:18px 12px;background:var(--bg-soft,rgba(15,23,42,0.04));border-radius:14px;">');
      html.push('    <div style="font-size:14px;font-weight:800;margin-bottom:5px;">아직 등록된 러닝화가 없어요</div>');
      html.push('    <div style="font-size:12px;color:var(--text-muted,#64748B);margin-bottom:12px;">신발을 등록하면 방금 뛴 ' + dist.toFixed(2) + 'km가 바로 누적돼요!</div>');
      html.push('    <button type="button" class="rg-sh-btn rg-sh-btn-primary" style="width:100%;" id="rg-sh-pick-add-first">+ 첫 신발 등록하고 마일리지 적립</button>');
      html.push('  </div>');
      html.push('  <button type="button" class="rg-sh-btn rg-sh-btn-secondary" id="rg-sh-pick-later">나중에 등록할게요</button>');
    } else {
      var sorted = shoes.slice().sort(function (a, b) {
        if (currentShoeId && String(a.id) === currentShoeId) return -1;
        if (currentShoeId && String(b.id) === currentShoeId) return 1;
        return (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0);
      });

      html.push('  <div class="rg-sh-pick-list" id="rg-sh-pick-list">');
      for (var i = 0; i < sorted.length; i++) {
        var s = sorted[i];
        var isCurrent = currentShoeId && String(s.id) === currentShoeId;
        var life = getEffectiveLife(s);
        var curKm = round1(s.currentMileage);
        var nextKm = isCurrent ? curKm : round1(curKm + dist);
        var nextPct = life > 0 ? Math.round((nextKm / life) * 100) : 0;
        var barClass = nextPct >= 100 ? 'danger' : (nextPct >= 85 ? 'warn' : '');

        html.push('    <button type="button" class="rg-sh-pick-item ' + (s.isDefault || isCurrent ? 'is-default' : '') + '" data-pick-shoe-id="' + esc(s.id) + '">');
        html.push('      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">');
        html.push('        <div style="min-width:0;">');
        html.push('          <div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:3px;">');
        if (isCurrent) html.push('<span class="rg-sh-badge rg-sh-badge-default">현재 연결됨</span>');
        else if (s.isDefault) html.push('<span class="rg-sh-badge rg-sh-badge-default">★ 기본</span>');
        html.push('            <span class="rg-sh-badge rg-sh-badge-brand">' + esc(s.brand) + '</span>');
        html.push('            <span class="rg-sh-badge rg-sh-badge-cat">' + esc(s.category) + '</span>');
        html.push('          </div>');
        html.push('          <div style="font-size:15px;font-weight:800;color:var(--text,#111827);">' + esc(s.model) + (s.nickname ? ' <span style="font-weight:600;font-size:12px;color:var(--text-muted,#64748B);">(' + esc(s.nickname) + ')</span>' : '') + '</div>');
        html.push('        </div>');
        html.push('        <div style="text-align:right;flex-shrink:0;">');
        html.push('          <div style="font-size:13px;font-weight:900;color:#FC4C02;">' + (isCurrent ? curKm.toFixed(1) + ' km' : '+' + dist.toFixed(2) + ' km') + '</div>');
        html.push('          <div style="font-size:11px;color:var(--text-muted,#64748B);">' + curKm.toFixed(1) + (isCurrent ? '' : ' → ' + nextKm.toFixed(1)) + ' / ' + life + 'km</div>');
        html.push('        </div>');
        html.push('      </div>');
        html.push('      <div class="rg-sh-bar-bg" style="height:6px;margin-bottom:0;"><div class="rg-sh-bar-fill ' + barClass + '" style="width:' + Math.min(100, nextPct) + '%;"></div></div>');
        html.push('    </button>');
      }
      html.push('  </div>');

      html.push('  <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">');
      html.push('    <button type="button" class="rg-sh-btn rg-sh-btn-secondary" id="rg-sh-pick-new">+ 새 신발 등록</button>');
      html.push('    <button type="button" class="rg-sh-btn rg-sh-btn-ghost" style="padding:11px 12px;font-size:13px;" id="rg-sh-pick-later">' + (opts.isChangeMode ? '닫기' : '나중에 선택') + '</button>');
      html.push('  </div>');
    }

    html.push('</div>');
    R.openModal(html.join(''));

    var pickList = document.getElementById('rg-sh-pick-list');
    if (pickList) {
      pickList.onclick = function (e) {
        var item = e.target.closest('[data-pick-shoe-id]');
        if (!item) return;
        var chosenId = item.getAttribute('data-pick-shoe-id');
        R.closeModal();
        assignWorkoutShoe(workout, chosenId);
      };
    }

    var addFirstBtn = document.getElementById('rg-sh-pick-add-first');
    if (addFirstBtn) {
      addFirstBtn.onclick = function () {
        openAddShoeModal(null, { pendingWorkout: workout });
      };
    }

    var addNewBtn = document.getElementById('rg-sh-pick-new');
    if (addNewBtn) {
      addNewBtn.onclick = function () {
        openAddShoeModal(null, { pendingWorkout: workout });
      };
    }

    var laterBtn = document.getElementById('rg-sh-pick-later');
    if (laterBtn) {
      laterBtn.onclick = function () {
        R.closeModal();
      };
    }
  }

  // ---------- 라이프사이클 (init / render) ----------
  function init() {
    loadInitialCatalog();
    normalizeAndRecalculateShoes();

    if (isInitialized) return;
    isInitialized = true;

    // 1. 운동 동기화 직후 신발 선택 팝업 자동 오픈
    window.addEventListener('rg:workout-synced', function (e) {
      var detail = (e && e.detail) || {};
      var workouts = getStateWorkouts();
      var workout = detail.workout || (workouts.length ? workouts[0] : null);
      normalizeAndRecalculateShoes();
      render();

      if (detail.askShoe && workout) {
        setTimeout(function () {
          openPostWorkoutShoeModal(workout, { isChangeMode: false });
        }, 140);
      }
    });

    // 2. 프로필 체중 변경·상태 변경 시 체중 보정 수명 즉시 재반영
    window.addEventListener('rg:state-changed', function () {
      normalizeAndRecalculateShoes();
      render();
    });

    // 3. 탭 이동 시 신발장 최신 상태 보장
    window.addEventListener('rg:tab-changed', function (e) {
      var detail = (e && e.detail) || {};
      if (!detail.tab || detail.tab === 'gear') {
        render();
      }
    });

    // 외부 모듈/QA에서 활용할 수 있는 공개 헬퍼 노출
    var R = rg();
    if (R) {
      R.shoes = {
        openShoePicker: openPostWorkoutShoeModal,
        assignWorkoutShoe: assignWorkoutShoe,
        refreshCatalog: refreshCatalogFromServer,
        getCatalog: function () { return catalog.slice(); },
        getEffectiveLife: getEffectiveLife,
        getShoeById: findShoeById
      };
    }
  }

  // 모듈 등록 (RG 로드 전에도 안전)
  function register() {
    if (window.RG && typeof window.RG.registerModule === 'function') {
      window.RG.registerModule('shoe-mileage', { init: init, render: render });
    }
  }

  if (window.RG && typeof window.RG.registerModule === 'function') {
    register();
  } else {
    window.addEventListener('DOMContentLoaded', register);
  }
})();
