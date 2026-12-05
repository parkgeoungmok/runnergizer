/**
 * RUNNERGIZER (러너자이져) — 워커 5: 전국 마라톤 대회 매니저 (races-db.js)
 * - 마운트: #slot-plan-races
 * - 대한민국 1월~12월 전국 마라톤 + 해외 7대 메이저 (117개 팩트체크 내장 + korea-races.json 실시간 동기화)
 * - 목표 대회 원탭 설정 -> RG.state.primaryGoal + RG.save() + rg:goal-changed 이벤트 발행
 * - 나만의 대회 / 자율 챌린지 직접 추가 모달 지원
 */
(function () {
  'use strict';

  const MODULE_NAME = 'race-manager';
  const SLOT_ID = 'slot-plan-races';
  const DEFAULT_FEED_URL = 'data/korea-races.json';
  const STORAGE_KEY = 'rg_races_manager_v1';
  const FEED_SCHEMA_VERSION = '2026.12.2';

  const REGIONS = ['전체', '수도권', '강원', '충청', '영남', '호남', '제주', '해외'];
  const DISTANCES = ['전체', '풀', '하프', '10K', '5K'];
  const VALID_REGIONS = ['수도권', '강원', '충청', '영남', '호남', '제주', '해외'];
  const VALID_DISTANCES = ['풀', '하프', '10K', '5K'];
  const VALID_STATUSES = ['접수중', '접수예정', '마감'];
  const WEEKDAYS_KO = ['일', '월', '화', '수', '목', '금', '토'];

  const DISTANCE_KM = {
    '풀': 42.195,
    '하프': 21.0975,
    '10K': 10,
    '5K': 5
  };

  const TIME_PRESETS = {
    '풀': [
      { label: 'Sub-3', time: '2:59:00' },
      { label: '3시간 30분', time: '3:30:00' },
      { label: 'Sub-4', time: '3:59:00' },
      { label: '4시간 30분', time: '4:30:00' }
    ],
    '하프': [
      { label: '1시간 30분', time: '1:30:00' },
      { label: '1시간 45분', time: '1:45:00' },
      { label: '2시간 00분', time: '2:00:00' },
      { label: '2시간 15분', time: '2:15:00' }
    ],
    '10K': [
      { label: '40분 컷', time: '0:40:00' },
      { label: '45분', time: '0:45:00' },
      { label: '50분', time: '0:50:00' },
      { label: '60분 완주', time: '1:00:00' }
    ],
    '5K': [
      { label: '20분 컷', time: '0:20:00' },
      { label: '25분', time: '0:25:00' },
      { label: '30분', time: '0:30:00' },
      { label: '35분 완주', time: '0:35:00' }
    ]
  };

  /* ==========================================================================
     1. 내장 마라톤 대회 DB (www/data/korea-races.json 과 100% 동일 유지 — 117개 팩트체크)
     ========================================================================== */
  const BUILTIN_RACES = [
    // 1월 (8개)
    { id: 'daejeon-bare-body', name: '대전 선양 맨몸마라톤', date: '2027-01-01', month: 1, region: '충청', venue: '대전 엑스포과학공원 물빛광장·갑천변 (7K 단일)', distances: ['5K'], status: '접수중', url: 'https://www.djrun.co.kr', isMajor: false },
    { id: 'daegu-newyear-bare', name: '대구 전국새해알몸마라톤', date: '2027-01-03', month: 1, region: '영남', venue: '대구 두류공원 2·28 자유광장', distances: ['10K', '5K'], status: '접수중', url: 'https://www.daegutf.co.kr', isMajor: false },
    { id: 'hangang-winter-run', name: '한강 새해맞이 일출 마라톤', date: '2027-01-09', month: 1, region: '수도권', venue: '여의도한강공원 이벤트광장', distances: ['하프', '10K', '5K'], status: '접수중', url: 'https://www.run1080.com', isMajor: false },
    { id: 'yeosu-ocean-marathon', name: '여수해양마라톤', date: '2027-01-10', month: 1, region: '호남', venue: '전남 여수 진남경기장 일원', distances: ['풀', '하프', '10K', '5K'], status: '접수중', url: 'https://www.yeosumarathon.com', isMajor: true },
    { id: 'jecheon-uirimji-bare', name: '제천 의림지 알몸마라톤', date: '2027-01-10', month: 1, region: '충청', venue: '제천 의림지 삼한초록길', distances: ['10K', '5K'], status: '접수중', url: 'https://www.kormarathon.com', isMajor: false },
    { id: 'busan-nakdong-winter', name: '부산 낙동강 신년 마라톤', date: '2027-01-17', month: 1, region: '영남', venue: '부산 삼락생태공원', distances: ['하프', '10K', '5K'], status: '접수중', url: 'https://www.busanmarathon.or.kr', isMajor: false },
    { id: 'seogwipo-winter-run', name: '서귀포 유채꽃 신년 마라톤', date: '2027-01-24', month: 1, region: '제주', venue: '제주월드컵경기장 일원', distances: ['하프', '10K', '5K'], status: '접수중', url: 'https://www.jejumara.com', isMajor: false },
    { id: 'incheon-ara-newyear', name: '인천 아라뱃길 신년 마라톤', date: '2027-01-31', month: 1, region: '수도권', venue: '정서진 아라타워 일원', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.aramarathon.com', isMajor: false },

    // 2월 (9개)
    { id: 'musimcheon-marathon', name: '청주 무심천 마라톤', date: '2027-02-14', month: 2, region: '충청', venue: '청주 무심천 롤러스케이트장', distances: ['풀', '하프', '10K', '5K'], status: '접수중', url: 'https://www.cjmarathon.com', isMajor: false },
    { id: 'boryeong-mud-winter', name: '보령 머드 임해마라톤', date: '2027-02-14', month: 2, region: '충청', venue: '대천해수욕장 머드광장', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.brmarathon.com', isMajor: false },
    { id: 'jeju-seongsan-run', name: '제주 겨울바다 성산일출 마라톤', date: '2027-02-20', month: 2, region: '제주', venue: '성산일출봉 해안도로 일원', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.jejumarathon.com', isMajor: false },
    { id: 'goguryeo-marathon', name: '고구려 마라톤', date: '2027-02-21', month: 2, region: '수도권', venue: '뚝섬한강공원 수변마당 (풀·32K·하프·10K)', distances: ['풀', '하프', '10K'], status: '접수중', url: 'https://www.goguryeorun.com', isMajor: true },
    { id: 'miryang-arirang', name: '밀양아리랑 마라톤', date: '2027-02-21', month: 2, region: '영남', venue: '밀양종합운동장 일원', distances: ['하프', '10K', '5K'], status: '접수중', url: 'https://www.miryangmarathon.kr', isMajor: true },
    { id: 'suwon-gyeonggi-half', name: '경기수원국제하프마라톤', date: '2027-02-21', month: 2, region: '수도권', venue: '수원종합운동장 주경기장', distances: ['하프', '10K', '5K'], status: '접수중', url: 'https://www.ggmarathon.com', isMajor: true },
    { id: 'challenge-race-seoul', name: '챌린지레이스 서울', date: '2027-02-21', month: 2, region: '수도권', venue: '잠실종합운동장~한강 코스', distances: ['풀', '하프', '10K'], status: '접수중', url: 'https://www.challengerace.co.kr', isMajor: false },
    { id: 'daegu-marathon', name: '대구마라톤', date: '2027-02-28', month: 2, region: '영남', venue: '대구 국채보상운동기념공원 및 시내 순환코스', distances: ['풀', '10K', '5K'], status: '접수중', url: 'https://daegumarathon.daegu.go.kr', isMajor: true },
    { id: 'changnyeong-bugok', name: '창녕 부곡온천 마라톤', date: '2027-02-28', month: 2, region: '영남', venue: '부곡온천 스포츠파크', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.cngmarathon.com', isMajor: false },

    // 3월 (12개)
    { id: 'samiljeol-marathon', name: '3·1절 기념 전국 마라톤', date: '2027-03-01', month: 3, region: '수도권', venue: '서울 뚝섬한강공원 수변무대', distances: ['하프', '10K', '5K'], status: '접수중', url: 'https://www.31marathon.com', isMajor: false },
    { id: 'gumi-parkchunghee', name: '구미 박정희 마라톤', date: '2027-03-01', month: 3, region: '영남', venue: '구미시민운동장·낙동강체육공원', distances: ['풀', '하프', '10K', '5K'], status: '접수중', url: 'https://www.gumimarathon.com', isMajor: true },
    { id: 'major-tokyo', name: '도쿄 마라톤 (World Major)', date: '2027-03-07', month: 3, region: '해외', venue: '일본 도쿄 도청 ~ 도쿄역', distances: ['풀'], status: '마감', url: 'https://www.marathon.tokyo/en/', isMajor: true },
    { id: 'geumsan-insam-spring', name: '금산 인삼 웰빙 마라톤', date: '2027-03-13', month: 3, region: '충청', venue: '충남 금산세계인삼엑스포주차장', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.grsports.or.kr', isMajor: false },
    { id: 'gwangyang-maehwa', name: '광양 매화 마라톤', date: '2027-03-14', month: 3, region: '호남', venue: '광양공설운동장~섬진강변', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.gymarathon.com', isMajor: false },
    { id: 'gurye-sansuyu', name: '구례 산수유꽃 마라톤', date: '2027-03-14', month: 3, region: '호남', venue: '구례공설운동장', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.guryemarathon.com', isMajor: false },
    { id: 'seoul-marathon-donga', name: '서울마라톤 (동아마라톤)', date: '2027-03-21', month: 3, region: '수도권', venue: '광화문광장(풀) · 잠실종합운동장(10K)', distances: ['풀', '10K'], status: '마감', url: 'https://seoul-marathon.com', isMajor: true },
    { id: 'incheon-intl-half', name: '인천국제하프마라톤', date: '2027-03-21', month: 3, region: '수도권', venue: '인천문학경기장', distances: ['하프', '10K', '5K'], status: '접수중', url: 'https://www.incheonmarathon.co.kr', isMajor: true },
    { id: 'gimpo-hangang-marathon', name: '김포 한강 마라톤', date: '2027-03-21', month: 3, region: '수도권', venue: '김포종합운동장 일원', distances: ['풀', '하프', '10K', '5K'], status: '접수예정', url: 'https://www.gimpomarathon.com', isMajor: false },
    { id: 'chuncheon-lake-spring', name: '춘천 호반 봄 마라톤', date: '2027-03-27', month: 3, region: '강원', venue: '춘천 송암스포츠타운', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.cclakerun.com', isMajor: false },
    { id: 'ulsan-taehwagang', name: '울산 태화강 마라톤', date: '2027-03-27', month: 3, region: '영남', venue: '울산 태화강 국가정원 야외공연장', distances: ['풀', '하프', '10K', '5K'], status: '접수중', url: 'https://www.usmarathon.com', isMajor: true },
    { id: 'hapcheon-cherry', name: '합천 벚꽃 마라톤', date: '2027-03-28', month: 3, region: '영남', venue: '합천공설운동장·백리벚꽃길 일원', distances: ['풀', '하프', '10K', '5K'], status: '접수중', url: 'https://www.hcmarathon.co.kr', isMajor: true },

    // 4월 (17개)
    { id: 'gyeongju-cherry', name: '경주 벚꽃 마라톤', date: '2027-04-03', month: 4, region: '영남', venue: '경주 보문관광단지 보덕동 헬기장', distances: ['하프', '10K', '5K'], status: '접수중', url: 'https://www.cherrymarathon.com', isMajor: true },
    { id: 'gunsan-saemangeum', name: '군산 새만금 국제마라톤', date: '2027-04-04', month: 4, region: '호남', venue: '군산월명종합경기장 및 시내 일원', distances: ['풀', '하프', '10K', '5K'], status: '접수중', url: 'https://www.gunsanmarathon.com', isMajor: true },
    { id: 'goyang-half', name: '고양특례시 하프마라톤', date: '2027-04-04', month: 4, region: '수도권', venue: '고양종합운동장', distances: ['하프', '10K', '5K'], status: '접수중', url: 'https://www.goyangmarathon.com', isMajor: false },
    { id: 'yeongju-sobaeksan', name: '영주 소백산 마라톤', date: '2027-04-04', month: 4, region: '영남', venue: '영주시민운동장·선비촌 순환코스', distances: ['풀', '하프', '10K', '5K'], status: '접수예정', url: 'https://sobaekmarathon.go.kr', isMajor: true },
    { id: 'jeju-mbc-intl', name: '제주 MBC 국제평화마라톤', date: '2027-04-04', month: 4, region: '제주', venue: '한림종합운동장 해안도로', distances: ['풀', '하프', '10K', '5K'], status: '접수예정', url: 'https://www.jejumbcmarathon.com', isMajor: false },
    { id: 'yeouido-cherry-run', name: '여의도 벚꽃 마라톤', date: '2027-04-10', month: 4, region: '수도권', venue: '여의도한강공원 물빛무대', distances: ['하프', '10K', '5K'], status: '접수중', url: 'https://www.yeouidorun.com', isMajor: false },
    { id: 'hanam-misa-run', name: '하남 미사강변 마라톤', date: '2027-04-11', month: 4, region: '수도권', venue: '하남 미사경정공원', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.hanamrun.com', isMajor: false },
    { id: 'yeongam-cherry-marathon', name: '영암 왕인박사 벚꽃 마라톤', date: '2027-04-11', month: 4, region: '호남', venue: '영암 왕인박사유적지 일원', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.yamarathon.com', isMajor: false },
    { id: 'gijang-sea-marathon', name: '부산 기장 바다 마라톤', date: '2027-04-11', month: 4, region: '영남', venue: '기장 임랑해수욕장 일원', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.gijangmarathon.com', isMajor: false },
    { id: 'seongnam-tancheon', name: '성남 탄천 마라톤', date: '2027-04-18', month: 4, region: '수도권', venue: '성남종합운동장~탄천', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.snmarathon.com', isMajor: false },
    { id: 'sejong-lake-marathon', name: '세종시 복숭아꽃 마라톤', date: '2027-04-18', month: 4, region: '충청', venue: '세종호수공원 일원', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.sejongmarathon.com', isMajor: false },
    { id: 'major-boston', name: '보스턴 마라톤 (World Major)', date: '2027-04-19', month: 4, region: '해외', venue: '미국 홉킨턴 ~ 보스턴 보일스턴가', distances: ['풀'], status: '마감', url: 'https://www.baa.org', isMajor: true },
    { id: 'samcheok-hwangyoungcho', name: '삼척 황영조 국제마라톤', date: '2027-04-24', month: 4, region: '강원', venue: '삼척 엑스포광장~새천년해안도로', distances: ['풀', '하프', '10K', '5K'], status: '접수예정', url: 'https://www.samcheokmarathon.com', isMajor: true },
    { id: 'seoul-half-marathon', name: '서울하프마라톤 (조선일보)', date: '2027-04-25', month: 4, region: '수도권', venue: '광화문광장 ~ 상암월드컵공원', distances: ['하프', '10K'], status: '접수중', url: 'https://www.seoulhalfmarathon.com', isMajor: true },
    { id: 'eumseong-bankimoon', name: '음성 반기문 마라톤', date: '2027-04-25', month: 4, region: '충청', venue: '충북 음성종합운동장', distances: ['풀', '하프', '10K', '5K'], status: '접수예정', url: 'https://www.bkm.or.kr', isMajor: false },
    { id: 'pohang-haebyeon', name: '포항 해변 마라톤', date: '2027-04-25', month: 4, region: '영남', venue: '포항 영일대해수욕장', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.phmarathon.com', isMajor: false },
    { id: 'major-london', name: '런던 마라톤 (World Major)', date: '2027-04-25', month: 4, region: '해외', venue: '영국 런던 그리니치 ~ 더 몰', distances: ['풀'], status: '마감', url: 'https://www.tcslondonmarathon.com', isMajor: true },

    // 5월 (11개)
    { id: 'boseong-greentea', name: '보성 녹차 마라톤', date: '2027-05-01', month: 5, region: '호남', venue: '보성공설운동장', distances: ['풀', '하프', '10K', '5K'], status: '접수예정', url: 'https://www.boseongmarathon.com', isMajor: true },
    { id: 'seoul-women-marathon', name: '서울 여성마라톤', date: '2027-05-08', month: 5, region: '수도권', venue: '상암월드컵공원 평화광장', distances: ['10K', '5K'], status: '접수예정', url: 'https://www.womenmarathon.co.kr', isMajor: false },
    { id: 'bucheon-boksa', name: '부천 복사골 마라톤', date: '2027-05-09', month: 5, region: '수도권', venue: '부천종합운동장', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.bcmarathon.com', isMajor: false },
    { id: 'mirun-busan', name: '아디다스 마이런 부산', date: '2027-05-09', month: 5, region: '영남', venue: '벡스코 ~ 광안대교 ~ 광안리', distances: ['10K'], status: '접수예정', url: 'https://www.mirunbusan.com', isMajor: true },
    { id: 'daejeon-bbangbbang', name: '대전 빵빵런', date: '2027-05-15', month: 5, region: '충청', venue: '대전 엑스포과학공원 갑천변', distances: ['10K', '5K'], status: '접수예정', url: 'https://www.bbangrun.com', isMajor: false },
    { id: 'gwangju-518-marathon', name: '광주 5·18 마라톤', date: '2027-05-16', month: 5, region: '호남', venue: '광주 국립5·18민주묘지 일원', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.518marathon.com', isMajor: false },
    { id: 'mungyeong-saejae', name: '문경새재 마라톤', date: '2027-05-16', month: 5, region: '영남', venue: '문경시민운동장', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.mgmarathon.com', isMajor: false },
    { id: 'seoul-citizen-marathon', name: '서울시민 마라톤', date: '2027-05-16', month: 5, region: '수도권', venue: '여의도한강공원 일원', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.seoulcitizenrun.com', isMajor: false },
    { id: 'yangpyeong-ibongju', name: '양평 이봉주 마라톤', date: '2027-05-23', month: 5, region: '수도권', venue: '양평 강상체육공원', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.ypmarathon.com', isMajor: false },
    { id: 'bada-ui-nal-marathon', name: '바다의 날 마라톤', date: '2027-05-29', month: 5, region: '수도권', venue: '상암월드컵공원 평화광장', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.badamarathon.com', isMajor: false },
    { id: 'sokcho-seorak-run', name: '속초 영랑호 설악 마라톤', date: '2027-05-30', month: 5, region: '강원', venue: '속초 영랑호 일원', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.sokchorun.com', isMajor: false },

    // 6월 (7개)
    { id: 'jeju-intl-tourism', name: '제주 국제관광마라톤축제', date: '2027-06-06', month: 6, region: '제주', venue: '김녕해수욕장·구좌생활체육공원 일원', distances: ['풀', '하프', '10K'], status: '접수예정', url: 'https://www.jejumarathon.com', isMajor: true },
    { id: 'yeongdeok-blueroad', name: '영덕 블루로드 마라톤', date: '2027-06-06', month: 6, region: '영남', venue: '영덕 고래불해수욕장', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.ydmarathon.com', isMajor: false },
    { id: 'chungju-ho-marathon', name: '충주호 호반 마라톤', date: '2027-06-06', month: 6, region: '충청', venue: '충주 탄금호 국제조정경기장', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.chungjurun.com', isMajor: false },
    { id: 'gwangju-peace-run', name: '광주 평화통일 마라톤', date: '2027-06-13', month: 6, region: '호남', venue: '광주 영산강 승촌보 일원', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.gjpeacerun.com', isMajor: false },
    { id: 'seoul-summer-night-run', name: '혹서기 한강 나이트런', date: '2027-06-19', month: 6, region: '수도권', venue: '뚝섬한강공원 수변무대', distances: ['10K', '5K'], status: '접수예정', url: 'https://www.hangangnightrun.com', isMajor: false },
    { id: 'cheorwon-dmz-run', name: '철원 DMZ 국제평화마라톤', date: '2027-06-20', month: 6, region: '강원', venue: '철원 고석정 일원', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.dmzrun.com', isMajor: false },
    { id: 'jeju-hallasan-trail', name: '제주 한라산 에코 트레일런', date: '2027-06-26', month: 6, region: '제주', venue: '제주 절물자연휴양림 일원', distances: ['하프', '10K'], status: '접수예정', url: 'https://www.jejutrail.com', isMajor: false },

    // 7월 (6개)
    { id: 'midsummer-water-run', name: '서울 썸머 쿨런 페스티벌', date: '2027-07-10', month: 7, region: '수도권', venue: '잠실한강공원 일원', distances: ['10K', '5K'], status: '접수예정', url: 'https://www.summercoolrun.com', isMajor: false },
    { id: 'jeju-night-beach-run', name: '제주 이호테우 야간 비치런', date: '2027-07-17', month: 7, region: '제주', venue: '제주 이호테우해수욕장', distances: ['10K', '5K'], status: '접수예정', url: 'https://www.jejunightrun.com', isMajor: false },
    { id: 'taebaek-cool-run', name: '태백산 쿨(Cool) 고원 마라톤', date: '2027-07-18', month: 7, region: '강원', venue: '태백종합경기장~함백산', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.taebaekrun.com', isMajor: false },
    { id: 'hangang-night-walk-run', name: '한강 나이트워크·나이트런', date: '2027-07-24', month: 7, region: '수도권', venue: '여의도한강공원 녹음수광장', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.nightwalk42k.co.kr', isMajor: false },
    { id: 'daecheon-night-run', name: '대천해수욕장 머드 나이트런', date: '2027-07-24', month: 7, region: '충청', venue: '대천해수욕장 분수광장', distances: ['10K', '5K'], status: '접수예정', url: 'https://www.mudnightrun.com', isMajor: false },
    { id: 'busan-night-race', name: '나이트레이스 인 부산', date: '2027-07-31', month: 7, region: '영남', venue: '광안리해수욕장 ~ 광안대교 ~ 벡스코', distances: ['10K', '5K'], status: '접수예정', url: 'https://www.nightrace.co.kr', isMajor: true },

    // 8월 (7개)
    { id: 'seoul-midnight-run', name: '서울 미드나잇 선셋·나이트런', date: '2027-08-07', month: 8, region: '수도권', venue: '반포한강공원 달빛광장', distances: ['10K', '5K'], status: '접수예정', url: 'https://www.seoulnightrun.com', isMajor: false },
    { id: 'jeju-seogwipo-starlight', name: '제주 서귀포 별빛 야간런', date: '2027-08-14', month: 8, region: '제주', venue: '서귀포 새연교 일원', distances: ['10K', '5K'], status: '접수예정', url: 'https://www.starlightjeju.com', isMajor: false },
    { id: 'gwangbokjeol-815-run', name: '815 광복절 기념 마라톤', date: '2027-08-15', month: 8, region: '수도권', venue: '상암월드컵공원 평화광장', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.815run.com', isMajor: false },
    { id: 'daegwallyeong-trail', name: '평창 대관령 스카이 트레일런', date: '2027-08-21', month: 8, region: '강원', venue: '평창 대관령 하늘목장 일원', distances: ['하프', '10K'], status: '접수예정', url: 'https://www.skytrail.kr', isMajor: false },
    { id: 'muju-deogyusan-cool', name: '무주 덕유산 반딧불 쿨런', date: '2027-08-22', month: 8, region: '호남', venue: '무주 등나무운동장', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.mujurun.com', isMajor: false },
    { id: 'ulsan-yeongnam-alps', name: '울산 영남알프스 썸머 트레일', date: '2027-08-28', month: 8, region: '영남', venue: '영남알프스 복합웰컴센터', distances: ['하프', '10K'], status: '접수예정', url: 'https://www.alpsrun.kr', isMajor: false },
    { id: 'major-sydney', name: '시드니 마라톤 (World Major)', date: '2027-08-29', month: 8, region: '해외', venue: '호주 시드니 노스시드니 ~ 오페라하우스', distances: ['풀', '10K'], status: '접수예정', url: 'https://sydneymarathon.com', isMajor: true },

    // 9월 (11개)
    { id: 'run-on-seoul', name: '뉴발란스 런온 서울', date: '2027-09-12', month: 9, region: '수도권', venue: '여의도공원 문화의마당', distances: ['10K'], status: '접수예정', url: 'https://www.nbkorea.com', isMajor: true },
    { id: 'cheonan-yugwansun', name: '천안 유관순 평화마라톤', date: '2027-09-12', month: 9, region: '충청', venue: '천안 독립기념관', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.yugwansunrun.com', isMajor: false },
    { id: 'paju-peace-dmz', name: '파주 평화 마라톤', date: '2027-09-12', month: 9, region: '수도권', venue: '파주 임진각 평화누리공원', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.pajumarathon.com', isMajor: false },
    { id: 'geumsan-insam-marathon', name: '금산 인삼축제 마라톤', date: '2027-09-18', month: 9, region: '충청', venue: '충남 금산세계인삼엑스포주차장', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.geumsanrun.com', isMajor: false },
    { id: 'gongju-baekje', name: '공주 백제 마라톤', date: '2027-09-19', month: 9, region: '충청', venue: '공주시민운동장 (풀·32K·하프·10K)', distances: ['풀', '하프', '10K', '5K'], status: '접수예정', url: 'https://www.gongjumarathon.com', isMajor: true },
    { id: 'incheon-songdo-intl', name: '인천 송도국제마라톤', date: '2027-09-19', month: 9, region: '수도권', venue: '인천대학교 송도캠퍼스 정문 앞', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.songdorun.net', isMajor: true },
    { id: 'ansan-daebudo', name: '안산 대부도 마라톤', date: '2027-09-19', month: 9, region: '수도권', venue: '대부바다향기테마파크', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.ansanmarathon.com', isMajor: false },
    { id: 'cheongwon-life-marathon', name: '청주 청원생명쌀 대청호 마라톤', date: '2027-09-19', month: 9, region: '충청', venue: '청주 문의체육공원~대청호', distances: ['풀', '하프', '10K', '5K'], status: '접수예정', url: 'https://www.cwliferun.com', isMajor: false },
    { id: 'yeonggwang-bulgapsan', name: '영광 불갑산 상사화 마라톤', date: '2027-09-19', month: 9, region: '호남', venue: '영광 스포티움 일원', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.ygmarathon.com', isMajor: false },
    { id: 'wonju-chiaksan', name: '원주 치악산 마라톤', date: '2027-09-26', month: 9, region: '강원', venue: '원주종합운동장', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.wonjumarathon.com', isMajor: false },
    { id: 'major-berlin', name: '베를린 마라톤 (World Major)', date: '2027-09-26', month: 9, region: '해외', venue: '독일 베를린 브란덴부르크 문 일원', distances: ['풀'], status: '접수예정', url: 'https://www.bmw-berlin-marathon.com', isMajor: true },

    // 10월 (13개)
    { id: 'andong-nakdong', name: '안동 마라톤', date: '2027-10-03', month: 10, region: '영남', venue: '안동시민운동장·낙동강변', distances: ['풀', '하프', '10K', '5K'], status: '접수예정', url: 'https://www.andongmarathon.com', isMajor: true },
    { id: 'gangneung-gyeongpo', name: '강릉 경포 마라톤', date: '2027-10-09', month: 10, region: '강원', venue: '강릉 경포호수광장·해안코스', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.gnmarathon.com', isMajor: false },
    { id: 'jeju-trans-trail', name: '트랜스제주 국제트레일러닝', date: '2027-10-09', month: 10, region: '제주', venue: '제주월드컵경기장~한라산', distances: ['풀', '하프'], status: '접수예정', url: 'https://transjeju.utmb.world', isMajor: true },
    { id: 'seoul-race-donga', name: '서울레이스 (서울달리기)', date: '2027-10-10', month: 10, region: '수도권', venue: '서울광장 ~ 도심 순환 (하프·11K/10K)', distances: ['하프', '10K'], status: '접수예정', url: 'https://www.seoul-race.co.kr', isMajor: true },
    { id: 'naju-yeongsan-marathon', name: '나주 영산강 마라톤', date: '2027-10-10', month: 10, region: '호남', venue: '나주종합스포츠파크', distances: ['풀', '하프', '10K', '5K'], status: '접수예정', url: 'https://www.najumarathon.com', isMajor: false },
    { id: 'major-chicago', name: '시카고 마라톤 (World Major)', date: '2027-10-10', month: 10, region: '해외', venue: '미국 시카고 그랜트 파크', distances: ['풀'], status: '접수예정', url: 'https://www.chicagomarathon.com', isMajor: true },
    { id: 'gyeongju-intl-marathon', name: '경주국제마라톤 (동아일보)', date: '2027-10-16', month: 10, region: '영남', venue: '경주시민운동장 일원', distances: ['풀', '하프', '10K'], status: '접수예정', url: 'https://www.gyeongjumarathon.com', isMajor: true },
    { id: 'geoje-trail-run', name: '거제 지맥 트레일런', date: '2027-10-16', month: 10, region: '영남', venue: '거제 스포츠파크~계룡산', distances: ['풀', '하프', '10K'], status: '접수예정', url: 'https://www.geojetrail.com', isMajor: false },
    { id: 'daecheongho-marathon', name: '대전 대청호 마라톤', date: '2027-10-17', month: 10, region: '충청', venue: '대전 대청공원 잔디광장', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.daecheongmarathon.com', isMajor: false },
    { id: 'suwon-hwaseong-autumn', name: '수원 화성 국제마라톤', date: '2027-10-17', month: 10, region: '수도권', venue: '수원월드컵경기장', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.suwonmarathon.com', isMajor: false },
    { id: 'gangneung-coffee-run', name: '강릉 커피축제 마라톤', date: '2027-10-17', month: 10, region: '강원', venue: '강릉 안목해변~경포호', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.coffeerun.kr', isMajor: false },
    { id: 'chuncheon-marathon', name: '춘천마라톤 (조선일보)', date: '2027-10-24', month: 10, region: '강원', venue: '춘천 공지천교 ~ 의암호 순환코스', distances: ['풀', '10K'], status: '접수예정', url: 'https://marathon.chosun.com', isMajor: true },
    { id: 'busan-sea-marathon', name: '부산 바다 마라톤', date: '2027-10-24', month: 10, region: '영남', venue: '부산 벡스코 야외광장 ~ 광안대교 (15K·10K·5K)', distances: ['10K', '5K'], status: '접수예정', url: 'https://marathon.busan.com', isMajor: true },

    // 11월 (10개)
    { id: 'jtbc-seoul-marathon', name: 'JTBC 서울마라톤', date: '2027-11-07', month: 11, region: '수도권', venue: '상암월드컵공원 평화의광장 ~ 잠실올림픽공원', distances: ['풀', '10K'], status: '접수예정', url: 'https://marathon.jtbc.com', isMajor: true },
    { id: 'major-newyork', name: '뉴욕시티 마라톤 (World Major)', date: '2027-11-07', month: 11, region: '해외', venue: '미국 뉴욕 스태튼아일랜드 ~ 센트럴파크', distances: ['풀'], status: '접수예정', url: 'https://www.nyrr.org/tcsnycmarathon', isMajor: true },
    { id: 'suncheon-namseungryong', name: '순천 남승룡 마라톤', date: '2027-11-13', month: 11, region: '호남', venue: '순천 팔마종합운동장', distances: ['풀', '하프', '10K', '5K'], status: '접수예정', url: 'https://www.sc-marathon.kr', isMajor: true },
    { id: 'son-keechung-peace', name: '손기정 평화마라톤', date: '2027-11-14', month: 11, region: '수도권', venue: '파주 임진각 평화누리공원 일원 (풀·하프·10K·6K)', distances: ['풀', '하프', '10K', '5K'], status: '접수예정', url: 'https://www.sonkeechungrun.com', isMajor: true },
    { id: 'jeju-gamgyul-intl', name: '제주 감귤 국제마라톤', date: '2027-11-14', month: 11, region: '제주', venue: '제주시 조천운동장 ~ 월정리 해안도로', distances: ['풀', '하프', '10K'], status: '접수예정', url: 'https://www.gamgyulmarathon.com', isMajor: true },
    { id: 'sangju-gotgam', name: '상주 곶감 마라톤', date: '2027-11-14', month: 11, region: '영남', venue: '상주시민운동장', distances: ['풀', '하프', '10K', '5K'], status: '접수예정', url: 'https://www.sjmarathon.com', isMajor: true },
    { id: 'mbn-seoul-marathon', name: 'MBN 서울마라톤', date: '2027-11-14', month: 11, region: '수도권', venue: '광화문광장 ~ 잠실종합운동장 일원', distances: ['하프', '10K'], status: '접수예정', url: 'https://www.mbnmarathon.com', isMajor: true },
    { id: 'changwon-tongil', name: '창원 통일 마라톤', date: '2027-11-14', month: 11, region: '영남', venue: '창원종합운동장 보조경기장 (5K 단일)', distances: ['5K'], status: '접수예정', url: 'https://www.cwmarathon.com', isMajor: false },
    { id: 'gimcheon-marathon', name: '김천 전국 마라톤', date: '2027-11-14', month: 11, region: '영남', venue: '김천종합스포츠타운', distances: ['하프', '10K', '5K'], status: '접수예정', url: 'https://www.gcmarathon.com', isMajor: false },
    { id: 'jeonju-gunsan-marathon', name: '전주·군산 번영로 마라톤', date: '2027-11-21', month: 11, region: '호남', venue: '전주월드컵경기장 ~ 군산', distances: ['풀', '하프', '10K'], status: '접수예정', url: 'https://www.jjgsmarathon.com', isMajor: false },

    // 12월 (6개)
    { id: 'busan-bridge-marathon', name: '부산 브릿지 마라톤', date: '2026-12-06', month: 12, region: '영남', venue: '부산 벡스코 제1전시장 (광안·부산항·남항대교)', distances: ['풀', '10K'], status: '마감', url: 'https://www.busanbridgerun.com', isMajor: true },
    { id: 'yangsan-half-marathon', name: '양산 전국 하프마라톤', date: '2026-12-06', month: 12, region: '영남', venue: '양산종합운동장 및 시내 일원', distances: ['하프', '10K', '5K'], status: '마감', url: 'https://www.ysmarathon.kr', isMajor: false },
    { id: 'jinju-namgang', name: '진주 남강 마라톤', date: '2026-12-13', month: 12, region: '영남', venue: '진주 노을공원·남강댐 일원', distances: ['풀', '하프', '10K', '5K'], status: '접수중', url: 'https://www.jinma.co.kr', isMajor: true },
    { id: 'season-closing-seoul', name: '시즌마감 마라톤', date: '2026-12-13', month: 12, region: '수도권', venue: '인천아시아드주경기장 북측 광장', distances: ['하프', '10K', '5K'], status: '접수중', url: 'https://www.seasonclosing.kr', isMajor: true },
    { id: 'incheon-onemore-run', name: '인천 원모어런', date: '2026-12-20', month: 12, region: '수도권', venue: '인천 아시아드주경기장~아라뱃길', distances: ['하프', '10K', '5K'], status: '접수중', url: 'https://www.onemorerun.kr', isMajor: false },
    { id: 'hangang-adieu-run', name: '한강 아듀 연말 마라톤', date: '2026-12-27', month: 12, region: '수도권', venue: '여의도한강공원 이벤트광장', distances: ['하프', '10K', '5K'], status: '접수중', url: 'https://www.hangangyearend.com', isMajor: false }
  ];

  /* ==========================================================================
     2. 내부 상태 (필터, 동기화 메타, 커스텀 대회)
     ========================================================================== */
  const ui = {
    month: 0, // 0 = 전체, 1..12 = 해당 월
    region: '전체',
    distance: '전체',
    query: '',
    onlyMajor: false,
    onlyOpen: false,
    sortBy: 'dday', // 'dday' | 'month'
    syncing: false,
    showFeedSettings: false,
    initialized: false
  };

  const store = {
    feedRaces: BUILTIN_RACES.map(cloneRace),
    customRaces: [],
    feedUrl: DEFAULT_FEED_URL,
    lastSyncedAt: null,
    syncSource: '내장 DB'
  };

  /* ==========================================================================
     3. 유틸리티 함수
     ========================================================================== */
  function cloneRace(r) {
    return {
      id: String(r.id),
      name: String(r.name),
      date: String(r.date),
      month: Number(r.month) || extractMonth(r.date),
      region: VALID_REGIONS.includes(r.region) ? r.region : '수도권',
      venue: String(r.venue || ''),
      distances: Array.isArray(r.distances) && r.distances.length ? r.distances.slice() : ['10K'],
      status: VALID_STATUSES.includes(r.status) ? r.status : '접수예정',
      url: String(r.url || ''),
      isMajor: Boolean(r.isMajor),
      isCustom: Boolean(r.isCustom)
    };
  }

  function extractMonth(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return 1;
    const parts = dateStr.split('-');
    const m = parseInt(parts[1], 10);
    return m >= 1 && m <= 12 ? m : 1;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(url) {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return '';
  }

  function parseDateLocal(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return null;
    const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  function calcDDay(dateStr) {
    const target = parseDateLocal(dateStr);
    if (!target) return null;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((target.getTime() - today.getTime()) / 86400000);
  }

  function formatDDayLabel(diff) {
    if (diff == null || isNaN(diff)) return '일정 미정';
    if (diff === 0) return 'D-DAY';
    if (diff > 0) return 'D-' + diff;
    return 'D+' + Math.abs(diff);
  }

  function formatDatePretty(dateStr) {
    const d = parseDateLocal(dateStr);
    if (!d) return dateStr || '-';
    const y = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const wd = WEEKDAYS_KO[d.getDay()];
    return `${y}.${mm}.${dd} (${wd})`;
  }

  function formatSyncTime(isoStr) {
    if (!isoStr) return '동기화 전';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return '방금 전';
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${mm}.${dd} ${hh}:${mi}`;
  }

  function normalizeDistance(raw) {
    if (!raw) return '풀';
    const s = String(raw).toLowerCase();
    if (s.includes('풀') || s.includes('full') || s.includes('42')) return '풀';
    if (s.includes('하프') || s.includes('half') || s.includes('21')) return '하프';
    if (s.includes('10')) return '10K';
    if (s.includes('5')) return '5K';
    return '풀';
  }

  function parseTimeToParts(timeStr, distKey) {
    const fallback = (TIME_PRESETS[distKey] && TIME_PRESETS[distKey][1].time) || '3:45:00';
    const src = (timeStr && String(timeStr).trim()) || fallback;
    const nums = src.split(':').map(function (n) { return Math.max(0, parseInt(n, 10) || 0); });
    if (nums.length === 3) {
      return { h: nums[0], m: Math.min(59, nums[1]), s: Math.min(59, nums[2]) };
    }
    if (nums.length === 2) {
      // 10K/5K 등에서 "48:00" 형태면 분:초로 해석, 풀/하프에서 "3:45" 형태면 시:분으로 해석
      if ((distKey === '10K' || distKey === '5K') && nums[0] >= 12) {
        return { h: 0, m: Math.min(59, nums[0]), s: Math.min(59, nums[1]) };
      }
      return { h: nums[0], m: Math.min(59, nums[1]), s: 0 };
    }
    return { h: 3, m: 45, s: 0 };
  }

  function partsToTimeStr(h, m, s) {
    const hh = Math.max(0, parseInt(h, 10) || 0);
    const mm = Math.min(59, Math.max(0, parseInt(m, 10) || 0));
    const ss = Math.min(59, Math.max(0, parseInt(s, 10) || 0));
    return `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  }

  function partsToSeconds(h, m, s) {
    return (Math.max(0, parseInt(h, 10) || 0) * 3600) +
      (Math.max(0, parseInt(m, 10) || 0) * 60) +
      Math.max(0, parseInt(s, 10) || 0);
  }

  function calcPaceStr(totalSec, distKey) {
    const km = DISTANCE_KM[distKey] || 42.195;
    if (!totalSec || totalSec <= 0 || !km) return '--:--';
    const secPerKm = Math.round(totalSec / km);
    const pm = Math.floor(secPerKm / 60);
    const ps = secPerKm % 60;
    return `${pm}:${String(ps).padStart(2, '0')}`;
  }

  function getMascotSrc(key) {
    if (window.RG && typeof window.RG.mascot === 'function') {
      return window.RG.mascot(key);
    }
    return `assets/mascots/${key}.webp`;
  }

  function notify(msg) {
    if (window.RG && typeof window.RG.toast === 'function') {
      window.RG.toast(msg);
    }
  }

  /* ==========================================================================
     4. 영속화 (RG.state + localStorage 안전 연동)
     ========================================================================== */
  function loadLocalMeta() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.customRaces)) {
          store.customRaces = parsed.customRaces.map(function (r) {
            return Object.assign(cloneRace(r), { isCustom: true });
          });
        }
        if (parsed.feedVersion === FEED_SCHEMA_VERSION && Array.isArray(parsed.feedRaces) && parsed.feedRaces.length >= 85) {
          store.feedRaces = mergeRaceArrays(BUILTIN_RACES, parsed.feedRaces);
        } else {
          store.feedRaces = BUILTIN_RACES.map(cloneRace);
        }
        if (parsed.feedUrl && typeof parsed.feedUrl === 'string') {
          store.feedUrl = parsed.feedUrl;
        }
        if (parsed.lastSyncedAt) {
          store.lastSyncedAt = parsed.lastSyncedAt;
        }
        if (parsed.syncSource) {
          store.syncSource = parsed.syncSource;
        }
      }
    } catch (e) {
      // localStorage 접근 불가 시 내장 폴백 유지
    }

    // RG.state에 customRaces가 저장돼 있는 경우 병합
    if (window.RG && window.RG.state && Array.isArray(window.RG.state.customRaces)) {
      const merged = mergeRaceArrays(store.customRaces, window.RG.state.customRaces);
      store.customRaces = merged.map(function (r) { return Object.assign(r, { isCustom: true }); });
    }
  }

  function saveLocalMeta() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        feedVersion: FEED_SCHEMA_VERSION,
        customRaces: store.customRaces,
        feedRaces: store.feedRaces,
        feedUrl: store.feedUrl,
        lastSyncedAt: store.lastSyncedAt,
        syncSource: store.syncSource
      }));
    } catch (e) {
      // ignore quota error
    }
    if (window.RG && window.RG.state) {
      window.RG.state.customRaces = store.customRaces.slice();
      if (typeof window.RG.save === 'function') {
        window.RG.save(true);
      }
    }
  }

  function mergeRaceArrays(baseList, incomingList) {
    const map = new Map();
    baseList.forEach(function (r) {
      if (r && r.id && r.name) map.set(String(r.id), cloneRace(r));
    });
    incomingList.forEach(function (r) {
      if (r && r.id && r.name) map.set(String(r.id), cloneRace(r));
    });
    return Array.from(map.values());
  }

  function getAllRaces() {
    const map = new Map();
    store.feedRaces.forEach(function (r) { map.set(r.id, r); });
    store.customRaces.forEach(function (r) { map.set(r.id, Object.assign({}, r, { isCustom: true })); });
    return Array.from(map.values());
  }

  function getPrimaryGoal() {
    const g = window.RG && window.RG.state && window.RG.state.primaryGoal;
    if (!g || (!g.name && !g.raceName)) return null;
    const dist = normalizeDistance(g.distance || (g.distanceKm ? String(g.distanceKm) : '풀'));
    const parts = parseTimeToParts(g.targetTime, dist);
    const totalSec = g.targetSec || partsToSeconds(parts.h, parts.m, parts.s);
    const timeStr = g.targetTime || partsToTimeStr(parts.h, parts.m, parts.s);
    return {
      id: g.id || g.raceId || '',
      raceId: g.raceId || g.id || '',
      name: g.name || g.raceName,
      date: g.date || g.raceDate || '',
      venue: g.venue || g.location || '',
      region: g.region || '',
      distance: dist,
      distanceKm: g.distanceKm || DISTANCE_KM[dist] || 42.195,
      targetTime: timeStr,
      targetSec: totalSec,
      targetPace: g.targetPace || calcPaceStr(totalSec, dist),
      url: g.url || '',
      isMajor: Boolean(g.isMajor),
      isCustom: Boolean(g.isCustom)
    };
  }

  function normalizeRaceName(name) {
    return String(name || '')
      .replace(/^20\d{2}\s*/g, '')
      .replace(/국제/g, '')
      .replace(/[\s()·\-]/g, '')
      .toLowerCase();
  }

  function isRacePrimaryGoal(race) {
    const goal = getPrimaryGoal();
    if (!goal) return false;
    if (goal.id && race.id && goal.id === race.id) return true;
    if (goal.date && race.date && goal.date === race.date) {
      const a = normalizeRaceName(goal.name);
      const b = normalizeRaceName(race.name);
      if (a && b && (a === b || a.includes(b) || b.includes(a))) return true;
    }
    return false;
  }

  function applyPrimaryGoal(race, distance, targetTimeStr) {
    const dist = normalizeDistance(distance);
    const km = DISTANCE_KM[dist] || 42.195;
    const parts = parseTimeToParts(targetTimeStr, dist);
    const normTime = partsToTimeStr(parts.h, parts.m, parts.s);
    const totalSec = partsToSeconds(parts.h, parts.m, parts.s);
    const pace = calcPaceStr(totalSec, dist);

    const existing = (window.RG && window.RG.state && window.RG.state.primaryGoal) || {};
    const goal = Object.assign({}, existing, {
      id: race.id || ('custom-' + Date.now()),
      raceId: race.id || ('custom-' + Date.now()),
      name: race.name,
      date: race.date,
      month: race.month || extractMonth(race.date),
      venue: race.venue || '',
      region: race.region || '수도권',
      distance: dist,
      distanceKm: km,
      targetTime: normTime,
      targetSec: totalSec,
      targetPace: pace,
      url: race.url || '',
      isMajor: Boolean(race.isMajor),
      isCustom: Boolean(race.isCustom),
      updatedAt: new Date().toISOString()
    });

    if (window.RG && window.RG.state) {
      window.RG.state.primaryGoal = goal;
      if (!Array.isArray(window.RG.state.goals)) {
        window.RG.state.goals = [];
      }
      const idx = window.RG.state.goals.findIndex(function (x) {
        return x && (x.id === goal.id || (x.name === goal.name && x.date === goal.date));
      });
      if (idx >= 0) {
        window.RG.state.goals[idx] = Object.assign({}, goal);
      } else {
        window.RG.state.goals.unshift(Object.assign({}, goal));
      }
      if (typeof window.RG.save === 'function') {
        window.RG.save();
      }
    }

    window.dispatchEvent(new CustomEvent('rg:goal-changed', { detail: { goal: goal } }));
    return goal;
  }

  /* ==========================================================================
     5. 실시간 JSON 피드 동기화 (로컬 korea-races.json 또는 사용자 원격 URL)
     ========================================================================== */
  async function syncRaces(customUrl, silent) {
    const targetUrl = (customUrl && customUrl.trim()) || store.feedUrl || DEFAULT_FEED_URL;
    ui.syncing = true;
    updateSyncStatusDom();

    try {
      const sep = targetUrl.includes('?') ? '&' : '?';
      const fetchUrl = `${targetUrl}${sep}t=${Date.now()}`;
      const res = await fetch(fetchUrl, { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      const rawList = Array.isArray(data) ? data : (Array.isArray(data && data.races) ? data.races : null);
      if (!rawList || !rawList.length) {
        throw new Error('유효한 대회 목록이 없습니다.');
      }

      const prevIds = new Set(store.feedRaces.map(function (r) { return r.id; }));
      const validIncoming = rawList
        .filter(function (r) { return r && r.id && r.name && r.date; })
        .map(cloneRace);

      if (!validIncoming.length) {
        throw new Error('파싱 가능한 대회 항목이 없습니다.');
      }

      let addedCount = 0;
      validIncoming.forEach(function (r) {
        if (!prevIds.has(r.id)) addedCount++;
      });

      store.feedRaces = mergeRaceArrays(BUILTIN_RACES, validIncoming);
      store.feedUrl = targetUrl;
      store.lastSyncedAt = new Date().toISOString();
      store.syncSource = (data && data.source) || (targetUrl === DEFAULT_FEED_URL ? '로컬 최신 피드' : '원격 JSON 피드');
      saveLocalMeta();

      if (!silent) {
        const msg = addedCount > 0
          ? `🔄 ${store.feedRaces.length}개 대회 최신화 완료 (+${addedCount}개 신규)`
          : `🔄 전국 ${store.feedRaces.length}개 마라톤 일정 최신 상태입니다`;
        notify(msg);
      }
    } catch (err) {
      // 오프라인 또는 file:// 환경에서는 내장 109개 폴백으로 안전 유지
      store.lastSyncedAt = new Date().toISOString();
      store.syncSource = '내장 DB 폴백';
      saveLocalMeta();
      if (!silent) {
        if (targetUrl !== DEFAULT_FEED_URL) {
          notify(`⚠️ 원격 피드 연결 실패(${err.message}) — 내장 ${store.feedRaces.length}개 유지`);
        } else {
          notify(`🔄 내장 전국 ${store.feedRaces.length}개 대회 DB로 최신화 완료`);
        }
      }
    } finally {
      ui.syncing = false;
      render();
    }
  }

  /* ==========================================================================
     6. 필터링 & 정렬
     ========================================================================== */
  function getFilteredRaces() {
    const all = getAllRaces();
    const q = ui.query.trim().toLowerCase();

    const filtered = all.filter(function (r) {
      if (ui.month > 0 && r.month !== ui.month) return false;
      if (ui.region !== '전체' && r.region !== ui.region) return false;
      if (ui.distance !== '전체' && !r.distances.includes(ui.distance)) return false;
      if (ui.onlyMajor && !r.isMajor) return false;
      if (ui.onlyOpen && r.status !== '접수중') return false;
      if (q) {
        const hay = `${r.name} ${r.venue} ${r.region} ${r.date} ${r.distances.join(' ')} ${r.status}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort(function (a, b) {
      if (ui.sortBy === 'month') {
        if (a.month !== b.month) return a.month - b.month;
        return a.date.localeCompare(b.date);
      }
      // 'dday' 순: 다가오는 미래 대회 먼저 (D-0 이상 오름차순), 지난 대회는 뒤로
      const da = calcDDay(a.date);
      const db = calcDDay(b.date);
      const aPast = da != null && da < 0;
      const bPast = db != null && db < 0;
      if (aPast !== bPast) return aPast ? 1 : -1;
      if (aPast && bPast) return (db || 0) - (da || 0);
      if ((da || 0) !== (db || 0)) return (da || 0) - (db || 0);
      return Number(b.isMajor) - Number(a.isMajor);
    });

    return filtered;
  }

  function getMonthCounts() {
    const counts = new Array(13).fill(0);
    const all = getAllRaces();
    all.forEach(function (r) {
      counts[0]++;
      if (r.month >= 1 && r.month <= 12) counts[r.month]++;
    });
    return counts;
  }

  /* ==========================================================================
     7. 스타일 주입 (스트라바 오렌지 #FC4C02 톤, theme.css 변수 조화)
     ========================================================================== */
  function injectStyles() {
    if (document.getElementById('rg-races-style')) return;
    const style = document.createElement('style');
    style.id = 'rg-races-style';
    style.textContent = `
      .rgr-wrap {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding-bottom: 12px;
      }

      /* 1) 나의 1차 목표 대회 히어로 카드 */
      .rgr-hero {
        position: relative;
        overflow: hidden;
        background: linear-gradient(145deg, #0D1320 0%, #192234 65%, #261812 100%);
        color: #FFFFFF;
        border-radius: var(--rg-radius-lg, 24px);
        padding: 18px;
        box-shadow: 0 12px 28px rgba(11, 15, 23, 0.18);
        border: 1px solid rgba(252, 76, 2, 0.28);
      }
      .rgr-hero::before {
        content: '';
        position: absolute;
        top: -40px;
        right: -30px;
        width: 170px;
        height: 170px;
        border-radius: 50%;
        background: radial-gradient(circle, rgba(252, 76, 2, 0.34) 0%, rgba(252, 76, 2, 0) 72%);
        pointer-events: none;
      }
      .rgr-hero-top {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
        position: relative;
        z-index: 2;
      }
      .rgr-hero-eyebrow {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.06em;
        color: #FDBA74;
        margin-bottom: 6px;
      }
      .rgr-dday-big {
        font-family: var(--rg-font-display, 'Montserrat', sans-serif);
        font-size: 36px;
        font-weight: 900;
        line-height: 1;
        letter-spacing: -0.03em;
        background: linear-gradient(135deg, #FFFFFF 20%, #FF8A50 100%);
        -webkit-background-clip: text;
        -webkit-text-fill-color: transparent;
        background-clip: text;
      }
      .rgr-hero-mascot {
        width: 72px;
        height: 72px;
        object-fit: contain;
        flex-shrink: 0;
        filter: drop-shadow(0 8px 16px rgba(252, 76, 2, 0.32));
        animation: rgFloatSoft 3.2s ease-in-out infinite;
      }
      .rgr-hero-name {
        margin: 8px 0 3px;
        font-size: 18px;
        font-weight: 800;
        color: #FFFFFF;
        letter-spacing: -0.02em;
        position: relative;
        z-index: 2;
      }
      .rgr-hero-meta {
        font-size: 12.5px;
        color: #CBD5E1;
        display: flex;
        flex-wrap: wrap;
        gap: 6px 12px;
        position: relative;
        z-index: 2;
      }
      .rgr-hero-metrics {
        margin-top: 12px;
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 8px;
        position: relative;
        z-index: 2;
      }
      .rgr-hero-stat {
        background: rgba(255, 255, 255, 0.08);
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 12px;
        padding: 8px 10px;
      }
      .rgr-hero-stat-label {
        font-size: 10.5px;
        color: #94A3B8;
        font-weight: 600;
      }
      .rgr-hero-stat-val {
        margin-top: 2px;
        font-family: var(--rg-font-display, 'Montserrat', sans-serif);
        font-size: 14px;
        font-weight: 800;
        color: #FFFFFF;
      }
      .rgr-hero-stat-val.accent {
        color: #FF7A40;
      }
      .rgr-hero-actions {
        margin-top: 12px;
        display: flex;
        gap: 8px;
        position: relative;
        z-index: 2;
      }
      .rgr-hero-btn {
        flex: 1;
        height: 38px;
        border-radius: 12px;
        border: 0;
        font-size: 12.5px;
        font-weight: 700;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        transition: transform 0.14s, background 0.18s;
      }
      .rgr-hero-btn:active { transform: scale(0.97); }
      .rgr-hero-btn.primary {
        background: var(--rg-orange, #FC4C02);
        color: #FFFFFF;
        box-shadow: 0 6px 16px rgba(252, 76, 2, 0.34);
      }
      .rgr-hero-btn.ghost {
        background: rgba(255, 255, 255, 0.12);
        color: #F8FAFC;
        border: 1px solid rgba(255, 255, 255, 0.16);
      }

      /* 2) 실시간 동기화 & 커스텀 추가 툴바 */
      .rgr-sync-bar {
        background: var(--rg-surface, #FFFFFF);
        border: 1px solid var(--rg-border-soft, rgba(17,24,39,0.06));
        border-radius: var(--rg-radius-md, 18px);
        padding: 12px 14px;
        box-shadow: var(--rg-shadow-xs, 0 1px 2px rgba(0,0,0,0.04));
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .rgr-sync-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }
      .rgr-sync-info {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }
      .rgr-sync-title {
        font-size: 13px;
        font-weight: 800;
        color: var(--rg-ink, #111827);
      }
      .rgr-sync-time {
        font-size: 11px;
        color: var(--rg-muted, #6B7280);
        font-weight: 600;
      }
      .rgr-sync-actions {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .rgr-pill-btn {
        height: 34px;
        padding: 0 11px;
        border-radius: 9999px;
        border: 1px solid var(--rg-border, #E5E7EB);
        background: var(--rg-surface, #FFFFFF);
        color: var(--rg-ink-2, #374151);
        font-size: 12px;
        font-weight: 700;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        white-space: nowrap;
        transition: all 0.16s ease;
      }
      .rgr-pill-btn:active { transform: scale(0.96); }
      .rgr-pill-btn.orange {
        background: var(--rg-orange-soft, #FFF3ED);
        color: var(--rg-orange, #FC4C02);
        border-color: var(--rg-orange-border, #FFD6C4);
      }
      .rgr-pill-btn.solid {
        background: var(--rg-orange, #FC4C02);
        color: #FFFFFF;
        border-color: var(--rg-orange, #FC4C02);
      }
      .rgr-pill-btn.is-spin .rgr-spin-ico {
        display: inline-block;
        animation: rgrSpin 0.8s linear infinite;
      }
      @keyframes rgrSpin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }
      .rgr-feed-box {
        display: flex;
        gap: 6px;
        padding-top: 8px;
        border-top: 1px dashed var(--rg-border, #E5E7EB);
      }
      .rgr-feed-input {
        flex: 1;
        height: 36px;
        padding: 0 11px;
        border-radius: 10px;
        border: 1.5px solid var(--rg-border, #E5E7EB);
        font-size: 12px;
        font-weight: 600;
        background: var(--rg-surface-2, #F9FAFB);
        outline: none;
      }
      .rgr-feed-input:focus {
        border-color: var(--rg-orange, #FC4C02);
        background: #FFFFFF;
      }

      /* 3) 1~12월 가로 스크롤 월별 칩 + 검색 + 필터 */
      .rgr-month-strip {
        display: flex;
        gap: 7px;
        overflow-x: auto;
        padding: 2px 2px 6px;
        -webkit-overflow-scrolling: touch;
        scrollbar-width: none;
      }
      .rgr-month-strip::-webkit-scrollbar { display: none; }
      .rgr-month-chip {
        flex-shrink: 0;
        height: 36px;
        padding: 0 13px;
        border-radius: 9999px;
        border: 1.5px solid var(--rg-border, #E5E7EB);
        background: var(--rg-surface, #FFFFFF);
        color: var(--rg-ink-2, #374151);
        font-size: 12.5px;
        font-weight: 700;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        transition: all 0.16s ease;
      }
      .rgr-month-chip .cnt {
        font-family: var(--rg-font-display, 'Montserrat', sans-serif);
        font-size: 11px;
        font-weight: 800;
        padding: 1px 6px;
        border-radius: 9999px;
        background: #F3F4F6;
        color: var(--rg-muted, #6B7280);
      }
      .rgr-month-chip.is-active {
        background: var(--rg-orange, #FC4C02);
        border-color: var(--rg-orange, #FC4C02);
        color: #FFFFFF;
        box-shadow: 0 4px 12px rgba(252, 76, 2, 0.28);
      }
      .rgr-month-chip.is-active .cnt {
        background: rgba(255, 255, 255, 0.24);
        color: #FFFFFF;
      }

      .rgr-filter-card {
        background: var(--rg-surface, #FFFFFF);
        border: 1px solid var(--rg-border-soft, rgba(17,24,39,0.06));
        border-radius: var(--rg-radius-md, 18px);
        padding: 12px;
        display: flex;
        flex-direction: column;
        gap: 9px;
        box-shadow: var(--rg-shadow-xs, 0 1px 2px rgba(0,0,0,0.04));
      }
      .rgr-search-wrap {
        position: relative;
        display: flex;
        align-items: center;
      }
      .rgr-search-ico {
        position: absolute;
        left: 12px;
        font-size: 14px;
        pointer-events: none;
        opacity: 0.7;
      }
      .rgr-search-input {
        width: 100%;
        height: 40px;
        padding: 0 36px 0 36px;
        border-radius: 12px;
        border: 1.5px solid var(--rg-border, #E5E7EB);
        background: var(--rg-surface-2, #F9FAFB);
        font-size: 13.5px;
        font-weight: 600;
        color: var(--rg-ink, #111827);
        outline: none;
        transition: border-color 0.16s, background 0.16s;
      }
      .rgr-search-input:focus {
        border-color: var(--rg-orange, #FC4C02);
        background: #FFFFFF;
        box-shadow: 0 0 0 3px rgba(252, 76, 2, 0.12);
      }
      .rgr-search-clear {
        position: absolute;
        right: 8px;
        width: 24px;
        height: 24px;
        border-radius: 50%;
        border: 0;
        background: #E5E7EB;
        color: #4B5563;
        font-size: 12px;
        font-weight: 800;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .rgr-chip-row {
        display: flex;
        gap: 5px;
        overflow-x: auto;
        scrollbar-width: none;
        padding-bottom: 1px;
      }
      .rgr-chip-row::-webkit-scrollbar { display: none; }
      .rgr-mini-chip {
        flex-shrink: 0;
        height: 29px;
        padding: 0 10px;
        border-radius: 9999px;
        border: 1px solid var(--rg-border, #E5E7EB);
        background: var(--rg-surface-2, #F9FAFB);
        color: var(--rg-muted, #6B7280);
        font-size: 11.5px;
        font-weight: 700;
        transition: all 0.15s;
      }
      .rgr-mini-chip.is-active {
        background: #111827;
        border-color: #111827;
        color: #FFFFFF;
      }
      .rgr-mini-chip.is-active.orange {
        background: var(--rg-orange-soft, #FFF3ED);
        border-color: var(--rg-orange, #FC4C02);
        color: var(--rg-orange, #FC4C02);
      }

      .rgr-result-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 4px;
        font-size: 12px;
        color: var(--rg-muted, #6B7280);
        font-weight: 700;
      }
      .rgr-result-bar strong {
        color: var(--rg-orange, #FC4C02);
        font-family: var(--rg-font-display, 'Montserrat', sans-serif);
      }
      .rgr-sort-toggle {
        border: 0;
        background: transparent;
        color: var(--rg-ink-2, #374151);
        font-size: 12px;
        font-weight: 700;
        padding: 3px 6px;
        border-radius: 8px;
      }
      .rgr-sort-toggle:hover { background: #ECEEF2; }

      /* 4) 대회 카드 리스트 */
      .rgr-list {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .rgr-card {
        background: var(--rg-surface, #FFFFFF);
        border: 1.5px solid var(--rg-border-soft, rgba(17,24,39,0.07));
        border-radius: 18px;
        padding: 14px 15px;
        box-shadow: var(--rg-shadow-xs, 0 2px 8px rgba(11,15,23,0.04));
        transition: border-color 0.18s, transform 0.14s;
      }
      .rgr-card.is-goal {
        border-color: var(--rg-orange, #FC4C02);
        background: linear-gradient(180deg, #FFF9F6 0%, #FFFFFF 55%);
        box-shadow: 0 6px 18px rgba(252, 76, 2, 0.12);
      }
      .rgr-card-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 7px;
      }
      .rgr-badges {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 5px;
      }
      .rgr-tag {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        padding: 2px 8px;
        border-radius: 9999px;
        font-size: 10.5px;
        font-weight: 800;
      }
      .rgr-tag.major { background: #111827; color: #FACC15; }
      .rgr-tag.custom { background: #EEF2FF; color: #4F46E5; }
      .rgr-tag.open { background: var(--rg-green-soft, #ECFDF5); color: #059669; }
      .rgr-tag.soon { background: var(--rg-yellow-soft, #FFFBEB); color: #D97706; }
      .rgr-tag.closed { background: #F3F4F6; color: #6B7280; }
      .rgr-tag.region { background: #F3F4F6; color: #374151; }

      .rgr-dday-pill {
        flex-shrink: 0;
        font-family: var(--rg-font-display, 'Montserrat', sans-serif);
        font-size: 12px;
        font-weight: 900;
        padding: 3px 9px;
        border-radius: 9999px;
        background: var(--rg-orange-soft, #FFF3ED);
        color: var(--rg-orange, #FC4C02);
      }
      .rgr-dday-pill.past {
        background: #F3F4F6;
        color: #9CA3AF;
      }
      .rgr-card-name {
        margin: 0 0 4px;
        font-size: 15.5px;
        font-weight: 800;
        color: var(--rg-ink, #111827);
        letter-spacing: -0.02em;
      }
      .rgr-card-sub {
        font-size: 12px;
        color: var(--rg-muted, #6B7280);
        display: flex;
        flex-wrap: wrap;
        gap: 4px 10px;
        margin-bottom: 9px;
      }
      .rgr-dist-row {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 5px;
        margin-bottom: 11px;
      }
      .rgr-dist-pill {
        padding: 2px 8px;
        border-radius: 7px;
        font-size: 11px;
        font-weight: 800;
        background: #F3F4F6;
        color: #374151;
      }
      .rgr-dist-pill.full {
        background: #FFF3ED;
        color: #FC4C02;
      }
      .rgr-card-foot {
        display: flex;
        align-items: center;
        gap: 7px;
      }
      .rgr-goal-btn {
        flex: 1;
        height: 36px;
        border-radius: 11px;
        border: 0;
        background: linear-gradient(135deg, var(--rg-orange, #FC4C02), var(--rg-orange-light, #FF6E30));
        color: #FFFFFF;
        font-size: 12.5px;
        font-weight: 800;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        box-shadow: 0 4px 12px rgba(252, 76, 2, 0.22);
        transition: transform 0.14s;
      }
      .rgr-goal-btn:active { transform: scale(0.97); }
      .rgr-goal-btn.is-active {
        background: #111827;
        color: #FFFFFF;
        box-shadow: none;
      }
      .rgr-link-btn {
        height: 36px;
        padding: 0 11px;
        border-radius: 11px;
        border: 1px solid var(--rg-border, #E5E7EB);
        background: var(--rg-surface-2, #F9FAFB);
        color: var(--rg-ink-2, #374151);
        font-size: 12px;
        font-weight: 700;
        text-decoration: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
      }
      .rgr-del-btn {
        width: 36px;
        height: 36px;
        border-radius: 11px;
        border: 1px solid #FECACA;
        background: #FEF2F2;
        color: #DC2626;
        font-size: 14px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }

      /* 빈 상태 */
      .rgr-empty {
        text-align: center;
        padding: 32px 18px;
        background: var(--rg-surface, #FFFFFF);
        border-radius: 20px;
        border: 1px dashed var(--rg-border, #E5E7EB);
      }
      .rgr-empty img {
        width: 68px;
        height: 68px;
        margin: 0 auto 10px;
        object-fit: contain;
        opacity: 0.9;
      }
      .rgr-empty-title {
        font-size: 14.5px;
        font-weight: 800;
        color: var(--rg-ink, #111827);
        margin-bottom: 4px;
      }
      .rgr-empty-sub {
        font-size: 12.5px;
        color: var(--rg-muted, #6B7280);
        margin-bottom: 12px;
      }

      /* 모달 내부 전용 스타일 */
      .rgr-modal-dist-grid {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 7px;
        margin-top: 6px;
      }
      .rgr-modal-dist-btn {
        height: 40px;
        border-radius: 11px;
        border: 1.5px solid var(--rg-border, #E5E7EB);
        background: var(--rg-surface-2, #F9FAFB);
        color: var(--rg-ink-2, #374151);
        font-size: 13px;
        font-weight: 800;
        transition: all 0.14s;
      }
      .rgr-modal-dist-btn.is-active {
        background: var(--rg-orange, #FC4C02);
        border-color: var(--rg-orange, #FC4C02);
        color: #FFFFFF;
        box-shadow: 0 4px 12px rgba(252, 76, 2, 0.25);
      }
      .rgr-time-row {
        display: grid;
        grid-template-columns: 1fr auto 1fr auto 1fr;
        align-items: center;
        gap: 6px;
        margin-top: 6px;
      }
      .rgr-time-sep {
        font-family: var(--rg-font-display, 'Montserrat', sans-serif);
        font-weight: 900;
        font-size: 18px;
        color: var(--rg-muted, #6B7280);
      }
      .rgr-time-input {
        width: 100%;
        height: 46px;
        border-radius: 12px;
        border: 1.5px solid var(--rg-border, #E5E7EB);
        text-align: center;
        font-family: var(--rg-font-display, 'Montserrat', sans-serif);
        font-size: 19px;
        font-weight: 800;
        color: var(--rg-ink, #111827);
        background: var(--rg-surface, #FFFFFF);
        outline: none;
      }
      .rgr-time-input:focus {
        border-color: var(--rg-orange, #FC4C02);
        box-shadow: 0 0 0 3px rgba(252, 76, 2, 0.14);
      }
      .rgr-preset-row {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-top: 10px;
      }
      .rgr-preset-btn {
        padding: 5px 10px;
        border-radius: 9999px;
        border: 1px solid var(--rg-orange-border, #FFD6C4);
        background: var(--rg-orange-soft, #FFF3ED);
        color: var(--rg-orange, #FC4C02);
        font-size: 11.5px;
        font-weight: 700;
      }
      .rgr-pace-preview {
        margin-top: 12px;
        padding: 11px 14px;
        border-radius: 14px;
        background: #111827;
        color: #FFFFFF;
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 12.5px;
        font-weight: 700;
      }
      .rgr-pace-preview strong {
        font-family: var(--rg-font-display, 'Montserrat', sans-serif);
        font-size: 16px;
        color: #FF7A40;
      }
      .rgr-check-row {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
        margin-top: 6px;
      }
      .rgr-check-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 7px 12px;
        border-radius: 10px;
        border: 1.5px solid var(--rg-border, #E5E7EB);
        background: var(--rg-surface-2, #F9FAFB);
        font-size: 12.5px;
        font-weight: 700;
        cursor: pointer;
      }
      .rgr-check-pill input {
        accent-color: var(--rg-orange, #FC4C02);
      }
    `;
    document.head.appendChild(style);
  }

  /* ==========================================================================
     8. 모달: 1) 목표 대회 원탭 설정 / 수정, 2) 나만의 대회 직접 추가
     ========================================================================== */
  function openModalSafe(html) {
    if (window.RG && typeof window.RG.openModal === 'function') {
      window.RG.openModal(html);
      return;
    }
    const root = document.getElementById('rg-modal-root');
    if (!root) return;
    root.innerHTML = `
      <div class="rg-modal-backdrop" id="rgr-fallback-backdrop"></div>
      <div class="rg-modal-sheet">
        <div class="rg-modal-handle"></div>
        ${html}
      </div>
    `;
    root.classList.add('is-open');
    const bd = document.getElementById('rgr-fallback-backdrop');
    if (bd) bd.onclick = closeModalSafe;
  }

  function closeModalSafe() {
    if (window.RG && typeof window.RG.closeModal === 'function') {
      window.RG.closeModal();
      return;
    }
    const root = document.getElementById('rg-modal-root');
    if (root) {
      root.classList.remove('is-open');
      root.innerHTML = '';
    }
  }

  function openGoalModal(race) {
    const currentGoal = getPrimaryGoal();
    const isSame = currentGoal && (currentGoal.id === race.id || (currentGoal.name === race.name && currentGoal.date === race.date));
    const available = Array.isArray(race.distances) && race.distances.length ? race.distances : VALID_DISTANCES;
    let selectedDist = isSame && available.includes(currentGoal.distance)
      ? currentGoal.distance
      : (available.includes('풀') ? '풀' : available[0]);

    const initParts = parseTimeToParts(isSame ? currentGoal.targetTime : null, selectedDist);
    const diff = calcDDay(race.date);

    const html = `
      <div class="rg-modal-close-row">
        <h3 class="rg-modal-title">🎯 목표 대회 설정</h3>
        <button type="button" class="rg-modal-x" id="rgr-m-close" aria-label="닫기">✕</button>
      </div>

      <div class="rg-card-soft" style="margin-bottom:14px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <div style="font-size:15px;font-weight:800;color:#111827;">${escapeHtml(race.name)}</div>
          <span class="rgr-dday-pill">${escapeHtml(formatDDayLabel(diff))}</span>
        </div>
        <div style="font-size:12px;color:#6B7280;margin-top:4px;">
          📅 ${escapeHtml(formatDatePretty(race.date))} · 📍 ${escapeHtml(race.venue || race.region)}
        </div>
      </div>

      <div class="rg-field" style="margin-bottom:14px;">
        <label>참가 종목 선택</label>
        <div class="rgr-modal-dist-grid" id="rgr-m-dists">
          ${available.map(function (d) {
            return `<button type="button" class="rgr-modal-dist-btn ${d === selectedDist ? 'is-active' : ''}" data-dist="${escapeHtml(d)}">${escapeHtml(d)}</button>`;
          }).join('')}
        </div>
      </div>

      <div class="rg-field">
        <label>목표 완주 시간 (시 : 분 : 초)</label>
        <div class="rgr-time-row">
          <input type="number" id="rgr-m-h" class="rgr-time-input" min="0" max="12" value="${initParts.h}" aria-label="시간" />
          <span class="rgr-time-sep">:</span>
          <input type="number" id="rgr-m-m" class="rgr-time-input" min="0" max="59" value="${String(initParts.m).padStart(2, '0')}" aria-label="분" />
          <span class="rgr-time-sep">:</span>
          <input type="number" id="rgr-m-s" class="rgr-time-input" min="0" max="59" value="${String(initParts.s).padStart(2, '0')}" aria-label="초" />
        </div>
        <div class="rgr-preset-row" id="rgr-m-presets"></div>
      </div>

      <div class="rgr-pace-preview">
        <span>목표 평균 페이스</span>
        <strong id="rgr-m-pace">--:-- /km</strong>
      </div>

      <div style="display:flex;gap:8px;margin-top:16px;">
        <button type="button" class="rg-btn rg-btn-ghost" id="rgr-m-cancel" style="flex:0.45;">취소</button>
        <button type="button" class="rg-btn rg-btn-primary" id="rgr-m-save" style="flex:1;">🎯 1차 목표로 확정</button>
      </div>
    `;

    openModalSafe(html);

    const hEl = document.getElementById('rgr-m-h');
    const mEl = document.getElementById('rgr-m-m');
    const sEl = document.getElementById('rgr-m-s');
    const paceEl = document.getElementById('rgr-m-pace');
    const presetsWrap = document.getElementById('rgr-m-presets');
    const distsWrap = document.getElementById('rgr-m-dists');

    function updatePace() {
      const sec = partsToSeconds(hEl.value, mEl.value, sEl.value);
      paceEl.textContent = `${calcPaceStr(sec, selectedDist)} /km`;
    }

    function renderPresets() {
      const list = TIME_PRESETS[selectedDist] || TIME_PRESETS['풀'];
      presetsWrap.innerHTML = list.map(function (p) {
        return `<button type="button" class="rgr-preset-btn" data-time="${p.time}">${escapeHtml(p.label)} (${p.time})</button>`;
      }).join('');
      presetsWrap.querySelectorAll('.rgr-preset-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const parts = parseTimeToParts(btn.getAttribute('data-time'), selectedDist);
          hEl.value = parts.h;
          mEl.value = String(parts.m).padStart(2, '0');
          sEl.value = String(parts.s).padStart(2, '0');
          updatePace();
        });
      });
    }

    if (distsWrap) {
      distsWrap.querySelectorAll('.rgr-modal-dist-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          selectedDist = btn.getAttribute('data-dist');
          distsWrap.querySelectorAll('.rgr-modal-dist-btn').forEach(function (b) {
            b.classList.toggle('is-active', b === btn);
          });
          const defPreset = (TIME_PRESETS[selectedDist] && TIME_PRESETS[selectedDist][1].time) || '3:45:00';
          const p = parseTimeToParts(defPreset, selectedDist);
          hEl.value = p.h;
          mEl.value = String(p.m).padStart(2, '0');
          sEl.value = String(p.s).padStart(2, '0');
          renderPresets();
          updatePace();
        });
      });
    }

    [hEl, mEl, sEl].forEach(function (el) {
      if (el) el.addEventListener('input', updatePace);
    });

    renderPresets();
    updatePace();

    const closeBtn = document.getElementById('rgr-m-close');
    const cancelBtn = document.getElementById('rgr-m-cancel');
    const saveBtn = document.getElementById('rgr-m-save');
    if (closeBtn) closeBtn.addEventListener('click', closeModalSafe);
    if (cancelBtn) cancelBtn.addEventListener('click', closeModalSafe);
    if (saveBtn) {
      saveBtn.addEventListener('click', function () {
        const sec = partsToSeconds(hEl.value, mEl.value, sEl.value);
        if (sec < 300) {
          notify('⚠️ 목표 시간을 5분 이상으로 입력해 주세요.');
          return;
        }
        const timeStr = partsToTimeStr(hEl.value, mEl.value, sEl.value);
        applyPrimaryGoal(race, selectedDist, timeStr);
        closeModalSafe();
        render();
        notify(`🎯 [${race.name}] ${selectedDist} ${timeStr} 목표 설정 완료!`);
      });
    }
  }

  function openCustomRaceModal() {
    const defaultDate = new Date(Date.now() + 45 * 86400000);
    const yyyy = defaultDate.getFullYear();
    const mm = String(defaultDate.getMonth() + 1).padStart(2, '0');
    const dd = String(defaultDate.getDate()).padStart(2, '0');
    const dateVal = `${yyyy}-${mm}-${dd}`;

    const html = `
      <div class="rg-modal-close-row">
        <h3 class="rg-modal-title">➕ 나만의 대회 · 자율 챌린지 추가</h3>
        <button type="button" class="rg-modal-x" id="rgr-c-close" aria-label="닫기">✕</button>
      </div>

      <form id="rgr-custom-form" class="rg-form-grid">
        <div class="rg-field full">
          <label for="rgr-c-name">대회 / 챌린지 이름 *</label>
          <input id="rgr-c-name" class="rg-input" type="text" placeholder="예: 한강 셀프 하프 PB 도전" required maxlength="50" />
        </div>

        <div class="rg-field">
          <label for="rgr-c-date">날짜 *</label>
          <input id="rgr-c-date" class="rg-input" type="date" value="${dateVal}" required />
        </div>

        <div class="rg-field">
          <label for="rgr-c-region">지역</label>
          <select id="rgr-c-region" class="rg-select">
            ${VALID_REGIONS.map(function (reg) {
              return `<option value="${reg}">${reg}</option>`;
            }).join('')}
          </select>
        </div>

        <div class="rg-field full">
          <label for="rgr-c-venue">장소 / 코스</label>
          <input id="rgr-c-venue" class="rg-input" type="text" placeholder="예: 반포한강공원 ~ 잠실선착장" maxlength="60" />
        </div>

        <div class="rg-field full">
          <label>종목 선택 (복수 선택 가능)</label>
          <div class="rgr-check-row">
            <label class="rgr-check-pill"><input type="checkbox" name="rgr-c-dist" value="풀" /> 풀</label>
            <label class="rgr-check-pill"><input type="checkbox" name="rgr-c-dist" value="하프" checked /> 하프</label>
            <label class="rgr-check-pill"><input type="checkbox" name="rgr-c-dist" value="10K" checked /> 10K</label>
            <label class="rgr-check-pill"><input type="checkbox" name="rgr-c-dist" value="5K" /> 5K</label>
          </div>
        </div>

        <div class="rg-field">
          <label for="rgr-c-status">상태</label>
          <select id="rgr-c-status" class="rg-select">
            <option value="접수중">접수중</option>
            <option value="접수예정">접수예정</option>
            <option value="마감">마감</option>
          </select>
        </div>

        <div class="rg-field">
          <label for="rgr-c-url">참고 링크 (선택)</label>
          <input id="rgr-c-url" class="rg-input" type="url" placeholder="https://..." />
        </div>

        <div class="rg-field full" style="margin-top:2px;">
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:#111827;cursor:pointer;">
            <input type="checkbox" id="rgr-c-setgoal" checked style="width:16px;height:16px;accent-color:#FC4C02;" />
            저장 후 바로 나의 1차 목표 대회로 설정하기
          </label>
        </div>

        <div class="rg-field full" style="display:flex;gap:8px;margin-top:6px;">
          <button type="button" class="rg-btn rg-btn-ghost" id="rgr-c-cancel" style="flex:0.45;">취소</button>
          <button type="submit" class="rg-btn rg-btn-primary" style="flex:1;">✨ 챌린지 저장</button>
        </div>
      </form>
    `;

    openModalSafe(html);

    const closeBtn = document.getElementById('rgr-c-close');
    const cancelBtn = document.getElementById('rgr-c-cancel');
    const form = document.getElementById('rgr-custom-form');

    if (closeBtn) closeBtn.addEventListener('click', closeModalSafe);
    if (cancelBtn) cancelBtn.addEventListener('click', closeModalSafe);

    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        const name = (document.getElementById('rgr-c-name').value || '').trim();
        const date = document.getElementById('rgr-c-date').value;
        const region = document.getElementById('rgr-c-region').value;
        const venue = (document.getElementById('rgr-c-venue').value || '').trim() || '자율 러닝 코스';
        const status = document.getElementById('rgr-c-status').value;
        const url = (document.getElementById('rgr-c-url').value || '').trim();
        const setAsGoal = document.getElementById('rgr-c-setgoal').checked;

        const checkedDists = Array.from(form.querySelectorAll('input[name="rgr-c-dist"]:checked'))
          .map(function (cb) { return cb.value; });
        const distances = checkedDists.length ? checkedDists : ['10K'];

        if (!name || !date) {
          notify('⚠️ 대회 이름과 날짜를 입력해 주세요.');
          return;
        }

        const newRace = cloneRace({
          id: 'custom-' + Date.now(),
          name: name,
          date: date,
          month: extractMonth(date),
          region: region,
          venue: venue,
          distances: distances,
          status: status,
          url: safeUrl(url),
          isMajor: false,
          isCustom: true
        });

        store.customRaces.unshift(newRace);
        saveLocalMeta();
        closeModalSafe();

        if (setAsGoal) {
          openGoalModal(newRace);
        } else {
          ui.month = newRace.month;
          render();
          notify(`✨ [${newRace.name}] 일정이 추가되었습니다!`);
        }
      });
    }
  }

  /* ==========================================================================
     9. 렌더링 (전체 + 검색 시 리스트 부분 갱신으로 포커스 완벽 유지)
     ========================================================================== */
  function renderHeroHtml() {
    const goal = getPrimaryGoal();
    const mascotUrl = getMascotSrc('calendar');

    if (!goal) {
      return `
        <section class="rgr-hero">
          <div class="rgr-hero-top">
            <div>
              <div class="rgr-hero-eyebrow">⚡ MY TARGET RACE</div>
              <div class="rgr-dday-big">D-??</div>
            </div>
            <img class="rgr-hero-mascot" src="${escapeHtml(mascotUrl)}" alt="대회 마스코트" />
          </div>
          <h3 class="rgr-hero-name">아직 목표 대회가 없어요</h3>
          <div class="rgr-hero-meta">아래 전국 마라톤 목록에서 원탭으로 1차 목표를 골라보세요!</div>
        </section>
      `;
    }

    const diff = calcDDay(goal.date);
    const ddayText = formatDDayLabel(diff);

    return `
      <section class="rgr-hero">
        <div class="rgr-hero-top">
          <div>
            <div class="rgr-hero-eyebrow">🎯 나의 1차 목표 대회</div>
            <div class="rgr-dday-big">${escapeHtml(ddayText)}</div>
          </div>
          <img class="rgr-hero-mascot" src="${escapeHtml(mascotUrl)}" alt="대회 달력 마스코트" />
        </div>

        <h3 class="rgr-hero-name">${escapeHtml(goal.name)}</h3>
        <div class="rgr-hero-meta">
          <span>📅 ${escapeHtml(formatDatePretty(goal.date))}</span>
          ${goal.venue ? `<span>📍 ${escapeHtml(goal.venue)}</span>` : ''}
        </div>

        <div class="rgr-hero-metrics">
          <div class="rgr-hero-stat">
            <div class="rgr-hero-stat-label">목표 종목</div>
            <div class="rgr-hero-stat-val">${escapeHtml(goal.distance)}</div>
          </div>
          <div class="rgr-hero-stat">
            <div class="rgr-hero-stat-label">목표 시간</div>
            <div class="rgr-hero-stat-val accent">${escapeHtml(goal.targetTime)}</div>
          </div>
          <div class="rgr-hero-stat">
            <div class="rgr-hero-stat-label">목표 페이스</div>
            <div class="rgr-hero-stat-val">${escapeHtml(goal.targetPace)}/km</div>
          </div>
        </div>

        <div class="rgr-hero-actions">
          <button type="button" class="rgr-hero-btn primary" id="rgr-edit-goal-btn">✏️ 종목·목표시간 수정</button>
          <button type="button" class="rgr-hero-btn ghost" id="rgr-go-plan-btn">⚡ 주간 플랜 보기</button>
        </div>
      </section>
    `;
  }

  function renderRaceCardsHtml(list) {
    if (!list.length) {
      return `
        <div class="rgr-empty">
          <img src="${escapeHtml(getMascotSrc('calendar'))}" alt="검색 결과 없음" />
          <div class="rgr-empty-title">조건에 맞는 대회가 없어요</div>
          <div class="rgr-empty-sub">필터를 초기화하거나 나만의 자율 챌린지를 직접 등록해 보세요.</div>
          <div style="display:flex;gap:8px;justify-content:center;">
            <button type="button" class="rg-btn rg-btn-ghost rg-btn-sm" id="rgr-reset-filter-btn">필터 초기화</button>
            <button type="button" class="rg-btn rg-btn-primary rg-btn-sm" id="rgr-empty-add-btn">➕ 직접 추가</button>
          </div>
        </div>
      `;
    }

    return list.map(function (race) {
      const diff = calcDDay(race.date);
      const isPast = diff != null && diff < 0;
      const isGoal = isRacePrimaryGoal(race);
      const statusCls = race.status === '접수중' ? 'open' : (race.status === '접수예정' ? 'soon' : 'closed');
      const link = safeUrl(race.url);

      return `
        <article class="rgr-card ${isGoal ? 'is-goal' : ''}" data-race-id="${escapeHtml(race.id)}">
          <div class="rgr-card-head">
            <div class="rgr-badges">
              ${race.isMajor ? '<span class="rgr-tag major">⭐ MAJOR</span>' : ''}
              ${race.isCustom ? '<span class="rgr-tag custom">✨ MY</span>' : ''}
              <span class="rgr-tag ${statusCls}">${escapeHtml(race.status)}</span>
              <span class="rgr-tag region">${escapeHtml(race.region)}</span>
            </div>
            <span class="rgr-dday-pill ${isPast ? 'past' : ''}">${escapeHtml(formatDDayLabel(diff))}</span>
          </div>

          <h4 class="rgr-card-name">${escapeHtml(race.name)}</h4>
          <div class="rgr-card-sub">
            <span>📅 ${escapeHtml(formatDatePretty(race.date))}</span>
            <span>📍 ${escapeHtml(race.venue || race.region)}</span>
          </div>

          <div class="rgr-dist-row">
            ${race.distances.map(function (d) {
              return `<span class="rgr-dist-pill ${d === '풀' ? 'full' : ''}">${escapeHtml(d)}</span>`;
            }).join('')}
          </div>

          <div class="rgr-card-foot">
            <button type="button" class="rgr-goal-btn ${isGoal ? 'is-active' : ''}" data-action="set-goal" data-id="${escapeHtml(race.id)}">
              ${isGoal ? '✅ 현재 목표 · 수정' : '🎯 목표 대회로 설정'}
            </button>
            ${link ? `<a class="rgr-link-btn" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">공식 ↗</a>` : ''}
            ${race.isCustom ? `<button type="button" class="rgr-del-btn" data-action="delete-custom" data-id="${escapeHtml(race.id)}" title="삭제" aria-label="삭제">🗑️</button>` : ''}
          </div>
        </article>
      `;
    }).join('');
  }

  function updateSyncStatusDom() {
    const syncBtn = document.getElementById('rgr-sync-btn');
    if (!syncBtn) return;
    syncBtn.disabled = ui.syncing;
    syncBtn.classList.toggle('is-spin', ui.syncing);
    syncBtn.innerHTML = ui.syncing
      ? '<span class="rgr-spin-ico">🔄</span> 동기화 중...'
      : '<span class="rgr-spin-ico">🔄</span> 대회 일정 최신화';
  }

  function renderListOnly() {
    const listWrap = document.getElementById('rgr-list-wrap');
    const countEl = document.getElementById('rgr-result-count');
    if (!listWrap) return;

    const filtered = getFilteredRaces();
    if (countEl) {
      countEl.innerHTML = `총 <strong>${filtered.length}</strong>개 대회 <span style="font-weight:600;opacity:0.75;">(전체 ${getAllRaces().length}개)</span>`;
    }
    listWrap.innerHTML = renderRaceCardsHtml(filtered);
    bindListEvents(listWrap);
  }

  function bindListEvents(listWrap) {
    listWrap.querySelectorAll('[data-action="set-goal"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const id = btn.getAttribute('data-id');
        const race = getAllRaces().find(function (r) { return r.id === id; });
        if (race) openGoalModal(race);
      });
    });

    listWrap.querySelectorAll('[data-action="delete-custom"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const id = btn.getAttribute('data-id');
        store.customRaces = store.customRaces.filter(function (r) { return r.id !== id; });
        saveLocalMeta();
        render();
        notify('🗑️ 직접 추가한 챌린지를 삭제했습니다.');
      });
    });

    const resetBtn = document.getElementById('rgr-reset-filter-btn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        ui.month = 0;
        ui.region = '전체';
        ui.distance = '전체';
        ui.query = '';
        ui.onlyMajor = false;
        ui.onlyOpen = false;
        render();
      });
    }

    const emptyAddBtn = document.getElementById('rgr-empty-add-btn');
    if (emptyAddBtn) {
      emptyAddBtn.addEventListener('click', openCustomRaceModal);
    }
  }

  function render() {
    const slot = document.getElementById(SLOT_ID);
    if (!slot) return;

    injectStyles();
    const counts = getMonthCounts();
    const filtered = getFilteredRaces();
    const totalCount = getAllRaces().length;

    slot.innerHTML = `
      <div class="rgr-wrap">
        ${renderHeroHtml()}

        <!-- 실시간 동기화 & 커스텀 챌린지 바 -->
        <section class="rgr-sync-bar">
          <div class="rgr-sync-row">
            <div class="rgr-sync-info">
              <span class="rgr-sync-title">🇰🇷 전국 1~12월 마라톤 · ${totalCount}개 수록</span>
              <span class="rgr-sync-time">마지막 동기화: ${escapeHtml(formatSyncTime(store.lastSyncedAt))} · ${escapeHtml(store.syncSource)}</span>
            </div>
            <div class="rgr-sync-actions">
              <button type="button" class="rgr-pill-btn orange ${ui.syncing ? 'is-spin' : ''}" id="rgr-sync-btn" ${ui.syncing ? 'disabled' : ''}>
                <span class="rgr-spin-ico">🔄</span> ${ui.syncing ? '동기화 중...' : '대회 일정 최신화'}
              </button>
              <button type="button" class="rgr-pill-btn" id="rgr-feed-toggle-btn" title="원격 JSON 피드 URL 설정">⚙️</button>
              <button type="button" class="rgr-pill-btn solid" id="rgr-add-custom-btn">➕ 직접 추가</button>
            </div>
          </div>
          ${ui.showFeedSettings ? `
            <div class="rgr-feed-box">
              <input type="text" id="rgr-feed-url-input" class="rgr-feed-input" value="${escapeHtml(store.feedUrl)}" placeholder="data/korea-races.json 또는 https://.../races.json" />
              <button type="button" class="rgr-pill-btn solid" id="rgr-feed-apply-btn">적용·갱신</button>
              <button type="button" class="rgr-pill-btn" id="rgr-feed-reset-btn">기본</button>
            </div>
          ` : ''}
        </section>

        <!-- 1월~12월 가로 스크롤 월별 칩 -->
        <nav class="rgr-month-strip" aria-label="월별 마라톤 필터">
          <button type="button" class="rgr-month-chip ${ui.month === 0 ? 'is-active' : ''}" data-month="0">
            전체 <span class="cnt">${counts[0]}</span>
          </button>
          ${Array.from({ length: 12 }, function (_, idx) {
            const m = idx + 1;
            return `
              <button type="button" class="rgr-month-chip ${ui.month === m ? 'is-active' : ''}" data-month="${m}">
                ${m}월 <span class="cnt">${counts[m]}</span>
              </button>
            `;
          }).join('')}
        </nav>

        <!-- 검색창 + 지역/종목 필터 -->
        <section class="rgr-filter-card">
          <div class="rgr-search-wrap">
            <span class="rgr-search-ico">🔍</span>
            <input type="search" id="rgr-search-input" class="rgr-search-input" value="${escapeHtml(ui.query)}" placeholder="대회명·지역·장소 검색 (예: 대구, 벚꽃, 서울, 나이트)" autocomplete="off" />
            ${ui.query ? '<button type="button" class="rgr-search-clear" id="rgr-search-clear" aria-label="검색어 지우기">✕</button>' : ''}
          </div>

          <div class="rgr-chip-row" aria-label="지역 필터">
            ${REGIONS.map(function (reg) {
              return `<button type="button" class="rgr-mini-chip ${ui.region === reg ? 'is-active' : ''}" data-region="${reg}">${reg}</button>`;
            }).join('')}
          </div>

          <div class="rgr-chip-row" aria-label="종목 및 상태 필터">
            ${DISTANCES.map(function (dist) {
              return `<button type="button" class="rgr-mini-chip orange ${ui.distance === dist ? 'is-active' : ''}" data-distance="${dist}">${dist === '전체' ? '전종목' : dist}</button>`;
            }).join('')}
            <button type="button" class="rgr-mini-chip orange ${ui.onlyMajor ? 'is-active' : ''}" id="rgr-toggle-major">⭐ 메이저만</button>
            <button type="button" class="rgr-mini-chip orange ${ui.onlyOpen ? 'is-active' : ''}" id="rgr-toggle-open">🟢 접수중만</button>
          </div>
        </section>

        <!-- 결과 개수 & 정렬 -->
        <div class="rgr-result-bar">
          <span id="rgr-result-count">총 <strong>${filtered.length}</strong>개 대회 <span style="font-weight:600;opacity:0.75;">(전체 ${totalCount}개)</span></span>
          <button type="button" class="rgr-sort-toggle" id="rgr-sort-btn">
            ${ui.sortBy === 'dday' ? '↕️ 다가오는 D-Day 순' : '↕️ 1~12월 월별 순'}
          </button>
        </div>

        <!-- 대회 카드 리스트 -->
        <div class="rgr-list" id="rgr-list-wrap">
          ${renderRaceCardsHtml(filtered)}
        </div>
      </div>
    `;

    bindEvents(slot);
  }

  function bindEvents(slot) {
    // 1) 히어로 카드 버튼
    const editGoalBtn = document.getElementById('rgr-edit-goal-btn');
    if (editGoalBtn) {
      editGoalBtn.addEventListener('click', function () {
        const goal = getPrimaryGoal();
        if (!goal) return;
        const matched = getAllRaces().find(function (r) {
          return r.id === goal.id || (r.name === goal.name && r.date === goal.date);
        });
        openGoalModal(matched || {
          id: goal.id || 'current-goal',
          name: goal.name,
          date: goal.date,
          region: goal.region || '수도권',
          venue: goal.venue || '',
          distances: VALID_DISTANCES,
          status: '접수중',
          url: goal.url || '',
          isMajor: goal.isMajor
        });
      });
    }

    const goPlanBtn = document.getElementById('rgr-go-plan-btn');
    if (goPlanBtn) {
      goPlanBtn.addEventListener('click', function () {
        if (window.RG && typeof window.RG.navigate === 'function') {
          window.RG.navigate('plan', 'weekly');
        }
      });
    }

    // 2) 동기화 / 피드 설정 / 커스텀 추가
    const syncBtn = document.getElementById('rgr-sync-btn');
    if (syncBtn) {
      syncBtn.addEventListener('click', function () {
        syncRaces(store.feedUrl, false);
      });
    }

    const feedToggleBtn = document.getElementById('rgr-feed-toggle-btn');
    if (feedToggleBtn) {
      feedToggleBtn.addEventListener('click', function () {
        ui.showFeedSettings = !ui.showFeedSettings;
        render();
      });
    }

    const feedApplyBtn = document.getElementById('rgr-feed-apply-btn');
    if (feedApplyBtn) {
      feedApplyBtn.addEventListener('click', function () {
        const inp = document.getElementById('rgr-feed-url-input');
        const nextUrl = inp ? inp.value.trim() : DEFAULT_FEED_URL;
        store.feedUrl = nextUrl || DEFAULT_FEED_URL;
        saveLocalMeta();
        syncRaces(store.feedUrl, false);
      });
    }

    const feedResetBtn = document.getElementById('rgr-feed-reset-btn');
    if (feedResetBtn) {
      feedResetBtn.addEventListener('click', function () {
        store.feedUrl = DEFAULT_FEED_URL;
        saveLocalMeta();
        syncRaces(DEFAULT_FEED_URL, false);
      });
    }

    const addCustomBtn = document.getElementById('rgr-add-custom-btn');
    if (addCustomBtn) {
      addCustomBtn.addEventListener('click', openCustomRaceModal);
    }

    // 3) 월별 칩
    slot.querySelectorAll('[data-month]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        ui.month = parseInt(btn.getAttribute('data-month'), 10) || 0;
        render();
      });
    });

    // 4) 지역 / 종목 / 토글 필터
    slot.querySelectorAll('[data-region]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        ui.region = btn.getAttribute('data-region');
        render();
      });
    });

    slot.querySelectorAll('[data-distance]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        ui.distance = btn.getAttribute('data-distance');
        render();
      });
    });

    const majorToggle = document.getElementById('rgr-toggle-major');
    if (majorToggle) {
      majorToggle.addEventListener('click', function () {
        ui.onlyMajor = !ui.onlyMajor;
        render();
      });
    }

    const openToggle = document.getElementById('rgr-toggle-open');
    if (openToggle) {
      openToggle.addEventListener('click', function () {
        ui.onlyOpen = !ui.onlyOpen;
        render();
      });
    }

    const sortBtn = document.getElementById('rgr-sort-btn');
    if (sortBtn) {
      sortBtn.addEventListener('click', function () {
        ui.sortBy = ui.sortBy === 'dday' ? 'month' : 'dday';
        render();
      });
    }

    // 5) 실시간 검색 (포커스 유지를 위해 리스트만 부분 갱신)
    const searchInput = document.getElementById('rgr-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        ui.query = searchInput.value;
        renderListOnly();
      });
    }

    const searchClear = document.getElementById('rgr-search-clear');
    if (searchClear) {
      searchClear.addEventListener('click', function () {
        ui.query = '';
        render();
        const inp = document.getElementById('rgr-search-input');
        if (inp) inp.focus();
      });
    }

    // 6) 리스트 카드 이벤트
    const listWrap = document.getElementById('rgr-list-wrap');
    if (listWrap) {
      bindListEvents(listWrap);
    }
  }

  /* ==========================================================================
     10. 초기화 & 모듈 등록 (window.RG.registerModule)
     ========================================================================== */
  function init() {
    if (ui.initialized) return;
    ui.initialized = true;

    injectStyles();
    loadLocalMeta();

    // 외부 모듈/유틸에서 대회 DB에 접근할 수 있도록 헬퍼 노출
    if (window.RG) {
      window.RG.races = {
        getAll: getAllRaces,
        getById: function (id) {
          return getAllRaces().find(function (r) { return r.id === id; }) || null;
        },
        sync: syncRaces,
        openGoalModal: openGoalModal,
        openCustomRaceModal: openCustomRaceModal
      };
    }

    // 다른 모듈에서 목표나 상태가 바뀌면 자동 재렌더링
    window.addEventListener('rg:goal-changed', function () {
      render();
    });
    window.addEventListener('rg:state-changed', function () {
      render();
    });
    window.addEventListener('rg:tab-changed', function (e) {
      const detail = (e && e.detail) || {};
      if (detail.tab === 'plan') {
        render();
      }
    });

    // 초기 진입 시 백그라운드로 로컬 최신 JSON 피드 조용히 동기화
    if (typeof fetch === 'function') {
      syncRaces(store.feedUrl, true);
    }
  }

  const moduleApi = {
    init: init,
    render: render
  };

  function register() {
    if (window.RG && typeof window.RG.registerModule === 'function') {
      window.RG.registerModule(MODULE_NAME, moduleApi);
      return true;
    }
    return false;
  }

  if (!register()) {
    document.addEventListener('DOMContentLoaded', function () {
      if (!register()) {
        init();
        render();
      }
    });
  }
})();
