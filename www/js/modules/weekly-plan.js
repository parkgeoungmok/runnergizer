/**
 * RUNNERGIZER — 주간 훈련 계획 & 주기화 엔진 (Worker 7: weekly-planner)
 *
 * 마운트 슬롯:
 *  - #slot-home-today-plan : 홈 화면 오늘의 훈련 1장 압축 카드
 *  - #slot-plan-weekly     : 플랜·대회 탭의 주간 플랜 메인 뷰
 *
 * 이벤트 연동:
 *  - 수신: rg:goal-changed, rg:workout-synced, rg:state-changed, rg:tab-changed
 *  - 발행: rg:plan-updated
 */
(function () {
  'use strict';

  var DAY_NAMES = ['월', '화', '수', '목', '금', '토', '일'];
  var ROADMAP_STEPS = [
    { key: 'base', label: '베이스', range: 'D-57+' },
    { key: 'build', label: '빌드업', range: 'D-29~56' },
    { key: 'peak', label: '특화', range: 'D-22~28' },
    { key: 'taper', label: '테이퍼링', range: 'D-8~21' },
    { key: 'race', label: 'D-Day', range: 'D-0~7' }
  ];

  var TYPE_META = {
    interval: { badge: '인터벌', color: '#EF4444', bg: 'rgba(239, 68, 68, 0.12)' },
    tempo:    { badge: '템포',   color: '#FC4C02', bg: 'rgba(252, 76, 2, 0.13)' },
    rp:       { badge: 'RP 특화', color: '#D97706', bg: 'rgba(217, 119, 6, 0.13)' },
    lsd:      { badge: 'LSD',    color: '#2563EB', bg: 'rgba(37, 99, 235, 0.12)' },
    easy:     { badge: '조깅',   color: '#10B981', bg: 'rgba(16, 185, 129, 0.12)' },
    shakeout: { badge: '셰이크아웃', color: '#06B6D4', bg: 'rgba(6, 182, 212, 0.13)' },
    race:     { badge: '대회일', color: '#FC4C02', bg: 'rgba(252, 76, 2, 0.18)' },
    rest:     { badge: '휴식',   color: '#64748B', bg: 'rgba(100, 116, 139, 0.12)' }
  };

  var uiState = {
    initialized: false,
    rendering: false,
    homeGuideOpen: false,
    expandedDayIdx: null,
    swapSourceIdx: null,
    showZonesPanel: false,
    calYear: new Date().getFullYear(),
    calMonth: new Date().getMonth(), // 0..11
    selectedCalDate: null
  };

  var boundSlots = new WeakSet();

  /* =========================================================================
   * 1. 날짜 · 포맷 · 파싱 유틸리티
   * ========================================================================= */

  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function toDateStr(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function getTodayDate() {
    var now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  function parseLocalDate(input) {
    if (!input) return null;
    if (input instanceof Date) {
      return isNaN(input.getTime())
        ? null
        : new Date(input.getFullYear(), input.getMonth(), input.getDate());
    }
    var m = String(input).match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) {
      return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    }
    var d = new Date(input);
    return isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function addDays(dateObj, days) {
    return new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate() + days);
  }

  // 월요일 = 0, 화 = 1, ..., 일 = 6
  function getMondayDayIdx(dateObj) {
    var jsDay = dateObj.getDay(); // 0=일, 1=월 ... 6=토
    return jsDay === 0 ? 6 : jsDay - 1;
  }

  function getWeekMonday(dateObj) {
    return addDays(dateObj, -getMondayDayIdx(dateObj));
  }

  function formatShortMD(dateStr) {
    var d = parseLocalDate(dateStr);
    if (!d) return '';
    return (d.getMonth() + 1) + '/' + pad2(d.getDate());
  }

  function formatPace(secPerKm) {
    if (!isFinite(secPerKm) || secPerKm <= 0) return "5'30\"/km";
    var total = Math.round(secPerKm);
    var min = Math.floor(total / 60);
    var sec = total % 60;
    return min + "'" + pad2(sec) + '"/km';
  }

  function formatPaceRange(fastSec, slowSec) {
    var f = Math.round(Math.min(fastSec, slowSec));
    var s = Math.round(Math.max(fastSec, slowSec));
    return Math.floor(f / 60) + "'" + pad2(f % 60) + '"~' + Math.floor(s / 60) + "'" + pad2(s % 60) + '"';
  }

  function roundHalf(val) {
    return Math.max(0, Math.round(val * 2) / 2);
  }

  function formatKm(val) {
    var n = Number(val) || 0;
    if (n === 0) return '0 km';
    return (Math.round(n * 10) % 10 === 0 ? n.toFixed(0) : n.toFixed(1)) + ' km';
  }

  /* =========================================================================
   * 2. 목표 대회 · 페이스 · 심박존 · D-Day 주기화 엔진
   * ========================================================================= */

  function parseGoalDistanceKm(goal) {
    if (!goal) return 42.195;
    if (typeof goal.distanceKm === 'number' && goal.distanceKm > 0) return goal.distanceKm;
    var raw = String(goal.distance || goal.category || goal.course || '풀').trim().toUpperCase();
    if (raw.indexOf('풀') !== -1 || raw.indexOf('FULL') !== -1 || raw === '42.195' || raw === '42K') return 42.195;
    if (raw.indexOf('하프') !== -1 || raw.indexOf('HALF') !== -1 || raw === '21.1' || raw === '21.0975' || raw === '21K') return 21.0975;
    if (raw.indexOf('10') !== -1) return 10;
    if (raw.indexOf('5') !== -1 && raw.indexOf('15') === -1 && raw.indexOf('25') === -1 && raw.indexOf('50') === -1) return 5;
    var num = parseFloat(raw.replace(/[^0-9.]/g, ''));
    return isFinite(num) && num >= 3 ? num : 42.195;
  }

  function getDistanceLabel(distKm) {
    if (distKm >= 40) return '풀코스(42.2K)';
    if (distKm >= 20) return '하프(21.1K)';
    if (distKm >= 9) return '10K';
    if (distKm >= 4) return '5K';
    return distKm + 'K';
  }

  function parseTargetTimeSec(goal, distKm) {
    var raw = goal && (goal.targetTime || goal.goalTime || goal.time);
    if (typeof raw === 'number' && raw > 60) return raw;
    if (typeof raw === 'string' && raw.trim()) {
      var s = raw.trim();
      // H:MM:SS or MM:SS
      var colonParts = s.split(':').map(function (p) { return parseInt(p, 10); });
      if (colonParts.length === 3 && colonParts.every(function (n) { return !isNaN(n); })) {
        return colonParts[0] * 3600 + colonParts[1] * 60 + colonParts[2];
      }
      if (colonParts.length === 2 && colonParts.every(function (n) { return !isNaN(n); })) {
        // 풀/하프인데 3:45 처럼 시간:분으로 입력한 경우 구분
        if (distKm >= 20 && colonParts[0] <= 7) {
          return colonParts[0] * 3600 + colonParts[1] * 60;
        }
        return colonParts[0] * 60 + colonParts[1];
      }
      // "3시간 45분" / "48분"
      var hMatch = s.match(/(\d+)\s*시간/);
      var mMatch = s.match(/(\d+)\s*분/);
      var sMatch = s.match(/(\d+)\s*초/);
      if (hMatch || mMatch || sMatch) {
        return (hMatch ? parseInt(hMatch[1], 10) * 3600 : 0) +
               (mMatch ? parseInt(mMatch[1], 10) * 60 : 0) +
               (sMatch ? parseInt(sMatch[1], 10) : 0);
      }
    }
    // 거리별 현실적인 기본 목표 기록
    if (distKm >= 40) return 3 * 3600 + 45 * 60; // 3:45:00
    if (distKm >= 20) return 1 * 3600 + 45 * 60; // 1:45:00
    if (distKm >= 9) return 48 * 60;             // 48:00
    return 23 * 60;                              // 23:00
  }

  function formatDuration(sec) {
    var total = Math.max(60, Math.round(sec));
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    if (h > 0) return h + ':' + pad2(m) + ':' + pad2(s);
    return m + ':' + pad2(s);
  }

  function getNormalizedGoal() {
    var state = (window.RG && window.RG.state) || {};
    var raw = state.primaryGoal || null;
    var today = getTodayDate();
    var fallbackDate = toDateStr(addDays(today, 42));
    var hasUserGoal = !!(raw && (raw.name || raw.raceName || raw.title || raw.date));

    var distKm = parseGoalDistanceKm(raw);
    var targetSec = parseTargetTimeSec(raw, distKm);
    var dateStr = (raw && (raw.date || raw.raceDate)) || fallbackDate;
    var goalDate = parseLocalDate(dateStr) || addDays(today, 42);
    var dDay = Math.round((goalDate.getTime() - today.getTime()) / 86400000);

    return {
      hasUserGoal: hasUserGoal,
      id: (raw && raw.id) || 'default-goal',
      name: (raw && (raw.name || raw.raceName || raw.title)) || '목표 마라톤 (대회 선택 필요)',
      date: toDateStr(goalDate),
      goalDate: goalDate,
      dDay: dDay,
      distKm: distKm,
      distLabel: getDistanceLabel(distKm),
      targetSec: targetSec,
      targetTime: formatDuration(targetSec)
    };
  }

  /**
   * D-Day 기반 과학적 주기화 단계 자동 판정
   * - D-57 이상: 기초 유산소 베이스기 (Zone 2 볼륨 확장)
   * - D-29 ~ D-56: 빌드업 & 역치 강화기 (템포런·인터벌·장거리 LSD 점진 증량)
   * - D-22 ~ D-28: 피크 특화기 (실전 레이스 페이스 RP 적응)
   * - D-15 ~ D-21: 테이퍼링 1단계 (볼륨 80%, 장거리 15km 이하 제한)
   * - D-8  ~ D-14: 테이퍼링 2단계 (볼륨 60%, 장거리 LSD 금지, RP 감각 유지)
   * - D-0  ~ D-7 : 레이스 위크 (볼륨 40%, 셰이크아웃 + 카보로딩 안내)
   */
  function getPeriodizationStage(dDay) {
    if (dDay >= 57) {
      return {
        id: 'base',
        name: '기초 유산소 베이스기',
        shortName: '베이스',
        roadmapIdx: 0,
        volumeRatio: 0.85,
        maxLongKm: 24,
        allowLSD: true,
        color: '#10B981',
        summary: 'Zone 2 유산소 모세혈관 확장 · 부상 없는 주행거리 기반 다지기'
      };
    }
    if (dDay >= 29) {
      return {
        id: 'build',
        name: '빌드업 & 역치 강화기',
        shortName: '빌드업',
        roadmapIdx: 1,
        volumeRatio: 1.00,
        maxLongKm: 30,
        allowLSD: true,
        color: '#FC4C02',
        summary: '템포런·인터벌·장거리 LSD 점진 증량 · 젖산 역치(LT) 끌어올리기'
      };
    }
    if (dDay >= 22) {
      return {
        id: 'peak',
        name: '피크 특화기',
        shortName: '특화',
        roadmapIdx: 2,
        volumeRatio: 1.05,
        maxLongKm: 32,
        allowLSD: true,
        color: '#D97706',
        summary: '실전 레이스 페이스(RP) 집중 적응 · 대회 페이스 감각 각인'
      };
    }
    if (dDay >= 15) {
      return {
        id: 'taper1',
        name: '테이퍼링 1단계',
        shortName: '테이퍼링',
        roadmapIdx: 3,
        volumeRatio: 0.80,
        maxLongKm: 15, // 필수 제한: 장거리 15km 이하
        allowLSD: true,
        color: '#2563EB',
        summary: '볼륨 80% 감량 · 장거리 15km 이하 제한 · 강도 유지 & 피로 해소 시작'
      };
    }
    if (dDay >= 8) {
      return {
        id: 'taper2',
        name: '테이퍼링 2단계',
        shortName: '테이퍼링',
        roadmapIdx: 3,
        volumeRatio: 0.60,
        maxLongKm: 10,
        allowLSD: false, // 필수 제한: 장거리 LSD 금지
        color: '#7C3AED',
        summary: '볼륨 60% 감량 · 장거리 LSD 금지 · 짧은 RP 자극으로 레이스 감각 유지'
      };
    }
    if (dDay >= 0) {
      return {
        id: 'raceweek',
        name: '레이스 위크',
        shortName: 'D-Day',
        roadmapIdx: 4,
        volumeRatio: 0.40,
        maxLongKm: 6,
        allowLSD: false,
        color: '#FC4C02',
        summary: '볼륨 40% 초경량 · 셰이크아웃 러닝 + 카보로딩으로 에너지 100% 충전'
      };
    }
    return {
      id: 'recovery',
      name: '리커버리 회복기',
      shortName: '베이스',
      roadmapIdx: 0,
      volumeRatio: 0.55,
      maxLongKm: 12,
      allowLSD: false,
      color: '#06B6D4',
      summary: '완주 후 근섬유 회복 우선 · 가벼운 Zone 1~2 회복 조깅 & 다음 목표 설정'
    };
  }

  /**
   * 목표 기록 기반 5대 과학적 훈련 페이스 자동 산출 (Riegel + Daniels VDOT 근사)
   */
  function computeTrainingPaces(goal) {
    var distKm = goal.distKm;
    var targetSec = goal.targetSec;
    var racePaceSec = targetSec / distKm;

    // Riegel 공식으로 등가 마라톤 시간/페이스 산출
    var eqMarathonSec = targetSec * Math.pow(42.195 / distKm, 1.06);
    var mpSec = eqMarathonSec / 42.195;

    // 과도한 입력에 대한 안전 클램프 (2'45" ~ 9'00"/km)
    mpSec = Math.max(165, Math.min(540, mpSec));
    racePaceSec = Math.max(155, Math.min(540, racePaceSec));

    var ltSec = mpSec * 0.935;       // 젖산 역치 (Threshold LT)
    var intSec = ltSec * 0.915;      // VO2max 인터벌
    var easyFast = mpSec * 1.12;
    var easySlow = mpSec * 1.18;
    var lsdFast = mpSec * 1.09;
    var lsdSlow = mpSec * 1.15;

    return {
      rpSec: racePaceSec,
      mpSec: mpSec,
      ltSec: ltSec,
      intSec: intSec,
      easySec: (easyFast + easySlow) / 2,
      lsdSec: (lsdFast + lsdSlow) / 2,
      rp: formatPace(racePaceSec),
      mp: formatPace(mpSec),
      lt: formatPace(ltSec),
      interval: formatPace(intSec),
      easy: formatPaceRange(easyFast, easySlow) + '/km',
      lsd: formatPaceRange(lsdFast, lsdSlow) + '/km',
      shakeout: formatPaceRange(easySlow, easySlow + 20) + '/km'
    };
  }

  /**
   * 나이 기반 5대 심박존 (Z1~Z5) 자동 산출
   */
  function computeHeartRateZones() {
    var profile = (window.RG && window.RG.state && window.RG.state.profile) || {};
    var rawAge = Number(profile.age);
    var age = (isFinite(rawAge) && rawAge >= 12 && rawAge <= 90) ? Math.round(rawAge) : 35;
    var maxHR = Math.max(130, Math.round(220 - age));

    return {
      age: age,
      maxHR: maxHR,
      Z1: { code: 'Z1', name: '회복',     min: Math.round(maxHR * 0.50), max: Math.round(maxHR * 0.60), color: '#64748B' },
      Z2: { code: 'Z2', name: '유산소',   min: Math.round(maxHR * 0.60), max: Math.round(maxHR * 0.70), color: '#10B981' },
      Z3: { code: 'Z3', name: '템포/RP',  min: Math.round(maxHR * 0.70), max: Math.round(maxHR * 0.80), color: '#D97706' },
      Z4: { code: 'Z4', name: '역치(LT)', min: Math.round(maxHR * 0.80), max: Math.round(maxHR * 0.90), color: '#FC4C02' },
      Z5: { code: 'Z5', name: 'VO2max',  min: Math.round(maxHR * 0.90), max: maxHR,                       color: '#EF4444' }
    };
  }

  function hrText(zones, code) {
    var z = zones[code] || zones.Z2;
    return z.min + '~' + z.max + ' bpm';
  }

  /* =========================================================================
   * 3. 주간 플랜 생성기 (주기화 단계 × 빈도 3~6회 × 종목 거리)
   * ========================================================================= */

  function getBaseWeeklyKm(distKm, freq) {
    var table;
    if (distKm >= 40) {
      table = { 3: 38, 4: 48, 5: 58, 6: 68 };
    } else if (distKm >= 20) {
      table = { 3: 28, 4: 36, 5: 44, 6: 52 };
    } else if (distKm >= 9) {
      table = { 3: 20, 4: 27, 5: 34, 6: 40 };
    } else {
      table = { 3: 16, 4: 22, 5: 28, 6: 34 };
    }
    return table[freq] || table[4];
  }

  // 요일별 역할 배치 (월=0, 화=1, 수=2, 목=3, 금=4, 토=5, 일=6)
  function getWeeklySlotsPattern(stageId, freq) {
    var f = Math.max(3, Math.min(6, Number(freq) || 4));
    var patterns = {
      base: {
        3: ['rest', 'easy', 'rest', 'easy_stride', 'rest', 'rest', 'lsd'],
        4: ['rest', 'easy', 'rest', 'easy_stride', 'rest', 'easy_short', 'lsd'],
        5: ['rest', 'easy', 'easy_short', 'easy_stride', 'rest', 'easy_short', 'lsd'],
        6: ['easy_rec', 'easy', 'easy_short', 'easy_stride', 'rest', 'easy', 'lsd']
      },
      build: {
        3: ['rest', 'interval', 'rest', 'tempo', 'rest', 'rest', 'lsd'],
        4: ['rest', 'interval', 'rest', 'tempo', 'rest', 'easy_short', 'lsd'],
        5: ['rest', 'interval', 'easy_short', 'tempo', 'rest', 'easy_short', 'lsd'],
        6: ['easy_rec', 'interval', 'easy_short', 'tempo', 'rest', 'easy', 'lsd']
      },
      peak: {
        3: ['rest', 'tempo', 'rest', 'rp', 'rest', 'rest', 'lsd_rp'],
        4: ['rest', 'interval_short', 'rest', 'rp', 'rest', 'easy_short', 'lsd_rp'],
        5: ['rest', 'interval_short', 'easy_short', 'rp', 'rest', 'easy_short', 'lsd_rp'],
        6: ['easy_rec', 'interval_short', 'easy_short', 'rp', 'rest', 'easy', 'lsd_rp']
      },
      taper1: {
        3: ['rest', 'tempo_short', 'rest', 'rp_short', 'rest', 'rest', 'lsd_cap15'],
        4: ['rest', 'tempo_short', 'rest', 'rp_short', 'rest', 'easy_short', 'lsd_cap15'],
        5: ['rest', 'tempo_short', 'easy_short', 'rp_short', 'rest', 'easy_short', 'lsd_cap15'],
        6: ['easy_rec', 'tempo_short', 'easy_short', 'rp_short', 'rest', 'easy_short', 'lsd_cap15']
      },
      taper2: {
        3: ['rest', 'rp_sharp', 'rest', 'easy_stride', 'rest', 'rest', 'rp_feel'],
        4: ['rest', 'rp_sharp', 'rest', 'easy_stride', 'rest', 'easy_short', 'rp_feel'],
        5: ['rest', 'rp_sharp', 'easy_short', 'easy_stride', 'rest', 'easy_short', 'rp_feel'],
        6: ['easy_rec', 'rp_sharp', 'easy_short', 'easy_stride', 'rest', 'easy_short', 'rp_feel']
      },
      raceweek: {
        3: ['rest', 'rp_mini', 'rest', 'shakeout', 'rest', 'shakeout_pre', 'rest'],
        4: ['rest', 'rp_mini', 'rest', 'shakeout', 'rest', 'shakeout_pre', 'easy_rec'],
        5: ['easy_rec', 'rp_mini', 'rest', 'shakeout', 'rest', 'shakeout_pre', 'easy_rec'],
        6: ['easy_rec', 'rp_mini', 'easy_rec', 'shakeout', 'rest', 'shakeout_pre', 'easy_rec']
      },
      recovery: {
        3: ['rest', 'easy_rec', 'rest', 'easy_short', 'rest', 'rest', 'easy'],
        4: ['rest', 'easy_rec', 'rest', 'easy_short', 'rest', 'easy_rec', 'easy'],
        5: ['rest', 'easy_rec', 'easy_rec', 'easy_short', 'rest', 'easy_rec', 'easy'],
        6: ['easy_rec', 'easy_rec', 'easy_short', 'easy_short', 'rest', 'easy_rec', 'easy']
      }
    };
    var map = patterns[stageId] || patterns.build;
    return (map[f] || map[4]).slice();
  }

  function getRoleWeight(role) {
    var w = {
      rest: 0,
      easy_rec: 0.70,
      easy_short: 0.85,
      easy: 1.05,
      easy_stride: 1.05,
      interval: 1.05,
      interval_short: 0.95,
      tempo: 1.15,
      tempo_short: 0.95,
      rp: 1.25,
      rp_short: 1.00,
      rp_sharp: 0.90,
      rp_feel: 1.20,
      rp_mini: 1.05,
      shakeout: 0.85,
      shakeout_pre: 0.65,
      lsd: 1.95,
      lsd_rp: 2.05,
      lsd_cap15: 1.45
    };
    return w[role] != null ? w[role] : 1.0;
  }

  function buildSessionFromRole(role, km, paces, zones, stage, goal) {
    var dist = roundHalf(km);
    if (role !== 'rest' && dist < 3) dist = 3;

    // 테이퍼링 1단계 장거리 15km 이하 엄격 제한
    if (stage.id === 'taper1' && (role === 'lsd_cap15' || role === 'lsd')) {
      dist = Math.min(dist, 15);
    }
    // 테이퍼링 2단계 장거리 LSD 금지 & 단일 세션 10km 이하 제한
    if (stage.id === 'taper2' && role !== 'rest') {
      dist = Math.min(dist, 10);
    }
    // 레이스 위크 경량 제한
    if (stage.id === 'raceweek' && role !== 'rest' && role !== 'race') {
      dist = Math.min(dist, 6);
    }

    switch (role) {
      case 'rest':
        return {
          type: 'rest',
          badge: TYPE_META.rest.badge,
          title: '완전 휴식 & 회복',
          distanceKm: 0,
          paceText: '휴식',
          hrZone: 'Z1',
          hrRange: hrText(zones, 'Z1'),
          guide: {
            warmup: '폼롤러·발목·고관절 가동성 풀기 10분',
            main: '러닝 휴무 — 근섬유 회복 & 20~30분 가벼운 산책 권장',
            cooldown: '충분한 수분·단백질 섭취 및 7시간 이상 숙면'
          }
        };

      case 'easy_rec':
        return {
          type: 'easy',
          badge: TYPE_META.easy.badge,
          title: '회복 조깅 (Recovery)',
          distanceKm: dist,
          paceText: paces.shakeout,
          hrZone: 'Z1',
          hrRange: hrText(zones, 'Z1'),
          guide: {
            warmup: '가벼운 걷기 3분 + 동적 스트레칭 5분',
            main: dist + 'km 매우 편안하게 대화 가능한 속도로 회복 조깅 (Z1~Z2)',
            cooldown: '걷기 3분 + 종아리·허벅지 정적 스트레칭 5분'
          }
        };

      case 'easy_short':
      case 'easy':
        return {
          type: 'easy',
          badge: TYPE_META.easy.badge,
          title: 'Zone 2 유산소 조깅',
          distanceKm: dist,
          paceText: paces.easy,
          hrZone: 'Z2',
          hrRange: hrText(zones, 'Z2'),
          guide: {
            warmup: '관절 풀기 5분 + 첫 1km는 천천히 심박 올리기',
            main: dist + 'km 동안 ' + paces.easy + ' 유지, 심박 Z2(' + hrText(zones, 'Z2') + ') 집중',
            cooldown: '마지막 500m 감속 걷기 + 하체 스트레칭 5분'
          }
        };

      case 'easy_stride':
        return {
          type: 'easy',
          badge: TYPE_META.easy.badge,
          title: '이지런 + 질주(Strides) 4회',
          distanceKm: dist,
          paceText: paces.easy,
          hrZone: 'Z2',
          hrRange: hrText(zones, 'Z2'),
          guide: {
            warmup: '동적 스트레칭 5분 + 편안한 조깅 1km',
            main: dist + 'km Z2 조깅 후 마지막에 100m 경쾌한 질주 × 4회 (회복 걷기 1분)',
            cooldown: '천천히 걷기 3분 + 햄스트링·둔근 스트레칭'
          }
        };

      case 'interval':
      case 'interval_short': {
        var reps = role === 'interval_short' ? 4 : Math.max(4, Math.min(7, Math.round((dist - 3) / 1.2)));
        return {
          type: 'interval',
          badge: TYPE_META.interval.badge,
          title: 'VO2max 인터벌 (1km × ' + reps + ')',
          distanceKm: dist,
          paceText: paces.interval,
          hrZone: 'Z5',
          hrRange: hrText(zones, 'Z5'),
          guide: {
            warmup: '조깅 2km + 질주 80m 2회로 심박·근육 예열',
            main: '1km × ' + reps + '회 @ ' + paces.interval + ' (세트 사이 400m 천천히 조깅 회복)',
            cooldown: '회복 조깅 1km + 호흡 안정 및 종아리 스트레칭'
          }
        };
      }

      case 'tempo':
      case 'tempo_short': {
        var tempoCore = Math.max(3, roundHalf(dist - 3));
        return {
          type: 'tempo',
          badge: TYPE_META.tempo.badge,
          title: '젖산 역치(LT) 템포런',
          distanceKm: dist,
          paceText: paces.lt,
          hrZone: 'Z4',
          hrRange: hrText(zones, 'Z4'),
          guide: {
            warmup: '동적 스트레칭 5분 + 이지 조깅 2km (Z2)',
            main: tempoCore + 'km 연속 ' + paces.lt + ' 일정 유지 (말이 끊길 정도의 리듬감, Z4)',
            cooldown: '쿨다운 조깅 1km + 하체 스트레칭 5분'
          }
        };
      }

      case 'rp':
      case 'rp_short':
      case 'rp_sharp':
      case 'rp_feel':
      case 'rp_mini': {
        var rpCore = role === 'rp_mini'
          ? 2
          : Math.max(3, roundHalf(dist - 2));
        var labelMap = {
          rp: '실전 레이스 페이스(RP) 특화',
          rp_short: '테이퍼 RP 리듬 유지런',
          rp_sharp: 'RP 감각 자극런 (테이퍼 2단계)',
          rp_feel: '주말 RP 감각 유지 (LSD 대체)',
          rp_mini: '레이스 위크 RP 2km 리허설'
        };
        return {
          type: 'rp',
          badge: TYPE_META.rp.badge,
          title: labelMap[role] || '실전 RP 특화런',
          distanceKm: dist,
          paceText: paces.rp,
          hrZone: 'Z3',
          hrRange: hrText(zones, 'Z3'),
          guide: {
            warmup: '이지 조깅 1.5km + 가벼운 발목 탄성 드릴',
            main: rpCore + 'km를 목표 대회 페이스 ' + paces.rp + '로 정확히 크루징 (오버페이스 금지)',
            cooldown: '천천히 조깅 1km + 호흡 정리 및 수분 보충'
          }
        };
      }

      case 'lsd':
      case 'lsd_rp':
      case 'lsd_cap15': {
        var isCap15 = role === 'lsd_cap15';
        var isPeakRp = role === 'lsd_rp';
        var title = isCap15
          ? '테이퍼 1단계 미들 롱런 (15km↓)'
          : (isPeakRp ? '피크 장거리 LSD + 후반 RP' : '주말 유산소 장거리 LSD');
        var mainDesc = isPeakRp
          ? roundHalf(dist * 0.7) + 'km ' + paces.lsd + ' 후 마지막 ' + roundHalf(dist * 0.3) + 'km ' + paces.rp + ' 마무리'
          : dist + 'km 동안 ' + paces.lsd + ' 일정 유지 (중간 급수·에너지젤 실전 테스트)';
        return {
          type: 'lsd',
          badge: TYPE_META.lsd.badge,
          title: title,
          distanceKm: dist,
          paceText: isPeakRp ? paces.lsd + ' → ' + paces.rp : paces.lsd,
          hrZone: 'Z2',
          hrRange: hrText(zones, 'Z2'),
          guide: {
            warmup: '출발 전 탄수화물 가볍게 섭취 + 첫 2km는 느리게 워밍업',
            main: mainDesc,
            cooldown: '걷기 5분 + 전해질·탄수화물 즉시 보충 & 냉찜질'
          }
        };
      }

      case 'shakeout':
      case 'shakeout_pre':
        return {
          type: 'shakeout',
          badge: TYPE_META.shakeout.badge,
          title: role === 'shakeout_pre' ? '대회 직전 셰이크아웃 + 카보로딩' : '레이스 위크 셰이크아웃 조깅',
          distanceKm: dist,
          paceText: paces.shakeout,
          hrZone: 'Z1',
          hrRange: hrText(zones, 'Z1'),
          guide: {
            warmup: '가벼운 관절 풀기 5분 (땀만 살짝 날 정도)',
            main: dist + 'km 초경량 조깅 + 마지막 80m 가벼운 질주 2회로 다리 긴장 풀기',
            cooldown: '정적 스트레칭 금지, 가볍게 털고 탄수화물·수분 집중 충전!'
          }
        };

      case 'race':
        return {
          type: 'race',
          badge: TYPE_META.race.badge,
          title: goal.name + ' 실전 레이스!',
          distanceKm: roundHalf(goal.distKm),
          paceText: paces.rp,
          hrZone: 'Z3',
          hrRange: hrText(zones, 'Z3'),
          guide: {
            warmup: '출발 3시간 전 탄수화물 식사 + 출발 20분 전 가벼운 조깅 5분',
            main: '전반 ' + paces.rp + ' 침착하게 유지 (초반 오버페이스 주의) · 5km마다 급수',
            cooldown: '결승선 통과 후 10분 걷기 + 전해질·단백질 회복식!'
          }
        };

      default:
        return buildSessionFromRole('easy', dist, paces, zones, stage, goal);
    }
  }

  /* -------------------------------------------------------------------------
   * 하루 2회(오전·오후) 훈련 — 더블 세션
   * 원칙: 2회 훈련 날 = 본훈련 1개 + 짧은 회복 조깅 1개 (강도 높은 훈련 2개 금지)
   *       LSD 날 · LSD 전날 · 휴식일 · 대회일/전날은 1회만
   *       테이퍼 2단계 · 레이스 위크는 회복 우선으로 2회 훈련 자동 중단
   * ------------------------------------------------------------------------- */
  function getDoublePrefs() {
    var st = (window.RG && window.RG.state) || null;
    var p = st && st.weeklyPlanPrefs;
    if (!p || typeof p !== 'object') {
      p = { doubleDays: [], mainTime: 'pm' };
      if (st) st.weeklyPlanPrefs = p;
    }
    if (!Array.isArray(p.doubleDays)) p.doubleDays = [];
    if (p.mainTime !== 'am' && p.mainTime !== 'pm') p.mainTime = 'pm';
    return p;
  }

  function getDoubleBlockReason(plan, idx, stage) {
    if (stage && (stage.id === 'taper2' || stage.id === 'raceweek')) {
      return '테이퍼 후반·대회 주간은 회복을 위해 1회만 훈련해요';
    }
    var day = plan.days[idx];
    if (!day) return '선택할 수 없어요';
    if (day.type === 'rest') return '휴식일이에요';
    if (day.type === 'race') return '대회일이에요';
    if (day.type === 'lsd') return '장거리(LSD) 날은 1회로 집중해요';
    if (day.type === 'shakeout') return '대회 직전 조정 훈련은 1회만 해요';
    var next = plan.days[idx + 1];
    if (next && (next.type === 'lsd' || next.type === 'race')) {
      return '다음 날 ' + (next.type === 'race' ? '대회' : '장거리') + '가 있어 다리를 아껴요';
    }
    return '';
  }

  function buildSecondSession(day, km, paces, zones, slot) {
    var isQuality = day.type === 'interval' || day.type === 'tempo' || day.type === 'rp';
    var slotName = slot === 'am' ? '오전' : '오후';
    return {
      slot: slot,
      type: 'easy',
      badge: '회복조깅',
      title: slotName + ' 회복 조깅',
      distanceKm: km,
      paceText: paces.shakeout,
      hrZone: 'Z1',
      hrRange: hrText(zones, 'Z1'),
      guide: {
        warmup: '첫 1km는 걷듯이 천천히 몸 깨우기',
        main: km + 'km 대화 가능한 속도(Z1) · ' + (isQuality ? '포인트 훈련 피로가 남지 않게 가볍게만' : '거리 채우기용, 페이스 욕심 금지'),
        cooldown: '두 훈련 사이 6시간 이상 간격 · 사이에 탄수화물+단백질 식사'
      }
    };
  }

  function applyDoubleSessions(plan) {
    if (!plan || !Array.isArray(plan.days)) return plan;
    var prefs = getDoublePrefs();
    var goal = getNormalizedGoal();
    var stage = getPeriodizationStage(goal.dDay);
    var paces = computeTrainingPaces(goal);
    var zones = computeHeartRateZones();
    var singleKm = 0;
    for (var i = 0; i < plan.days.length; i++) singleKm += Number(plan.days[i].distanceKm) || 0;
    var secondKm = roundHalf(Math.max(3, Math.min(7, singleKm * 0.08)));
    if (stage.id === 'taper1' || stage.id === 'recovery') secondKm = Math.min(secondKm, 4);
    var secondSlot = prefs.mainTime === 'pm' ? 'am' : 'pm';

    var total = 0;
    for (var d = 0; d < plan.days.length; d++) {
      var day = plan.days[d];
      var wants = prefs.doubleDays.indexOf(d) !== -1;
      var blocked = getDoubleBlockReason(plan, d, stage);
      if (wants && !blocked) {
        day.double = true;
        day.mainSlot = prefs.mainTime;
        day.second = buildSecondSession(day, secondKm, paces, zones, secondSlot);
      } else {
        day.double = false;
        delete day.mainSlot;
        delete day.second;
      }
      day.totalKm = roundHalf((Number(day.distanceKm) || 0) + (day.second ? day.second.distanceKm : 0));
      total += day.totalKm;
    }
    plan.targetKm = roundHalf(total);
    return plan;
  }

  function toggleDoubleDay(dayIdx) {
    var plan = ensureWeeklyPlan(false);
    var stage = getPeriodizationStage(getNormalizedGoal().dDay);
    var prefs = getDoublePrefs();
    var pos = prefs.doubleDays.indexOf(dayIdx);
    if (pos === -1) {
      var reason = getDoubleBlockReason(plan, dayIdx, stage);
      if (reason) {
        toast(DAY_NAMES[dayIdx] + '요일: ' + reason);
        return;
      }
      prefs.doubleDays.push(dayIdx);
      prefs.doubleDays.sort();
      toast(DAY_NAMES[dayIdx] + '요일을 오전·오후 2회 훈련으로 바꿨어요');
    } else {
      prefs.doubleDays.splice(pos, 1);
      toast(DAY_NAMES[dayIdx] + '요일을 1회 훈련으로 바꿨어요');
    }
    applyDoubleSessions(plan);
    if (window.RG && typeof window.RG.save === 'function') window.RG.save(true);
    emitPlanUpdated('double-change');
    render();
  }

  function setMainTime(t) {
    if (t !== 'am' && t !== 'pm') return;
    var prefs = getDoublePrefs();
    prefs.mainTime = t;
    var plan = ensureWeeklyPlan(false);
    applyDoubleSessions(plan);
    if (window.RG && typeof window.RG.save === 'function') window.RG.save(true);
    emitPlanUpdated('double-change');
    render();
  }

  function slotLabel(slot) {
    return slot === 'am' ? '🌅 오전' : '🌙 오후';
  }

  function makeGoalSignature(goal, stage, freq) {
    return [goal.id, goal.name, goal.date, goal.distKm, goal.targetTime, stage.id, freq].join('|');
  }

  function generateWeeklyPlan(freqOverride) {
    var state = (window.RG && window.RG.state) || {};
    var prev = state.weeklyPlan || {};
    var defaultFreq = (state.profile && state.profile.runDaysPerWeek) || 4;
    var freq = Number(freqOverride || prev.frequency || defaultFreq);
    if (!isFinite(freq) || freq < 3 || freq > 6) freq = 4;

    var goal = getNormalizedGoal();
    var stage = getPeriodizationStage(goal.dDay);
    var paces = computeTrainingPaces(goal);
    var zones = computeHeartRateZones();

    var today = getTodayDate();
    var monday = getWeekMonday(today);
    var weekStartStr = toDateStr(monday);

    var baseKm = getBaseWeeklyKm(goal.distKm, freq);
    var targetWeeklyKm = roundHalf(baseKm * stage.volumeRatio);

    var roles = getWeeklySlotsPattern(stage.id, freq);

    // 레이스 위크(D-0~D-7)이고 실제 대회 날짜가 이번 주(월~일)에 포함되면 해당 요일을 대회일로 지정
    var raceDayIdx = -1;
    for (var i = 0; i < 7; i++) {
      if (toDateStr(addDays(monday, i)) === goal.date) {
        raceDayIdx = i;
        break;
      }
    }
    if (stage.id === 'raceweek' && raceDayIdx !== -1) {
      roles[raceDayIdx] = 'race';
      if (raceDayIdx > 0) {
        roles[raceDayIdx - 1] = 'shakeout_pre';
      }
      // 대회 이후 요일은 회복 휴식
      for (var after = raceDayIdx + 1; after < 7; after++) {
        roles[after] = 'rest';
      }
    }

    // 비대회 훈련 요일의 가중치 합 계산
    var totalWeight = 0;
    for (var wIdx = 0; wIdx < 7; wIdx++) {
      if (roles[wIdx] !== 'rest' && roles[wIdx] !== 'race') {
        totalWeight += getRoleWeight(roles[wIdx]);
      }
    }

    var workoutsMap = getWorkoutsByDateMap();
    var completedDates = Object.assign({}, prev.completedDates || {});
    var days = [];
    var sumTargetKm = 0;

    for (var dIdx = 0; dIdx < 7; dIdx++) {
      var dateObj = addDays(monday, dIdx);
      var dateStr = toDateStr(dateObj);
      var role = roles[dIdx];
      var plannedKm = 0;
      if (role === 'race') {
        plannedKm = roundHalf(goal.distKm);
      } else if (role !== 'rest' && totalWeight > 0) {
        plannedKm = targetWeeklyKm * (getRoleWeight(role) / totalWeight);
      }

      var session = buildSessionFromRole(role, plannedKm, paces, zones, stage, goal);
      var syncedDist = workoutsMap[dateStr] ? workoutsMap[dateStr].km : 0;
      var wasCompleted = !!(completedDates[dateStr] || syncedDist > 0);

      days.push({
        dayIdx: dIdx,
        date: dateStr,
        role: role,
        type: session.type,
        badge: session.badge,
        title: session.title,
        distanceKm: session.distanceKm,
        paceText: session.paceText,
        hrZone: session.hrZone,
        hrRange: session.hrRange,
        guide: session.guide,
        completed: wasCompleted,
        completedKm: syncedDist > 0 ? syncedDist : (wasCompleted ? session.distanceKm : 0)
      });

      sumTargetKm += session.distanceKm;
    }

    var plan = {
      frequency: freq,
      weekStart: weekStartStr,
      goalSignature: makeGoalSignature(goal, stage, freq),
      stageId: stage.id,
      dDay: goal.dDay,
      targetKm: roundHalf(sumTargetKm),
      days: days,
      completedDates: completedDates,
      generatedAt: new Date().toISOString()
    };
    applyDoubleSessions(plan);

    if (window.RG && window.RG.state) {
      window.RG.state.weeklyPlan = plan;
      if (typeof window.RG.save === 'function') {
        window.RG.save(true);
      }
    }
    return plan;
  }

  function ensureWeeklyPlan(forceRegenerate) {
    var state = (window.RG && window.RG.state) || {};
    var plan = state.weeklyPlan;
    var goal = getNormalizedGoal();
    var stage = getPeriodizationStage(goal.dDay);
    var todayWeekStart = toDateStr(getWeekMonday(getTodayDate()));

    var needsRegen =
      forceRegenerate ||
      !plan ||
      !Array.isArray(plan.days) ||
      plan.days.length !== 7 ||
      plan.weekStart !== todayWeekStart ||
      plan.goalSignature !== makeGoalSignature(goal, stage, plan.frequency || 4);

    if (needsRegen) {
      plan = generateWeeklyPlan(plan && plan.frequency);
    } else {
      // 실제 동기화된 운동 기록과 이번 주 완료 상태 동기화
      syncPlanWithWorkouts(plan);
    }
    return plan;
  }

  /* =========================================================================
   * 4. 운동 기록 연동 · 주간 충전율 계산
   * ========================================================================= */

  function extractWorkoutDateStr(w) {
    if (!w) return null;
    var raw = w.date || w.startDate || w.startTime || w.createdAt;
    var d = parseLocalDate(raw);
    return d ? toDateStr(d) : null;
  }

  function extractWorkoutKm(w) {
    if (!w) return 0;
    var val = Number(w.distance != null ? w.distance : (w.distanceKm != null ? w.distanceKm : 0));
    return isFinite(val) && val > 0 ? val : 0;
  }

  function getWorkoutsByDateMap() {
    var map = {};
    var workouts = (window.RG && window.RG.state && Array.isArray(window.RG.state.workouts))
      ? window.RG.state.workouts
      : [];
    for (var i = 0; i < workouts.length; i++) {
      var w = workouts[i];
      var ds = extractWorkoutDateStr(w);
      if (!ds) continue;
      var km = extractWorkoutKm(w);
      if (!map[ds]) {
        map[ds] = { km: 0, count: 0, title: w.title || w.name || '러닝 기록' };
      }
      map[ds].km = Math.round((map[ds].km + km) * 100) / 100;
      map[ds].count += 1;
    }
    return map;
  }

  function syncPlanWithWorkouts(plan) {
    if (!plan || !Array.isArray(plan.days)) return;
    var wMap = getWorkoutsByDateMap();
    if (!plan.completedDates) plan.completedDates = {};
    var changed = false;

    for (var i = 0; i < plan.days.length; i++) {
      var day = plan.days[i];
      if (day.manualUnchecked) continue;
      if (wMap[day.date] && wMap[day.date].km > 0) {
        if (!day.completed || day.completedKm !== wMap[day.date].km) {
          day.completed = true;
          day.completedKm = wMap[day.date].km;
          plan.completedDates[day.date] = { km: wMap[day.date].km, title: day.title };
          changed = true;
        }
      }
    }
    if (changed && window.RG && typeof window.RG.save === 'function') {
      window.RG.save(true);
    }
  }

  function computeWeeklyCharge(plan) {
    var targetKm = 0;
    var completedKm = 0;
    var doneSessions = 0;
    var totalSessions = 0;
    var wMap = getWorkoutsByDateMap();

    for (var i = 0; i < plan.days.length; i++) {
      var d = plan.days[i];
      var dayTarget = Number(d.totalKm != null ? d.totalKm : d.distanceKm) || 0;
      var sessCount = d.type === 'rest' ? 0 : (d.second ? 2 : 1);
      targetKm += dayTarget;
      totalSessions += sessCount;

      var realKm = (!d.manualUnchecked && wMap[d.date]) ? wMap[d.date].km : 0;
      if (realKm > 0) {
        completedKm += realKm;
        doneSessions += Math.min(sessCount, Math.max(1, wMap[d.date].count || 1));
      } else if (d.completed) {
        completedKm += Number(d.completedKm || dayTarget) || 0;
        doneSessions += sessCount;
      }
    }

    targetKm = Math.round(targetKm * 10) / 10;
    completedKm = Math.round(completedKm * 10) / 10;
    var rawPct = targetKm > 0 ? Math.round((completedKm / targetKm) * 100) : 0;
    var barPct = Math.min(100, Math.max(0, rawPct));

    return {
      targetKm: targetKm,
      completedKm: completedKm,
      pct: rawPct,
      barPct: barPct,
      doneSessions: doneSessions,
      totalSessions: totalSessions
    };
  }

  /* =========================================================================
   * 5. 인터랙션 액션 (완료 체크 / 요일 맞교환 / 빈도 변경 / 자동 생성)
   * ========================================================================= */

  function emitPlanUpdated(reason) {
    try {
      window.dispatchEvent(new CustomEvent('rg:plan-updated', {
        detail: { reason: reason || 'updated', plan: window.RG && window.RG.state && window.RG.state.weeklyPlan }
      }));
    } catch (e) { /* noop */ }
  }

  function toast(msg) {
    if (window.RG && typeof window.RG.toast === 'function') {
      window.RG.toast(msg);
    }
  }

  function toggleDayComplete(dayIdx) {
    var plan = ensureWeeklyPlan(false);
    var day = plan.days[dayIdx];
    if (!day) return;

    day.completed = !day.completed;
    day.manualUnchecked = !day.completed;
    if (!plan.completedDates) plan.completedDates = {};

    if (day.completed) {
      day.completedKm = day.completedKm > 0 ? day.completedKm : (day.totalKm || day.distanceKm);
      plan.completedDates[day.date] = { km: day.completedKm, title: day.title };
      toast('⚡ ' + DAY_NAMES[dayIdx] + '요일 [' + day.title + '] 완료! 에너지 충전 중');
    } else {
      day.completedKm = 0;
      delete plan.completedDates[day.date];
      toast(DAY_NAMES[dayIdx] + '요일 완료 체크 해제');
    }

    if (window.RG && typeof window.RG.save === 'function') {
      window.RG.save(true);
    }
    emitPlanUpdated('toggle-complete');
    render();
  }

  function swapDays(idxA, idxB) {
    if (idxA === idxB || idxA < 0 || idxB < 0 || idxA > 6 || idxB > 6) {
      uiState.swapSourceIdx = null;
      render();
      return;
    }
    var plan = ensureWeeklyPlan(false);
    var a = plan.days[idxA];
    var b = plan.days[idxB];
    if (!a || !b) return;

    var fields = ['role', 'type', 'badge', 'title', 'distanceKm', 'paceText', 'hrZone', 'hrRange', 'guide', 'completed', 'completedKm'];
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i];
      var tmp = a[f];
      a[f] = b[f];
      b[f] = tmp;
    }

    uiState.swapSourceIdx = null;
    applyDoubleSessions(plan);
    if (window.RG && typeof window.RG.save === 'function') {
      window.RG.save(true);
    }
    emitPlanUpdated('swap-days');
    toast('⇄ ' + DAY_NAMES[idxA] + '요일 ↔ ' + DAY_NAMES[idxB] + '요일 일정이 맞교환되었습니다');
    render();
  }

  function setFrequency(freq) {
    var f = Number(freq);
    if (f < 3 || f > 6) return;
    uiState.swapSourceIdx = null;
    generateWeeklyPlan(f);
    emitPlanUpdated('frequency-change');
    toast('주 ' + f + '회 스케줄로 재구성했습니다');
    render();
  }

  function autoGeneratePlan() {
    var plan = (window.RG && window.RG.state && window.RG.state.weeklyPlan) || {};
    var goal = getNormalizedGoal();
    var stage = getPeriodizationStage(goal.dDay);
    uiState.swapSourceIdx = null;
    generateWeeklyPlan(plan.frequency || 4);
    emitPlanUpdated('ai-generate');
    var dLabel = goal.dDay >= 0 ? 'D-' + goal.dDay : 'D+' + Math.abs(goal.dDay);
    toast('⚡ ' + dLabel + ' ' + stage.name + ' AI 주간 플랜 생성 완료!');
    render();
  }

  function handleWorkoutSynced(detail) {
    var plan = ensureWeeklyPlan(false);
    var workouts = (window.RG && window.RG.state && Array.isArray(window.RG.state.workouts))
      ? window.RG.state.workouts
      : [];
    var workout = (detail && detail.workout) ? detail.workout : (workouts[0] || null);
    var wDateStr = extractWorkoutDateStr(workout) || toDateStr(getTodayDate());
    var wKm = extractWorkoutKm(workout);
    var todayIdx = getMondayDayIdx(getTodayDate());

    // 오늘 또는 운동 날짜와 매칭되는 요일 찾기 (기본: 오늘 요일)
    var targetIdx = todayIdx;
    for (var i = 0; i < plan.days.length; i++) {
      if (plan.days[i].date === wDateStr) {
        targetIdx = i;
        break;
      }
    }

    var day = plan.days[targetIdx];
    if (day) {
      day.manualUnchecked = false;
      day.completed = true;
      var prevKm = Number(day.completedKm) || 0;
      day.completedKm = wKm > 0 ? Math.round(Math.max(prevKm, wKm) * 100) / 100 : (day.distanceKm || prevKm);
      if (!plan.completedDates) plan.completedDates = {};
      plan.completedDates[day.date] = { km: day.completedKm, title: (workout && workout.title) || day.title };

      if (window.RG && typeof window.RG.save === 'function') {
        window.RG.save(true);
      }
      emitPlanUpdated('workout-synced');
    }
    render();
  }

  function handleGoalChanged() {
    var prev = (window.RG && window.RG.state && window.RG.state.weeklyPlan) || {};
    uiState.swapSourceIdx = null;
    var goal = getNormalizedGoal();
    var stage = getPeriodizationStage(goal.dDay);
    generateWeeklyPlan(prev.frequency || 4);
    emitPlanUpdated('goal-changed');
    var dLabel = goal.dDay >= 0 ? 'D-' + goal.dDay : 'D+' + Math.abs(goal.dDay);
    toast('🎯 목표 반영: ' + dLabel + ' · ' + stage.name + ' 주간 플랜 갱신');
    render();
  }

  /* =========================================================================
   * 6. 스코프 CSS 스타일 주입 (Strava Orange #FC4C02 중심 모던 러닝앱 톤)
   * ========================================================================= */

  function injectStyles() {
    if (document.getElementById('rg-weekly-plan-styles')) return;
    var style = document.createElement('style');
    style.id = 'rg-weekly-plan-styles';
    style.textContent = [
      '.rg-wp-wrap { font-family: var(--rg-font-sans, "Pretendard", -apple-system, BlinkMacSystemFont, sans-serif); color: var(--rg-ink, #111827); }',
      '.rg-wp-num { font-family: var(--rg-font-display, "Montserrat", "Pretendard", sans-serif); font-variant-numeric: tabular-nums; }',

      /* 홈 화면 압축 카드 */
      '.rg-wp-home-card { background: var(--rg-surface, #FFFFFF); border-radius: 20px; padding: 18px; border: 1px solid var(--rg-border-soft, rgba(17,24,39,0.06)); box-shadow: var(--rg-shadow-sm, 0 4px 14px rgba(11,15,23,0.06)); position: relative; overflow: hidden; }',
      '.rg-wp-home-card::before { content: ""; position: absolute; top: 0; left: 0; right: 0; height: 3px; background: linear-gradient(90deg, #FC4C02 0%, #FF8A3D 100%); }',
      '.rg-wp-home-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }',
      '.rg-wp-home-kicker { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; color: var(--rg-muted, #6B7280); }',
      '.rg-wp-pill { display: inline-flex; align-items: center; gap: 4px; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 800; letter-spacing: -0.01em; white-space: nowrap; }',
      '.rg-wp-pill-orange { background: var(--rg-orange-soft, rgba(252,76,2,0.12)); color: var(--rg-orange, #FC4C02); }',
      '.rg-wp-pill-dark { background: var(--rg-dark-2, #141B29); color: #FFFFFF; }',
      '.rg-wp-home-title-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; margin-bottom: 12px; }',
      '.rg-wp-home-title { font-size: 18px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.25; margin: 0; color: var(--rg-ink, #111827); }',
      '.rg-wp-home-sub { font-size: 12px; color: var(--rg-muted, #6B7280); margin-top: 3px; }',
      '.rg-wp-home-metrics { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 14px; }',
      '.rg-wp-metric-box { background: var(--rg-bg, #F5F6F8); border-radius: 12px; padding: 9px 10px; }',
      '.rg-wp-metric-label { font-size: 10px; font-weight: 600; color: var(--rg-muted, #6B7280); margin-bottom: 2px; }',
      '.rg-wp-metric-val { font-size: 14px; font-weight: 800; color: var(--rg-ink, #111827); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',

      /* 에너지 충전율 배터리 바 */
      '.rg-wp-battery-wrap { margin-bottom: 14px; }',
      '.rg-wp-battery-head { display: flex; justify-content: space-between; align-items: center; font-size: 11px; font-weight: 700; margin-bottom: 6px; }',
      '.rg-wp-battery-track { position: relative; height: 10px; border-radius: 999px; background: rgba(17,24,39,0.08); overflow: hidden; }',
      '.rg-wp-battery-track.dark { background: rgba(255,255,255,0.14); height: 11px; }',
      '.rg-wp-battery-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #FC4C02 0%, #FF7A1A 60%, #FFB020 100%); transition: width 0.45s cubic-bezier(0.22,1,0.36,1); box-shadow: 0 0 12px rgba(252,76,2,0.45); }',

      '.rg-wp-home-actions { display: flex; align-items: center; gap: 8px; }',
      '.rg-wp-btn { border: none; border-radius: 12px; font-family: inherit; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 5px; transition: transform 0.12s ease, opacity 0.15s ease, background 0.15s ease; }',
      '.rg-wp-btn:active { transform: scale(0.97); }',
      '.rg-wp-btn-check { flex: 1; padding: 10px 12px; font-size: 13px; background: var(--rg-orange, #FC4C02); color: #FFFFFF; }',
      '.rg-wp-btn-check.done { background: var(--rg-green-soft, rgba(16,185,129,0.14)); color: #059669; }',
      '.rg-wp-btn-ghost { padding: 10px 12px; font-size: 12px; background: var(--rg-bg, #F5F6F8); color: var(--rg-ink, #111827); }',
      '.rg-wp-link-btn { background: none; border: none; color: var(--rg-orange, #FC4C02); font-size: 12px; font-weight: 700; cursor: pointer; padding: 2px 4px; font-family: inherit; }',

      /* 3줄 핵심 가이드 박스 */
      '.rg-wp-guide { margin-top: 12px; padding: 12px 13px; border-radius: 13px; background: rgba(252,76,2,0.05); border: 1px solid rgba(252,76,2,0.14); display: flex; flex-direction: column; gap: 7px; }',
      '.rg-wp-guide-row { display: flex; align-items: flex-start; gap: 8px; font-size: 12px; line-height: 1.45; }',
      '.rg-wp-guide-tag { flex-shrink: 0; font-size: 10px; font-weight: 800; padding: 2px 6px; border-radius: 6px; background: #FFFFFF; color: #FC4C02; border: 1px solid rgba(252,76,2,0.2); min-width: 44px; text-align: center; }',

      /* 플랜 탭 히어로 (주기화 & D-Day 로드맵) */
      '.rg-wp-hero { background: linear-gradient(145deg, #161922 0%, #232838 100%); color: #FFFFFF; border-radius: 22px; padding: 20px 18px; margin-bottom: 14px; position: relative; overflow: hidden; box-shadow: 0 12px 28px rgba(15,23,42,0.16); }',
      '.rg-wp-hero::after { content: ""; position: absolute; right: -40px; top: -40px; width: 160px; height: 160px; border-radius: 50%; background: radial-gradient(circle, rgba(252,76,2,0.32) 0%, rgba(252,76,2,0) 70%); pointer-events: none; }',
      '.rg-wp-hero-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; position: relative; z-index: 1; }',
      '.rg-wp-hero-left { display: flex; align-items: center; gap: 11px; min-width: 0; }',
      '.rg-wp-mascot { width: 48px; height: 48px; object-fit: contain; flex-shrink: 0; filter: drop-shadow(0 4px 10px rgba(0,0,0,0.35)); }',
      '.rg-wp-goal-name { font-size: 15px; font-weight: 800; color: #FFFFFF; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 190px; }',
      '.rg-wp-goal-meta { font-size: 11px; color: rgba(255,255,255,0.68); margin-top: 2px; }',
      '.rg-wp-dday-box { text-align: right; flex-shrink: 0; }',
      '.rg-wp-dday-num { font-size: 28px; font-weight: 900; color: #FC4C02; line-height: 1; letter-spacing: -0.03em; }',
      '.rg-wp-dday-edit { font-size: 11px; color: rgba(255,255,255,0.65); background: rgba(255,255,255,0.1); border: none; border-radius: 999px; padding: 3px 8px; margin-top: 5px; cursor: pointer; font-family: inherit; }',

      '.rg-wp-stage-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; position: relative; z-index: 1; }',
      '.rg-wp-stage-badge { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 800; background: #FC4C02; color: #FFFFFF; }',
      '.rg-wp-stage-desc { font-size: 11.5px; color: rgba(255,255,255,0.82); line-height: 1.4; }',

      /* 5단계 D-Day 타임라인 미니 로드맵 */
      '.rg-wp-roadmap { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; margin: 14px 0 16px; position: relative; z-index: 1; }',
      '.rg-wp-rm-step { display: flex; flex-direction: column; align-items: center; position: relative; }',
      '.rg-wp-rm-line { position: absolute; top: 9px; left: -50%; width: 100%; height: 2px; background: rgba(255,255,255,0.16); z-index: 0; }',
      '.rg-wp-rm-step:first-child .rg-wp-rm-line { display: none; }',
      '.rg-wp-rm-step.past .rg-wp-rm-line, .rg-wp-rm-step.active .rg-wp-rm-line { background: #FC4C02; }',
      '.rg-wp-rm-dot { width: 18px; height: 18px; border-radius: 50%; background: #2D3345; border: 2px solid rgba(255,255,255,0.22); z-index: 1; display: flex; align-items: center; justify-content: center; font-size: 9px; font-weight: 900; color: transparent; }',
      '.rg-wp-rm-step.past .rg-wp-rm-dot { background: #FC4C02; border-color: #FC4C02; color: #FFFFFF; }',
      '.rg-wp-rm-step.active .rg-wp-rm-dot { background: #FC4C02; border-color: #FFD1BA; box-shadow: 0 0 0 4px rgba(252,76,2,0.32); color: #FFFFFF; }',
      '.rg-wp-rm-label { font-size: 10.5px; font-weight: 700; color: rgba(255,255,255,0.5); margin-top: 5px; }',
      '.rg-wp-rm-step.active .rg-wp-rm-label { color: #FFFFFF; font-weight: 800; }',
      '.rg-wp-rm-step.past .rg-wp-rm-label { color: rgba(255,255,255,0.78); }',
      '.rg-wp-rm-range { font-size: 9px; color: rgba(255,255,255,0.38); }',

      /* 레이스 위크 카보로딩 배너 */
      '.rg-wp-carbo { background: linear-gradient(135deg, rgba(252,76,2,0.10) 0%, rgba(255,176,32,0.12) 100%); border: 1px solid rgba(252,76,2,0.25); border-radius: 16px; padding: 13px 14px; margin-bottom: 14px; }',
      '.rg-wp-carbo-title { font-size: 13px; font-weight: 800; color: #C2410C; margin-bottom: 7px; display: flex; align-items: center; gap: 6px; }',
      '.rg-wp-carbo-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }',
      '.rg-wp-carbo-item { background: rgba(255,255,255,0.85); border-radius: 10px; padding: 8px; font-size: 11px; line-height: 1.35; }',
      '.rg-wp-carbo-item b { display: block; color: #FC4C02; margin-bottom: 2px; font-size: 11px; }',

      /* 컨트롤 바 (빈도 + AI 생성 + 페이스/심박존 토글) */
      '.rg-wp-controls { background: var(--rg-surface, #FFFFFF); border-radius: 18px; padding: 14px; border: 1px solid var(--rg-border-soft, rgba(17,24,39,0.06)); box-shadow: var(--rg-shadow-xs, 0 1px 2px rgba(11,15,23,0.04)); margin-bottom: 14px; }',
      '.rg-wp-ctrl-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; flex-wrap: wrap; }',
      '.rg-wp-freq-group { display: flex; gap: 5px; }',
      '.rg-wp-freq-btn { border: 1px solid var(--rg-border, #E5E7EB); background: var(--rg-bg, #F5F6F8); color: var(--rg-muted, #4B5563); border-radius: 10px; padding: 6px 10px; font-size: 12px; font-weight: 700; cursor: pointer; font-family: inherit; transition: all 0.15s; }',
      '.rg-wp-freq-btn.active { background: var(--rg-dark-2, #141B29); color: #FFFFFF; border-color: var(--rg-dark-2, #141B29); }',
      '.rg-wp-ai-btn { width: 100%; padding: 12px 16px; border-radius: 13px; border: none; background: linear-gradient(90deg, #FC4C02 0%, #FF6B1A 100%); color: #FFFFFF; font-size: 14px; font-weight: 800; cursor: pointer; font-family: inherit; box-shadow: var(--rg-shadow-orange, 0 6px 16px rgba(252,76,2,0.28)); display: flex; align-items: center; justify-content: center; gap: 6px; }',
      '.rg-wp-ai-btn:active { transform: scale(0.98); }',

      /* 페이스 · 심박존 레퍼런스 패널 */
      '.rg-wp-zones-toggle { width: 100%; margin-top: 10px; padding: 8px 10px; border-radius: 10px; border: 1px dashed var(--rg-border, #D1D5DB); background: transparent; color: var(--rg-muted, #4B5563); font-size: 12px; font-weight: 700; cursor: pointer; font-family: inherit; display: flex; align-items: center; justify-content: space-between; }',
      '.rg-wp-zones-panel { margin-top: 10px; display: flex; flex-direction: column; gap: 10px; }',
      '.rg-wp-zone-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 5px; }',
      '.rg-wp-zone-chip { background: var(--rg-bg, #F5F6F8); border-radius: 10px; padding: 7px 5px; text-align: center; }',
      '.rg-wp-zone-chip-k { font-size: 10px; font-weight: 800; color: var(--rg-orange, #FC4C02); }',
      '.rg-wp-zone-chip-v { font-size: 10.5px; font-weight: 700; color: var(--rg-ink, #111827); margin-top: 2px; line-height: 1.25; }',
      '.rg-wp-zone-chip-s { font-size: 9.5px; color: var(--rg-muted, #6B7280); margin-top: 1px; }',

      /* 맞교환 안내 배너 */
      '.rg-wp-swap-banner { display: flex; align-items: center; justify-content: space-between; gap: 8px; background: #FFF4EE; border: 1.5px solid #FC4C02; color: #C2410C; border-radius: 14px; padding: 10px 13px; margin-bottom: 10px; font-size: 12.5px; font-weight: 700; }',
      '.rg-wp-swap-cancel { border: none; background: #FC4C02; color: #FFFFFF; border-radius: 8px; padding: 5px 10px; font-size: 11px; font-weight: 800; cursor: pointer; font-family: inherit; }',

      /* 월~일 7일 카드 */
      '.rg-wp-section-title { display: flex; align-items: center; justify-content: space-between; margin: 16px 2px 10px; font-size: 14px; font-weight: 800; }',
      '.rg-wp-days-list { display: flex; flex-direction: column; gap: 9px; }',
      '.rg-wp-day-card { background: var(--rg-surface, #FFFFFF); border-radius: 16px; padding: 13px 14px; border: 1.5px solid var(--rg-border-soft, rgba(17,24,39,0.06)); box-shadow: var(--rg-shadow-xs, 0 1px 2px rgba(11,15,23,0.04)); transition: border-color 0.15s, box-shadow 0.15s, transform 0.12s; }',
      '.rg-wp-day-card.today { border-color: #FC4C02; box-shadow: 0 4px 16px rgba(252,76,2,0.12); }',
      '.rg-wp-day-card.completed { background: linear-gradient(135deg, #FFFFFF 0%, rgba(16,185,129,0.05) 100%); }',
      '.rg-wp-day-card.swap-source { border: 2px dashed #FC4C02; background: #FFF7F3; }',
      '.rg-wp-day-card.swap-target { cursor: pointer; border-color: rgba(252,76,2,0.45); }',
      '.rg-wp-day-card.swap-target:hover { background: #FFF7F3; }',
      '.rg-wp-day-main { display: flex; align-items: center; gap: 11px; }',
      '.rg-wp-day-datecol { width: 42px; flex-shrink: 0; text-align: center; padding: 6px 0; border-radius: 11px; background: var(--rg-bg, #F5F6F8); }',
      '.rg-wp-day-card.today .rg-wp-day-datecol { background: #FC4C02; color: #FFFFFF; }',
      '.rg-wp-day-dow { font-size: 13px; font-weight: 800; line-height: 1.1; }',
      '.rg-wp-day-md { font-size: 10px; opacity: 0.72; margin-top: 2px; }',
      '.rg-wp-day-body { flex: 1; min-width: 0; cursor: pointer; }',
      '.rg-wp-day-badges { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; margin-bottom: 3px; }',
      '.rg-wp-today-chip { font-size: 9.5px; font-weight: 900; padding: 2px 6px; border-radius: 6px; background: var(--rg-dark-2, #141B29); color: #FFFFFF; letter-spacing: 0.02em; }',
      '.rg-wp-day-title { font-size: 14px; font-weight: 800; color: var(--rg-ink, #111827); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.rg-wp-dbl-box { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--rg-border-soft, rgba(17,24,39,0.06)); }',
      '.rg-wp-dbl-days { display: grid; grid-template-columns: repeat(7, 1fr); gap: 5px; margin-top: 8px; }',
      '.rg-wp-dbl-day { height: 34px; border-radius: 10px; border: 1px solid var(--rg-border, #E5E7EB); background: var(--rg-bg, #F5F6F8); color: var(--rg-ink-2, #374151); font-size: 12.5px; font-weight: 800; cursor: pointer; font-family: inherit; }',
      '.rg-wp-dbl-day.active { background: #FC4C02; border-color: #FC4C02; color: #FFFFFF; }',
      '.rg-wp-dbl-day.blocked { opacity: 0.38; }',
      '.rg-wp-dbl-note { margin: 8px 0 0; font-size: 11.5px; line-height: 1.5; color: var(--rg-muted, #6B7280); }',
      '.rg-wp-pill-double { background: rgba(99,102,241,0.12); color: #4F46E5; }',
      '.rg-wp-slot { font-weight: 800; color: var(--rg-ink-2, #374151); }',
      '.rg-wp-day-second { font-size: 11.5px; color: var(--rg-muted, #6B7280); margin-top: 3px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }',
      '.rg-wp-home-double { font-size: 11.5px; font-weight: 700; color: #4F46E5; margin-top: 4px; }',
      '.rg-wp-day-meta { font-size: 11.5px; color: var(--rg-muted, #6B7280); margin-top: 2px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }',
      '.rg-wp-day-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }',
      '.rg-wp-icon-btn { width: 32px; height: 32px; border-radius: 10px; border: 1px solid var(--rg-border, #E5E7EB); background: var(--rg-bg, #F5F6F8); color: var(--rg-muted, #4B5563); display: inline-flex; align-items: center; justify-content: center; font-size: 14px; cursor: pointer; transition: all 0.15s; }',
      '.rg-wp-icon-btn.swap-active { background: #FC4C02; color: #FFFFFF; border-color: #FC4C02; }',
      '.rg-wp-check-circle { width: 32px; height: 32px; border-radius: 50%; border: 2px solid rgba(17,24,39,0.18); background: #FFFFFF; color: transparent; display: inline-flex; align-items: center; justify-content: center; font-size: 14px; font-weight: 900; cursor: pointer; transition: all 0.15s; }',
      '.rg-wp-check-circle.done { background: #FC4C02; border-color: #FC4C02; color: #FFFFFF; box-shadow: 0 3px 10px rgba(252,76,2,0.3); }',

      /* 월간 완료 미니 닷 캘린더 */
      '.rg-wp-cal-card { background: var(--rg-surface, #FFFFFF); border-radius: 18px; padding: 16px; border: 1px solid var(--rg-border-soft, rgba(17,24,39,0.06)); box-shadow: var(--rg-shadow-xs, 0 1px 2px rgba(11,15,23,0.04)); margin-top: 16px; }',
      '.rg-wp-cal-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }',
      '.rg-wp-cal-nav { display: flex; align-items: center; gap: 8px; }',
      '.rg-wp-cal-navbtn { width: 28px; height: 28px; border-radius: 8px; border: 1px solid var(--rg-border, #E5E7EB); background: var(--rg-bg, #F5F6F8); cursor: pointer; font-weight: 800; color: var(--rg-ink, #111827); }',
      '.rg-wp-cal-month { font-size: 14px; font-weight: 800; }',
      '.rg-wp-cal-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; text-align: center; }',
      '.rg-wp-cal-dow { font-size: 10.5px; font-weight: 700; color: var(--rg-muted, #6B7280); padding-bottom: 5px; }',
      '.rg-wp-cal-cell { position: relative; padding: 6px 2px 8px; border-radius: 10px; font-size: 12px; font-weight: 600; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; border: 1.5px solid transparent; }',
      '.rg-wp-cal-cell.empty { cursor: default; }',
      '.rg-wp-cal-cell.today { border-color: var(--rg-dark-2, #141B29); font-weight: 900; }',
      '.rg-wp-cal-cell.selected { background: rgba(252,76,2,0.09); border-color: #FC4C02; }',
      '.rg-wp-cal-cell.done-day { background: rgba(252,76,2,0.12); color: #C2410C; font-weight: 800; }',
      '.rg-wp-cal-cell.race-day { background: linear-gradient(135deg, #FC4C02 0%, #FF8A3D 100%); color: #FFFFFF; font-weight: 900; }',
      '.rg-wp-cal-dots { display: flex; align-items: center; justify-content: center; gap: 2px; height: 6px; }',
      '.rg-wp-dot { width: 6px; height: 6px; border-radius: 50%; }',
      '.rg-wp-dot-done { background: #FC4C02; }',
      '.rg-wp-dot-plan { border: 1.5px solid #FC4C02; background: transparent; }',
      '.rg-wp-dot-race { background: #FFD700; }',
      '.rg-wp-cal-legend { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--rg-border-soft, rgba(17,24,39,0.06)); font-size: 11px; color: var(--rg-muted, #6B7280); flex-wrap: wrap; }',
      '.rg-wp-legend-items { display: flex; align-items: center; gap: 10px; }',
      '.rg-wp-legend-item { display: inline-flex; align-items: center; gap: 4px; }',
      '.rg-wp-cal-detail { margin-top: 10px; padding: 9px 11px; border-radius: 10px; background: var(--rg-bg, #F5F6F8); font-size: 12px; display: flex; align-items: center; justify-content: space-between; }',

      '@media (max-width: 390px) {',
      '  .rg-wp-zone-grid { grid-template-columns: repeat(3, 1fr); }',
      '  .rg-wp-carbo-grid { grid-template-columns: 1fr; }',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  /* =========================================================================
   * 7. 렌더링: 홈 화면 압축 카드 (#slot-home-today-plan)
   * ========================================================================= */

  function renderHomeTodayCard() {
    var slot = document.getElementById('slot-home-today-plan');
    if (!slot) return;

    var plan = ensureWeeklyPlan(false);
    var goal = getNormalizedGoal();
    var stage = getPeriodizationStage(goal.dDay);
    var charge = computeWeeklyCharge(plan);
    var todayIdx = getMondayDayIdx(getTodayDate());
    var todaySession = plan.days[todayIdx] || plan.days[0];
    var meta = TYPE_META[todaySession.type] || TYPE_META.easy;
    var dLabel = goal.dDay > 0 ? 'D-' + goal.dDay : (goal.dDay === 0 ? 'D-DAY' : 'D+' + Math.abs(goal.dDay));

    var guideHtml = uiState.homeGuideOpen
      ? [
          '<div class="rg-wp-guide">',
          '  <div class="rg-wp-guide-row"><span class="rg-wp-guide-tag">워밍업</span><span>' + escHtml(todaySession.guide.warmup) + '</span></div>',
          '  <div class="rg-wp-guide-row"><span class="rg-wp-guide-tag">본훈련</span><span>' + escHtml(todaySession.guide.main) + '</span></div>',
          '  <div class="rg-wp-guide-row"><span class="rg-wp-guide-tag">쿨다운</span><span>' + escHtml(todaySession.guide.cooldown) + '</span></div>',
          todaySession.second
            ? '  <div class="rg-wp-guide-row"><span class="rg-wp-guide-tag">' + (todaySession.second.slot === 'am' ? '오전' : '오후') + '</span><span>' + escHtml(todaySession.second.guide.main) + ' · ' + escHtml(todaySession.second.guide.cooldown) + '</span></div>'
            : '',
          '</div>'
        ].join('')
      : '';

    slot.innerHTML = [
      '<div class="rg-wp-wrap">',
      '  <div class="rg-wp-home-card">',
      '    <div class="rg-wp-home-top">',
      '      <div class="rg-wp-home-kicker">',
      '        <span>오늘의 훈련 · ' + DAY_NAMES[todayIdx] + '요일</span>',
      '        <span class="rg-wp-pill" style="background:' + meta.bg + ';color:' + meta.color + ';">' + escHtml(todaySession.badge) + '</span>',
      '      </div>',
      '      <div style="display:flex;align-items:center;gap:6px;">',
      '        <span class="rg-wp-pill rg-wp-pill-orange rg-wp-num">' + escHtml(dLabel) + '</span>',
      '        <button type="button" class="rg-wp-link-btn" data-wp-action="goto-plan">전체 플랜 →</button>',
      '      </div>',
      '    </div>',
      '    <div class="rg-wp-home-title-row">',
      '      <div>',
      '        <h3 class="rg-wp-home-title">' + escHtml(todaySession.title) + '</h3>',
      '        <div class="rg-wp-home-sub">' + escHtml(stage.name) + ' · ' + escHtml(goal.name) + '</div>',
      todaySession.second
        ? '        <div class="rg-wp-home-double">' + escHtml(slotLabel(todaySession.mainSlot)) + ' 본훈련 · ' + escHtml(slotLabel(todaySession.second.slot)) + ' 회복 조깅 ' + escHtml(formatKm(todaySession.second.distanceKm)) + '</div>'
        : '',
      '      </div>',
      '    </div>',
      '    <div class="rg-wp-home-metrics">',
      '      <div class="rg-wp-metric-box">',
      '        <div class="rg-wp-metric-label">' + (todaySession.second ? '목표 거리 (2회)' : '목표 거리') + '</div>',
      '        <div class="rg-wp-metric-val rg-wp-num">' + (todaySession.distanceKm > 0 ? escHtml(todaySession.second ? formatKm(todaySession.distanceKm).replace('km', '') + '+' + formatKm(todaySession.second.distanceKm) : formatKm(todaySession.distanceKm)) : '휴식') + '</div>',
      '      </div>',
      '      <div class="rg-wp-metric-box">',
      '        <div class="rg-wp-metric-label">목표 페이스</div>',
      '        <div class="rg-wp-metric-val rg-wp-num">' + escHtml(todaySession.paceText) + '</div>',
      '      </div>',
      '      <div class="rg-wp-metric-box">',
      '        <div class="rg-wp-metric-label">심박존 (' + escHtml(todaySession.hrZone) + ')</div>',
      '        <div class="rg-wp-metric-val rg-wp-num" style="font-size:12.5px;">' + escHtml(todaySession.hrRange) + '</div>',
      '      </div>',
      '    </div>',
      '    <div class="rg-wp-battery-wrap">',
      '      <div class="rg-wp-battery-head">',
      '        <span>⚡ 주간 에너지 충전율</span>',
      '        <span class="rg-wp-num" style="color:#FC4C02;">' + charge.completedKm.toFixed(1) + ' / ' + charge.targetKm.toFixed(1) + ' km (' + charge.pct + '%)</span>',
      '      </div>',
      '      <div class="rg-wp-battery-track">',
      '        <div class="rg-wp-battery-fill" style="width:' + charge.barPct + '%;"></div>',
      '      </div>',
      '    </div>',
      '    <div class="rg-wp-home-actions">',
      '      <button type="button" class="rg-wp-btn rg-wp-btn-check ' + (todaySession.completed ? 'done' : '') + '" data-wp-action="toggle-complete" data-day-idx="' + todayIdx + '">',
      '        ' + (todaySession.completed ? '✓ 오늘 훈련 완료됨' : '✓ 오늘 훈련 완료 체크'),
      '      </button>',
      '      <button type="button" class="rg-wp-btn rg-wp-btn-ghost" data-wp-action="toggle-home-guide">',
      '        ' + (uiState.homeGuideOpen ? '가이드 접기 ▴' : '3줄 가이드 ▾'),
      '      </button>',
      '    </div>',
      guideHtml,
      '  </div>',
      '</div>'
    ].join('');

    bindSlotEvents(slot);
  }

  /* =========================================================================
   * 8. 렌더링: 플랜 탭 주간 플랜 메인 뷰 (#slot-plan-weekly)
   * ========================================================================= */

  function renderMonthlyCalendar(plan, goal) {
    var year = uiState.calYear;
    var month = uiState.calMonth; // 0..11
    var firstDay = new Date(year, month, 1);
    var daysInMonth = new Date(year, month + 1, 0).getDate();
    var startOffset = getMondayDayIdx(firstDay); // 월요일 시작
    var todayStr = toDateStr(getTodayDate());

    var wMap = getWorkoutsByDateMap();
    var planByDate = {};
    for (var i = 0; i < plan.days.length; i++) {
      planByDate[plan.days[i].date] = plan.days[i];
    }

    var monthDoneDays = 0;
    var monthDoneKm = 0;
    var cellsHtml = '';

    for (var b = 0; b < startOffset; b++) {
      cellsHtml += '<div class="rg-wp-cal-cell empty"></div>';
    }

    for (var dayNum = 1; dayNum <= daysInMonth; dayNum++) {
      var ds = year + '-' + pad2(month + 1) + '-' + pad2(dayNum);
      var synced = wMap[ds];
      var planDay = planByDate[ds];
      var savedDone = plan.completedDates && plan.completedDates[ds];
      var isDone = !!((synced && synced.km > 0) || (planDay && planDay.completed) || savedDone);
      var isScheduled = !!(planDay && planDay.type !== 'rest' && !isDone);
      var isRace = ds === goal.date;
      var isToday = ds === todayStr;
      var isSelected = ds === uiState.selectedCalDate;

      if (isDone) {
        monthDoneDays += 1;
        var dayKm = synced ? synced.km : (savedDone ? Number(savedDone.km || 0) : (planDay ? Number(planDay.completedKm || planDay.distanceKm || 0) : 0));
        monthDoneKm += dayKm;
      }

      var cls = ['rg-wp-cal-cell'];
      if (isRace) cls.push('race-day');
      else if (isDone) cls.push('done-day');
      if (isToday) cls.push('today');
      if (isSelected) cls.push('selected');

      var dots = '';
      if (isRace) dots += '<span class="rg-wp-dot rg-wp-dot-race"></span>';
      else if (isDone) dots += '<span class="rg-wp-dot rg-wp-dot-done"></span>';
      else if (isScheduled) dots += '<span class="rg-wp-dot rg-wp-dot-plan"></span>';

      cellsHtml += [
        '<div class="' + cls.join(' ') + '" data-wp-action="select-cal-date" data-date="' + ds + '">',
        '  <span class="rg-wp-num">' + dayNum + '</span>',
        '  <span class="rg-wp-cal-dots">' + dots + '</span>',
        '</div>'
      ].join('');
    }

    // 선택된 날짜 상세 칩
    var detailHtml = '';
    if (uiState.selectedCalDate) {
      var sel = uiState.selectedCalDate;
      var selSync = wMap[sel];
      var selPlan = planByDate[sel];
      var selSaved = plan.completedDates && plan.completedDates[sel];
      var label = formatShortMD(sel);
      var text = '기록 없음';
      if (sel === goal.date) {
        text = '🏆 목표 대회: ' + goal.name + ' (' + goal.distLabel + ')';
      } else if (selSync && selSync.km > 0) {
        text = '⚡ 완주 ' + selSync.km.toFixed(1) + ' km · ' + selSync.title;
      } else if (selSaved) {
        text = '✓ 완주 ' + Number(selSaved.km || 0).toFixed(1) + ' km · ' + (selSaved.title || '훈련 완료');
      } else if (selPlan) {
        text = (selPlan.type === 'rest' ? '휴식일' : '예정: ' + selPlan.title + ' (' + formatKm(selPlan.distanceKm) + ')');
      }
      detailHtml = [
        '<div class="rg-wp-cal-detail">',
        '  <span><b>' + escHtml(label) + '</b> · ' + escHtml(text) + '</span>',
        '  <button type="button" class="rg-wp-link-btn" data-wp-action="clear-cal-date">닫기</button>',
        '</div>'
      ].join('');
    }

    return [
      '<div class="rg-wp-cal-card">',
      '  <div class="rg-wp-cal-head">',
      '    <div class="rg-wp-cal-nav">',
      '      <button type="button" class="rg-wp-cal-navbtn" data-wp-action="cal-prev" aria-label="이전 달">‹</button>',
      '      <span class="rg-wp-cal-month rg-wp-num">' + year + '년 ' + (month + 1) + '월</span>',
      '      <button type="button" class="rg-wp-cal-navbtn" data-wp-action="cal-next" aria-label="다음 달">›</button>',
      '    </div>',
      '    <span class="rg-wp-pill rg-wp-pill-orange rg-wp-num">완주 ' + monthDoneDays + '일 · ' + monthDoneKm.toFixed(1) + 'km</span>',
      '  </div>',
      '  <div class="rg-wp-cal-grid">',
      DAY_NAMES.map(function (n) { return '<div class="rg-wp-cal-dow">' + n + '</div>'; }).join(''),
      cellsHtml,
      '  </div>',
      detailHtml,
      '  <div class="rg-wp-cal-legend">',
      '    <div class="rg-wp-legend-items">',
      '      <span class="rg-wp-legend-item"><span class="rg-wp-dot rg-wp-dot-done"></span>완주</span>',
      '      <span class="rg-wp-legend-item"><span class="rg-wp-dot rg-wp-dot-plan"></span>예정</span>',
      '      <span class="rg-wp-legend-item"><span class="rg-wp-dot rg-wp-dot-race"></span>목표 대회</span>',
      '    </div>',
      '    <span>날짜를 탭해 상세 확인</span>',
      '  </div>',
      '</div>'
    ].join('');
  }

  function renderPlanWeeklyView() {
    var slot = document.getElementById('slot-plan-weekly');
    if (!slot) return;

    var plan = ensureWeeklyPlan(false);
    var goal = getNormalizedGoal();
    var stage = getPeriodizationStage(goal.dDay);
    var paces = computeTrainingPaces(goal);
    var zones = computeHeartRateZones();
    var charge = computeWeeklyCharge(plan);
    var todayIdx = getMondayDayIdx(getTodayDate());
    var dLabel = goal.dDay > 0 ? 'D-' + goal.dDay : (goal.dDay === 0 ? 'D-DAY' : 'D+' + Math.abs(goal.dDay));
    var mascotSrc = (window.RG && typeof window.RG.mascot === 'function') ? window.RG.mascot('calendar') : 'assets/mascots/calendar.webp';

    // 1) D-Day 타임라인 5단계 미니 로드맵
    var roadmapHtml = ROADMAP_STEPS.map(function (step, idx) {
      var cls = idx < stage.roadmapIdx ? 'past' : (idx === stage.roadmapIdx ? 'active' : '');
      var dotMark = idx < stage.roadmapIdx ? '✓' : (idx === stage.roadmapIdx ? '●' : '');
      return [
        '<div class="rg-wp-rm-step ' + cls + '">',
        '  <div class="rg-wp-rm-line"></div>',
        '  <div class="rg-wp-rm-dot">' + dotMark + '</div>',
        '  <div class="rg-wp-rm-label">' + step.label + '</div>',
        '  <div class="rg-wp-rm-range rg-wp-num">' + step.range + '</div>',
        '</div>'
      ].join('');
    }).join('');

    // 2) 레이스 위크 카보로딩 안내 (D-0~D-7)
    var carboHtml = stage.id === 'raceweek'
      ? [
          '<div class="rg-wp-carbo">',
          '  <div class="rg-wp-carbo-title">🍝 레이스 위크 카보로딩 & 컨디션 가이드</div>',
          '  <div class="rg-wp-carbo-grid">',
          '    <div class="rg-wp-carbo-item"><b>D-3 ~ D-1</b>탄수화물 비중 70% (밥·면·떡), 기름진 음식·과식 피하기</div>',
          '    <div class="rg-wp-carbo-item"><b>수분·전해질</b>하루 2L 이상 조금씩 자주 섭취, 이온음료로 미네랄 충전</div>',
          '    <div class="rg-wp-carbo-item"><b>대회 당일</b>출발 3시간 전 익숙한 식사, 새 신발·새 에너지젤 금지</div>',
          '  </div>',
          '</div>'
        ].join('')
      : '';

    // 3) 빈도 선택 버튼 (주 3~6회)
    var freqBtns = [3, 4, 5, 6].map(function (f) {
      return '<button type="button" class="rg-wp-freq-btn ' + (plan.frequency === f ? 'active' : '') + '" data-wp-action="set-freq" data-freq="' + f + '">주 ' + f + '회</button>';
    }).join('');

    // 3-1) 하루 2회(오전·오후) 훈련 설정
    var dPrefs = getDoublePrefs();
    var doubleLocked = stage.id === 'taper2' || stage.id === 'raceweek';
    var doubleDayBtns = plan.days.map(function (day, idx) {
      var reason = getDoubleBlockReason(plan, idx, stage);
      var on = !!day.second;
      var cls = 'rg-wp-dbl-day' + (on ? ' active' : '') + (reason ? ' blocked' : '');
      return '<button type="button" class="' + cls + '" data-wp-action="toggle-double" data-day-idx="' + idx + '" title="' + escHtml(reason || '탭해서 2회 훈련 켜기/끄기') + '">' + DAY_NAMES[idx] + '</button>';
    }).join('');
    var doubleCount = plan.days.filter(function (d) { return !!d.second; }).length;
    var doubleCtrlHtml = [
      '    <div class="rg-wp-dbl-box">',
      '      <div class="rg-wp-ctrl-top">',
      '        <span style="font-size:12.5px;font-weight:800;">하루 2회 훈련' + (doubleCount ? ' · 주 ' + doubleCount + '일' : '') + '</span>',
      '        <div class="rg-wp-freq-group">',
      '          <button type="button" class="rg-wp-freq-btn ' + (dPrefs.mainTime === 'am' ? 'active' : '') + '" data-wp-action="set-main-time" data-time="am">본훈련 오전</button>',
      '          <button type="button" class="rg-wp-freq-btn ' + (dPrefs.mainTime === 'pm' ? 'active' : '') + '" data-wp-action="set-main-time" data-time="pm">본훈련 오후</button>',
      '        </div>',
      '      </div>',
      '      <div class="rg-wp-dbl-days">' + doubleDayBtns + '</div>',
      '      <p class="rg-wp-dbl-note">' + (doubleLocked
        ? '지금은 ' + escHtml(stage.name) + ' 기간이라 2회 훈련을 쉬어요. 하루 1회로 컨디션을 맞춥니다.'
        : '2회 훈련 요일을 고르면 그날은 <b>본훈련 1개 + 짧은 회복 조깅 1개</b>로 나눠요. 장거리 날과 그 전날은 1회만.') + '</p>',
      '    </div>'
    ].join('');

    // 4) 과학적 페이스 & 심박존 패널
    var zonesPanelHtml = uiState.showZonesPanel
      ? [
          '<div class="rg-wp-zones-panel">',
          '  <div>',
          '    <div style="font-size:11px;font-weight:800;color:var(--rg-muted,#6B7280);margin-bottom:6px;">목표 기록(' + escHtml(goal.distLabel + ' ' + goal.targetTime) + ') 산출 훈련 페이스</div>',
          '    <div class="rg-wp-zone-grid">',
          '      <div class="rg-wp-zone-chip"><div class="rg-wp-zone-chip-k">Easy</div><div class="rg-wp-zone-chip-v rg-wp-num">' + escHtml(paces.easy.replace('/km', '')) + '</div><div class="rg-wp-zone-chip-s">조깅</div></div>',
          '      <div class="rg-wp-zone-chip"><div class="rg-wp-zone-chip-k">LSD</div><div class="rg-wp-zone-chip-v rg-wp-num">' + escHtml(paces.lsd.replace('/km', '')) + '</div><div class="rg-wp-zone-chip-s">장거리</div></div>',
          '      <div class="rg-wp-zone-chip"><div class="rg-wp-zone-chip-k">RP</div><div class="rg-wp-zone-chip-v rg-wp-num">' + escHtml(paces.rp.replace('/km', '')) + '</div><div class="rg-wp-zone-chip-s">레이스</div></div>',
          '      <div class="rg-wp-zone-chip"><div class="rg-wp-zone-chip-k">LT</div><div class="rg-wp-zone-chip-v rg-wp-num">' + escHtml(paces.lt.replace('/km', '')) + '</div><div class="rg-wp-zone-chip-s">역치</div></div>',
          '      <div class="rg-wp-zone-chip"><div class="rg-wp-zone-chip-k">INT</div><div class="rg-wp-zone-chip-v rg-wp-num">' + escHtml(paces.interval.replace('/km', '')) + '</div><div class="rg-wp-zone-chip-s">인터벌</div></div>',
          '    </div>',
          '  </div>',
          '  <div>',
          '    <div style="font-size:11px;font-weight:800;color:var(--rg-muted,#6B7280);margin-bottom:6px;">나이 기반 심박존 (만 ' + zones.age + '세 · 최대심박 ' + zones.maxHR + ' bpm)</div>',
          '    <div class="rg-wp-zone-grid">',
          ['Z1', 'Z2', 'Z3', 'Z4', 'Z5'].map(function (zk) {
            var z = zones[zk];
            return '<div class="rg-wp-zone-chip"><div class="rg-wp-zone-chip-k" style="color:' + z.color + ';">' + z.code + '</div><div class="rg-wp-zone-chip-v rg-wp-num">' + z.min + '~' + z.max + '</div><div class="rg-wp-zone-chip-s">' + z.name + '</div></div>';
          }).join(''),
          '    </div>',
          '  </div>',
          '</div>'
        ].join('')
      : '';

    // 5) 맞교환 배너
    var swapBannerHtml = uiState.swapSourceIdx !== null
      ? [
          '<div class="rg-wp-swap-banner">',
          '  <span>⇄ <b>' + DAY_NAMES[uiState.swapSourceIdx] + '요일(' + escHtml(plan.days[uiState.swapSourceIdx].badge) + ')</b>과 맞교환할 요일을 선택하세요</span>',
          '  <button type="button" class="rg-wp-swap-cancel" data-wp-action="cancel-swap">취소</button>',
          '</div>'
        ].join('')
      : '';

    // 6) 월~일 7일 카드
    var daysHtml = plan.days.map(function (day, idx) {
      var meta = TYPE_META[day.type] || TYPE_META.easy;
      var isToday = idx === todayIdx;
      var isExpanded = uiState.expandedDayIdx === idx;
      var isSwapSrc = uiState.swapSourceIdx === idx;
      var isSwapMode = uiState.swapSourceIdx !== null;

      var cardCls = ['rg-wp-day-card'];
      if (isToday) cardCls.push('today');
      if (day.completed) cardCls.push('completed');
      if (isSwapSrc) cardCls.push('swap-source');
      else if (isSwapMode) cardCls.push('swap-target');

      var guideBlock = isExpanded
        ? [
            '<div class="rg-wp-guide">',
            '  <div class="rg-wp-guide-row"><span class="rg-wp-guide-tag">워밍업</span><span>' + escHtml(day.guide.warmup) + '</span></div>',
            '  <div class="rg-wp-guide-row"><span class="rg-wp-guide-tag">본훈련</span><span>' + escHtml(day.guide.main) + '</span></div>',
            '  <div class="rg-wp-guide-row"><span class="rg-wp-guide-tag">쿨다운</span><span>' + escHtml(day.guide.cooldown) + '</span></div>',
            day.second
              ? '  <div class="rg-wp-guide-row"><span class="rg-wp-guide-tag">' + (day.second.slot === 'am' ? '오전' : '오후') + '</span><span>' + escHtml(day.second.guide.main) + ' · ' + escHtml(day.second.guide.cooldown) + '</span></div>'
              : '',
            '</div>'
          ].join('')
        : '';

      var secondLine = day.second
        ? '<div class="rg-wp-day-second rg-wp-num"><span class="rg-wp-slot">' + escHtml(slotLabel(day.second.slot)) + '</span><span>회복 조깅 ' + escHtml(formatKm(day.second.distanceKm)) + ' · ' + escHtml(day.second.paceText) + ' · Z1</span></div>'
        : '';

      return [
        '<div class="' + cardCls.join(' ') + '" data-day-card="' + idx + '">',
        '  <div class="rg-wp-day-main">',
        '    <div class="rg-wp-day-datecol">',
        '      <div class="rg-wp-day-dow">' + DAY_NAMES[idx] + '</div>',
        '      <div class="rg-wp-day-md rg-wp-num">' + escHtml(formatShortMD(day.date)) + '</div>',
        '    </div>',
        '    <div class="rg-wp-day-body" data-wp-action="' + (isSwapMode && !isSwapSrc ? 'exec-swap' : 'toggle-day-guide') + '" data-day-idx="' + idx + '">',
        '      <div class="rg-wp-day-badges">',
        '        <span class="rg-wp-pill" style="background:' + meta.bg + ';color:' + meta.color + ';">' + escHtml(day.badge) + '</span>',
        isToday ? '        <span class="rg-wp-today-chip">TODAY</span>' : '',
        isSwapSrc ? '        <span class="rg-wp-pill rg-wp-pill-orange">이동 선택됨</span>' : '',
        day.second ? '        <span class="rg-wp-pill rg-wp-pill-double">하루 2회</span>' : '',
        '      </div>',
        '      <div class="rg-wp-day-title">' + escHtml(day.title) + '</div>',
        '      <div class="rg-wp-day-meta rg-wp-num">',
        day.second ? '<span class="rg-wp-slot">' + escHtml(slotLabel(day.mainSlot)) + '</span>' : '',
        day.distanceKm > 0
          ? '<span>' + escHtml(formatKm(day.distanceKm)) + '</span><span>·</span><span>' + escHtml(day.paceText) + '</span><span>·</span><span>' + escHtml(day.hrZone) + ' (' + escHtml(day.hrRange) + ')</span>'
          : '<span>회복 휴무 · 스트레칭 & 수분 보충</span>',
        '      </div>',
        secondLine,
        '    </div>',
        '    <div class="rg-wp-day-actions">',
        '      <button type="button" class="rg-wp-icon-btn ' + (isSwapSrc ? 'swap-active' : '') + '" data-wp-action="start-or-exec-swap" data-day-idx="' + idx + '" title="요일 맞교환">⇄</button>',
        '      <button type="button" class="rg-wp-check-circle ' + (day.completed ? 'done' : '') + '" data-wp-action="toggle-complete" data-day-idx="' + idx + '" title="완료 체크">✓</button>',
        '    </div>',
        '  </div>',
        guideBlock,
        '</div>'
      ].join('');
    }).join('');

    slot.innerHTML = [
      '<div class="rg-wp-wrap">',
      '  <div class="rg-wp-hero">',
      '    <div class="rg-wp-hero-head">',
      '      <div class="rg-wp-hero-left">',
      '        <img class="rg-wp-mascot" src="' + escHtml(mascotSrc) + '" alt="러너자이져 달력 마스코트" onerror="this.style.display=\'none\'">',
      '        <div style="min-width:0;">',
      '          <div class="rg-wp-goal-name">' + escHtml(goal.name) + '</div>',
      '          <div class="rg-wp-goal-meta rg-wp-num">' + escHtml(goal.date) + ' · ' + escHtml(goal.distLabel) + ' · 목표 ' + escHtml(goal.targetTime) + '</div>',
      '        </div>',
      '      </div>',
      '      <div class="rg-wp-dday-box">',
      '        <div class="rg-wp-dday-num rg-wp-num">' + escHtml(dLabel) + '</div>',
      '        <button type="button" class="rg-wp-dday-edit" data-wp-action="goto-races">목표 변경</button>',
      '      </div>',
      '    </div>',
      '    <div class="rg-wp-stage-row">',
      '      <span class="rg-wp-stage-badge">⚡ ' + escHtml(stage.name) + '</span>',
      '      <span class="rg-wp-stage-desc">' + escHtml(stage.summary) + '</span>',
      '    </div>',
      '    <div class="rg-wp-roadmap">' + roadmapHtml + '</div>',
      '    <div class="rg-wp-battery-wrap" style="margin-bottom:0;">',
      '      <div class="rg-wp-battery-head" style="color:rgba(255,255,255,0.9);">',
      '        <span>🔋 이번 주 마일리지 충전율 (' + charge.doneSessions + '/' + charge.totalSessions + '세션)</span>',
      '        <span class="rg-wp-num" style="color:#FFB020;">' + charge.completedKm.toFixed(1) + ' / ' + charge.targetKm.toFixed(1) + ' km · ' + charge.pct + '%</span>',
      '      </div>',
      '      <div class="rg-wp-battery-track dark">',
      '        <div class="rg-wp-battery-fill" style="width:' + charge.barPct + '%;"></div>',
      '      </div>',
      '    </div>',
      '  </div>',

      carboHtml,

      '  <div class="rg-wp-controls">',
      '    <div class="rg-wp-ctrl-top">',
      '      <span style="font-size:12.5px;font-weight:800;">주간 훈련 빈도</span>',
      '      <div class="rg-wp-freq-group">' + freqBtns + '</div>',
      '    </div>',
      doubleCtrlHtml,
      '    <button type="button" class="rg-wp-ai-btn" data-wp-action="ai-generate">⚡ AI 주간 플랜 자동 생성</button>',
      '    <button type="button" class="rg-wp-zones-toggle" data-wp-action="toggle-zones">',
      '      <span>🎯 내 목표 페이스 · 나이별 심박존(Z1~Z5) 보기</span>',
      '      <span>' + (uiState.showZonesPanel ? '▴' : '▾') + '</span>',
      '    </button>',
      zonesPanelHtml,
      '  </div>',

      '  <div class="rg-wp-section-title">',
      '    <span>이번 주 훈련 스케줄 (월~일)</span>',
      '    <span style="font-size:11.5px;color:var(--rg-muted,#6B7280);font-weight:600;">탭: 3줄 가이드 · ⇄ 요일 맞교환</span>',
      '  </div>',
      swapBannerHtml,
      '  <div class="rg-wp-days-list">' + daysHtml + '</div>',

      renderMonthlyCalendar(plan, goal),
      '</div>'
    ].join('');

    bindSlotEvents(slot);
  }

  /* =========================================================================
   * 9. 이벤트 위임 & 모듈 라이프사이클
   * ========================================================================= */

  function bindSlotEvents(slot) {
    if (!slot || boundSlots.has(slot)) return;
    boundSlots.add(slot);

    slot.addEventListener('click', function (e) {
      var target = e.target.closest('[data-wp-action]');
      if (!target || !slot.contains(target)) return;

      var action = target.getAttribute('data-wp-action');
      var dayIdx = parseInt(target.getAttribute('data-day-idx'), 10);

      switch (action) {
        case 'toggle-complete':
          e.stopPropagation();
          toggleDayComplete(dayIdx);
          break;

        case 'toggle-home-guide':
          uiState.homeGuideOpen = !uiState.homeGuideOpen;
          renderHomeTodayCard();
          break;

        case 'goto-plan':
          if (window.RG && typeof window.RG.navigate === 'function') {
            window.RG.navigate('plan', 'weekly');
          }
          break;

        case 'goto-races':
          if (window.RG && typeof window.RG.navigate === 'function') {
            window.RG.navigate('plan', 'races');
          }
          break;

        case 'toggle-double':
          e.stopPropagation();
          toggleDoubleDay(dayIdx);
          break;

        case 'set-main-time':
          setMainTime(target.getAttribute('data-time'));
          break;

        case 'set-freq':
          setFrequency(target.getAttribute('data-freq'));
          break;

        case 'ai-generate':
          autoGeneratePlan();
          break;

        case 'toggle-zones':
          uiState.showZonesPanel = !uiState.showZonesPanel;
          renderPlanWeeklyView();
          break;

        case 'toggle-day-guide':
          uiState.expandedDayIdx = uiState.expandedDayIdx === dayIdx ? null : dayIdx;
          renderPlanWeeklyView();
          break;

        case 'start-or-exec-swap':
          e.stopPropagation();
          if (uiState.swapSourceIdx === null) {
            uiState.swapSourceIdx = dayIdx;
            renderPlanWeeklyView();
          } else if (uiState.swapSourceIdx === dayIdx) {
            uiState.swapSourceIdx = null;
            renderPlanWeeklyView();
          } else {
            swapDays(uiState.swapSourceIdx, dayIdx);
          }
          break;

        case 'exec-swap':
          if (uiState.swapSourceIdx !== null) {
            swapDays(uiState.swapSourceIdx, dayIdx);
          }
          break;

        case 'cancel-swap':
          uiState.swapSourceIdx = null;
          renderPlanWeeklyView();
          break;

        case 'cal-prev':
          uiState.calMonth -= 1;
          if (uiState.calMonth < 0) {
            uiState.calMonth = 11;
            uiState.calYear -= 1;
          }
          uiState.selectedCalDate = null;
          renderPlanWeeklyView();
          break;

        case 'cal-next':
          uiState.calMonth += 1;
          if (uiState.calMonth > 11) {
            uiState.calMonth = 0;
            uiState.calYear += 1;
          }
          uiState.selectedCalDate = null;
          renderPlanWeeklyView();
          break;

        case 'select-cal-date': {
          var ds = target.getAttribute('data-date');
          uiState.selectedCalDate = uiState.selectedCalDate === ds ? null : ds;
          renderPlanWeeklyView();
          break;
        }

        case 'clear-cal-date':
          uiState.selectedCalDate = null;
          renderPlanWeeklyView();
          break;
      }
    });
  }

  function init() {
    if (uiState.initialized) return;
    uiState.initialized = true;

    injectStyles();
    ensureWeeklyPlan(false);

    window.addEventListener('rg:goal-changed', function () {
      handleGoalChanged();
    });

    window.addEventListener('rg:workout-synced', function (ev) {
      handleWorkoutSynced(ev && ev.detail);
    });

    window.addEventListener('rg:state-changed', function () {
      render();
    });

    window.addEventListener('rg:tab-changed', function (ev) {
      var tab = ev && ev.detail && ev.detail.tab;
      if (!tab || tab === 'home' || tab === 'plan') {
        render();
      }
    });
  }

  function render() {
    if (uiState.rendering) return;
    uiState.rendering = true;
    try {
      injectStyles();
      renderHomeTodayCard();
      renderPlanWeeklyView();
    } finally {
      uiState.rendering = false;
    }
  }

  function register() {
    if (window.RG && typeof window.RG.registerModule === 'function') {
      window.RG.registerModule('weekly-plan', {
        init: init,
        render: render
      });
    }
  }

  if (window.RG && typeof window.RG.registerModule === 'function') {
    register();
  } else {
    document.addEventListener('DOMContentLoaded', register);
  }
})();
