/* ==========================================================================
   RUNNERGIZER — Direct Samsung Health (Health Connect) & Watch Sync Engine
   Mount slots: #slot-home-sync, #slot-gear-sync
   Direct Connect: Samsung Health (Health Connect SDK), Garmin Connect,
                   Nike Run Club (NRC), Strava, Apple HealthKit
   Optional Secondary: GPX / TCX / CSV direct file parser
   ========================================================================== */
(function () {
  'use strict';

  const MODULE_NAME = 'sync-engine';

  const PLATFORMS = [
    {
      id: 'samsung',
      name: '삼성헬스',
      sub: 'Health Connect',
      os: ['android'],
      color: '#1428A0',
      badge: '갤럭시 워치',
      icon: '⌚',
      guide: '삼성헬스 → 설정 → 헬스 커넥트 켜기 → 러너자이져 권한 허용',
      guideAndroid: '삼성헬스 → 설정 → 헬스 커넥트 켜기 → 러너자이져 권한 허용'
    },
    {
      id: 'apple',
      name: '애플워치',
      sub: 'Apple 건강',
      os: ['ios'],
      color: '#EF4444',
      badge: '애플워치',
      icon: '❤️',
      guide: '아이폰 건강 앱 → 공유 → 앱 → 러너자이져 → 운동·심박·경로 읽기 허용',
      guideIos: '아이폰 건강 앱 → 공유 → 앱 → 러너자이져 → 운동·심박·경로 읽기 허용'
    },
    {
      id: 'garmin',
      name: '가민',
      sub: 'Health Connect · Apple 건강',
      color: '#007CC3',
      badge: '포러너·피닉스',
      icon: '🧭',
      guide: '가민 커넥트 → 설정 → 연결된 앱 → 헬스 커넥트(아이폰은 Apple 건강) 허용',
      guideAndroid: '가민 커넥트 → 설정 → 연결된 앱 → 헬스 커넥트 허용',
      guideIos: '가민 커넥트 → 설정 → 연결된 앱 → Apple 건강 허용'
    },
    {
      id: 'nrc',
      name: '나이키 런 클럽',
      sub: 'Health Connect · Apple 건강',
      color: '#111827',
      badge: 'NRC',
      icon: '✔️',
      guide: 'NRC → 설정 → 헬스 커넥트(아이폰은 Apple 건강) 데이터 공유 켜기',
      guideAndroid: 'NRC → 설정 → 헬스 커넥트 데이터 공유 켜기',
      guideIos: 'NRC → 설정 → Apple 건강 데이터 공유 켜기'
    },
    {
      id: 'strava',
      name: '스트라바',
      sub: 'Health Connect · Apple 건강',
      color: '#FC4C02',
      badge: '자동 동기화',
      icon: '🔥',
      guide: '스트라바 → 설정 → 앱·서비스 연결 → 헬스 커넥트(아이폰은 Apple 건강) 켜기',
      guideAndroid: '스트라바 → 설정 → 앱·서비스 연결 → 헬스 커넥트 켜기',
      guideIos: '스트라바 → 설정 → 앱·서비스 연결 → Apple 건강 켜기'
    }
  ];

  // 실제 한국 주요 러닝 코스 위경도 기반 체험 데이터 (웹 미리보기 원탭 동기화용)
  const DEMO_COURSES = [
    {
      title: '대구 신천~수성못 모닝 템포런',
      location: '대구 수성구 신천·수성못',
      weather: '맑음 13°C',
      distance: 10.12,
      durationSec: 3098,
      avgHr: 156,
      maxHr: 175,
      cadence: 179,
      elevationGain: 44,
      splitPaces: [318, 314, 310, 308, 306, 304, 302, 300, 298, 294],
      splitHrs: [142, 147, 151, 154, 156, 159, 162, 165, 168, 173],
      waypoints: [
        [35.8278, 128.6175, 44],
        [35.8289, 128.6132, 43],
        [35.8335, 128.6098, 41],
        [35.8412, 128.6079, 40],
        [35.8495, 128.6064, 39],
        [35.8568, 128.6062, 38],
        [35.8512, 128.6085, 40],
        [35.8424, 128.6104, 42],
        [35.8342, 128.6126, 44],
        [35.8281, 128.6172, 45]
      ]
    },
    {
      title: '한강 반포~잠원 리버사이드 러닝',
      location: '서울 서초구 반포 한강공원',
      weather: '쾌청 15°C',
      distance: 8.45,
      durationSec: 2636,
      avgHr: 151,
      maxHr: 169,
      cadence: 176,
      elevationGain: 28,
      splitPaces: [322, 317, 314, 312, 310, 308, 305, 302],
      splitHrs: [139, 144, 148, 151, 153, 156, 160, 165],
      waypoints: [
        [37.5098, 126.9951, 16],
        [37.5122, 127.0005, 17],
        [37.5156, 127.0068, 17],
        [37.5194, 127.0124, 18],
        [37.5231, 127.0185, 19],
        [37.5205, 127.0142, 18],
        [37.5162, 127.0079, 17],
        [37.5128, 127.0014, 16],
        [37.5101, 126.9956, 16]
      ]
    },
    {
      title: '올림픽공원 몽촌토성 업다운 런',
      location: '서울 송파구 올림픽공원',
      weather: '선선 12°C',
      distance: 6.24,
      durationSec: 1996,
      avgHr: 153,
      maxHr: 172,
      cadence: 175,
      elevationGain: 78,
      splitPaces: [326, 322, 328, 316, 312, 308],
      splitHrs: [141, 148, 158, 155, 159, 167],
      waypoints: [
        [37.5182, 127.1156, 22],
        [37.5218, 127.1182, 31],
        [37.5236, 127.1228, 39],
        [37.5221, 127.1274, 35],
        [37.5184, 127.1282, 27],
        [37.5159, 127.1235, 25],
        [37.5168, 127.1184, 24],
        [37.5182, 127.1159, 22]
      ]
    },
    {
      title: '남산 북측순환로 힐 트레이닝',
      location: '서울 중구 남산 북측순환로',
      weather: '맑음 11°C',
      distance: 7.52,
      durationSec: 2496,
      avgHr: 160,
      maxHr: 180,
      cadence: 174,
      elevationGain: 162,
      splitPaces: [348, 342, 336, 329, 322, 319, 316],
      splitHrs: [148, 157, 165, 168, 162, 161, 166],
      waypoints: [
        [37.5582, 126.9998, 92],
        [37.5564, 126.9954, 118],
        [37.5542, 126.9906, 146],
        [37.5522, 126.9862, 168],
        [37.5515, 126.9835, 175],
        [37.5536, 126.9885, 148],
        [37.5561, 126.9942, 115],
        [37.5581, 126.9995, 92]
      ]
    },
    {
      title: '부산 해운대~광안리 오션브리즈 런',
      location: '부산 해운대·광안리 해변',
      weather: '해풍 16°C',
      distance: 12.15,
      durationSec: 3827,
      avgHr: 152,
      maxHr: 171,
      cadence: 177,
      elevationGain: 54,
      splitPaces: [326, 322, 319, 316, 315, 314, 312, 311, 310, 309, 307, 303],
      splitHrs: [138, 142, 145, 148, 150, 152, 154, 156, 158, 161, 164, 169],
      waypoints: [
        [35.1587, 129.1604, 6],
        [35.1574, 129.1528, 7],
        [35.1562, 129.1446, 11],
        [35.1598, 129.1382, 14],
        [35.1592, 129.1310, 10],
        [35.1544, 129.1228, 8],
        [35.1531, 129.1186, 6],
        [35.1560, 129.1265, 9],
        [35.1591, 129.1392, 13],
        [35.1578, 129.1518, 7],
        [35.1586, 129.1601, 6]
      ]
    }
  ];

  let isSyncing = false;
  let nativeStatus = null;
  let otaStatus = null;
  let otaBannerData = null;
  let selectedPlatform = 'samsung';
  let demoCursor = 0;
  let fileDrawerOpen = false;
  let securityGuideOpen = false;
  let otaDrawerOpen = false;
  let openGuideId = null;

  // ------------------------------------------------------------------------
  // Utilities
  // ------------------------------------------------------------------------
  function getRG() {
    return window.RG || null;
  }

  function ensureSyncState() {
    const RG = getRG();
    if (!RG || !RG.state) return null;
    if (!Array.isArray(RG.state.workouts)) RG.state.workouts = [];
    if (!RG.state.sync || typeof RG.state.sync !== 'object') {
      RG.state.sync = {
        activePlatform: 'samsung',
        connected: { samsung: false, garmin: false, nrc: false, strava: false, apple: false },
        lastSyncAt: null,
        lastSource: null,
        demoIndex: 0
      };
    }
    if (!PLATFORMS.some((p) => p.id === RG.state.sync.activePlatform)) {
      RG.state.sync.activePlatform = 'samsung';
    }
    selectedPlatform = RG.state.sync.activePlatform || 'samsung';
    const visibleNow = getVisiblePlatforms(getDeviceOS());
    if (!visibleNow.some((p) => p.id === selectedPlatform)) {
      selectedPlatform = visibleNow[0].id;
      RG.state.sync.activePlatform = selectedPlatform;
    }
    demoCursor = Number(RG.state.sync.demoIndex || 0);
    return RG.state.sync;
  }

  function formatPace(secPerKm) {
    if (!Number.isFinite(secPerKm) || secPerKm <= 0) return '5:30';
    const rounded = Math.round(secPerKm);
    const m = Math.floor(rounded / 60);
    const s = rounded % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function formatDuration(totalSec) {
    if (!Number.isFinite(totalSec) || totalSec <= 0) return '00:00';
    const sec = Math.round(totalSec);
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) {
      return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function formatToday() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return { date: `${y}-${m}-${day}`, time: `${hh}:${mm}` };
  }

  function formatRelativeTime(iso) {
    if (!iso) return '아직 동기화 기록 없음';
    try {
      const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
      if (diffMin < 1) return '방금 전 동기화';
      if (diffMin < 60) return `${diffMin}분 전 동기화`;
      const diffHr = Math.floor(diffMin / 60);
      if (diffHr < 24) return `${diffHr}시간 전 동기화`;
      return `${Math.floor(diffHr / 24)}일 전 동기화`;
    } catch (_) {
      return '동기화 완료';
    }
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function haversineKm(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function interpolateWaypoints(waypoints, targetPoints, durationSec) {
    if (!Array.isArray(waypoints) || waypoints.length < 2) return [];
    const pts = [];
    const segs = waypoints.length - 1;
    const stepsPerSeg = Math.max(4, Math.floor(targetPoints / segs));
    let idx = 0;
    const total = segs * stepsPerSeg;

    for (let s = 0; s < segs; s++) {
      const [lat1, lng1, ele1] = waypoints[s];
      const [lat2, lng2, ele2] = waypoints[s + 1];
      for (let k = 0; k < stepsPerSeg; k++) {
        if (s > 0 && k === 0) continue;
        const frac = k / stepsPerSeg;
        const wave = Math.sin(frac * Math.PI) * 0.00025;
        const lat = lat1 + (lat2 - lat1) * frac + wave;
        const lng = lng1 + (lng2 - lng1) * frac - wave * 0.6;
        const ele = ele1 + (ele2 - ele1) * frac;
        pts.push({
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          ele: Number(ele.toFixed(1)),
          t: Math.round((idx / Math.max(1, total)) * durationSec)
        });
        idx++;
      }
    }
    const last = waypoints[waypoints.length - 1];
    pts.push({
      lat: Number(last[0].toFixed(6)),
      lng: Number(last[1].toFixed(6)),
      ele: Number(last[2].toFixed(1)),
      t: Math.round(durationSec)
    });
    return pts;
  }

  function downsampleTrack(track, maxPoints) {
    if (!Array.isArray(track) || track.length <= maxPoints) return track || [];
    const out = [];
    const step = (track.length - 1) / (maxPoints - 1);
    for (let i = 0; i < maxPoints; i++) {
      out.push(track[Math.round(i * step)]);
    }
    return out;
  }

  function getNativeBridge() {
    if (window.RunnergizerNative) return window.RunnergizerNative;
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.RunnergizerNative) {
      return {
        isNativeIOS: () => true,
        isNativeAndroid: () => false,
        getPlatform: () => 'ios',
        requestHealthPermissions: () => window.webkit.messageHandlers.RunnergizerNative.postMessage({ action: 'requestPermissions' }),
        openHealthConnectSettings: () => window.webkit.messageHandlers.RunnergizerNative.postMessage({ action: 'openHealthSettings' }),
        syncTodayRuns: (platform) => {
          window.webkit.messageHandlers.RunnergizerNative.postMessage({ action: 'syncTodayRuns', platform });
          return JSON.stringify({ ok: true, async: true });
        }
      };
    }
    return null;
  }

  function isNativeEnv() {
    return Boolean(getNativeBridge());
  }

  function getPlatformMeta(id) {
    return PLATFORMS.find((p) => p.id === id) || PLATFORMS[0];
  }

  // ------------------------------------------------------------------------
  // Workout Normalization & Commit (triggers rg:workout-synced!)
  // ------------------------------------------------------------------------
  function normalizeWorkout(raw) {
    const now = formatToday();
    const distance = Math.max(0.1, Number(Number(raw.distance || raw.distanceKm || 5.0).toFixed(2)));
    let durationSec = Math.round(Number(raw.durationSec || 0));
    if (!durationSec && raw.avgPaceSec) {
      durationSec = Math.round(distance * Number(raw.avgPaceSec));
    }
    if (!durationSec) durationSec = Math.round(distance * 320);

    const avgPaceSec = Math.round(Number(raw.avgPaceSec || (durationSec / distance)));
    const avgPaceStr = formatPace(avgPaceSec);
    const durationStr = formatDuration(durationSec);
    const avgHr = Math.round(Number(raw.avgHr || 152));
    const maxHr = Math.max(avgHr + 6, Math.round(Number(raw.maxHr || (avgHr + 18))));
    const cadence = Math.round(Number(raw.cadence || 176));
    const elevationGain = Math.max(0, Math.round(Number(raw.elevationGain || raw.elevation || 0)));
    const calories = Math.round(Number(raw.calories || Math.round(distance * 66)));

    let splits = Array.isArray(raw.splits) ? raw.splits : [];
    if (!splits.length) {
      const fullKms = Math.max(1, Math.floor(distance));
      splits = [];
      for (let km = 1; km <= fullKms; km++) {
        const delta = Math.round((fullKms / 2 - km) * 2.5);
        const pSec = Math.max(180, avgPaceSec + delta);
        splits.push({
          km,
          paceSec: pSec,
          pace: formatPace(pSec),
          hr: Math.min(maxHr, Math.max(120, avgHr - 8 + Math.round((km / fullKms) * 16))),
          eleDiff: km % 3 === 0 ? 6 : km % 2 === 0 ? 2 : -2
        });
      }
    } else {
      splits = splits.map((s, idx) => {
        const pSec = Math.round(Number(s.paceSec || avgPaceSec));
        return {
          km: Number(s.km || idx + 1),
          paceSec: pSec,
          pace: s.pace || formatPace(pSec),
          hr: Math.round(Number(s.hr || avgHr)),
          eleDiff: Math.round(Number(s.eleDiff || 0))
        };
      });
    }

    let gpsTrack = Array.isArray(raw.gpsTrack) ? raw.gpsTrack : [];
    if (gpsTrack.length < 2) {
      // 실제 GPS 경로가 없으면(트레드밀·경로 미동의) 가짜 코스를 만들지 않는다
      gpsTrack = [];
    } else {
      gpsTrack = downsampleTrack(gpsTrack, 220);
    }
    const trackLen = Math.max(1, gpsTrack.length - 1);
    gpsTrack = gpsTrack.map((pt, i) => {
      const ratio = i / trackLen;
      const ptHr = pt.hr && pt.hr > 40
        ? Math.round(pt.hr)
        : Math.min(maxHr, Math.max(115, Math.round(avgHr - 10 + ratio * 18 + Math.sin(i * 0.45) * 3)));
      const ptPace = pt.paceSec && pt.paceSec > 120
        ? Math.round(pt.paceSec)
        : Math.max(180, Math.round(avgPaceSec + (0.5 - ratio) * 14 + Math.cos(i * 0.5) * 4));
      return {
        lat: Number(Number(pt.lat).toFixed(6)),
        lng: Number(Number(pt.lng).toFixed(6)),
        ele: Number(Number(pt.ele != null ? pt.ele : 20).toFixed(1)),
        t: Math.round(Number(pt.t != null ? pt.t : ratio * durationSec)),
        hr: ptHr,
        paceSec: ptPace
      };
    });

    const startTimeVal = raw.startTime || raw.time || now.time;
    return {
      id: raw.id || `sync_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      date: raw.date || now.date,
      startTime: startTimeVal,
      time: startTimeVal,
      title: raw.title || '오늘의 러닝',
      location: raw.location || '대한민국 러닝 코스',
      source: raw.source || selectedPlatform,
      sourceName: raw.sourceName || getPlatformMeta(raw.source || selectedPlatform).name,
      distance,
      distanceKm: distance,
      durationSec,
      duration: durationSec,
      durationText: durationStr,
      avgPaceSec,
      avgPace: avgPaceStr,
      pace: avgPaceStr,
      avgHr,
      maxHr,
      cadence,
      elevationGain,
      elevation: elevationGain,
      calories,
      weather: (raw.weather && !/^맑음 14°C$/.test(raw.weather)) ? raw.weather : '',
      shoeId: raw.shoeId || null,
      memo: raw.memo || '',
      splits,
      gpsTrack,
      route: gpsTrack.map((p) => [p.lat, p.lng]),
      routeStatus: gpsTrack.length >= 2 ? 'ok' : (raw.routeStatus || 'none')
    };
  }

  function commitSyncedWorkout(rawWorkout, askShoe) {
    const RG = getRG();
    if (!RG || !RG.state) return null;
    const syncState = ensureSyncState();
    const workout = normalizeWorkout(rawWorkout);

    RG.state.workouts.unshift(workout);
    if (syncState) {
      syncState.lastSyncAt = new Date().toISOString();
      syncState.lastSource = workout.sourceName;
      if (syncState.connected && workout.source in syncState.connected) {
        syncState.connected[workout.source] = true;
      }
    }

    if (typeof RG.save === 'function') RG.save();

    window.dispatchEvent(
      new CustomEvent('rg:workout-synced', {
        detail: { workout, askShoe: askShoe !== false }
      })
    );
    window.dispatchEvent(
      new CustomEvent('rg:state-changed', {
        detail: { source: MODULE_NAME, workout }
      })
    );

    if (typeof RG.toast === 'function') {
      RG.toast(`⚡ ${workout.sourceName} ${workout.distance.toFixed(2)}km 동기화 완료!`);
    }
    render();
    return workout;
  }

  function setSyncResult(ok, text) {
    const syncState = ensureSyncState();
    if (syncState) syncState.lastResult = { ok: Boolean(ok), text: String(text || ''), at: new Date().toISOString() };
    const RG = getRG();
    if (RG && typeof RG.save === 'function') RG.save(true);
  }

  // 여러 건을 한 번에 반영 (이미 있는 기록은 건너뜀)
  function commitSyncedWorkoutsBatch(rawList) {
    const RG = getRG();
    if (!RG || !RG.state) return 0;
    const syncState = ensureSyncState();
    const existing = new Set((RG.state.workouts || []).map((w) => w && w.id));
    const fresh = [];
    let updated = 0;
    rawList.forEach((raw) => {
      if (!raw) return;
      // 헬스 커넥트 기록은 다시 가져올 때 최신 계산값으로 덮어쓴다 (신발·메모는 유지)
      if (existing.has(raw.id) && String(raw.id || '').indexOf('hc_') === 0) {
        const idx = RG.state.workouts.findIndex((w) => w && w.id === raw.id);
        if (idx >= 0) {
          const prev = RG.state.workouts[idx];
          const next = normalizeWorkout(raw);
          if (prev.shoeId) next.shoeId = prev.shoeId;
          if (prev.memo) next.memo = prev.memo;
          // 동의 받아 불러온 실제 경로는 재동기화해도 유지
          if ((!next.gpsTrack || next.gpsTrack.length < 2) && Array.isArray(prev.gpsTrack) && prev.gpsTrack.length >= 2) {
            next.gpsTrack = prev.gpsTrack;
            next.route = prev.route;
            next.routeStatus = 'ok';
          }
          RG.state.workouts[idx] = next;
          updated += 1;
        }
        return;
      }
      if (existing.has(raw.id)) return;
      const w = normalizeWorkout(raw);
      existing.add(w.id);
      fresh.push(w);
    });
    if (!fresh.length) {
      if (updated && typeof RG.save === 'function') RG.save(true);
      return 0;
    }
    const key = (w) => `${w.date || ''} ${w.startTime || ''}`;
    RG.state.workouts = fresh.concat(RG.state.workouts || []).sort((a, b) => (key(a) < key(b) ? 1 : key(a) > key(b) ? -1 : 0));
    const newest = fresh.slice().sort((a, b) => (key(a) < key(b) ? 1 : -1))[0];
    if (syncState) {
      syncState.lastSyncAt = new Date().toISOString();
      syncState.lastSource = newest.sourceName;
      if (syncState.connected && newest.source in syncState.connected) syncState.connected[newest.source] = true;
    }
    if (typeof RG.save === 'function') RG.save(true);
    window.dispatchEvent(new CustomEvent('rg:workout-synced', { detail: { workout: newest, askShoe: fresh.length === 1 } }));
    window.dispatchEvent(new CustomEvent('rg:state-changed', { detail: { source: MODULE_NAME, workout: newest } }));
    return fresh.length;
  }

  // ------------------------------------------------------------------------
  // GPX / TCX / CSV Real File Parsers (Optional Secondary Feature)
  // ------------------------------------------------------------------------
  function computeSplitsFromPoints(points) {
    const splits = [];
    if (points.length < 2) return splits;

    let cumDist = 0;
    let nextKm = 1;
    let splitStartIdx = 0;

    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const curr = points[i];
      const d = haversineKm(prev.lat, prev.lng, curr.lat, curr.lng);
      if (d < 0.5) cumDist += d;

      while (cumDist >= nextKm && nextKm <= 60) {
        const segPts = points.slice(splitStartIdx, i + 1);
        const dt = Math.max(120, (curr.t - points[splitStartIdx].t) || 320);
        const hrs = segPts.map((p) => p.hr).filter((v) => v > 40);
        const avgSplitHr = hrs.length ? Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) : 152;
        const eleDiff = Math.round((curr.ele || 0) - (points[splitStartIdx].ele || 0));

        splits.push({
          km: nextKm,
          paceSec: Math.round(dt),
          pace: formatPace(dt),
          hr: avgSplitHr,
          eleDiff
        });
        splitStartIdx = i;
        nextKm++;
      }
    }
    return splits;
  }

  function parseGPX(xmlText, fileName) {
    const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
    if (doc.querySelector('parsererror')) {
      throw new Error('올바른 GPX XML 형식이 아닙니다.');
    }

    const trkpts = Array.from(doc.getElementsByTagName('trkpt'));
    if (trkpts.length < 2) {
      throw new Error('GPX 파일에 GPS 트랙 포인트(trkpt)가 부족합니다.');
    }

    const nameEl = doc.querySelector('trk > name') || doc.querySelector('metadata > name');
    const title = (nameEl && nameEl.textContent.trim()) || (fileName || 'GPX 러닝').replace(/\.gpx$/i, '');

    let startMs = null;
    let totalDist = 0;
    let eleGain = 0;
    let lastEle = null;
    const hrValues = [];
    const cadValues = [];
    const points = [];

    trkpts.forEach((pt, idx) => {
      const lat = parseFloat(pt.getAttribute('lat'));
      const lng = parseFloat(pt.getAttribute('lon'));
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      const eleNode = pt.getElementsByTagName('ele')[0];
      const ele = eleNode ? parseFloat(eleNode.textContent) : 20;

      const timeNode = pt.getElementsByTagName('time')[0];
      const tMs = timeNode ? Date.parse(timeNode.textContent) : NaN;
      if (startMs === null && Number.isFinite(tMs)) startMs = tMs;
      const tSec = Number.isFinite(tMs) && startMs !== null
        ? Math.max(0, Math.round((tMs - startMs) / 1000))
        : idx * 5;

      let hr = 0;
      const allChildren = pt.getElementsByTagName('*');
      for (let c = 0; c < allChildren.length; c++) {
        const local = (allChildren[c].localName || allChildren[c].nodeName || '').toLowerCase();
        if (local === 'hr' || local === 'heartrate') {
          const val = parseFloat(allChildren[c].textContent);
          if (val > 40 && val < 230) {
            hr = val;
            hrValues.push(val);
          }
        } else if (local === 'cad' || local === 'cadence' || local === 'runcadence') {
          let val = parseFloat(allChildren[c].textContent);
          if (val > 40 && val < 240) {
            if (val < 120) val *= 2;
            cadValues.push(val);
          }
        }
      }

      if (points.length > 0) {
        const prev = points[points.length - 1];
        const seg = haversineKm(prev.lat, prev.lng, lat, lng);
        if (seg < 0.5) totalDist += seg;
      }
      if (lastEle !== null && Number.isFinite(ele)) {
        const diff = ele - lastEle;
        if (diff > 0.6 && diff < 25) eleGain += diff;
      }
      if (Number.isFinite(ele)) lastEle = ele;

      points.push({
        lat,
        lng,
        ele: Number.isFinite(ele) ? ele : 20,
        t: tSec,
        hr
      });
    });

    const durationSec = points.length > 1
      ? Math.max(60, points[points.length - 1].t - points[0].t)
      : Math.round(totalDist * 320);

    const startDate = startMs ? new Date(startMs) : new Date();
    const date = `${startDate.getFullYear()}-${String(startDate.getMonth() + 1).padStart(2, '0')}-${String(startDate.getDate()).padStart(2, '0')}`;
    const time = `${String(startDate.getHours()).padStart(2, '0')}:${String(startDate.getMinutes()).padStart(2, '0')}`;

    const avgHr = hrValues.length ? Math.round(hrValues.reduce((a, b) => a + b, 0) / hrValues.length) : 152;
    const maxHr = hrValues.length ? Math.round(Math.max(...hrValues)) : avgHr + 18;
    const cadence = cadValues.length ? Math.round(cadValues.reduce((a, b) => a + b, 0) / cadValues.length) : 176;
    const splits = computeSplitsFromPoints(points);

    return {
      date,
      time,
      title,
      location: 'GPX 코스 업로드',
      source: 'gpx',
      sourceName: 'GPX 파일',
      distance: Number(Math.max(0.1, totalDist).toFixed(2)),
      durationSec,
      avgPaceSec: Math.round(durationSec / Math.max(0.1, totalDist)),
      avgHr,
      maxHr,
      cadence,
      elevationGain: Math.round(eleGain),
      splits,
      gpsTrack: points.map(({ lat, lng, ele, t, hr }) => ({ lat, lng, ele, t, hr }))
    };
  }

  function parseTCX(xmlText, fileName) {
    const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
    if (doc.querySelector('parsererror')) {
      throw new Error('올바른 TCX XML 형식이 아닙니다.');
    }

    const tps = Array.from(doc.getElementsByTagName('Trackpoint'));
    const laps = Array.from(doc.getElementsByTagName('Lap'));
    const title = (fileName || 'TCX 러닝').replace(/\.tcx$/i, '');

    let startMs = null;
    let totalDistM = 0;
    let eleGain = 0;
    let lastEle = null;
    const hrValues = [];
    const cadValues = [];
    const points = [];

    tps.forEach((tp, idx) => {
      const timeNode = tp.getElementsByTagName('Time')[0];
      const tMs = timeNode ? Date.parse(timeNode.textContent) : NaN;
      if (startMs === null && Number.isFinite(tMs)) startMs = tMs;
      const tSec = Number.isFinite(tMs) && startMs !== null
        ? Math.max(0, Math.round((tMs - startMs) / 1000))
        : idx * 5;

      const distNode = tp.getElementsByTagName('DistanceMeters')[0];
      if (distNode) {
        const dVal = parseFloat(distNode.textContent);
        if (Number.isFinite(dVal) && dVal > totalDistM) totalDistM = dVal;
      }

      const hrParent = tp.getElementsByTagName('HeartRateBpm')[0];
      let hr = 0;
      if (hrParent) {
        const valNode = hrParent.getElementsByTagName('Value')[0];
        const v = valNode ? parseFloat(valNode.textContent) : NaN;
        if (v > 40 && v < 230) {
          hr = v;
          hrValues.push(v);
        }
      }

      const allNodes = tp.getElementsByTagName('*');
      for (let i = 0; i < allNodes.length; i++) {
        const ln = (allNodes[i].localName || allNodes[i].nodeName || '').toLowerCase();
        if (ln === 'runcadence' || ln === 'cadence') {
          let c = parseFloat(allNodes[i].textContent);
          if (c > 40 && c < 240) {
            if (c < 120) c *= 2;
            cadValues.push(c);
          }
        }
      }

      const latNode = tp.getElementsByTagName('LatitudeDegrees')[0];
      const lngNode = tp.getElementsByTagName('LongitudeDegrees')[0];
      const altNode = tp.getElementsByTagName('AltitudeMeters')[0];
      const ele = altNode ? parseFloat(altNode.textContent) : 20;

      if (lastEle !== null && Number.isFinite(ele)) {
        const diff = ele - lastEle;
        if (diff > 0.6 && diff < 25) eleGain += diff;
      }
      if (Number.isFinite(ele)) lastEle = ele;

      if (latNode && lngNode) {
        const lat = parseFloat(latNode.textContent);
        const lng = parseFloat(lngNode.textContent);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          points.push({ lat, lng, ele: Number.isFinite(ele) ? ele : 20, t: tSec, hr });
        }
      }
    });

    let lapTimeSec = 0;
    let lapDistM = 0;
    laps.forEach((lap) => {
      const tNode = lap.getElementsByTagName('TotalTimeSeconds')[0];
      const dNode = lap.getElementsByTagName('DistanceMeters')[0];
      if (tNode) lapTimeSec += parseFloat(tNode.textContent) || 0;
      if (dNode) lapDistM += parseFloat(dNode.textContent) || 0;
    });

    let distanceKm = Math.max(totalDistM, lapDistM) / 1000;
    if (distanceKm < 0.05 && points.length > 1) {
      let d = 0;
      for (let i = 1; i < points.length; i++) {
        d += haversineKm(points[i - 1].lat, points[i - 1].lng, points[i].lat, points[i].lng);
      }
      distanceKm = d;
    }
    if (distanceKm < 0.05) {
      throw new Error('TCX 파일에서 유효한 거리 데이터를 찾지 못했습니다.');
    }

    const durationSec = lapTimeSec > 30
      ? Math.round(lapTimeSec)
      : (points.length > 1 ? Math.max(60, points[points.length - 1].t) : Math.round(distanceKm * 320));

    const startDate = startMs ? new Date(startMs) : new Date();
    const date = `${startDate.getFullYear()}-${String(startDate.getMonth() + 1).padStart(2, '0')}-${String(startDate.getDate()).padStart(2, '0')}`;
    const time = `${String(startDate.getHours()).padStart(2, '0')}:${String(startDate.getMinutes()).padStart(2, '0')}`;

    const avgHr = hrValues.length ? Math.round(hrValues.reduce((a, b) => a + b, 0) / hrValues.length) : 154;
    const maxHr = hrValues.length ? Math.round(Math.max(...hrValues)) : avgHr + 18;
    const cadence = cadValues.length ? Math.round(cadValues.reduce((a, b) => a + b, 0) / cadValues.length) : 176;
    const splits = points.length >= 2 ? computeSplitsFromPoints(points) : [];

    return {
      date,
      time,
      title,
      location: 'TCX 기기 파일',
      source: 'tcx',
      sourceName: 'TCX 파일',
      distance: Number(distanceKm.toFixed(2)),
      durationSec,
      avgPaceSec: Math.round(durationSec / distanceKm),
      avgHr,
      maxHr,
      cadence,
      elevationGain: Math.round(eleGain),
      splits,
      gpsTrack: points.map(({ lat, lng, ele, t, hr }) => ({ lat, lng, ele, t, hr }))
    };
  }

  function parseTimeStringToSec(str) {
    if (!str) return 0;
    const s = String(str).trim();
    if (/^\d+(\.\d+)?$/.test(s)) return Math.round(parseFloat(s));
    const parts = s.split(':').map((n) => parseFloat(n));
    if (parts.some((n) => !Number.isFinite(n))) return 0;
    if (parts.length === 3) return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
    if (parts.length === 2) return Math.round(parts[0] * 60 + parts[1]);
    return 0;
  }

  function parseCSV(csvText, fileName) {
    const lines = csvText
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      throw new Error('CSV 파일에 헤더와 최소 1줄 이상의 데이터가 필요합니다.');
    }

    const splitRow = (line) => {
      const cells = [];
      let cur = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          inQuotes = !inQuotes;
        } else if (ch === ',' && !inQuotes) {
          cells.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
      cells.push(cur.trim());
      return cells;
    };

    const headers = splitRow(lines[0]).map((h) => h.toLowerCase());
    const findCol = (patterns) => headers.findIndex((h) => patterns.some((p) => h.includes(p)));

    const idxLat = findCol(['lat', '위도']);
    const idxLng = findCol(['lng', 'lon', '경도']);
    const idxEle = findCol(['ele', 'alt', '고도']);
    const idxDist = findCol(['distance', 'dist', '거리', 'km']);
    const idxDur = findCol(['duration', 'moving', 'elapsed', '시간', 'time']);
    const idxPace = findCol(['pace', '페이스']);
    const idxHr = findCol(['hr', 'heart', '심박']);
    const idxCad = findCol(['cad', '케이던스', 'spm']);
    const idxDate = findCol(['date', '날짜']);
    const idxTitle = findCol(['title', 'name', '제목', '활동']);

    if (idxLat >= 0 && idxLng >= 0 && lines.length >= 4) {
      const pts = [];
      const hrs = [];
      const cads = [];
      let totalDist = 0;
      let eleGain = 0;
      let lastEle = null;

      for (let r = 1; r < lines.length; r++) {
        const row = splitRow(lines[r]);
        const lat = parseFloat(row[idxLat]);
        const lng = parseFloat(row[idxLng]);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const ele = idxEle >= 0 ? (parseFloat(row[idxEle]) || 20) : 20;
        const hr = idxHr >= 0 ? (parseFloat(row[idxHr]) || 0) : 0;
        if (hr > 40 && hr < 230) hrs.push(hr);
        if (idxCad >= 0) {
          let c = parseFloat(row[idxCad]);
          if (c > 40 && c < 240) {
            if (c < 120) c *= 2;
            cads.push(c);
          }
        }
        if (pts.length > 0) {
          const d = haversineKm(pts[pts.length - 1].lat, pts[pts.length - 1].lng, lat, lng);
          if (d < 0.5) totalDist += d;
        }
        if (lastEle !== null && ele - lastEle > 0.6) eleGain += ele - lastEle;
        lastEle = ele;
        pts.push({ lat, lng, ele, t: (r - 1) * 5, hr });
      }
      if (pts.length >= 2) {
        const durationSec = Math.max(60, pts[pts.length - 1].t);
        const avgHr = hrs.length ? Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) : 152;
        return {
          title: (fileName || 'CSV 트랙 러닝').replace(/\.csv$/i, ''),
          location: 'CSV 트랙 업로드',
          source: 'csv',
          sourceName: 'CSV 파일',
          distance: Number(Math.max(0.1, totalDist).toFixed(2)),
          durationSec,
          avgPaceSec: Math.round(durationSec / Math.max(0.1, totalDist)),
          avgHr,
          maxHr: hrs.length ? Math.round(Math.max(...hrs)) : avgHr + 16,
          cadence: cads.length ? Math.round(cads.reduce((a, b) => a + b, 0) / cads.length) : 176,
          elevationGain: Math.round(eleGain),
          splits: computeSplitsFromPoints(pts),
          gpsTrack: pts.map(({ lat, lng, ele, t, hr }) => ({ lat, lng, ele, t, hr }))
        };
      }
    }

    const row = splitRow(lines[1]);
    let dist = idxDist >= 0 ? parseFloat(String(row[idxDist]).replace(/[^0-9.]/g, '')) : 5.0;
    if (!Number.isFinite(dist) || dist <= 0) dist = 5.0;
    if (dist > 200) dist = dist / 1000;

    let durationSec = idxDur >= 0 ? parseTimeStringToSec(row[idxDur]) : 0;
    const paceSec = idxPace >= 0 ? parseTimeStringToSec(row[idxPace]) : 0;
    if (!durationSec && paceSec > 0) durationSec = Math.round(dist * paceSec);
    if (!durationSec) durationSec = Math.round(dist * 320);

    const avgHr = idxHr >= 0 ? (parseInt(row[idxHr], 10) || 152) : 152;
    let cadence = idxCad >= 0 ? (parseInt(row[idxCad], 10) || 176) : 176;
    if (cadence < 120 && cadence > 50) cadence *= 2;
    const elevationGain = idxEle >= 0 ? (parseInt(row[idxEle], 10) || 35) : 35;

    const rawDate = idxDate >= 0 ? String(row[idxDate]).trim().slice(0, 10) : '';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : formatToday().date;
    const title = (idxTitle >= 0 && row[idxTitle]) || (fileName || 'CSV 러닝 기록').replace(/\.csv$/i, '');

    return {
      date,
      title,
      location: 'CSV 기록 가져오기',
      source: 'csv',
      sourceName: 'CSV 파일',
      distance: Number(dist.toFixed(2)),
      durationSec,
      avgPaceSec: Math.round(durationSec / dist),
      avgHr,
      maxHr: avgHr + 18,
      cadence,
      elevationGain
    };
  }

  function parseWorkoutFileContent(fileName, text) {
    const lower = String(fileName || '').toLowerCase();
    const trimmed = String(text || '').trim();
    if (!trimmed) throw new Error('파일 내용이 비어 있습니다.');

    if (lower.endsWith('.gpx') || trimmed.includes('<gpx')) {
      return parseGPX(trimmed, fileName);
    }
    if (lower.endsWith('.tcx') || trimmed.includes('<TrainingCenterDatabase')) {
      return parseTCX(trimmed, fileName);
    }
    if (lower.endsWith('.csv') || trimmed.includes(',')) {
      return parseCSV(trimmed, fileName);
    }
    throw new Error('지원하지 않는 파일입니다. GPX, TCX, CSV 파일을 올려주세요.');
  }

  // ------------------------------------------------------------------------
  // Sync Actions (Direct Native Health Connect / HealthKit / Web Preview)
  // ------------------------------------------------------------------------
  function runRealtimeSync(platformId) {
    if (isSyncing) return;
    const targetPlatform = platformId || selectedPlatform || 'samsung';
    selectedPlatform = targetPlatform;

    const syncState = ensureSyncState();
    if (syncState) syncState.activePlatform = targetPlatform;

    const bridge = getNativeBridge();
    const meta = getPlatformMeta(targetPlatform);

    isSyncing = true;
    render();

    if (bridge && typeof bridge.syncTodayRuns === 'function') {
      try {
        const resStr = bridge.syncTodayRuns(targetPlatform);
        const res = resStr ? JSON.parse(resStr) : null;
        if (res && res.ok && res.workout && !res.async) {
          setTimeout(() => {
            isSyncing = false;
            commitSyncedWorkout(res.workout, true);
          }, 350);
          return;
        }
        // Async Android Health Connect / iOS HealthKit response arrives via window.onRunnergizerNativeSync
        setTimeout(() => {
          if (isSyncing) {
            isSyncing = false;
            render();
          }
        }, 12000);
        return;
      } catch (e) {
        console.warn('[sync-engine] Native sync error:', e);
        isSyncing = false;
        setSyncResult(false, `연동 중 오류가 났어요: ${e && e.message ? e.message : e}`);
        const RG0 = getRG();
        if (RG0 && RG0.toast) RG0.toast('연동 중 오류가 났어요. 잠시 후 다시 시도해 주세요.');
        render();
        return;
      }
    }

    // 웹(브라우저)에서는 실시간 연동이 불가 → 가짜 기록을 만들지 않고 파일 가져오기 안내
    isSyncing = false;
    fileDrawerOpen = true;
    setSyncResult(false, '실시간 연동은 휴대폰 앱에서만 됩니다. 웹에서는 GPX·TCX·CSV 파일로 가져와 주세요.');
    const RGw = getRG();
    if (RGw && RGw.toast) RGw.toast('실시간 연동은 앱에서만 가능해요. 파일로 가져오기를 이용해 주세요.');
    render();
  }

  function handleFileUpload(file) {
    const RG = getRG();
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseWorkoutFileContent(file.name, String(reader.result || ''));
        commitSyncedWorkout(parsed, true);
      } catch (err) {
        if (RG && RG.toast) RG.toast(`파일 파싱 오류: ${err.message}`);
      }
    };
    reader.onerror = () => {
      if (RG && RG.toast) RG.toast('파일을 읽는 중 오류가 발생했어요.');
    };
    reader.readAsText(file, 'UTF-8');
  }

  function runSampleGpxParserTest() {
    const baseMs = Date.now() - 1800 * 1000;
    const wps = DEMO_COURSES[1].waypoints;
    const pts = interpolateWaypoints(wps, 60, 1780);
    const trkptsXml = pts.map((p, i) => {
      const iso = new Date(baseMs + p.t * 1000).toISOString();
      const hr = Math.round(140 + (i / pts.length) * 26);
      const cad = 89;
      return `      <trkpt lat="${p.lat}" lon="${p.lng}"><ele>${p.ele}</ele><time>${iso}</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>${hr}</gpxtpx:hr><gpxtpx:cad>${cad}</gpxtpx:cad></gpxtpx:TrackPointExtension></extensions></trkpt>`;
    }).join('\n');

    const sampleGpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Runnergizer" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
  <trk>
    <name>한강 반포 GPX 실파싱 테스트 런</name>
    <trkseg>
${trkptsXml}
    </trkseg>
  </trk>
</gpx>`;

    const parsed = parseGPX(sampleGpx, 'banpo_hanriver_sample.gpx');
    commitSyncedWorkout(parsed, true);
  }

  // ------------------------------------------------------------------------
  // Global Native Bridge Callbacks (Android Health Connect / iOS HealthKit)
  // ------------------------------------------------------------------------
  window.onRunnergizerNativeReady = function (statusJson) {
    try {
      nativeStatus = typeof statusJson === 'string' ? JSON.parse(statusJson) : statusJson;
      render();
    } catch (_) {}
  };

  window.onRunnergizerNativeSync = function (payloadJson) {
    isSyncing = false;
    const RG = getRG();
    try {
      const data = typeof payloadJson === 'string' ? JSON.parse(payloadJson) : payloadJson;
      const list = data && Array.isArray(data.workouts) ? data.workouts : (data && data.workout ? [data.workout] : []);
      if (data && data.ok && list.length) {
        const added = commitSyncedWorkoutsBatch(list);
        const msg = added > 0
          ? `⚡ 최근 30일 러닝 ${list.length}건 중 새 기록 ${added}건을 가져왔어요!`
          : `✅ 최근 30일 러닝 ${list.length}건을 최신 값으로 다시 맞췄어요.`;
        setSyncResult(true, msg);
        if (RG && RG.toast) RG.toast(msg);
        if (RG && typeof RG.renderAll === 'function') RG.renderAll();
        render();
      } else if (data && data.error) {
        setSyncResult(false, data.error);
        if (RG && RG.toast) RG.toast(data.error);
        render();
      } else {
        render();
      }
    } catch (_) {
      render();
    }
  };

  // 헬스 커넥트 운동 경로(GPS) 동의 결과
  window.onRunnergizerNativeRoute = function (payloadJson) {
    const RG = getRG();
    try {
      const data = typeof payloadJson === 'string' ? JSON.parse(payloadJson) : payloadJson;
      if (!data || !data.ok || !Array.isArray(data.gpsTrack) || data.gpsTrack.length < 2) {
        if (RG && RG.toast) RG.toast((data && data.error) || '경로를 받지 못했어요.');
        return;
      }
      const list = (RG && RG.state && Array.isArray(RG.state.workouts)) ? RG.state.workouts : [];
      const idx = list.findIndex((w) => w && w.id === data.workoutId);
      if (idx < 0) return;
      const prev = list[idx];
      const next = normalizeWorkout(Object.assign({}, prev, { gpsTrack: data.gpsTrack }));
      if (prev.shoeId) next.shoeId = prev.shoeId;
      list[idx] = next;
      if (typeof RG.save === 'function') RG.save(true);
      if (typeof RG.renderAll === 'function') RG.renderAll();
      if (RG.toast) RG.toast(`🛰️ 실제 GPS 경로 ${data.gpsTrack.length}개 지점을 불러왔어요!`);
    } catch (_) {}
  };

  window.onRunnergizerNativeFileLoaded = function (fileName, content) {
    const RG = getRG();
    try {
      const parsed = parseWorkoutFileContent(fileName, content);
      commitSyncedWorkout(parsed, true);
    } catch (err) {
      if (RG && RG.toast) RG.toast(`파일 파싱 오류: ${err.message}`);
    }
  };

  // ------------------------------------------------------------------------
  // App Data JSON Backup / Restore & Optional OTA Update
  // ------------------------------------------------------------------------
  function exportAppBackup() {
    const RG = getRG();
    if (!RG || !RG.state) return;
    const today = formatToday().date;
    const fileName = `runnergizer-backup-${today}.json`;
    const payload = JSON.stringify({
      app: 'RUNNERGIZER',
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      state: RG.state
    }, null, 2);

    const bridge = getNativeBridge();
    if (bridge && typeof bridge.saveStateBackupFile === 'function') {
      bridge.saveStateBackupFile(fileName, payload);
      return;
    }

    try {
      const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (RG.toast) RG.toast('💾 러너자이져 백업 파일(JSON)을 저장했어요!');
    } catch (err) {
      if (RG.toast) RG.toast(`백업 저장 오류: ${err.message}`);
    }
  }

  function restoreAppBackupJson(rawText) {
    const RG = getRG();
    if (!RG || !RG.state) return false;
    try {
      const parsed = JSON.parse(String(rawText || '').trim());
      const incoming = (parsed && parsed.state && typeof parsed.state === 'object') ? parsed.state : parsed;
      if (!incoming || typeof incoming !== 'object' || (!Array.isArray(incoming.workouts) && !incoming.profile)) {
        throw new Error('올바른 러너자이져 백업(JSON) 파일이 아닙니다.');
      }
      Object.assign(RG.state, incoming);
      RG.state.hasEnteredApp = true;
      if (typeof RG.save === 'function') RG.save();
      if (typeof RG.renderAll === 'function') {
        RG.renderAll();
      } else {
        window.dispatchEvent(new CustomEvent('rg:state-changed', { detail: { source: 'backup-restore' } }));
        render();
      }
      if (RG.toast) RG.toast('✅ 백업 데이터를 안전하게 복원했어요!');
      return true;
    } catch (err) {
      if (RG.toast) RG.toast(`복원 실패: ${err.message}`);
      return false;
    }
  }

  window.onRunnergizerStateRestored = function (jsonText) {
    restoreAppBackupJson(jsonText);
  };

  // ------------------------------------------------------------------------
  // Automatic OTA Update Banner & Status Callbacks
  // ------------------------------------------------------------------------
  function renderOtaBanner() {
    let el = document.getElementById('rg-ota-banner');
    if (!otaBannerData) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = 'rg-ota-banner';
      el.className = 'rgsync-ota-banner';
      document.body.appendChild(el);
    }
    const verLabel = otaBannerData.version ? `v${escapeHtml(otaBannerData.version)}` : '최신 버전';
    const noteText = otaBannerData.notes ? escapeHtml(otaBannerData.notes) : '최신 화면과 기능이 자동으로 준비되었어요';
    el.innerHTML = `
      <div class="rgsync-ota-banner-inner">
        <div class="rgsync-ota-banner-copy">
          <div class="rgsync-ota-banner-title">⚡ ${verLabel} 자동 업데이트 완료!</div>
          <div class="rgsync-ota-banner-sub">${noteText}</div>
        </div>
        <button type="button" class="rgsync-ota-apply-btn" id="rg-ota-apply-now">지금 새로고침</button>
        <button type="button" class="rgsync-ota-close-btn" id="rg-ota-dismiss" aria-label="닫기">✕</button>
      </div>
    `;
    const applyBtn = el.querySelector('#rg-ota-apply-now');
    if (applyBtn) {
      applyBtn.addEventListener('click', () => {
        const bridge = getNativeBridge();
        if (bridge && typeof bridge.applyOtaNow === 'function') {
          bridge.applyOtaNow();
        } else {
          window.location.reload();
        }
      });
    }
    const closeBtn = el.querySelector('#rg-ota-dismiss');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        otaBannerData = null;
        renderOtaBanner();
      });
    }
  }

  window.onRunnergizerOtaReady = function (version, notes) {
    otaBannerData = {
      version: String(version || '').trim(),
      notes: String(notes || '').trim()
    };
    renderOtaBanner();
    renderGearSync();
  };

  window.onRunnergizerOtaStatus = function (statusJson) {
    try {
      otaStatus = typeof statusJson === 'string' ? JSON.parse(statusJson) : statusJson;
      if (otaStatus && otaStatus.restartNeeded && otaStatus.appliedVersionName && !otaBannerData) {
        otaBannerData = {
          version: otaStatus.appliedVersionName,
          notes: otaStatus.appliedNotes || '새 버전이 자동 적용 준비되었어요'
        };
        renderOtaBanner();
      }
      renderGearSync();
    } catch (_) {}
  };

  // ------------------------------------------------------------------------
  // Scoped Styles
  // ------------------------------------------------------------------------
  function injectStyles() {
    if (document.getElementById('rg-sync-engine-styles')) return;
    const style = document.createElement('style');
    style.id = 'rg-sync-engine-styles';
    style.textContent = `
      .rgsync-home-bar {
        display: flex;
        flex-direction: column;
        gap: 11px;
        background: var(--rg-surface, #FFFFFF);
        border: 1px solid var(--rg-border-soft, rgba(17,24,39,0.06));
        border-radius: var(--rg-radius-lg, 24px);
        padding: 15px 16px;
        box-shadow: var(--rg-shadow-sm, 0 4px 14px rgba(11,15,23,0.06));
      }
      .rgsync-home-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      .rgsync-home-info { min-width: 0; flex: 1; }
      .rgsync-live-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 11px;
        font-weight: 800;
        color: #059669;
        background: #ECFDF5;
        border: 1px solid #A7F3D0;
        padding: 3px 9px;
        border-radius: 999px;
      }
      .rgsync-live-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #10B981;
        box-shadow: 0 0 6px #10B981;
      }
      .rgsync-live-dot.is-syncing {
        background: #FC4C02;
        box-shadow: 0 0 8px #FC4C02;
        animation: rgPulseDot 0.7s infinite;
      }
      .rgsync-home-meta {
        margin: 5px 0 0;
        font-size: 12px;
        color: var(--rg-muted, #6B7280);
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .rgsync-home-actions { display: flex; align-items: center; gap: 8px; }
      .rgsync-one-tap-btn {
        flex: 1;
        height: 44px;
        border: 0;
        border-radius: 14px;
        background: linear-gradient(135deg, #FC4C02 0%, #FF6E30 100%);
        color: #FFFFFF;
        font-size: 13.5px;
        font-weight: 800;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 7px;
        box-shadow: 0 6px 16px rgba(252, 76, 2, 0.25);
        transition: transform 0.14s ease, opacity 0.18s ease;
      }
      .rgsync-one-tap-btn:active { transform: scale(0.97); }
      .rgsync-one-tap-btn:disabled { opacity: 0.7; cursor: wait; }
      .rgsync-hub-btn {
        height: 44px;
        padding: 0 13px;
        border-radius: 14px;
        border: 1px solid var(--rg-border, #E5E7EB);
        background: var(--rg-surface-2, #F9FAFB);
        color: var(--rg-ink-2, #374151);
        font-size: 12.5px;
        font-weight: 700;
        white-space: nowrap;
      }
      .rgsync-chip-row {
        display: flex;
        gap: 6px;
        overflow-x: auto;
        padding-bottom: 2px;
        scrollbar-width: none;
      }
      .rgsync-chip-row::-webkit-scrollbar { display: none; }
      .rgsync-chip {
        flex-shrink: 0;
        border: 1px solid var(--rg-border, #E5E7EB);
        background: var(--rg-surface-2, #F9FAFB);
        color: var(--rg-ink-2, #374151);
        border-radius: 999px;
        padding: 5px 11px;
        font-size: 11.5px;
        font-weight: 700;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        transition: all 0.16s ease;
      }
      .rgsync-chip.is-active {
        background: var(--rg-orange-soft, #FFF3ED);
        border-color: var(--rg-orange, #FC4C02);
        color: var(--rg-orange, #FC4C02);
      }

      /* Gear Sync Hub — 플랫폼 중립 실시간 연동 */
      .rgsync-hub-hero.rgsync-samsung-hero {
        background: linear-gradient(135deg, #0B1320 0%, #1A1712 60%, #1C2029 100%);
        border-color: rgba(252, 76, 2, 0.35);
      }
      .rgsync-hub-hero.rgsync-samsung-hero::after {
        background: radial-gradient(circle, rgba(252,76,2,0.28), rgba(252,76,2,0) 70%);
      }
      .rgsync-hub-hero .rgsync-direct-badge {
        background: rgba(255,255,255,0.08);
        color: #E2E8F0;
        border-color: rgba(255,255,255,0.16);
      }
      .rgsync-hub-hero .rgsync-samsung-primary {
        background: linear-gradient(135deg, #FC4C02 0%, #E04300 100%);
        box-shadow: 0 8px 20px rgba(252, 76, 2, 0.32);
      }
      .rgsync-hub-hero .rgsync-steps-strip { color: #E2E8F0; }
      .rgsync-hub-label {
        margin: 0 0 6px;
        font-size: 11px;
        font-weight: 700;
        color: #94A3B8;
        position: relative;
        z-index: 2;
      }
      .rgsync-hub-chips { margin-bottom: 12px; position: relative; z-index: 2; }
      .rgsync-hub-hero .rgsync-chip {
        background: rgba(255,255,255,0.06);
        border-color: rgba(255,255,255,0.14);
        color: #CBD5E1;
      }
      .rgsync-hub-hero .rgsync-chip.is-active {
        background: rgba(252,76,2,0.18);
        border-color: #FC4C02;
        color: #FFFFFF;
      }
      .rgsync-hub-result {
        margin: 8px 0 0; padding: 8px 10px; border-radius: 10px;
        font-size: 12px; font-weight: 700; line-height: 1.45; position: relative; z-index: 2;
      }
      .rgsync-hub-result.is-ok { background: rgba(16,185,129,0.14); color: #A7F3D0; }
      .rgsync-hub-result.is-warn { background: rgba(251,191,36,0.14); color: #FDE68A; }
      .rgsync-inline-link {
        display: inline-block;
        margin-left: 6px;
        border: 0;
        background: none;
        color: #FDBA74;
        font-size: 11.5px;
        font-weight: 800;
        padding: 0;
      }
      /* Gear Sync Hub — Samsung Health Direct Hero */
      .rgsync-hub-stack { display: flex; flex-direction: column; gap: 14px; }
      .rgsync-samsung-hero {
        position: relative;
        overflow: hidden;
        padding: 18px;
        border-radius: var(--rg-radius-lg, 24px);
        background: linear-gradient(135deg, #0B1320 0%, #102A26 58%, #1C2029 100%);
        color: #FFFFFF;
        box-shadow: var(--rg-shadow-md, 0 10px 28px rgba(11,15,23,0.12));
        border: 1px solid rgba(16, 185, 129, 0.35);
      }
      .rgsync-samsung-hero::after {
        content: '';
        position: absolute;
        top: -40px;
        right: -30px;
        width: 150px;
        height: 150px;
        border-radius: 50%;
        background: radial-gradient(circle, rgba(16,185,129,0.35), rgba(16,185,129,0) 70%);
        pointer-events: none;
      }
      .rgsync-hero-top-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 10px;
        position: relative;
        z-index: 2;
      }
      .rgsync-direct-badge {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 4px 10px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 800;
        background: rgba(16, 185, 129, 0.2);
        color: #6EE7B7;
        border: 1px solid rgba(110, 231, 183, 0.3);
      }
      .rgsync-env-pill {
        font-size: 10.5px;
        font-weight: 800;
        padding: 3px 9px;
        border-radius: 999px;
        background: rgba(252, 76, 2, 0.22);
        color: #FDBA74;
      }
      .rgsync-samsung-title {
        margin: 0;
        font-size: 18px;
        font-weight: 900;
        letter-spacing: -0.02em;
        position: relative;
        z-index: 2;
      }
      .rgsync-samsung-desc {
        margin: 6px 0 14px;
        font-size: 12.5px;
        line-height: 1.5;
        color: #CBD5E1;
        position: relative;
        z-index: 2;
      }
      .rgsync-samsung-actions {
        display: flex;
        flex-direction: column;
        gap: 8px;
        position: relative;
        z-index: 2;
      }
      .rgsync-samsung-primary {
        width: 100%;
        height: 46px;
        border: 0;
        border-radius: 14px;
        background: linear-gradient(135deg, #10B981 0%, #059669 100%);
        color: #FFFFFF;
        font-size: 14px;
        font-weight: 800;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 7px;
        box-shadow: 0 8px 20px rgba(16, 185, 129, 0.32);
      }
      .rgsync-samsung-primary:active { transform: scale(0.98); }
      .rgsync-samsung-primary:disabled { opacity: 0.7; cursor: wait; }
      .rgsync-samsung-sub-row {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        gap: 8px;
      }
      .rgsync-samsung-sec {
        height: 36px;
        border-radius: 11px;
        border: 1px solid rgba(255, 255, 255, 0.16);
        background: rgba(255, 255, 255, 0.08);
        color: #E2E8F0;
        font-size: 11.5px;
        font-weight: 700;
      }
      .rgsync-steps-strip {
        margin-top: 12px;
        padding: 10px 12px;
        border-radius: 12px;
        background: rgba(255, 255, 255, 0.06);
        font-size: 11.5px;
        color: #D1FAE5;
        line-height: 1.5;
        position: relative;
        z-index: 2;
      }

      /* Other 4 Direct Platforms Grid */
      .rgsync-grid {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        gap: 10px;
      }
      .rgsync-plat-card {
        background: var(--rg-surface, #FFFFFF);
        border: 1.5px solid var(--rg-border-soft, rgba(17,24,39,0.06));
        border-radius: 18px;
        padding: 13px;
        display: flex;
        flex-direction: column;
        gap: 8px;
        box-shadow: var(--rg-shadow-xs, 0 1px 2px rgba(11,15,23,0.04));
        transition: border-color 0.18s ease;
      }
      .rgsync-plat-card.is-selected {
        border-color: var(--rg-orange, #FC4C02);
        background: #FFFAF7;
      }
      .rgsync-plat-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
      }
      .rgsync-plat-icon {
        width: 34px;
        height: 34px;
        border-radius: 11px;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 16px;
      }
      .rgsync-status-tag {
        font-size: 10px;
        font-weight: 800;
        padding: 3px 7px;
        border-radius: 999px;
        background: #F3F4F6;
        color: #6B7280;
      }
      .rgsync-status-tag.is-on {
        background: #ECFDF5;
        color: #059669;
      }
      .rgsync-plat-name {
        font-size: 13.5px;
        font-weight: 800;
        color: var(--rg-ink, #111827);
        margin: 0;
      }
      .rgsync-plat-sub {
        font-size: 11px;
        color: var(--rg-muted, #6B7280);
        margin: 1px 0 0;
      }
      .rgsync-guide-box {
        font-size: 11px;
        line-height: 1.45;
        color: var(--rg-ink-2, #374151);
        background: #F3F4F6;
        border-radius: 10px;
        padding: 7px 9px;
      }
      .rgsync-plat-btn-row {
        display: flex;
        gap: 5px;
        margin-top: auto;
      }
      .rgsync-plat-btn {
        flex: 1;
        height: 34px;
        border-radius: 10px;
        border: 0;
        font-size: 12px;
        font-weight: 800;
        background: var(--rg-orange-soft, #FFF3ED);
        color: var(--rg-orange, #FC4C02);
      }
      .rgsync-plat-card.is-selected .rgsync-plat-btn {
        background: var(--rg-orange, #FC4C02);
        color: #FFFFFF;
      }
      .rgsync-guide-toggle {
        width: 34px;
        height: 34px;
        border-radius: 10px;
        border: 1px solid var(--rg-border, #E5E7EB);
        background: #FFFFFF;
        color: var(--rg-muted, #6B7280);
        font-size: 12px;
        font-weight: 800;
      }

      /* Collapsible Secondary File Import Card */
      .rgsync-collapse-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        cursor: pointer;
        user-select: none;
      }
      .rgsync-dropzone {
        margin-top: 12px;
        border: 2px dashed var(--rg-orange-border, #FFD6C4);
        background: var(--rg-orange-soft, #FFF3ED);
        border-radius: 16px;
        padding: 16px 14px;
        text-align: center;
        cursor: pointer;
      }
      .rgsync-dropzone.is-drag {
        border-color: var(--rg-orange, #FC4C02);
        background: #FFE5D8;
      }
      .rgsync-drop-title { font-size: 13.5px; font-weight: 800; color: var(--rg-ink, #111827); margin: 0; }
      .rgsync-drop-sub { font-size: 11.5px; color: var(--rg-muted, #6B7280); margin: 4px 0 10px; }
      .rgsync-row-gap { display: flex; gap: 8px; align-items: center; }
      .rgsync-recent-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 11px 12px;
        border-radius: 14px;
        background: var(--rg-surface-2, #F9FAFB);
        border: 1px solid var(--rg-border-soft, rgba(17,24,39,0.06));
      }
      .rgsync-recent-left { min-width: 0; flex: 1; }
      .rgsync-recent-title {
        font-size: 13px;
        font-weight: 800;
        color: var(--rg-ink, #111827);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .rgsync-recent-meta { font-size: 11px; color: var(--rg-muted, #6B7280); margin-top: 2px; }
      .rgsync-recent-dist {
        font-family: var(--rg-font-display, Montserrat, sans-serif);
        font-size: 15px;
        font-weight: 900;
        color: var(--rg-orange, #FC4C02);
        text-align: right;
        white-space: nowrap;
      }
      .rgsync-recent-pace { font-size: 10.5px; color: var(--rg-muted, #6B7280); text-align: right; }
      .rgsync-btn-pair { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
      .rgsync-sec-list { display: flex; flex-direction: column; gap: 7px; }
      .rgsync-sec-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 9px 11px;
        border-radius: 12px;
        background: var(--rg-surface-2, #F9FAFB);
        font-size: 12px;
        font-weight: 700;
        color: var(--rg-ink-2, #374151);
      }
      .rgsync-sec-ok {
        font-size: 11px;
        font-weight: 800;
        color: #059669;
        background: #ECFDF5;
        padding: 2px 8px;
        border-radius: 999px;
        flex-shrink: 0;
      }
      .rgsync-tip-box {
        margin-top: 10px;
        padding: 11px 12px;
        border-radius: 12px;
        background: #FFF7ED;
        border: 1px solid #FED7AA;
        font-size: 11.5px;
        line-height: 1.55;
        color: #7C2D12;
      }
      .rgsync-ota-banner {
        position: fixed;
        top: calc(env(safe-area-inset-top, 0px) + 10px);
        left: 50%;
        transform: translateX(-50%);
        width: calc(100% - 24px);
        max-width: 456px;
        z-index: 450;
        animation: rgFadeUp 0.28s cubic-bezier(0.16, 1, 0.3, 1);
      }
      .rgsync-ota-banner-inner {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 11px 12px;
        border-radius: 16px;
        background: linear-gradient(135deg, #FC4C02 0%, #FF782C 100%);
        color: #FFFFFF;
        box-shadow: 0 12px 28px rgba(252, 76, 2, 0.38);
      }
      .rgsync-ota-banner-copy { min-width: 0; flex: 1; }
      .rgsync-ota-banner-title { font-size: 13px; font-weight: 900; line-height: 1.25; }
      .rgsync-ota-banner-sub {
        font-size: 11px;
        opacity: 0.92;
        margin-top: 2px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .rgsync-ota-apply-btn {
        flex-shrink: 0;
        border: 0;
        border-radius: 10px;
        padding: 7px 11px;
        background: #FFFFFF;
        color: #FC4C02;
        font-size: 11.5px;
        font-weight: 900;
      }
      .rgsync-ota-close-btn {
        flex-shrink: 0;
        width: 26px;
        height: 26px;
        border: 0;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.22);
        color: #FFFFFF;
        font-size: 12px;
        font-weight: 800;
      }
    `;
    document.head.appendChild(style);
  }

  // ------------------------------------------------------------------------
  // Rendering (#slot-home-sync & #slot-gear-sync)
  // ------------------------------------------------------------------------
  function renderHomeSync() {
    const slot = document.getElementById('slot-home-sync');
    if (!slot) return;
    const syncState = ensureSyncState();
    const native = isNativeEnv();
    const meta = getPlatformMeta(selectedPlatform);
    const lastText = syncState && syncState.lastSyncAt
      ? `${syncState.lastSource || meta.name} · ${formatRelativeTime(syncState.lastSyncAt)}`
      : native
        ? `${meta.name} 연동 준비 완료`
        : '갤럭시 · 아이폰 · 가민 · 스트라바 기록 연동';

    slot.innerHTML = `
      <div class="rgsync-home-bar">
        <div class="rgsync-home-top">
          <div class="rgsync-home-info">
            <span class="rgsync-live-pill">
              <span class="rgsync-live-dot ${isSyncing ? 'is-syncing' : ''}"></span>
              ${getDeviceOS() === 'ios' ? 'Apple 건강 실시간 연동' : getDeviceOS() === 'android' ? 'Health Connect 실시간 연동' : '실시간 기기 연동'}
            </span>
            <p class="rgsync-home-meta">${escapeHtml(lastText)}</p>
          </div>
          <button type="button" class="rg-btn rg-btn-ghost rg-btn-sm" data-rgsync-action="goto-hub">
            연동 설정
          </button>
        </div>

        <div class="rgsync-chip-row">
          ${getVisiblePlatforms(getDeviceOS()).map((p) => `
            <button type="button"
              class="rgsync-chip ${p.id === selectedPlatform ? 'is-active' : ''}"
              data-rgsync-select="${p.id}">
              <span>${p.icon}</span><span>${escapeHtml(p.name)}</span>
            </button>
          `).join('')}
        </div>

        <div class="rgsync-home-actions">
          <button type="button" class="rgsync-one-tap-btn" data-rgsync-action="sync-now" ${isSyncing ? 'disabled' : ''}>
            ${isSyncing
              ? '⏳ 기록 불러오는 중...'
              : native
                ? `⚡ ${escapeHtml(meta.name)} 기록 바로 가져오기`
                : `⚡ ${escapeHtml(meta.name)} 오늘 러닝 동기화`}
          </button>
          <button type="button" class="rgsync-hub-btn" data-rgsync-action="open-file" title="GPX/TCX/CSV 파일">
            📂 파일
          </button>
        </div>
        <input type="file" id="rgsync-home-file-input" accept=".gpx,.tcx,.csv,application/gpx+xml,text/xml,text/csv" style="display:none" />
      </div>
    `;

    bindSlotEvents(slot);
  }

  function getDeviceOS() {
    const bridge = getNativeBridge();
    if (bridge) {
      try {
        if (typeof bridge.getPlatform === 'function') {
          const p = String(bridge.getPlatform() || '').toLowerCase();
          if (p === 'ios' || p === 'android') return p;
        }
        if (typeof bridge.isNativeIOS === 'function' && bridge.isNativeIOS()) return 'ios';
      } catch (_) {}
      return 'android';
    }
    return 'web';
  }

  function getVisiblePlatforms(os) {
    if (os === 'web') return PLATFORMS;
    return PLATFORMS.filter((p) => !p.os || p.os.indexOf(os) !== -1);
  }

  function getPlatformGuide(p, os) {
    if (os === 'ios') return p.guideIos || p.guide;
    if (os === 'android') return p.guideAndroid || p.guide;
    return p.guide;
  }

  function renderGearSync() {
    const slot = document.getElementById('slot-gear-sync');
    if (!slot) return;
    const RG = getRG();
    const syncState = ensureSyncState();
    const native = isNativeEnv();
    const os = getDeviceOS();
    const permGranted = Boolean(nativeStatus && nativeStatus.permissionsGranted);
    const workouts = (RG && RG.state && Array.isArray(RG.state.workouts)) ? RG.state.workouts : [];
    const visible = getVisiblePlatforms(os);
    if (!visible.some((p) => p.id === selectedPlatform)) {
      selectedPlatform = visible[0].id;
      if (syncState) syncState.activePlatform = selectedPlatform;
    }
    const meta = getPlatformMeta(selectedPlatform);
    const hubName = os === 'ios' ? 'Apple 건강' : os === 'android' ? 'Health Connect' : 'Health Connect · Apple 건강';
    const statusText = !native ? '앱 설치 후 연동' : permGranted ? '연결됨' : '권한 필요';
    const lastText = syncState && syncState.lastSyncAt
      ? `마지막 동기화 · ${syncState.lastSource || meta.name} · ${formatRelativeTime(syncState.lastSyncAt)}`
      : `워치·러닝앱 기록을 ${hubName}${os === 'android' ? '를' : '을'} 통해 자동으로 가져옵니다.`;
    const showGuide = openGuideId === selectedPlatform;

    slot.innerHTML = `
      <div class="rgsync-hub-stack">
        <!-- 실시간 연동 (플랫폼 중립) -->
        <div class="rgsync-samsung-hero rgsync-hub-hero">
          <div class="rgsync-hero-top-row">
            <span class="rgsync-direct-badge">
              <span class="rgsync-live-dot ${isSyncing ? 'is-syncing' : ''}"></span>
              <span>실시간 연동 · ${escapeHtml(hubName)}</span>
            </span>
            <span class="rgsync-env-pill">${statusText}</span>
          </div>

          <h3 class="rgsync-samsung-title">내 러닝 기록 가져오기</h3>
          <p class="rgsync-samsung-desc">${escapeHtml(lastText)}</p>
          ${syncState && syncState.lastResult && syncState.lastResult.text ? `
            <p class="rgsync-hub-result ${syncState.lastResult.ok ? 'is-ok' : 'is-warn'}">${escapeHtml(syncState.lastResult.text)}</p>
          ` : ''}

          <p class="rgsync-hub-label">기록을 쓰는 앱</p>
          <div class="rgsync-chip-row rgsync-hub-chips">
            ${visible.map((p) => `
              <button type="button"
                class="rgsync-chip ${p.id === selectedPlatform ? 'is-active' : ''}"
                data-rgsync-hubselect="${p.id}">
                <span>${p.icon}</span><span>${escapeHtml(p.name)}</span>
              </button>
            `).join('')}
          </div>

          <div class="rgsync-samsung-actions">
            <button type="button" class="rgsync-samsung-primary" data-rgsync-sync-plat="${selectedPlatform}" ${isSyncing ? 'disabled' : ''}>
              ${isSyncing
                ? '⏳ 기록 불러오는 중...'
                : native
                  ? (permGranted ? '⚡ 최근 30일 러닝 기록 가져오기' : '🔓 권한 허용하고 연결하기')
                  : '📱 앱에서 기록 가져오기'}
            </button>
            <div class="rgsync-samsung-sub-row">
              ${native ? `
                <button type="button" class="rgsync-samsung-sec" data-rgsync-action="open-hc-settings">
                  🛡️ ${escapeHtml(hubName)} 권한
                </button>
              ` : `
                <button type="button" class="rgsync-samsung-sec" data-rgsync-action="open-file">
                  📂 파일로 가져오기
                </button>
              `}
              <button type="button" class="rgsync-samsung-sec" data-rgsync-guide="${selectedPlatform}">
                ${showGuide ? '연결 방법 닫기 ▲' : '❔ 연결 방법'}
              </button>
            </div>
          </div>

          ${showGuide ? `
            <div class="rgsync-steps-strip">
              ${escapeHtml(getPlatformGuide(meta, os))}
              ${native && os === 'android' && selectedPlatform === 'samsung' ? `
                <button type="button" class="rgsync-inline-link" data-rgsync-action="open-samsung-health">삼성헬스 열기 →</button>
              ` : ''}
            </div>
          ` : ''}
        </div>

        <!-- 최근 동기화 기록 -->
        <div class="rg-card">
          <div class="rg-section-head">
            <div>
              <h3 class="rg-section-title">최근 동기화된 러닝</h3>
              <p class="rg-section-sub">신발 마일리지 · AI 코치 · SNS에 자동 반영</p>
            </div>
            <span class="rg-badge">${workouts.length}건</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${workouts.slice(0, 3).map((w) => `
              <div class="rgsync-recent-item">
                <div class="rgsync-recent-left">
                  <div class="rgsync-recent-title">${escapeHtml(w.title || '러닝 기록')}</div>
                  <div class="rgsync-recent-meta">
                    ${escapeHtml(w.date || '')} · ${escapeHtml(w.sourceName || w.source || '동기화')}
                  </div>
                </div>
                <div>
                  <div class="rgsync-recent-dist">${Number(w.distance || w.distanceKm || 0).toFixed(2)} km</div>
                  <div class="rgsync-recent-pace">${escapeHtml(w.avgPace || w.pace || formatPace(w.avgPaceSec))}/km · ❤${w.avgHr || '-'}</div>
                </div>
              </div>
            `).join('') || `<p class="rg-section-sub" style="text-align:center;padding:12px 0;">아직 동기화된 기록이 없습니다.</p>`}
          </div>
        </div>

        <!-- 파일 가져오기 (접이식) -->
        <div class="rg-card">
          <div class="rgsync-collapse-head" data-rgsync-action="toggle-file-drawer">
            <div>
              <h3 class="rg-section-title" style="font-size:14.5px;">📂 GPX · TCX · CSV 파일 가져오기</h3>
              <p class="rg-section-sub">자동 연동이 안 되는 기록만 파일로 추가</p>
            </div>
            <span class="rg-badge">${fileDrawerOpen ? '접기 ▲' : '열기 ▼'}</span>
          </div>

          ${fileDrawerOpen ? `
            <div class="rgsync-dropzone" id="rgsync-dropzone" data-rgsync-action="open-gear-file">
              <p class="rgsync-drop-title">📂 파일 선택 또는 끌어놓기</p>
              <p class="rgsync-drop-sub">거리 · 페이스 · 심박 · 케이던스 · 고도 · GPS 경로 자동 분석</p>
              <div class="rgsync-row-gap" style="justify-content:center;">
                <button type="button" class="rg-btn rg-btn-primary rg-btn-sm" data-rgsync-action="open-gear-file">파일 선택</button>
              </div>
            </div>
            <input type="file" id="rgsync-gear-file-input" accept=".gpx,.tcx,.csv,application/gpx+xml,text/xml,text/csv" style="display:none" />
          ` : ''}
        </div>
        <input type="file" id="rgsync-home-file-input" accept=".gpx,.tcx,.csv,application/gpx+xml,text/xml,text/csv" style="display:none" />

        <!-- 데이터 백업 / 복원 -->
        <div class="rg-card">
          <div class="rg-section-head">
            <div>
              <h3 class="rg-section-title">💾 데이터 백업 / 복원</h3>
              <p class="rg-section-sub">기기 변경·재설치 전에 백업해 두세요</p>
            </div>
          </div>
          <div class="rgsync-btn-pair">
            <button type="button" class="rg-btn rg-btn-primary rg-btn-sm" data-rgsync-action="export-backup" style="height:40px;">💾 백업 저장</button>
            <button type="button" class="rg-btn rg-btn-secondary rg-btn-sm" data-rgsync-action="import-backup" style="height:40px;">📥 백업 복원</button>
          </div>
          <input type="file" id="rgsync-backup-file-input" accept=".json,application/json" style="display:none" />
        </div>

        <!-- 앱 정보 · 업데이트 (접이식) -->
        <div class="rg-card">
          <div class="rgsync-collapse-head" data-rgsync-action="toggle-sec-guide">
            <div>
              <h3 class="rg-section-title" style="font-size:14.5px;">⚙️ 앱 정보 · 업데이트</h3>
              <p class="rg-section-sub">
                v${escapeHtml((otaStatus && otaStatus.appliedVersionName) || '2.1.0')}
                ${otaStatus && otaStatus.otaActive ? '· 자동 업데이트 적용됨' : ''}
              </p>
            </div>
            <span class="rg-badge">${securityGuideOpen ? '접기 ▲' : '열기 ▼'}</span>
          </div>
          ${securityGuideOpen ? `
            <div class="rgsync-btn-pair" style="margin-top:10px;">
              <button type="button" class="rg-btn rg-btn-primary rg-btn-sm" data-rgsync-action="check-ota-now" style="height:40px;">⚡ 업데이트 확인</button>
              <button type="button" class="rg-btn rg-btn-ghost rg-btn-sm" data-rgsync-action="rollback-ota" style="height:40px;">↩️ 기본 버전 복구</button>
            </div>
            ${otaStatus && otaStatus.lastResult ? `<p class="rg-section-sub" style="margin-top:8px;">상태: ${escapeHtml(otaStatus.lastResult)}</p>` : ''}
            <div style="margin-top:11px;padding-top:10px;border-top:1px solid var(--rg-border-soft, rgba(17,24,39,0.06));">
              <div class="rgsync-collapse-head" data-rgsync-action="toggle-ota-drawer">
                <span style="font-size:11.5px;font-weight:700;color:var(--rg-muted);">업데이트 주소 변경 (고급)</span>
                <span style="font-size:11px;font-weight:700;color:var(--rg-orange);">${otaDrawerOpen ? '접기 ▲' : '열기 ▼'}</span>
              </div>
              ${otaDrawerOpen ? `
                <div class="rgsync-row-gap" style="margin-top:8px;">
                  <input type="url" class="rg-input" id="rgsync-ota-url" placeholder="https://아이디.github.io/runnergizer/ota-manifest.json" value="${escapeHtml((otaStatus && otaStatus.manifestOverride) || '')}" style="height:38px;font-size:12px;" />
                  <button type="button" class="rg-btn rg-btn-primary rg-btn-sm" data-rgsync-action="save-ota-url" style="height:38px;flex-shrink:0;">적용</button>
                </div>
              ` : ''}
            </div>
            <div class="rgsync-tip-box" style="margin-top:10px;">
              <b>설치가 막힐 때:</b> 설정 → 보안 및 개인정보 보호 → 보안 위험 자동 차단 잠시 끄기, Play 프로텍트 팝업은 [무시하고 설치]
            </div>
          ` : ''}
        </div>
      </div>
    `;

    bindSlotEvents(slot);
  }

  function bindSlotEvents(root) {
    root.querySelectorAll('[data-rgsync-select]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedPlatform = btn.getAttribute('data-rgsync-select');
        const syncState = ensureSyncState();
        if (syncState) syncState.activePlatform = selectedPlatform;
        renderHomeSync();
      });
    });

    root.querySelectorAll('[data-rgsync-hubselect]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedPlatform = btn.getAttribute('data-rgsync-hubselect');
        const syncState = ensureSyncState();
        if (syncState) syncState.activePlatform = selectedPlatform;
        if (openGuideId) openGuideId = selectedPlatform;
        render();
      });
    });

    root.querySelectorAll('[data-rgsync-sync-plat]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const platId = btn.getAttribute('data-rgsync-sync-plat');
        runRealtimeSync(platId);
      });
    });

    root.querySelectorAll('[data-rgsync-guide]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-rgsync-guide');
        openGuideId = openGuideId === id ? null : id;
        renderGearSync();
      });
    });

    root.querySelectorAll('[data-rgsync-card]').forEach((card) => {
      card.addEventListener('click', () => {
        selectedPlatform = card.getAttribute('data-rgsync-card');
        const syncState = ensureSyncState();
        if (syncState) syncState.activePlatform = selectedPlatform;
        render();
      });
    });

    root.querySelectorAll('[data-rgsync-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        const action = el.getAttribute('data-rgsync-action');
        const bridge = getNativeBridge();

        if (action === 'sync-now') {
          e.stopPropagation();
          runRealtimeSync(selectedPlatform);
        } else if (action === 'goto-hub') {
          const RG = getRG();
          if (RG && typeof RG.navigate === 'function') RG.navigate('gear', 'sync');
        } else if (action === 'toggle-file-drawer') {
          fileDrawerOpen = !fileDrawerOpen;
          renderGearSync();
        } else if (action === 'open-samsung-health') {
          if (bridge && typeof bridge.openSamsungHealthSyncSettings === 'function') {
            bridge.openSamsungHealthSyncSettings();
          } else if (bridge && typeof bridge.openPartnerApp === 'function') {
            bridge.openPartnerApp('samsung');
          }
        } else if (action === 'open-hc-settings') {
          if (bridge && typeof bridge.openHealthConnectSettings === 'function') {
            bridge.openHealthConnectSettings();
          }
        } else if (action === 'open-file') {
          if (bridge && typeof bridge.openWorkoutFilePicker === 'function') {
            bridge.openWorkoutFilePicker();
          } else {
            const inp = root.querySelector('#rgsync-home-file-input');
            if (inp) inp.click();
          }
        } else if (action === 'open-gear-file') {
          e.stopPropagation();
          if (bridge && typeof bridge.openWorkoutFilePicker === 'function') {
            bridge.openWorkoutFilePicker();
          } else {
            const inp = root.querySelector('#rgsync-gear-file-input');
            if (inp) inp.click();
          }
        } else if (action === 'sample-gpx') {
          e.stopPropagation();
          runSampleGpxParserTest();
        } else if (action === 'export-backup') {
          exportAppBackup();
        } else if (action === 'import-backup') {
          if (bridge && typeof bridge.openStateRestorePicker === 'function') {
            bridge.openStateRestorePicker();
          } else {
            const bInp = root.querySelector('#rgsync-backup-file-input');
            if (bInp) bInp.click();
          }
        } else if (action === 'toggle-sec-guide') {
          securityGuideOpen = !securityGuideOpen;
          renderGearSync();
        } else if (action === 'toggle-ota-drawer') {
          otaDrawerOpen = !otaDrawerOpen;
          renderGearSync();
        } else if (action === 'check-ota-now') {
          const RG = getRG();
          if (bridge && typeof bridge.checkOtaUpdateNow === 'function') {
            bridge.checkOtaUpdateNow();
            if (RG && RG.toast) RG.toast('⚡ 최신 자동 업데이트를 확인하고 있어요...');
          } else {
            if (RG && RG.toast) RG.toast('웹 미리보기에서는 이미 최신 버전입니다 (APK에서 자동 OTA 동작) ✅');
          }
        } else if (action === 'rollback-ota') {
          const RG = getRG();
          if (bridge && typeof bridge.rollbackToBundled === 'function') {
            bridge.rollbackToBundled();
          } else {
            otaBannerData = null;
            renderOtaBanner();
            if (RG && RG.toast) RG.toast('초기 내장 버전 상태입니다 ✅');
          }
        } else if (action === 'save-ota-url') {
          const urlEl = root.querySelector('#rgsync-ota-url');
          const RG = getRG();
          if (urlEl && bridge && typeof bridge.setOtaUrl === 'function') {
            const ok = bridge.setOtaUrl(urlEl.value.trim());
            if (RG && RG.toast) {
              RG.toast(ok ? '⚡ OTA 주소를 저장하고 업데이트를 확인했어요!' : 'https:// 로 시작하는 보안 주소만 입력할 수 있어요.');
            }
          } else if (RG && RG.toast) {
            RG.toast('안드로이드 APK에서 적용되는 고급 설정입니다.');
          }
        }
      });
    });

    root.querySelectorAll('input[type="file"]').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) {
          if (inp.id === 'rgsync-backup-file-input') {
            const reader = new FileReader();
            reader.onload = () => restoreAppBackupJson(String(reader.result || ''));
            reader.readAsText(file, 'UTF-8');
          } else {
            handleFileUpload(file);
          }
        }
        e.target.value = '';
      });
    });

    const dropzone = root.querySelector('#rgsync-dropzone');
    if (dropzone) {
      dropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropzone.classList.add('is-drag');
      });
      dropzone.addEventListener('dragleave', () => {
        dropzone.classList.remove('is-drag');
      });
      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('is-drag');
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) handleFileUpload(file);
      });
    }
  }

  // ------------------------------------------------------------------------
  // Module Lifecycle
  // ------------------------------------------------------------------------
  function init() {
    injectStyles();
    ensureSyncState();

    const bridge = getNativeBridge();
    if (bridge && typeof bridge.getHealthConnectStatusJson === 'function') {
      try {
        nativeStatus = JSON.parse(bridge.getHealthConnectStatusJson());
      } catch (_) {}
    }
    if (bridge && typeof bridge.getOtaStatusJson === 'function') {
      try {
        otaStatus = JSON.parse(bridge.getOtaStatusJson());
      } catch (_) {}
    }

    window.addEventListener('rg:state-changed', (e) => {
      if (!e.detail || e.detail.source !== MODULE_NAME) render();
    });
    window.addEventListener('rg:tab-changed', () => render());
  }

  function render() {
    renderHomeSync();
    renderGearSync();
  }

  window.RGSyncEngine = {
    parseGPX,
    parseTCX,
    parseCSV,
    parseWorkoutFileContent,
    runRealtimeSync,
    runSampleGpxParserTest
  };

  function register() {
    if (window.RG && typeof window.RG.registerModule === 'function') {
      window.RG.registerModule(MODULE_NAME, { init, render });
    }
  }

  if (window.RG && typeof window.RG.registerModule === 'function') {
    register();
  } else {
    document.addEventListener('DOMContentLoaded', register);
  }
})();
