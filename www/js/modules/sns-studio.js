/**
 * RUNNERGIZER — SNS 공유 스튜디오 & 위성 코스 릴스 모듈 (Worker 8)
 * Mounts to: #slot-sns-main
 * Modes:
 *  1) 카드 스튜디오 (4종 템플릿, 1080x1350 고화질 PNG 저장 / Web Share)
 *  2) 위성 코스 릴스 (Esri 위성 타일 + 폴백 지형 + 1km 페이스 막대 + GPS 네온 경로 + 이중 라인 그래프 + WebM 동영상 녹화)
 *  3) 러너 크루 피드 (신체정보 비공개 보호 + 응원/에너지 리액션 + 댓글)
 */
(function () {
  'use strict';

  const MODULE_NAME = 'sns-studio';
  const SLOT_ID = 'slot-sns-main';
  const STYLE_ID = 'rg-sns-studio-style';

  const CARD_W = 1080;
  const CARD_H = 1350;
  const REEL_W = 720;
  const REEL_H = 1280;

  const COMMENT_PRESETS = [
    '완충 완료! 퍼펙트 러닝 🔋⚡',
    '오늘도 지치지 않았다 🔥',
    '목표 대회 D-Day 향해 질주 🏁',
    '심박 안정 · 페이스 완벽 컨트롤 ⚡'
  ];

  const FEED_TAGS = ['#완충러닝', '#오운완', '#대회준비', '#LSD', '#야간런'];

  // Internal UI & animation state
  const ui = {
    subMode: 'card', // 'card' | 'reel' | 'feed'
    selectedWorkoutIdx: 0,
    // Card studio options
    template: 'mascot', // 'mascot' | 'photo' | 'poster' | 'minimal'
    comment: '완충 완료! 퍼펙트 러닝 🔋⚡',
    photoDataUrl: null,
    photoImg: null,
    photoScrim: 'normal', // 'light' | 'normal' | 'dark'
    toggles: {
      hr: true,
      cadence: true,
      shoe: true,
      ai: true,
      mascot: true
    },
    // Reel studio options
    mapMode: 'satellite', // 'satellite' | 'dark'
    speed: 1, // 1 | 1.5 | 2
    progress: 0.72, // 0..1 preview position
    isPlaying: false,
    isRecording: false,
    recordElapsed: 0,
    lastRecordedBlob: null,
    lastRecordedFilename: '',
    rafId: null,
    lastFrameTs: 0,
    finaleHoldMs: 0,
    recorder: null,
    recordedChunks: [],
    tileStatus: 'idle', // 'idle' | 'loading' | 'ready' | 'fallback'
    // Custom reel GPS override (GPX import or Geolocation)
    customTrack: null, // { track, label, source: 'gpx'|'geo', distanceKm }
    geoLoading: false,
    // Feed UI
    feedTag: '#완충러닝',
    feedDraft: '',
    openCommentPostIds: new Set(),
    // Caches
    mascotCache: new Map(),
    tileCache: new Map(),
    fallbackMapCache: new Map(),
    initialized: false,
    eventsBound: false
  };

  // ---------------------------------------------------------------------------
  // Utility helpers
  // ---------------------------------------------------------------------------
  function getRG() {
    return window.RG || null;
  }

  function toast(msg) {
    const RG = getRG();
    if (RG && typeof RG.toast === 'function') {
      RG.toast(msg);
      return;
    }
    let el = document.getElementById('rg-sns-fallback-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'rg-sns-fallback-toast';
      el.style.cssText =
        'position:fixed;bottom:84px;left:50%;transform:translateX(-50%);background:#111827;color:#fff;padding:10px 18px;border-radius:999px;font-size:13px;font-weight:600;z-index:99999;box-shadow:0 8px 24px rgba(0,0,0,.35);transition:opacity .2s;';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.opacity = '1';
    clearTimeout(el._t);
    el._t = setTimeout(() => {
      el.style.opacity = '0';
    }, 2400);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  }

  function easeOutBack(t) {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    const x = clamp(t, 0, 1);
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  function parsePaceToSec(val) {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      return val > 30 ? val : val * 60;
    }
    if (typeof val === 'string') {
      const m = val.match(/(\d+)\s*[':분]\s*(\d{1,2})/);
      if (m) return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
      const num = parseFloat(val);
      if (Number.isFinite(num) && num > 0) return num > 30 ? num : num * 60;
    }
    return 332; // default 5'32"
  }

  function parseDurationToSec(val, distanceKm, avgPaceSec) {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      return val;
    }
    if (typeof val === 'string') {
      const parts = val.trim().split(':').map((n) => parseInt(n, 10));
      if (parts.every((n) => Number.isFinite(n))) {
        if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
        if (parts.length === 2) return parts[0] * 60 + parts[1];
      }
    }
    return Math.round((distanceKm || 7) * (avgPaceSec || 332));
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.round(sec || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
  }

  function formatPace(sec) {
    const s = Math.max(120, Math.min(900, Math.round(sec || 330)));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}'${String(r).padStart(2, '0')}"`;
  }

  function formatDateDot(dateInput) {
    const d = parseDateSafe(dateInput);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
  }

  function formatDateKoreanLong(dateInput, timeStr) {
    const d = parseDateSafe(dateInput);
    const days = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
    let timeText = timeStr;
    if (!timeText) {
      const h = d.getHours();
      const m = String(d.getMinutes()).padStart(2, '0');
      const ampm = h < 12 ? '오전' : '오후';
      const h12 = h % 12 === 0 ? 12 : h % 12;
      timeText = `${ampm} ${h12}:${m}`;
    }
    return `${d.getMonth() + 1}월 ${d.getDate()}일 ${days[d.getDay()]} ${timeText}`;
  }

  function parseDateSafe(val) {
    if (val instanceof Date && !Number.isNaN(val.getTime())) return val;
    if (typeof val === 'string' && val.trim()) {
      const v = val.trim();
      // '2026.12.03' 같은 점 표기만 하이픈으로 (ISO의 '.000Z' 밀리초는 건드리지 않음)
      const normalized = /^\d{4}\.\d{1,2}\.\d{1,2}/.test(v) ? v.replace(/\./g, '-') : v;
      const parsed = new Date(normalized.length === 10 ? normalized + 'T11:20:00' : normalized);
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }
    return new Date();
  }

  function computeDDay(dateStr) {
    if (!dateStr) return 'D-30';
    const target = parseDateSafe(dateStr);
    const now = new Date();
    const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const t1 = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
    const diff = Math.round((t1 - t0) / 86400000);
    if (diff === 0) return 'D-DAY';
    return diff > 0 ? `D-${diff}` : `D+${Math.abs(diff)}`;
  }

  function haversineKm(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  // ---------------------------------------------------------------------------
  // Data normalization (works cleanly with core.js & standalone fallback)
  // ---------------------------------------------------------------------------
  function synthesizeTrack(distanceKm, seedIdx) {
    // Realistic Sincheon / Daegu Buk-gu riverside scenic loop
    const baseLat = seedIdx % 2 === 0 ? 35.8915 : 37.5262; // Daegu Sincheon or Seoul Han River
    const baseLng = seedIdx % 2 === 0 ? 128.6042 : 127.0324;
    const pts = [];
    const totalPts = Math.max(48, Math.min(140, Math.round((distanceKm || 7) * 14)));
    // Approximate radius scaling so route looks realistic on satellite tiles
    const span = clamp((distanceKm || 7) * 0.0022, 0.008, 0.032);
    for (let i = 0; i <= totalPts; i++) {
      const t = i / totalPts;
      // River-side out-and-back / organic loop curve
      const angle = t * Math.PI * 1.88 - 0.4;
      const wobble = Math.sin(t * Math.PI * 5) * span * 0.14;
      const lat = baseLat + Math.sin(angle) * span * 0.72 + wobble * 0.4;
      const lng = baseLng + Math.cos(angle) * span * 1.05 + Math.cos(t * Math.PI * 3) * span * 0.12;
      const ele = 42 + Math.sin(t * Math.PI * 2.5) * 6 + Math.cos(t * 9) * 1.5;
      pts.push({ lat, lng, ele, t: Math.round(t * 1000) });
    }
    return pts;
  }

  function synthesizeSplits(distanceKm, avgPaceSec, avgHr) {
    const count = Math.max(1, Math.ceil(distanceKm || 5));
    const splits = [];
    for (let i = 0; i < count; i++) {
      const progress = count > 1 ? i / (count - 1) : 0.5;
      // Realistic slight negative split with natural variation
      const wave = Math.sin(i * 1.7 + 0.5) * 7;
      const trend = (0.5 - progress) * 14;
      const paceSec = Math.round(clamp(avgPaceSec + trend + wave, avgPaceSec - 28, avgPaceSec + 28));
      const hr = Math.round(clamp((avgHr || 146) - 10 + progress * 22 + Math.sin(i * 2.1) * 3, 115, 192));
      splits.push({ km: i + 1, paceSec, hr });
    }
    return splits;
  }

  function computeAiScore(w, splits) {
    let score = 88;
    const hr = w.avgHr || 145;
    const cad = w.cadence || 174;
    if (hr >= 128 && hr <= 158) score += 5;
    else if (hr > 175) score -= 4;
    if (cad >= 170 && cad <= 186) score += 4;
    else if (cad < 162) score -= 3;
    if (splits && splits.length >= 3) {
      const half = Math.floor(splits.length / 2);
      const firstAvg = splits.slice(0, half).reduce((a, b) => a + b.paceSec, 0) / half;
      const secondAvg = splits.slice(half).reduce((a, b) => a + b.paceSec, 0) / (splits.length - half);
      if (secondAvg <= firstAvg + 4) score += 3;
    }
    return clamp(Math.round(score), 72, 100);
  }

  function resolveShoeName(raw) {
    const RG = getRG();
    const shoes = RG?.state?.shoes || [];
    if (raw.shoeId && Array.isArray(shoes)) {
      const found = shoes.find((s) => s.id === raw.shoeId);
      if (found) return found.model || found.name || `${found.brand || ''} ${found.model || ''}`.trim();
    }
    if (raw.shoeName) return raw.shoeName;
    if (raw.shoe && typeof raw.shoe === 'string') return raw.shoe;
    if (raw.shoe && typeof raw.shoe === 'object') return raw.shoe.model || raw.shoe.name || '노바블라스트 5';
    const def = Array.isArray(shoes) ? shoes.find((s) => s.isDefault) || shoes[0] : null;
    return def ? def.model || def.name || '노바블라스트 5' : '노바블라스트 5';
  }

  function isValidCoord(lat, lng) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
    // Reject [0, 0] null-island dummy coordinates
    if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return false;
    return true;
  }

  function normalizeTrackWithMeta(rawTrack, distanceKm, seedIdx) {
    if (Array.isArray(rawTrack) && rawTrack.length >= 2) {
      const mapped = rawTrack
        .map((p, idx) => {
          if (!p) return null;
          if (Array.isArray(p) && p.length >= 2) {
            const lat = Number(p[0]);
            const lng = Number(p[1]);
            if (!isValidCoord(lat, lng)) return null;
            return { lat, lng, ele: Number(p[2] || 30), t: idx };
          }
          if (typeof p === 'object') {
            const lat = Number(p.lat ?? p.latitude);
            const lng = Number(p.lng ?? p.lon ?? p.longitude);
            if (!isValidCoord(lat, lng)) return null;
            return {
              lat,
              lng,
              ele: Number(p.ele ?? p.elevation ?? 30),
              t: Number(p.t ?? idx),
              hr: Number(p.hr ?? p.heartRate ?? 0) || null
            };
          }
          return null;
        })
        .filter(Boolean);
      if (mapped.length >= 2) {
        return { track: mapped, isReal: true };
      }
    }
    return { track: synthesizeTrack(distanceKm, seedIdx), isReal: false };
  }

  function synthesizeTrackAround(centerLat, centerLng, distanceKm) {
    const pts = [];
    const totalPts = Math.max(48, Math.min(140, Math.round((distanceKm || 7) * 14)));
    const span = clamp((distanceKm || 7) * 0.0018, 0.006, 0.028);
    for (let i = 0; i <= totalPts; i++) {
      const t = i / totalPts;
      const angle = t * Math.PI * 1.92 - 0.35;
      const wobble = Math.sin(t * Math.PI * 4) * span * 0.14;
      const lat = centerLat + Math.sin(angle) * span * 0.72 + wobble * 0.4;
      const lng = centerLng + Math.cos(angle) * span * 0.95 + Math.cos(t * Math.PI * 3) * span * 0.1;
      pts.push({ lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)), ele: 35, t: Math.round(t * 1000) });
    }
    return pts;
  }

  function parseGpxToTrack(xmlText) {
    try {
      const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
      const trkpts = Array.from(doc.querySelectorAll('trkpt, rtept'));
      const pts = [];
      let totalKm = 0;
      trkpts.forEach((el, idx) => {
        const lat = parseFloat(el.getAttribute('lat'));
        const lng = parseFloat(el.getAttribute('lon'));
        if (!isValidCoord(lat, lng)) return;
        const eleEl = el.querySelector('ele');
        const ele = eleEl ? parseFloat(eleEl.textContent) || 30 : 30;
        if (pts.length > 0) {
          const prev = pts[pts.length - 1];
          totalKm += haversineKm(prev.lat, prev.lng, lat, lng);
        }
        pts.push({ lat, lng, ele, t: idx });
      });
      if (pts.length < 2) return null;
      const nameEl = doc.querySelector('trk > name, metadata > name');
      const name = nameEl && nameEl.textContent ? nameEl.textContent.trim() : 'GPX 실측 코스';
      return {
        track: pts,
        distanceKm: totalKm > 0.05 ? Number(totalKm.toFixed(2)) : null,
        label: name
      };
    } catch (e) {
      return null;
    }
  }

  function normalizeSplits(rawSplits, distanceKm, avgPaceSec, avgHr) {
    if (Array.isArray(rawSplits) && rawSplits.length >= 1) {
      const mapped = rawSplits
        .map((sp, idx) => {
          const paceSec = parsePaceToSec(sp.paceSec ?? sp.pace ?? sp.timeSec ?? sp.seconds ?? avgPaceSec);
          const hr = Number(sp.hr ?? sp.avgHr ?? sp.heartRate ?? 0) || Math.round((avgHr || 146) - 6 + idx * 2.2);
          return { km: Number(sp.km ?? idx + 1), paceSec, hr };
        })
        .filter((s) => Number.isFinite(s.paceSec));
      if (mapped.length >= 1) return mapped;
    }
    return synthesizeSplits(distanceKm, avgPaceSec, avgHr);
  }

  function parseDateWithTime(dateVal, startTimeStr) {
    const base = parseDateSafe(dateVal);
    if (typeof startTimeStr === 'string') {
      const m = startTimeStr.trim().match(/^(\d{1,2}):(\d{2})/);
      if (m) {
        base.setHours(parseInt(m[1], 10), parseInt(m[2], 10), 0, 0);
      }
    }
    return base;
  }

  function getWorkouts() {
    const RG = getRG();
    const rawList = RG?.state?.workouts;
    if (Array.isArray(rawList) && rawList.length > 0) {
      return rawList.map((w, idx) => {
        const distance = Number(w.distance ?? w.distanceKm ?? w.km ?? 7.01) || 7.01;
        const avgPaceSec = w.avgPaceSec
          ? Number(w.avgPaceSec)
          : w.avgPace || w.pace
          ? parsePaceToSec(w.avgPace || w.pace)
          : w.durationSec || w.duration
          ? Math.round(parseDurationToSec(w.durationSec ?? w.duration, distance, 332) / Math.max(0.1, distance))
          : 332;
        const durationSec = parseDurationToSec(w.durationSec ?? w.duration ?? w.movingTime, distance, avgPaceSec);
        const avgHr = Number(w.avgHr ?? w.avgHeartRate ?? w.heartRate ?? w.hr ?? 144) || 144;
        const cadence = Number(w.cadence ?? w.avgCadence ?? w.spm ?? 174) || 174;
        const elevationGain = Number(w.elevationGain ?? w.elevation ?? w.elevGain ?? w.ascent ?? 12);
        const calories = Number(w.calories ?? w.kcal ?? Math.round(distance * 68)) || Math.round(distance * 68);
        const splits = normalizeSplits(w.splits, distance, avgPaceSec, avgHr);
        const rawGps = w.gpsTrack || w.route || w.routePoints || w.gps || w.track || w.coords;
        const trackMeta = normalizeTrackWithMeta(rawGps, distance, idx);
        const gpsTrack = trackMeta.track;
        const gpsSource = trackMeta.isReal ? 'real' : 'sample';
        const aiScore = Number(w.aiScore ?? w.score ?? 0) || computeAiScore({ avgHr, cadence }, splits);

        const dateObj = parseDateWithTime(w.date, w.startTime);
        const hour = dateObj.getHours();
        const timeOfDay =
          w.timeOfDay || (hour < 11 ? '오전 러닝' : hour < 17 ? '오후 러닝' : '야간 러닝');

        return {
          id: w.id || `w-${idx}`,
          title: w.title || w.name || `${distance.toFixed(2)}km 러닝`,
          date: dateObj.toISOString(),
          timeLabel: w.timeLabel || null,
          timeOfDay,
          distance,
          durationSec,
          avgPaceSec,
          avgHr,
          cadence,
          elevationGain: Number.isFinite(elevationGain) ? Math.round(elevationGain) : 6,
          calories,
          location: w.location || w.place || w.city || 'Buk-gu, Daegu',
          weather: (w.weather && w.weather !== '맑음 14°C') ? w.weather : '',
          shoeName: resolveShoeName(w),
          aiScore,
          splits,
          gpsTrack,
          gpsSource
        };
      });
    }

    // Standalone rich fallback workout if core.js hasn't populated workouts yet
    const fallbackDist = 10.01;
    const fallbackPace = 325;
    return [
      {
        id: 'sample-sns-1',
        title: '대구 신천 10K 빌드업',
        date: '2026-12-04T11:20:00',
        timeLabel: '오전 11:20',
        timeOfDay: '오전 러닝',
        distance: fallbackDist,
        durationSec: 3255,
        avgPaceSec: fallbackPace,
        avgHr: 147,
        cadence: 176,
        elevationGain: 18,
        calories: 720,
        location: 'Buk-gu, Daegu',
        weather: '대체로 맑음 11°C',
        shoeName: '노바블라스트 5',
        aiScore: 98,
        splits: synthesizeSplits(fallbackDist, fallbackPace, 147),
        gpsTrack: synthesizeTrack(fallbackDist, 0)
      }
    ];
  }

  function getSelectedWorkout() {
    const list = getWorkouts();
    if (ui.selectedWorkoutIdx >= list.length) ui.selectedWorkoutIdx = 0;
    const base = list[ui.selectedWorkoutIdx] || list[0];
    if (ui.subMode === 'reel' && ui.customTrack && Array.isArray(ui.customTrack.track) && ui.customTrack.track.length >= 2) {
      return Object.assign({}, base, {
        gpsTrack: ui.customTrack.track,
        gpsSource: ui.customTrack.source,
        location: ui.customTrack.label || base.location,
        distance: ui.customTrack.distanceKm || base.distance
      });
    }
    return base;
  }

  function getPrimaryGoal() {
    const RG = getRG();
    const g = RG?.state?.primaryGoal || RG?.state?.goals?.[0];
    if (g) {
      const name = g.name || g.title || '2027 대구마라톤';
      const dist = g.distance || g.dist || 'Full';
      const date = g.date || '2027-02-28';
      return {
        name,
        dist,
        date,
        dDay: computeDDay(date)
      };
    }
    return {
      name: '2027 대구마라톤',
      dist: 'Full',
      date: '2027-02-28',
      dDay: computeDDay('2027-02-28')
    };
  }

  function getProfileNickname() {
    const RG = getRG();
    const p = RG?.state?.profile;
    return (p && (p.nickname || p.name)) || '러너자이져';
  }

  function getMascotPath(key) {
    const RG = getRG();
    if (RG && typeof RG.mascot === 'function') return RG.mascot(key);
    return `assets/mascots/${key}.webp`;
  }

  function loadMascotImage(key, onLoaded) {
    const src = getMascotPath(key);
    const cached = ui.mascotCache.get(src);
    if (cached) {
      if (cached.ready) return cached.img;
      if (!cached.failed && onLoaded) cached.callbacks.push(onLoaded);
      return null;
    }
    const img = new Image();
    const entry = { img, ready: false, failed: false, callbacks: onLoaded ? [onLoaded] : [] };
    ui.mascotCache.set(src, entry);
    img.onload = () => {
      entry.ready = true;
      const cbs = entry.callbacks.splice(0);
      cbs.forEach((cb) => {
        try {
          cb(img);
        } catch (e) {}
      });
    };
    img.onerror = () => {
      entry.failed = true;
      entry.callbacks.length = 0;
    };
    img.src = src;
    return null;
  }

  // ---------------------------------------------------------------------------
  // Default Crew Feed (privacy-safe: never includes weight/height/age!)
  // ---------------------------------------------------------------------------
  function ensureFeedData() {
    const RG = getRG();
    const defaults = [
      {
        id: 'crew-1',
        author: '한강번개러너',
        avatarColor: '#FC4C02',
        timeAgo: '24분 전',
        location: '서울 반포한강공원',
        distance: 12.4,
        pace: "4'58\"",
        duration: '1:01:35',
        shoe: '슈퍼블라스트 2',
        aiScore: 96,
        tag: '#완충러닝',
        comment: '초반 참고 후반 네거티브 스플릿 성공! 오늘 다리 엄청 가볍네요 ⚡',
        cheers: 18,
        energies: 11,
        likedFire: false,
        likedBolt: false,
        routeSeed: 1,
        comments: [
          { author: '대구질주남', text: '4분대 네거티브 미쳤다 🔥🔥', time: '12분 전' },
          { author: '마라톤입문', text: '슈퍼블라스트2 후기 궁금해요!', time: '5분 전' }
        ]
      },
      {
        id: 'crew-2',
        author: '부산브릿지완주러',
        avatarColor: '#F59E0B',
        timeAgo: '2시간 전',
        location: '부산 광안리 해변',
        distance: 7.01,
        pace: "5'32\"",
        duration: '38:51',
        shoe: '노바블라스트 5',
        aiScore: 100,
        tag: '#대회준비',
        comment: 'D-5 테이퍼링 셰이크아웃 런! 심박 141로 완벽 제어 완료 🔋',
        cheers: 31,
        energies: 24,
        likedFire: true,
        likedBolt: false,
        routeSeed: 2,
        comments: [{ author: '러너코치킴', text: '컨디션 최상이네요! 대회 화이팅 🙌', time: '1시간 전' }]
      },
      {
        id: 'crew-3',
        author: '신천새벽러너',
        avatarColor: '#0EA5E9',
        timeAgo: '어제',
        location: '대구 북구 신천대로',
        distance: 15.2,
        pace: "5'18\"",
        duration: '1:20:33',
        shoe: '아디오스 프로 4',
        aiScore: 93,
        tag: '#LSD',
        comment: '일요일 아침 장거리 LSD 클리어! 다음 주엔 20K 도전합니다 💪',
        cheers: 22,
        energies: 15,
        likedFire: false,
        likedBolt: false,
        routeSeed: 3,
        comments: []
      }
    ];

    if (!RG || !RG.state) return defaults;
    if (!Array.isArray(RG.state.feed) || RG.state.feed.length === 0) {
      RG.state.feed = defaults;
    } else {
      const palette = ['#FC4C02', '#F59E0B', '#0EA5E9', '#10B981', '#8B5CF6'];
      // Normalize pre-existing core.js feed items cleanly while preserving properties
      RG.state.feed = RG.state.feed.map((p, idx) => {
        const paceSec = p.avgPaceSec || (p.avgPace ? parsePaceToSec(p.avgPace) : p.pace ? parsePaceToSec(p.pace) : 330);
        const dist = Number(p.distance ?? p.distanceKm ?? 5.0) || 5.0;
        const durSec = p.durationSec || Math.round(dist * paceSec);
        return {
          id: p.id || `feed-${idx}`,
          author: p.author || p.user || p.nickname || '러너',
          avatarColor: p.avatarColor || palette[idx % palette.length],
          timeAgo: p.timeAgo || p.time || (p.date ? formatDateDot(p.date) : '방금 전'),
          location: p.location || '대한민국',
          distance: dist,
          pace: p.pace || formatPace(paceSec),
          duration: p.duration || formatDuration(durSec),
          shoe: p.shoe || p.shoeName || '러닝화',
          aiScore: Number(p.aiScore ?? p.score ?? 92) || 92,
          tag: p.tag || (p.badge ? `#${String(p.badge).replace(/^#/, '')}` : '#오운완'),
          comment: p.comment || p.text || p.caption || '오늘도 완충 러닝 완료!',
          cheers: Number(p.cheers ?? p.likes ?? 0) || 0,
          energies: Number(p.energies ?? p.bolts ?? 0) || 0,
          likedFire: Boolean(p.likedFire ?? p.cheered),
          likedBolt: Boolean(p.likedBolt ?? p.bolted),
          routeSeed: p.routeSeed ?? idx + 1,
          gpsTrack: Array.isArray(p.gpsTrack) ? p.gpsTrack : null,
          comments: Array.isArray(p.comments)
            ? p.comments.map((c) => ({
                author: c.author || '러너',
                text: c.text || '',
                time: c.time || ''
              }))
            : []
        };
      });
    }
    return RG.state.feed;
  }

  // ---------------------------------------------------------------------------
  // Canvas Drawing Primitives
  // ---------------------------------------------------------------------------
  function roundRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function drawLightningIcon(ctx, x, y, size) {
    ctx.save();
    const g = ctx.createLinearGradient(x, y, x + size, y + size);
    g.addColorStop(0, '#FF8A3D');
    g.addColorStop(1, '#FC4C02');
    roundRectPath(ctx, x, y, size, size, size * 0.28);
    ctx.fillStyle = g;
    ctx.fill();

    // Lightning bolt
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(x + size * 0.56, y + size * 0.18);
    ctx.lineTo(x + size * 0.28, y + size * 0.54);
    ctx.lineTo(x + size * 0.49, y + size * 0.54);
    ctx.lineTo(x + size * 0.42, y + size * 0.84);
    ctx.lineTo(x + size * 0.72, y + size * 0.46);
    ctx.lineTo(x + size * 0.52, y + size * 0.46);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawFallbackMascotVector(ctx, cx, cy, h) {
    ctx.save();
    // Glowing battery hero badge fallback
    const w = h * 0.62;
    const x = cx - w / 2;
    const y = cy - h / 2;

    const aura = ctx.createRadialGradient(cx, cy, h * 0.05, cx, cy, h * 0.55);
    aura.addColorStop(0, 'rgba(252,76,2,0.45)');
    aura.addColorStop(1, 'rgba(252,76,2,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy, h * 0.55, 0, Math.PI * 2);
    ctx.fill();

    // Battery cap
    roundRectPath(ctx, cx - w * 0.22, y + h * 0.04, w * 0.44, h * 0.08, 8);
    ctx.fillStyle = '#CBD5E1';
    ctx.fill();

    // Battery body
    const bodyGrad = ctx.createLinearGradient(x, y + h * 0.12, x + w, y + h * 0.86);
    bodyGrad.addColorStop(0, '#FF7A26');
    bodyGrad.addColorStop(1, '#FC4C02');
    roundRectPath(ctx, x + w * 0.08, y + h * 0.12, w * 0.84, h * 0.74, 28);
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Bolt inside
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(cx + w * 0.08, cy - h * 0.16);
    ctx.lineTo(cx - w * 0.18, cy + h * 0.04);
    ctx.lineTo(cx - w * 0.01, cy + h * 0.04);
    ctx.lineTo(cx - w * 0.08, cy + h * 0.24);
    ctx.lineTo(cx + w * 0.18, cy - h * 0.02);
    ctx.lineTo(cx + w * 0.02, cy - h * 0.02);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawRouteVector(ctx, track, box, strokeColor, glowColor, lineWidth) {
    if (!track || track.length < 2) return;
    let minLat = Infinity,
      maxLat = -Infinity,
      minLng = Infinity,
      maxLng = -Infinity;
    for (const p of track) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lng < minLng) minLng = p.lng;
      if (p.lng > maxLng) maxLng = p.lng;
    }
    const latSpan = Math.max(0.0005, maxLat - minLat);
    const lngSpan = Math.max(0.0005, maxLng - minLng);
    const cosLat = Math.cos(((minLat + maxLat) / 2) * (Math.PI / 180));
    const adjLngSpan = lngSpan * cosLat;

    const scale = Math.min(box.w / adjLngSpan, box.h / latSpan);
    const drawW = adjLngSpan * scale;
    const drawH = latSpan * scale;
    const offX = box.x + (box.w - drawW) / 2;
    const offY = box.y + (box.h - drawH) / 2;

    const pts = track.map((p) => ({
      x: offX + (p.lng - minLng) * cosLat * scale,
      y: offY + (maxLat - p.lat) * scale
    }));

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (glowColor) {
      ctx.beginPath();
      pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.strokeStyle = glowColor;
      ctx.lineWidth = lineWidth * 2.4;
      ctx.stroke();
    }

    ctx.beginPath();
    pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = lineWidth;
    ctx.stroke();

    // Start & end dots
    const first = pts[0];
    const last = pts[pts.length - 1];
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(first.x, first.y, lineWidth * 0.9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = strokeColor;
    ctx.beginPath();
    ctx.arc(last.x, last.y, lineWidth * 1.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // MODE 1: CARD STUDIO CANVAS RENDERER (1080 x 1350)
  // ---------------------------------------------------------------------------
  function buildCardMetrics(workout) {
    const items = [
      { label: '운동 시간', value: formatDuration(workout.durationSec), unit: '' },
      { label: '평균 페이스', value: formatPace(workout.avgPaceSec), unit: '/km' }
    ];
    if (ui.toggles.hr) {
      items.push({ label: '평균 심박수', value: String(workout.avgHr), unit: 'bpm' });
    }
    if (ui.toggles.cadence) {
      items.push({ label: '케이던스', value: String(workout.cadence), unit: 'spm' });
    }
    items.push({ label: '누적 상승고도', value: `+${workout.elevationGain}`, unit: 'm' });
    if (ui.toggles.shoe) {
      items.push({ label: '착용 러닝화', value: workout.shoeName, unit: '', isText: true });
    }
    return items;
  }

  function renderCardCanvas() {
    const canvas = document.getElementById('rg-sns-card-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const workout = getSelectedWorkout();
    const goal = getPrimaryGoal();
    const mascotImg = ui.toggles.mascot ? loadMascotImage('sns', () => renderCardCanvas()) : null;

    ctx.clearRect(0, 0, CARD_W, CARD_H);

    if (ui.template === 'mascot') {
      drawTemplateMascot(ctx, workout, goal, mascotImg);
    } else if (ui.template === 'photo') {
      drawTemplatePhoto(ctx, workout, goal, mascotImg);
    } else if (ui.template === 'poster') {
      drawTemplatePoster(ctx, workout, goal, mascotImg);
    } else {
      drawTemplateMinimal(ctx, workout, goal, mascotImg);
    }
  }

  // Template 1: 마스코트 찰칵 (Reference image faithful design)
  function drawTemplateMascot(ctx, w, goal, mascotImg) {
    // Deep navy gradient base
    const bg = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
    bg.addColorStop(0, '#070B16');
    bg.addColorStop(0.55, '#0C1324');
    bg.addColorStop(1, '#13111C');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    // Ambient Strava orange glows (right side behind mascot & lower right)
    const g1 = ctx.createRadialGradient(840, 420, 40, 840, 420, 460);
    g1.addColorStop(0, 'rgba(252, 92, 16, 0.34)');
    g1.addColorStop(0.55, 'rgba(252, 76, 2, 0.12)');
    g1.addColorStop(1, 'rgba(252, 76, 2, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    const g2 = ctx.createRadialGradient(920, 1180, 30, 920, 1180, 460);
    g2.addColorStop(0, 'rgba(252, 108, 28, 0.26)');
    g2.addColorStop(1, 'rgba(252, 76, 2, 0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    // Top Header: Logo + Date pill
    drawLightningIcon(ctx, 64, 54, 58);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 34px "Montserrat", "Pretendard", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText('RUNNERGIZER', 138, 84);

    // Right date pill
    const datePillText = `${formatDateDot(w.date)}  ·  ${w.timeOfDay}`;
    ctx.font = '600 26px "Pretendard", sans-serif';
    const pillW = Math.max(320, ctx.measureText(datePillText).width + 64);
    const pillX = CARD_W - 64 - pillW;
    roundRectPath(ctx, pillX, 54, pillW, 58, 29);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#E2E8F0';
    ctx.textAlign = 'center';
    ctx.fillText(datePillText, pillX + pillW / 2, 84);

    // TARGET RACE D-Day Banner
    const bannerX = 64;
    const bannerY = 148;
    const bannerW = CARD_W - 128;
    const bannerH = 120;
    const bannerGrad = ctx.createLinearGradient(bannerX, bannerY, bannerX + bannerW, bannerY);
    bannerGrad.addColorStop(0, 'rgba(30, 26, 36, 0.85)');
    bannerGrad.addColorStop(0.55, 'rgba(72, 42, 24, 0.82)');
    bannerGrad.addColorStop(1, 'rgba(128, 66, 22, 0.88)');
    roundRectPath(ctx, bannerX, bannerY, bannerW, bannerH, 24);
    ctx.fillStyle = bannerGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(252, 126, 46, 0.62)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FDBA74';
    ctx.font = '700 22px "Montserrat", "Pretendard", sans-serif';
    ctx.fillText('TARGET RACE', bannerX + 34, bannerY + 38);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 38px "Pretendard", sans-serif';
    const raceTitle = goal.name.length > 18 ? goal.name.slice(0, 18) + '…' : goal.name;
    ctx.fillText(raceTitle, bannerX + 34, bannerY + 84);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#FF7A1A';
    ctx.font = '900 62px "Montserrat", "Pretendard", sans-serif';
    ctx.fillText(goal.dDay, bannerX + bannerW - 36, bannerY + 66);

    // Hero Distance + Mascot section
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FB923C';
    ctx.font = '700 28px "Montserrat", "Pretendard", sans-serif';
    ctx.fillText("TODAY'S RUN", 72, 386);

    const distStr = w.distance.toFixed(2);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 156px "Montserrat", "Pretendard", sans-serif';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(distStr, 66, 540);
    const distWidth = ctx.measureText(distStr).width;

    ctx.fillStyle = '#FF7A1A';
    ctx.font = '800 54px "Montserrat", "Pretendard", sans-serif';
    ctx.fillText('km', 66 + distWidth + 18, 536);

    // Mascot on right (standing right above the glass metric panel)
    if (ui.toggles.mascot) {
      const mH = 420;
      const mCx = 845;
      const mCy = 465;
      // Soft floor shadow
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.ellipse(mCx, 650, 108, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (mascotImg) {
        const aspect = mascotImg.width / Math.max(1, mascotImg.height);
        const drawH = mH;
        const drawW = drawH * aspect;
        ctx.save();
        ctx.shadowColor = 'rgba(252, 76, 2, 0.35)';
        ctx.shadowBlur = 32;
        ctx.drawImage(mascotImg, mCx - drawW / 2, 652 - drawH, drawW, drawH);
        ctx.restore();
      } else {
        drawFallbackMascotVector(ctx, mCx, mCy, 320);
      }
    } else {
      // If mascot hidden, render a crisp subtle glowing GPS route on the right!
      drawRouteVector(
        ctx,
        w.gpsTrack,
        { x: 670, y: 325, w: 325, h: 270 },
        '#FC4C02',
        'rgba(252,76,2,0.28)',
        7
      );
    }

    // Bottom 6-Metric Glass Box
    const boxX = 64;
    const boxY = 636;
    const boxW = CARD_W - 128;
    const boxH = 648;
    const boxGrad = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
    boxGrad.addColorStop(0, 'rgba(15, 22, 42, 0.88)');
    boxGrad.addColorStop(1, 'rgba(18, 21, 36, 0.94)');
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 38);
    ctx.fillStyle = boxGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(252, 126, 46, 0.56)';
    ctx.lineWidth = 3;
    ctx.stroke();

    const metrics = buildCardMetrics(w);
    const cols = 2;
    const rows = Math.ceil(metrics.length / cols);
    const pad = 34;
    const gap = 24;
    const footerAreaH = 112;
    const gridW = boxW - pad * 2;
    const gridH = boxH - pad * 2 - footerAreaH;
    const cellW = (gridW - gap) / cols;
    const cellH = Math.min(148, (gridH - gap * (rows - 1)) / Math.max(1, rows));
    const totalGridH = rows * cellH + (rows - 1) * gap;
    const startY = boxY + pad + (gridH - totalGridH) / 2;

    ctx.textBaseline = 'middle';
    metrics.forEach((m, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const isLastOdd = idx === metrics.length - 1 && metrics.length % 2 === 1;
      const cw = isLastOdd ? gridW : cellW;
      const cx = boxX + pad + (isLastOdd ? 0 : col * (cellW + gap));
      const cy = startY + row * (cellH + gap);

      roundRectPath(ctx, cx, cy, cw, cellH, 24);
      ctx.fillStyle = 'rgba(7, 11, 22, 0.72)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 24px "Pretendard", sans-serif';
      ctx.fillText(m.label, cx + cw / 2, cy + cellH * 0.31);

      // Value + unit centered
      const valFont = m.isText
        ? '800 34px "Pretendard", sans-serif'
        : '800 46px "Montserrat", "Pretendard", sans-serif';
      const unitFont = '600 24px "Pretendard", sans-serif';
      ctx.font = valFont;
      const valDisplay = m.isText && m.value.length > 12 ? m.value.slice(0, 12) + '…' : m.value;
      const vw = ctx.measureText(valDisplay).width;
      ctx.font = unitFont;
      const uw = m.unit ? ctx.measureText(' ' + m.unit).width : 0;
      const startTextX = cx + (cw - (vw + uw)) / 2;

      ctx.textAlign = 'left';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = valFont;
      ctx.fillText(valDisplay, startTextX, cy + cellH * 0.68);
      if (m.unit) {
        ctx.fillStyle = '#CBD5E1';
        ctx.font = unitFont;
        ctx.fillText(' ' + m.unit, startTextX + vw, cy + cellH * 0.71);
      }
    });

    // Footer inside box: AI Score badge + One-line Comment
    const footY = boxY + boxH - 68;
    if (ui.toggles.ai) {
      const badgeW = 266;
      const badgeH = 72;
      const badgeX = boxX + pad;
      const badgeY = footY - badgeH / 2;
      const badgeGrad = ctx.createLinearGradient(badgeX, badgeY, badgeX + badgeW, badgeY);
      badgeGrad.addColorStop(0, '#FC4C02');
      badgeGrad.addColorStop(1, '#F59E0B');
      roundRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 36);
      ctx.fillStyle = badgeGrad;
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 31px "Pretendard", "Montserrat", sans-serif';
      ctx.fillText(`🏆  AI  ${w.aiScore}점`, badgeX + badgeW / 2, footY + 2);
    }

    ctx.textAlign = ui.toggles.ai ? 'right' : 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 30px "Pretendard", sans-serif';
    const cmt = (ui.comment || '').trim() || '완충 완료! 퍼펙트 러닝 🔋⚡';
    const maxCmtW = ui.toggles.ai ? boxW - pad * 2 - 290 : boxW - pad * 2;
    const trimmedCmt = fitTextToWidth(ctx, cmt, maxCmtW);
    ctx.fillText(trimmedCmt, ui.toggles.ai ? boxX + boxW - pad : boxX + boxW / 2, footY + 2);
  }

  // Template 2: 내 사진 오버레이 (Strava transparent overlay on user photo)
  function drawTemplatePhoto(ctx, w, goal, mascotImg) {
    // Background: user uploaded photo (cover fit) or atmospheric athletic backdrop
    if (ui.photoImg) {
      const img = ui.photoImg;
      const imgRatio = img.width / Math.max(1, img.height);
      const canvasRatio = CARD_W / CARD_H;
      let sx = 0,
        sy = 0,
        sw = img.width,
        sh = img.height;
      if (imgRatio > canvasRatio) {
        sw = img.height * canvasRatio;
        sx = (img.width - sw) / 2;
      } else {
        sh = img.width / canvasRatio;
        sy = (img.height - sh) / 2;
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, CARD_W, CARD_H);
    } else {
      // Stylish dusk track photo fallback before upload
      const bg = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
      bg.addColorStop(0, '#18181B');
      bg.addColorStop(0.45, '#271712');
      bg.addColorStop(1, '#090D16');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, CARD_W, CARD_H);

      // Subtle track lanes perspective lines
      ctx.save();
      ctx.strokeStyle = 'rgba(252, 76, 2, 0.22)';
      ctx.lineWidth = 4;
      for (let i = 0; i < 7; i++) {
        ctx.beginPath();
        ctx.moveTo(-120 + i * 210, CARD_H);
        ctx.lineTo(CARD_W * 0.42 + i * 48, 220);
        ctx.stroke();
      }
      ctx.restore();

      // Hint pill in center
      roundRectPath(ctx, CARD_W / 2 - 220, 470, 440, 64, 32);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '600 26px "Pretendard", sans-serif';
      ctx.fillText('📷 아래에서 내 러닝 사진을 올려보세요', CARD_W / 2, 502);
    }

    // Scrim overlay for legibility
    const scrimAlpha = ui.photoScrim === 'light' ? 0.42 : ui.photoScrim === 'dark' ? 0.84 : 0.65;
    const topScrim = ctx.createLinearGradient(0, 0, 0, 320);
    topScrim.addColorStop(0, `rgba(6, 10, 20, ${scrimAlpha * 0.85})`);
    topScrim.addColorStop(1, 'rgba(6, 10, 20, 0)');
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, CARD_W, 320);

    const botScrim = ctx.createLinearGradient(0, 560, 0, CARD_H);
    botScrim.addColorStop(0, 'rgba(6, 10, 20, 0)');
    botScrim.addColorStop(0.45, `rgba(6, 10, 20, ${scrimAlpha * 0.72})`);
    botScrim.addColorStop(1, `rgba(6, 10, 20, ${Math.min(0.95, scrimAlpha + 0.22)})`);
    ctx.fillStyle = botScrim;
    ctx.fillRect(0, 560, CARD_W, CARD_H - 560);

    // Top transparent bar
    drawLightningIcon(ctx, 64, 60, 54);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '800 32px "Montserrat", "Pretendard", sans-serif';
    ctx.fillText('RUNNERGIZER', 132, 87);

    // Target Race D-Day translucent orange pill top right
    const tagTxt = `${goal.name.slice(0, 12)} · ${goal.dDay}`;
    ctx.font = '700 24px "Pretendard", sans-serif';
    const tw = ctx.measureText(tagTxt).width + 48;
    roundRectPath(ctx, CARD_W - 64 - tw, 60, tw, 54, 27);
    ctx.fillStyle = 'rgba(252, 76, 2, 0.88)';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.fillText(tagTxt, CARD_W - 64 - tw / 2, 87);

    // Strava-style glowing transparent GPS route overlay in upper-right/center
    drawRouteVector(
      ctx,
      w.gpsTrack,
      { x: 64, y: 580, w: 340, h: 250 },
      '#FF6B2B',
      'rgba(252, 76, 2, 0.35)',
      9
    );

    // Mascot sticker on right
    if (ui.toggles.mascot) {
      if (mascotImg) {
        const aspect = mascotImg.width / Math.max(1, mascotImg.height);
        const drawH = 310;
        const drawW = drawH * aspect;
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.55)';
        ctx.shadowBlur = 24;
        ctx.drawImage(mascotImg, CARD_W - 74 - drawW, 565, drawW, drawH);
        ctx.restore();
      } else {
        drawFallbackMascotVector(ctx, CARD_W - 190, 720, 230);
      }
    }

    // Hero Transparent Sticker Metrics (Strava clean editorial vibe)
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#FF7A26';
    ctx.font = '700 26px "Pretendard", sans-serif';
    ctx.fillText(`${formatDateDot(w.date)}  ·  ${w.location}`, 72, 910);

    const distText = w.distance.toFixed(2);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 162px "Montserrat", "Pretendard", sans-serif';
    ctx.fillText(distText, 66, 1058);
    const dw = ctx.measureText(distText).width;
    ctx.fillStyle = '#FC4C02';
    ctx.font = '800 54px "Montserrat", "Pretendard", sans-serif';
    ctx.fillText('km', 66 + dw + 14, 1054);
    ctx.restore();

    // Horizontal translucent orange-accent stat strip
    const stripY = 1094;
    roundRectPath(ctx, 64, stripY, CARD_W - 128, 134, 28);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(252, 76, 2, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    const cols = [
      { k: 'TIME', v: formatDuration(w.durationSec) },
      { k: 'PACE', v: `${formatPace(w.avgPaceSec)}` }
    ];
    if (ui.toggles.hr) cols.push({ k: 'HEART RATE', v: `${w.avgHr} bpm` });
    if (ui.toggles.cadence) cols.push({ k: 'CADENCE', v: `${w.cadence} spm` });
    if (cols.length < 4 && ui.toggles.shoe) cols.push({ k: 'SHOE', v: w.shoeName.slice(0, 8) });

    const colW = (CARD_W - 128) / cols.length;
    ctx.textBaseline = 'middle';
    cols.forEach((c, i) => {
      const cx = 64 + colW * i + colW / 2;
      if (i > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(64 + colW * i, stripY + 28);
        ctx.lineTo(64 + colW * i, stripY + 106);
        ctx.stroke();
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FDBA74';
      ctx.font = '700 20px "Montserrat", sans-serif';
      ctx.fillText(c.k, cx, stripY + 44);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 36px "Montserrat", "Pretendard", sans-serif';
      ctx.fillText(c.v, cx, stripY + 90);
    });

    // Bottom comment & AI score
    const footY = 1282;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 30px "Pretendard", sans-serif';
    const cmt = fitTextToWidth(ctx, ui.comment || '오늘도 지치지 않았다 🔥', ui.toggles.ai ? 680 : 940);
    ctx.fillText(cmt, 72, footY);

    if (ui.toggles.ai) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#FF8A3D';
      ctx.font = '800 30px "Montserrat", "Pretendard", sans-serif';
      ctx.fillText(`AI SCORE ${w.aiScore}`, CARD_W - 72, footY);
    }
  }

  // Template 3: 스트라바 오렌지 포스터 (#FC4C02 full-bleed bold editorial poster)
  function drawTemplatePoster(ctx, w, goal, mascotImg) {
    // Full-bleed Strava orange gradient
    const bg = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
    bg.addColorStop(0, '#FF5C16');
    bg.addColorStop(0.55, '#FC4C02');
    bg.addColorStop(1, '#D93B00');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    // Bold subtle kinetic diagonal stripes
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    for (let i = -2; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 260, 0);
      ctx.lineTo(i * 260 + 110, 0);
      ctx.lineTo(i * 260 - 260, CARD_H);
      ctx.lineTo(i * 260 - 370, CARD_H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Giant faint background watermark typography
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.font = '900 220px "Montserrat", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('RUN', 38, 120);
    ctx.fillText('NEVER', 38, 310);
    ctx.fillText('TIRE', 38, 500);
    ctx.restore();

    // Top bar
    ctx.fillStyle = '#111827';
    roundRectPath(ctx, 64, 58, 290, 58, 29);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 26px "Montserrat", sans-serif';
    ctx.fillText('⚡ RUNNERGIZER', 209, 88);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 28px "Montserrat", "Pretendard", sans-serif';
    ctx.fillText(`${formatDateDot(w.date)} · ${goal.dDay}`, CARD_W - 64, 88);

    // Crisp White GPS Route Hero Centerpiece
    drawRouteVector(
      ctx,
      w.gpsTrack,
      { x: 110, y: 170, w: ui.toggles.mascot ? 560 : 860, h: 430 },
      '#FFFFFF',
      'rgba(0,0,0,0.18)',
      12
    );

    // Mascot optional on right
    if (ui.toggles.mascot) {
      if (mascotImg) {
        const aspect = mascotImg.width / Math.max(1, mascotImg.height);
        const drawH = 380;
        const drawW = drawH * aspect;
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.3)';
        ctx.shadowBlur = 24;
        ctx.drawImage(mascotImg, CARD_W - 64 - drawW, 210, drawW, drawH);
        ctx.restore();
      } else {
        drawFallbackMascotVector(ctx, CARD_W - 200, 395, 270);
      }
    }

    // Giant kinetic distance number
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#111827';
    ctx.font = '900 28px "Montserrat", "Pretendard", sans-serif';
    ctx.fillText(`${goal.name.toUpperCase()}  /  ${w.location.toUpperCase()}`, 68, 678);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 208px "Montserrat", sans-serif';
    const distStr = w.distance.toFixed(2);
    ctx.fillText(distStr, 56, 868);
    const dw = ctx.measureText(distStr).width;
    ctx.fillStyle = '#111827';
    ctx.font = '900 66px "Montserrat", sans-serif';
    ctx.fillText('KM', 56 + dw + 14, 862);

    // High-contrast dark poster metric block
    const blockY = 918;
    const blockH = 290;
    roundRectPath(ctx, 64, blockY, CARD_W - 128, blockH, 32);
    ctx.fillStyle = '#0F1117';
    ctx.fill();

    const stats = [
      { label: 'TIME', val: formatDuration(w.durationSec) },
      { label: 'AVG PACE', val: `${formatPace(w.avgPaceSec)}/km` },
      ui.toggles.hr
        ? { label: 'HEART RATE', val: `${w.avgHr} bpm` }
        : { label: 'CALORIES', val: `${w.calories} kcal` },
      ui.toggles.cadence
        ? { label: 'CADENCE', val: `${w.cadence} spm` }
        : { label: 'ELEVATION', val: `+${w.elevationGain} m` }
    ];

    const colW = (CARD_W - 128) / 2;
    const rowH = blockH / 2;
    ctx.textBaseline = 'middle';
    stats.forEach((st, idx) => {
      const c = idx % 2;
      const r = Math.floor(idx / 2);
      const sx = 64 + c * colW + 44;
      const sy = blockY + r * rowH;

      ctx.textAlign = 'left';
      ctx.fillStyle = '#FF7A26';
      ctx.font = '700 22px "Montserrat", sans-serif';
      ctx.fillText(st.label, sx, sy + 52);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 46px "Montserrat", "Pretendard", sans-serif';
      ctx.fillText(st.val, sx, sy + 102);
    });

    // Divider lines inside dark block
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(64 + colW, blockY + 28);
    ctx.lineTo(64 + colW, blockY + blockH - 28);
    ctx.moveTo(96, blockY + rowH);
    ctx.lineTo(CARD_W - 96, blockY + rowH);
    ctx.stroke();

    // Footer bar: shoe + AI + comment
    ctx.textAlign = 'left';
    ctx.fillStyle = '#111827';
    ctx.font = '800 32px "Pretendard", sans-serif';
    const cmt = fitTextToWidth(ctx, ui.comment || 'RUNNERS NEVER TIRE ⚡', 650);
    ctx.fillText(cmt, 68, 1274);

    if (ui.toggles.ai) {
      roundRectPath(ctx, CARD_W - 286, 1240, 222, 66, 33);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FC4C02';
      ctx.font = '900 30px "Montserrat", "Pretendard", sans-serif';
      ctx.fillText(`AI ${w.aiScore}점`, CARD_W - 175, 1274);
    }
  }

  // Template 4: 미니멀 클린 카드 (Swiss white + Strava orange magazine aesthetic)
  function drawTemplateMinimal(ctx, w, goal, mascotImg) {
    // Crisp warm-white editorial paper
    ctx.fillStyle = '#F8F9FB';
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    // Top orange signature accent stripe
    ctx.fillStyle = '#FC4C02';
    ctx.fillRect(0, 0, CARD_W, 14);

    // Header row
    drawLightningIcon(ctx, 72, 68, 50);
    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '900 30px "Montserrat", sans-serif';
    ctx.fillText('RUNNERGIZER', 136, 94);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#64748B';
    ctx.font = '600 25px "Pretendard", sans-serif';
    ctx.fillText(`${formatDateDot(w.date)} · ${w.timeOfDay}`, CARD_W - 72, 94);

    // Hairline divider
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(72, 150);
    ctx.lineTo(CARD_W - 72, 150);
    ctx.stroke();

    // Editorial Race Tag
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FC4C02';
    ctx.font = '800 24px "Montserrat", "Pretendard", sans-serif';
    ctx.fillText(`${goal.dDay}  ·  ${goal.name}`, 72, 206);

    // Hero distance
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#0F172A';
    ctx.font = '900 184px "Montserrat", sans-serif';
    const distStr = w.distance.toFixed(2);
    ctx.fillText(distStr, 66, 396);
    const dw = ctx.measureText(distStr).width;
    ctx.fillStyle = '#FC4C02';
    ctx.font = '800 58px "Montserrat", sans-serif';
    ctx.fillText('km', 66 + dw + 14, 390);

    // Route visualization card (clean white surface with crisp orange GPS line)
    const mapY = 446;
    const mapH = 330;
    roundRectPath(ctx, 72, mapY, CARD_W - 144, mapH, 28);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Subtle editorial grid inside route box
    ctx.save();
    roundRectPath(ctx, 72, mapY, CARD_W - 144, mapH, 28);
    ctx.clip();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.04)';
    ctx.lineWidth = 1.5;
    for (let gx = 120; gx < CARD_W - 72; gx += 64) {
      ctx.beginPath();
      ctx.moveTo(gx, mapY);
      ctx.lineTo(gx, mapY + mapH);
      ctx.stroke();
    }
    for (let gy = mapY + 55; gy < mapY + mapH; gy += 55) {
      ctx.beginPath();
      ctx.moveTo(72, gy);
      ctx.lineTo(CARD_W - 72, gy);
      ctx.stroke();
    }
    ctx.restore();

    drawRouteVector(
      ctx,
      w.gpsTrack,
      { x: 112, y: mapY + 34, w: ui.toggles.mascot ? 560 : 856, h: mapH - 68 },
      '#FC4C02',
      'rgba(252, 76, 2, 0.14)',
      10
    );

    if (ui.toggles.mascot) {
      if (mascotImg) {
        const aspect = mascotImg.width / Math.max(1, mascotImg.height);
        const drawH = 260;
        const drawW = drawH * aspect;
        ctx.drawImage(mascotImg, CARD_W - 102 - drawW, mapY + mapH - drawH - 12, drawW, drawH);
      } else {
        drawFallbackMascotVector(ctx, CARD_W - 210, mapY + mapH / 2, 200);
      }
    }

    // Location badge inside route card top-left
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#64748B';
    ctx.font = '600 22px "Pretendard", sans-serif';
    ctx.fillText(`📍 ${w.location}`, 104, mapY + 36);

    // Clean Swiss Metric Grid
    const metrics = buildCardMetrics(w);
    const gridY = 816;
    const cols = 3;
    const rows = Math.ceil(metrics.length / cols);
    const gap = 20;
    const cellW = (CARD_W - 144 - gap * (cols - 1)) / cols;
    const cellH = rows === 1 ? 190 : 156;

    metrics.forEach((m, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = 72 + col * (cellW + gap);
      const cy = gridY + row * (cellH + gap);

      roundRectPath(ctx, cx, cy, cellW, cellH, 22);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#64748B';
      ctx.font = '600 22px "Pretendard", sans-serif';
      ctx.fillText(m.label, cx + 28, cy + 48);

      ctx.fillStyle = '#0F172A';
      ctx.font = m.isText
        ? '800 28px "Pretendard", sans-serif'
        : '800 40px "Montserrat", "Pretendard", sans-serif';
      const valStr = m.isText && m.value.length > 9 ? m.value.slice(0, 9) + '…' : m.value;
      ctx.fillText(valStr, cx + 28, cy + 104);

      if (m.unit) {
        const vw = ctx.measureText(valStr).width;
        ctx.fillStyle = '#FC4C02';
        ctx.font = '700 22px "Montserrat", "Pretendard", sans-serif';
        ctx.fillText(' ' + m.unit, cx + 28 + vw, cy + 108);
      }
    });

    // Footer separator + comment + AI stamp
    const footLineY = 1206;
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(72, footLineY);
    ctx.lineTo(CARD_W - 72, footLineY);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#0F172A';
    ctx.font = '800 30px "Pretendard", sans-serif';
    ctx.fillText(fitTextToWidth(ctx, ui.comment || '완충 완료! 퍼펙트 러닝 🔋⚡', 640), 72, 1272);

    if (ui.toggles.ai) {
      roundRectPath(ctx, CARD_W - 292, 1238, 220, 64, 32);
      ctx.fillStyle = '#FC4C02';
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 28px "Montserrat", "Pretendard", sans-serif';
      ctx.fillText(`AI ${w.aiScore}점`, CARD_W - 182, 1271);
    }
  }

  function fitTextToWidth(ctx, text, maxW) {
    if (ctx.measureText(text).width <= maxW) return text;
    let out = text;
    while (out.length > 1 && ctx.measureText(out + '…').width > maxW) {
      out = out.slice(0, -1);
    }
    return out + '…';
  }

  // ---------------------------------------------------------------------------
  // MODE 2: SATELLITE COURSE REEL ENGINE (720 x 1280)
  // ---------------------------------------------------------------------------
  function latLngToWorldPx(lat, lng, zoom) {
    const scale = 256 * Math.pow(2, zoom);
    const x = ((lng + 180) / 360) * scale;
    const clampedLat = clamp(lat, -85.0511, 85.0511);
    const sinLat = Math.sin((clampedLat * Math.PI) / 180);
    const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
    return { x, y };
  }

  function computeMapProjection(track) {
    let minLat = Infinity,
      maxLat = -Infinity,
      minLng = Infinity,
      maxLng = -Infinity;
    for (const p of track) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lng < minLng) minLng = p.lng;
      if (p.lng > maxLng) maxLng = p.lng;
    }
    const centerLat = (minLat + maxLat) / 2;
    const centerLng = (minLng + maxLng) / 2;

    // Viewport window for route sits cleanly between top split bars and bottom metrics
    const targetW = REEL_W * 0.68;
    const targetH = 440;
    let zoom = 15;
    for (let z = 17; z >= 10; z--) {
      const p1 = latLngToWorldPx(maxLat, minLng, z);
      const p2 = latLngToWorldPx(minLat, maxLng, z);
      const spanX = Math.abs(p2.x - p1.x);
      const spanY = Math.abs(p2.y - p1.y);
      if (spanX <= targetW && spanY <= targetH) {
        zoom = z;
        break;
      }
      zoom = z;
    }

    const centerWorld = latLngToWorldPx(centerLat, centerLng, zoom);
    const screenCenterX = REEL_W / 2;
    const screenCenterY = 588;

    const screenPts = [];
    let cumKm = 0;
    for (let i = 0; i < track.length; i++) {
      if (i > 0) {
        cumKm += haversineKm(track[i - 1].lat, track[i - 1].lng, track[i].lat, track[i].lng);
      }
      const wp = latLngToWorldPx(track[i].lat, track[i].lng, zoom);
      screenPts.push({
        x: screenCenterX + (wp.x - centerWorld.x),
        y: screenCenterY + (wp.y - centerWorld.y),
        cumKm,
        ele: track[i].ele || 30
      });
    }
    const totalTrackKm = Math.max(0.01, cumKm);

    return {
      zoom,
      centerWorld,
      screenCenterX,
      screenCenterY,
      screenPts,
      totalTrackKm
    };
  }

  function getProceduralFallbackMap(mode) {
    if (ui.fallbackMapCache.has(mode)) return ui.fallbackMapCache.get(mode);
    const off = document.createElement('canvas');
    off.width = REEL_W;
    off.height = REEL_H;
    const c = off.getContext('2d');

    if (mode === 'satellite') {
      // Rich dark-toned satellite imagery procedural terrain (earth/forest/river/urban blocks)
      const bg = c.createLinearGradient(0, 0, REEL_W, REEL_H);
      bg.addColorStop(0, '#0D171E');
      bg.addColorStop(0.5, '#132220');
      bg.addColorStop(1, '#0C141D');
      c.fillStyle = bg;
      c.fillRect(0, 0, REEL_W, REEL_H);

      // Subtle satellite land patches (parks/hills)
      const patches = [
        { x: 140, y: 420, r: 220, col: 'rgba(34, 72, 54, 0.34)' },
        { x: 580, y: 540, r: 240, col: 'rgba(26, 62, 48, 0.32)' },
        { x: 260, y: 780, r: 200, col: 'rgba(42, 58, 68, 0.28)' },
        { x: 520, y: 310, r: 190, col: 'rgba(54, 62, 46, 0.25)' }
      ];
      patches.forEach((p) => {
        const g = c.createRadialGradient(p.x, p.y, 10, p.x, p.y, p.r);
        g.addColorStop(0, p.col);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, REEL_W, REEL_H);
      });

      // Winding satellite river
      c.save();
      c.strokeStyle = 'rgba(14, 46, 74, 0.72)';
      c.lineWidth = 46;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(-40, 880);
      c.bezierCurveTo(180, 740, 320, 620, 470, 520);
      c.bezierCurveTo(580, 440, 650, 340, 770, 260);
      c.stroke();

      c.strokeStyle = 'rgba(32, 92, 134, 0.28)';
      c.lineWidth = 22;
      c.stroke();
      c.restore();

      // Fine urban arterial road grid
      c.save();
      c.strokeStyle = 'rgba(203, 213, 225, 0.08)';
      c.lineWidth = 1.5;
      for (let i = -3; i < 16; i++) {
        c.beginPath();
        c.moveTo(i * 68, 0);
        c.lineTo(i * 68 + 210, REEL_H);
        c.stroke();
      }
      for (let j = -2; j < 20; j++) {
        c.beginPath();
        c.moveTo(0, j * 74);
        c.lineTo(REEL_W, j * 74 - 140);
        c.stroke();
      }
      // Brighter highway veins
      c.strokeStyle = 'rgba(255, 224, 178, 0.13)';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(0, 410);
      c.quadraticCurveTo(360, 490, REEL_W, 380);
      c.moveTo(210, 0);
      c.quadraticCurveTo(280, 620, 170, REEL_H);
      c.stroke();
      c.restore();
    } else {
      // Sleek Dark Vector Map (matching reference video dark cartography aesthetic)
      const bg = c.createLinearGradient(0, 0, 0, REEL_H);
      bg.addColorStop(0, '#070B14');
      bg.addColorStop(0.5, '#0B1222');
      bg.addColorStop(1, '#060911');
      c.fillStyle = bg;
      c.fillRect(0, 0, REEL_W, REEL_H);

      // Subtle topographic contour loops
      c.strokeStyle = 'rgba(148, 163, 184, 0.07)';
      c.lineWidth = 1.5;
      for (let r = 80; r <= 520; r += 55) {
        c.beginPath();
        c.ellipse(380, 560, r * 1.15, r * 0.78, -0.35, 0, Math.PI * 2);
        c.stroke();
      }

      // Crisp dark road network
      c.strokeStyle = 'rgba(148, 163, 184, 0.09)';
      c.lineWidth = 1.4;
      for (let x = -100; x < REEL_W + 200; x += 64) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x + 180, REEL_H);
        c.stroke();
      }
      for (let y = 0; y < REEL_H + 140; y += 64) {
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(REEL_W, y - 130);
        c.stroke();
      }
    }

    ui.fallbackMapCache.set(mode, off);
    return off;
  }

  function getTileUrl(mode, z, tx, ty, tier) {
    if (mode === 'satellite') {
      if (tier === 2) {
        // 2nd-tier CORS-safe fallback when Esri is blocked/slow
        return `https://a.basemaps.cartocdn.com/dark_all/${z}/${tx}/${ty}.png`;
      }
      // 1st-tier: Esri World Imagery (CORS-enabled public satellite tile service)
      return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty}/${tx}`;
    }
    // CartoDB Dark Matter (CORS-enabled sleek dark basemap with subdomain fallback)
    const sub = tier === 2 ? 'b' : 'a';
    return `https://${sub}.basemaps.cartocdn.com/dark_all/${z}/${tx}/${ty}.png`;
  }

  function requestTileEntry(key, mode, z, wrappedTx, ty, tier) {
    const img = new Image();
    // MUST set crossOrigin BEFORE src so canvas.toDataURL() / captureStream() never throw SecurityError
    img.crossOrigin = 'anonymous';
    const entry = { img, status: 'loading', tier: tier || 1, timer: null };
    ui.tileCache.set(key, entry);

    const handleFail = () => {
      if (entry.timer) {
        clearTimeout(entry.timer);
        entry.timer = null;
      }
      if (entry.status === 'ready') return;
      if (entry.tier === 1) {
        // Automatic 2nd-tier CORS-safe fallback tile
        requestTileEntry(key, mode, z, wrappedTx, ty, 2);
      } else {
        entry.status = 'error';
        updateTileStatusBadge();
      }
    };

    entry.timer = setTimeout(() => {
      if (entry.status === 'loading') handleFail();
    }, 5500);

    img.onload = () => {
      if (entry.timer) {
        clearTimeout(entry.timer);
        entry.timer = null;
      }
      entry.status = 'ready';
      if (ui.subMode === 'reel' && !ui.isPlaying) {
        renderReelFrame(ui.progress);
      }
      updateTileStatusBadge();
    };
    img.onerror = handleFail;
    img.src = getTileUrl(mode, z, wrappedTx, ty, entry.tier);
    return entry;
  }

  function drawMapTiles(ctx, proj, mode) {
    // 1. Always paint high-craft procedural terrain first (zero blank frames, offline-proof!)
    ctx.drawImage(getProceduralFallbackMap(mode), 0, 0);

    // 2. Overlay live CORS-safe satellite / dark tiles as they arrive
    const z = proj.zoom;
    const maxTile = Math.pow(2, z);
    const leftWorld = proj.centerWorld.x - proj.screenCenterX;
    const topWorld = proj.centerWorld.y - proj.screenCenterY;

    const txMin = Math.floor(leftWorld / 256);
    const txMax = Math.floor((leftWorld + REEL_W) / 256);
    const tyMin = Math.floor(topWorld / 256);
    const tyMax = Math.floor((topWorld + REEL_H) / 256);

    let loadedCount = 0;
    let totalCount = 0;
    let failedCount = 0;
    let usedFallbackTier = false;

    for (let ty = tyMin; ty <= tyMax; ty++) {
      if (ty < 0 || ty >= maxTile) continue;
      for (let tx = txMin; tx <= txMax; tx++) {
        const wrappedTx = ((tx % maxTile) + maxTile) % maxTile;
        const key = `${mode}/${z}/${wrappedTx}/${ty}`;
        totalCount++;

        let entry = ui.tileCache.get(key);
        if (!entry) {
          entry = requestTileEntry(key, mode, z, wrappedTx, ty, 1);
        }

        if (entry.status === 'ready') {
          loadedCount++;
          if (entry.tier === 2) usedFallbackTier = true;
          const drawX = Math.floor(tx * 256 - leftWorld);
          const drawY = Math.floor(ty * 256 - topWorld);
          ctx.drawImage(entry.img, drawX, drawY, 257, 257);
        } else if (entry.status === 'error') {
          failedCount++;
        }
      }
    }

    if (loadedCount > 0) {
      ui.tileStatus = usedFallbackTier ? 'tier2' : 'ready';
    } else if (failedCount >= totalCount && totalCount > 0) {
      ui.tileStatus = 'fallback';
    } else {
      ui.tileStatus = 'loading';
    }

    // Subtle atmospheric tint over real satellite tiles so neon orange course pops!
    ctx.fillStyle = mode === 'satellite' ? 'rgba(6, 12, 22, 0.34)' : 'rgba(6, 10, 20, 0.18)';
    ctx.fillRect(0, 0, REEL_W, REEL_H);
  }

  function updateTileStatusBadge() {
    const badge = document.getElementById('rg-sns-tile-badge');
    if (!badge) return;
    if (ui.mapMode === 'dark') {
      badge.textContent =
        ui.tileStatus === 'ready' || ui.tileStatus === 'tier2' ? '🗺️ 다크맵 LIVE' : '🗺️ 다크 지형맵';
    } else {
      badge.textContent =
        ui.tileStatus === 'ready'
          ? '🛰️ 위성사진 LIVE'
          : ui.tileStatus === 'tier2'
          ? '🗺️ 대체 지도 LIVE'
          : ui.tileStatus === 'loading'
          ? '🛰️ 위성 타일 불러오는 중…'
          : '🛰️ 오프라인 위성 지형';
    }
  }

  function renderReelFrame(progressRaw) {
    const canvas = document.getElementById('rg-sns-reel-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = getSelectedWorkout();
    const goal = getPrimaryGoal();
    const p = clamp(progressRaw, 0, 1);

    const proj = computeMapProjection(w.gpsTrack);
    const pts = proj.screenPts;

    // 1. Satellite / Dark Map Background
    drawMapTiles(ctx, proj, ui.mapMode);

    // 2. Top & Bottom Cinematic Vignettes (keeps center satellite map crystal clear!)
    const topVig = ctx.createLinearGradient(0, 0, 0, 390);
    topVig.addColorStop(0, 'rgba(6, 10, 18, 0.94)');
    topVig.addColorStop(0.68, 'rgba(6, 10, 18, 0.72)');
    topVig.addColorStop(1, 'rgba(6, 10, 18, 0)');
    ctx.fillStyle = topVig;
    ctx.fillRect(0, 0, REEL_W, 390);

    const botVig = ctx.createLinearGradient(0, 770, 0, REEL_H);
    botVig.addColorStop(0, 'rgba(6, 10, 18, 0)');
    botVig.addColorStop(0.26, 'rgba(6, 10, 18, 0.76)');
    botVig.addColorStop(0.55, 'rgba(6, 10, 18, 0.94)');
    botVig.addColorStop(1, 'rgba(5, 8, 16, 0.98)');
    ctx.fillStyle = botVig;
    ctx.fillRect(0, 770, REEL_W, REEL_H - 770);

    // 3. Top Header: Date & Weather
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
    ctx.font = '600 22px "Pretendard", sans-serif';
    ctx.fillText(formatDateKoreanLong(w.date, w.timeLabel), 42, 54);

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
    ctx.fillText(w.weather, REEL_W - 42, 54);

    // 4. Top 1km Split Pace Bar Chart (rises dynamically as each km is crossed!)
    const currentDist = w.distance * p;
    drawReelSplitBars(ctx, w.splits, currentDist, w.distance);

    // 5. Center GPS Route Animation on Satellite Map
    drawReelAnimatedRoute(ctx, pts, proj.totalTrackKm, p, w.distance);

    // 6. Bottom Giant Count-Up Distance + Race D-Day + 4 Metrics + Dual Line Chart
    drawReelBottomOverlay(ctx, w, goal, p, currentDist);
  }

  function drawReelSplitBars(ctx, splits, currentDist, totalDist) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.9)';
    ctx.font = '600 20px "Pretendard", sans-serif';
    ctx.fillText('구간 페이스 /km', 42, 106);

    if (!splits || splits.length === 0) return;
    const count = Math.min(splits.length, 15);
    const displaySplits = splits.slice(0, count);

    let fastestIdx = 0;
    let minPace = Infinity;
    let maxPace = -Infinity;
    displaySplits.forEach((s, i) => {
      if (s.paceSec < minPace) {
        minPace = s.paceSec;
        fastestIdx = i;
      }
      if (s.paceSec > maxPace) maxPace = s.paceSec;
    });
    const paceSpread = Math.max(20, maxPace - minPace);

    const chartX = 42;
    const chartW = REEL_W - 84;
    const baseY = 278;
    const maxBarH = 114;
    const gap = count > 10 ? 8 : 12;
    const barW = Math.min(44, (chartW - gap * (count - 1)) / count);

    displaySplits.forEach((sp, i) => {
      const kmThreshold = i + 1;
      // Bar starts rising once runner reaches kmThreshold - 0.35 and finishes spring by kmThreshold + 0.15
      const appearT = clamp((currentDist - (kmThreshold - 0.5)) / 0.55, 0, 1);
      if (appearT <= 0.01) return;

      const spring = easeOutCubic(appearT);
      // Faster pace = taller bar!
      const speedNorm = 1 - (sp.paceSec - minPace) / paceSpread;
      const targetH = (32 + speedNorm * (maxBarH - 32)) * spring;
      const bx = chartX + i * (barW + gap);
      const by = baseY - targetH;

      // Color spectrum: Strava orange → vibrant amber → electric gold for fastest
      const barGrad = ctx.createLinearGradient(bx, by, bx, baseY);
      if (i === fastestIdx) {
        barGrad.addColorStop(0, '#FFD166');
        barGrad.addColorStop(1, '#FC4C02');
      } else {
        const hue = 16 + speedNorm * 28; // rich orange to bright gold
        barGrad.addColorStop(0, `hsl(${hue}, 96%, ${52 + speedNorm * 14}%)`);
        barGrad.addColorStop(1, `hsl(${hue - 8}, 90%, 38%)`);
      }

      roundRectPath(ctx, bx, by, barW, targetH, Math.min(8, barW / 3));
      ctx.fillStyle = barGrad;
      ctx.fill();

      // Fastest split callout above bar
      if (i === fastestIdx && appearT > 0.75) {
        ctx.save();
        ctx.globalAlpha = clamp((appearT - 0.75) / 0.25, 0, 1);
        ctx.fillStyle = '#FFD166';
        ctx.textAlign = 'center';
        ctx.font = '800 22px "Montserrat", "Pretendard", sans-serif';
        ctx.fillText(formatPace(sp.paceSec), bx + barW / 2, by - 16);
        ctx.restore();
      }

      // Tick markers at 5km, 10km, 15km
      if (kmThreshold % 5 === 0) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.78)';
        ctx.textAlign = 'center';
        ctx.font = '600 18px "Montserrat", sans-serif';
        ctx.fillText(String(kmThreshold), bx + barW / 2, baseY + 18);
      }
    });
  }

  function drawReelAnimatedRoute(ctx, pts, totalTrackKm, p, workoutDist) {
    if (!pts || pts.length < 2) return;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. Faint ghost full route silhouette
    ctx.beginPath();
    pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.20)';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Compute exact interpolated active polyline up to progress p
    const targetKm = totalTrackKm * p;
    const activePts = [pts[0]];
    let headPt = pts[0];

    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const curr = pts[i];
      if (curr.cumKm <= targetKm) {
        activePts.push(curr);
        headPt = curr;
      } else {
        const segLen = Math.max(0.00001, curr.cumKm - prev.cumKm);
        const frac = clamp((targetKm - prev.cumKm) / segLen, 0, 1);
        headPt = {
          x: prev.x + (curr.x - prev.x) * frac,
          y: prev.y + (curr.y - prev.y) * frac,
          cumKm: targetKm
        };
        activePts.push(headPt);
        break;
      }
    }

    // 2. Active route neon bloom + orange-to-gold gradient stroke
    if (activePts.length >= 2) {
      // Outer orange glow
      ctx.beginPath();
      activePts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.strokeStyle = 'rgba(252, 76, 2, 0.34)';
      ctx.lineWidth = 22;
      ctx.stroke();

      // Inner warm glow
      ctx.strokeStyle = 'rgba(255, 138, 0, 0.55)';
      ctx.lineWidth = 13;
      ctx.stroke();

      // Crisp core neon orange -> gold gradient
      const startPt = activePts[0];
      const grad = ctx.createLinearGradient(startPt.x, startPt.y, headPt.x, headPt.y);
      grad.addColorStop(0, '#FC4C02');
      grad.addColorStop(0.55, '#FF8A00');
      grad.addColorStop(1, '#FFD166');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 7.5;
      ctx.stroke();
    }

    // 3. 1km, 2km, 3km... Milestone Markers popping in with bounce!
    const totalWholeKm = Math.floor(workoutDist);
    const currentWorkoutKm = workoutDist * p;
    for (let km = 1; km <= totalWholeKm; km++) {
      if (currentWorkoutKm < km) break;
      const fracOfRoute = km / Math.max(0.01, workoutDist);
      const kmTrackPos = totalTrackKm * fracOfRoute;
      const pt = samplePointAtKm(pts, kmTrackPos);
      if (!pt) continue;

      const popT = clamp((currentWorkoutKm - km) / 0.25, 0, 1);
      const scale = easeOutBack(popT);
      const r = 13 * scale;

      ctx.save();
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#0F172A';
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      if (scale > 0.6) {
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '800 13px "Montserrat", sans-serif';
        ctx.fillText(String(km), pt.x, pt.y + 0.5);
      }
      ctx.restore();
    }

    // 4. Moving Runner Glowing Head Point
    const pulse = 1 + Math.sin(Date.now() * 0.01) * 0.18;
    const halo = ctx.createRadialGradient(headPt.x, headPt.y, 4, headPt.x, headPt.y, 32 * pulse);
    halo.addColorStop(0, 'rgba(255, 209, 102, 0.9)');
    halo.addColorStop(0.45, 'rgba(252, 76, 2, 0.48)');
    halo.addColorStop(1, 'rgba(252, 76, 2, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(headPt.x, headPt.y, 32 * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(headPt.x, headPt.y, 11, 0, Math.PI * 2);
    ctx.fillStyle = '#FC4C02';
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(headPt.x, headPt.y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    ctx.restore();
  }

  function samplePointAtKm(pts, kmVal) {
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].cumKm >= kmVal) {
        const prev = pts[i - 1];
        const curr = pts[i];
        const seg = Math.max(0.00001, curr.cumKm - prev.cumKm);
        const f = clamp((kmVal - prev.cumKm) / seg, 0, 1);
        return {
          x: prev.x + (curr.x - prev.x) * f,
          y: prev.y + (curr.y - prev.y) * f
        };
      }
    }
    return pts[pts.length - 1];
  }

  function drawReelBottomOverlay(ctx, w, goal, p, currentDist) {
    // 1. Huge italic count-up distance (reference video centerpiece)
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'italic 900 132px "Montserrat", "Pretendard", sans-serif';
    const distStr = currentDist.toFixed(2);
    ctx.fillText(distStr, 40, 926);
    const dw = ctx.measureText(distStr).width;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.font = 'italic 700 40px "Montserrat", sans-serif';
    ctx.fillText('km', 40 + dw + 14, 922);
    ctx.restore();

    // 2. Location + Target Race D-Day line
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 22px "Pretendard", sans-serif';
    const locLine = `📍 ${w.location}  ·  ${goal.name} ${goal.dist}  ·  `;
    ctx.fillText(locLine, 44, 968);
    const locW = ctx.measureText(locLine).width;
    ctx.fillStyle = '#FF7A26';
    ctx.font = '800 22px "Montserrat", "Pretendard", sans-serif';
    ctx.fillText(goal.dDay, 44 + locW, 968);

    // 3. 4 Key Metrics Row (Pace / Time / HR / Calories)
    const rowY = 1036;
    const stats = [
      { v: formatPace(w.avgPaceSec), u: '', l: '페이스 /km' },
      { v: formatDuration(w.durationSec), u: '', l: '시간' },
      { v: String(w.avgHr), u: ' bpm', l: '심박' },
      { v: String(w.calories), u: ' kcal', l: '칼로리' }
    ];
    const colW = (REEL_W - 84) / 4;
    stats.forEach((st, i) => {
      const sx = 44 + i * colW;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 32px "Montserrat", "Pretendard", sans-serif';
      ctx.fillText(st.v, sx, rowY);
      if (st.u) {
        const vw = ctx.measureText(st.v).width;
        ctx.fillStyle = 'rgba(226, 232, 240, 0.75)';
        ctx.font = '600 18px "Pretendard", sans-serif';
        ctx.fillText(st.u, sx + vw, rowY + 4);
      }
      ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
      ctx.font = '600 18px "Pretendard", sans-serif';
      ctx.fillText(st.l, sx, rowY + 32);
    });

    // 4. Synced Dual Line Graph (Pace & Heart Rate)
    drawReelDualGraph(ctx, w.splits, p);

    // 5. Subtle RUNNERGIZER Watermark
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255, 138, 61, 0.88)';
    ctx.font = '800 18px "Montserrat", sans-serif';
    ctx.fillText('⚡ RUNNERGIZER', REEL_W - 42, 1252);
  }

  function drawReelDualGraph(ctx, splits, p) {
    const gx = 44;
    const gy = 1146;
    const gw = REEL_W - 88;
    const gh = 86;

    // Build smooth series of 36 points from splits
    const N = 36;
    const paceArr = [];
    const hrArr = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const idxF = t * Math.max(0, splits.length - 1);
      const lo = Math.floor(idxF);
      const hi = Math.min(splits.length - 1, lo + 1);
      const f = idxF - lo;
      const spLo = splits[lo] || { paceSec: 330, hr: 145 };
      const spHi = splits[hi] || spLo;
      const wave = Math.sin(i * 0.9) * 3.5;
      paceArr.push(spLo.paceSec + (spHi.paceSec - spLo.paceSec) * f + wave);
      hrArr.push(spLo.hr + (spHi.hr - spLo.hr) * f + Math.cos(i * 0.7) * 1.8);
    }

    const currIdxF = p * N;
    const currIdx = clamp(Math.floor(currIdxF), 0, N);
    const livePace = paceArr[currIdx];
    const liveHr = Math.round(hrArr[currIdx]);

    // Legend row above chart
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    // White line legend (Pace)
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(gx, 1118);
    ctx.lineTo(gx + 22, 1118);
    ctx.stroke();

    ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
    ctx.font = '700 20px "Pretendard", "Montserrat", sans-serif';
    ctx.fillText(`페이스 ${formatPace(livePace)}/km`, gx + 30, 1118);

    // Coral-Red line legend (HR)
    const hrLegX = gx + 245;
    ctx.strokeStyle = '#FF5252';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(hrLegX, 1118);
    ctx.lineTo(hrLegX + 22, 1118);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 130, 130, 0.95)';
    ctx.fillText(`심박 ${liveHr} bpm`, hrLegX + 30, 1118);

    // Baseline grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(gx, gy + gh);
    ctx.lineTo(gx + gw, gy + gh);
    ctx.moveTo(gx, gy + gh * 0.5);
    ctx.lineTo(gx + gw, gy + gh * 0.5);
    ctx.stroke();

    const pMin = Math.min(...paceArr) - 10;
    const pMax = Math.max(...paceArr) + 10;
    const hMin = Math.min(...hrArr) - 8;
    const hMax = Math.max(...hrArr) + 8;

    const plotSeries = (arr, minV, maxV, invert, color, glow) => {
      const endCount = Math.max(1, Math.round(p * N));
      ctx.save();
      ctx.beginPath();
      let lastX = gx;
      let lastY = gy + gh / 2;
      for (let i = 0; i <= endCount; i++) {
        const x = gx + (i / N) * gw;
        let norm = (arr[i] - minV) / Math.max(1, maxV - minV);
        if (invert) norm = 1 - norm;
        const y = gy + gh - clamp(norm, 0.06, 0.94) * gh;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        lastX = x;
        lastY = y;
      }
      ctx.strokeStyle = glow;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      ctx.strokeStyle = color;
      ctx.lineWidth = 2.8;
      ctx.stroke();

      // Leading dot
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(lastX, lastY, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    // Faster pace goes higher (invert = true)
    plotSeries(paceArr, pMin, pMax, true, '#FFFFFF', 'rgba(255,255,255,0.18)');
    plotSeries(hrArr, hMin, hMax, false, '#FF5252', 'rgba(255,82,82,0.22)');
  }

  // ---------------------------------------------------------------------------
  // Reel Playback & MediaRecorder Video Export
  // ---------------------------------------------------------------------------
  function stopReelAnimation() {
    if (ui.rafId) {
      cancelAnimationFrame(ui.rafId);
      ui.rafId = null;
    }
    ui.isPlaying = false;
  }

  function startReelPlayback(forRecording) {
    stopReelAnimation();
    if (ui.progress >= 0.995 || forRecording) {
      ui.progress = 0;
    }
    ui.isPlaying = true;
    ui.finaleHoldMs = 0;
    ui.lastFrameTs = performance.now();
    syncReelControlsUI();

    const baseDurationMs = 10000; // 10s at 1x speed

    const step = (now) => {
      if (!ui.isPlaying) return;
      const dt = Math.min(80, now - ui.lastFrameTs);
      ui.lastFrameTs = now;

      const totalMs = baseDurationMs / ui.speed;
      if (ui.progress < 1) {
        ui.progress = Math.min(1, ui.progress + dt / totalMs);
      } else if (ui.isRecording) {
        // Hold finale frame for 1.8s so viewer enjoys final distance & full track
        ui.finaleHoldMs += dt;
        if (ui.finaleHoldMs >= 1800) {
          finishRecording();
          return;
        }
      } else {
        // Pause cleanly at 100%
        renderReelFrame(1);
        ui.isPlaying = false;
        syncReelControlsUI();
        return;
      }

      if (ui.isRecording) {
        ui.recordElapsed += dt / 1000;
      }

      renderReelFrame(ui.progress);
      syncReelScrubberUI();
      ui.rafId = requestAnimationFrame(step);
    };

    ui.rafId = requestAnimationFrame(step);
  }

  function exportReelSnapshotPng() {
    const canvas = document.getElementById('rg-sns-reel-canvas');
    if (!canvas) return;
    // Render crisp full-route snapshot if progress is at 0
    if (ui.progress < 0.05) {
      ui.progress = 1;
      renderReelFrame(1);
      syncReelScrubberUI();
    }
    const w = getSelectedWorkout();
    const filename = `runnergizer-satellite-${formatDateDot(w.date).replace(/\./g, '')}.png`;
    try {
      canvas.toBlob((blob) => {
        if (!blob) {
          toast('위성 스냅샷 생성에 실패했어요.');
          return;
        }
        triggerDownload(blob, filename);
        toast('📸 고화질 위성 코스 스냅샷 PNG 저장 완료!');
      }, 'image/png', 1.0);
    } catch (err) {
      toast('브라우저 보안 정책으로 스냅샷 저장이 제한됐어요. 앱 또는 HTTPS 환경에서 이용해 주세요.');
    }
  }

  function detectSupportedVideoMime() {
    if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
      return '';
    }
    const mimeCandidates = [
      'video/mp4;codecs=avc1',
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm'
    ];
    for (const m of mimeCandidates) {
      try {
        if (MediaRecorder.isTypeSupported(m)) return m;
      } catch (e) {}
    }
    return '';
  }

  function startVideoRecording() {
    const canvas = document.getElementById('rg-sns-reel-canvas');
    if (!canvas) return;
    if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      toast('이 기기는 동영상 녹화를 미지원해 고화질 위성 코스 PNG로 저장합니다 📸');
      exportReelSnapshotPng();
      return;
    }

    const selectedMime = detectSupportedVideoMime();

    try {
      const stream = canvas.captureStream(30);
      const options = selectedMime
        ? { mimeType: selectedMime, videoBitsPerSecond: 4500000 }
        : { videoBitsPerSecond: 4500000 };
      const recorder = new MediaRecorder(stream, options);

      ui.recordedChunks = [];
      ui.recorder = recorder;
      ui.isRecording = true;
      ui.recordElapsed = 0;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) ui.recordedChunks.push(e.data);
      };

      recorder.onstop = () => {
        const mime = selectedMime || (ui.recordedChunks[0] && ui.recordedChunks[0].type) || 'video/webm';
        const ext = mime.includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(ui.recordedChunks, { type: mime });
        const w = getSelectedWorkout();
        const filename = `runnergizer-reel-${formatDateDot(w.date).replace(/\./g, '')}.${ext}`;
        ui.lastRecordedBlob = blob;
        ui.lastRecordedFilename = filename;
        ui.isRecording = false;
        ui.isPlaying = false;
        syncReelControlsUI();

        if (blob.size > 0) {
          triggerDownload(blob, filename);
          toast(`🎬 위성 코스 릴스(${ext.toUpperCase()}) 저장 완료!`);
        } else {
          toast('동영상 녹화 데이터가 비어 있어 위성 스냅샷 PNG로 대신 저장해요 📸');
          exportReelSnapshotPng();
        }
      };

      recorder.start(200);
      toast('🔴 위성 코스 릴스 녹화 시작!');
      startReelPlayback(true);
    } catch (err) {
      ui.isRecording = false;
      syncReelControlsUI();
      toast('동영상 녹화를 지원하지 않는 환경이라 위성 스냅샷 PNG로 저장합니다 📸');
      exportReelSnapshotPng();
    }
  }

  function finishRecording() {
    stopReelAnimation();
    if (ui.recorder && ui.recorder.state !== 'inactive') {
      try {
        ui.recorder.stop();
      } catch (e) {
        ui.isRecording = false;
      }
    } else {
      ui.isRecording = false;
    }
    syncReelControlsUI();
  }

  function syncReelScrubberUI() {
    const scrub = document.getElementById('rg-sns-reel-scrub');
    if (scrub) scrub.value = String(Math.round(ui.progress * 1000));
    const pct = document.getElementById('rg-sns-reel-pct');
    if (pct) pct.textContent = `${Math.round(ui.progress * 100)}%`;
    const recTimer = document.getElementById('rg-sns-rec-timer');
    if (recTimer && ui.isRecording) {
      const s = Math.floor(ui.recordElapsed);
      recTimer.textContent = `● REC 00:${String(s).padStart(2, '0')}`;
    }
  }

  function syncReelControlsUI() {
    const playBtn = document.getElementById('rg-sns-reel-play');
    const recBtn = document.getElementById('rg-sns-reel-rec');
    const recBadge = document.getElementById('rg-sns-rec-badge');
    const shareVidBtn = document.getElementById('rg-sns-reel-share');

    if (playBtn) {
      playBtn.textContent = ui.isPlaying ? '⏸ 일시정지' : '▶ 미리보기 재생';
      playBtn.disabled = ui.isRecording;
    }
    if (recBtn) {
      recBtn.innerHTML = ui.isRecording
        ? '⏹ 녹화 중단'
        : '🔴 동영상 녹화 & 저장 (WebM)';
      recBtn.classList.toggle('is-recording', ui.isRecording);
    }
    if (recBadge) {
      recBadge.style.display = ui.isRecording ? 'inline-flex' : 'none';
    }
    if (shareVidBtn) {
      shareVidBtn.style.display = ui.lastRecordedBlob ? 'inline-flex' : 'none';
    }
    updateTileStatusBadge();
    syncReelScrubberUI();
  }

  // ---------------------------------------------------------------------------
  // Export & Share Actions
  // ---------------------------------------------------------------------------
  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function exportCardPng(mode) {
    const canvas = document.getElementById('rg-sns-card-canvas');
    if (!canvas) return;
    const w = getSelectedWorkout();
    const filename = `runnergizer-card-${formatDateDot(w.date).replace(/\./g, '')}.png`;
    const shareText = `${w.distance.toFixed(2)}km · ${formatPace(w.avgPaceSec)}/km · ${formatDuration(w.durationSec)}\n${ui.comment} #러너자이져 #RUNNERGIZER`;

    const handleBlob = async (blob) => {
      if (!blob) {
        toast('이미지 생성에 실패했어요.');
        return;
      }
      if (mode === 'share' && navigator.share) {
        try {
          const file = new File([blob], filename, { type: 'image/png' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({
              title: 'RUNNERGIZER 러닝 기록',
              text: shareText,
              files: [file]
            });
            toast('SNS 공유 완료! 🔥');
            return;
          }
          await navigator.share({ title: 'RUNNERGIZER 러닝 기록', text: shareText });
          toast('기록 텍스트 공유 완료!');
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      triggerDownload(blob, filename);
      if (mode === 'share' && navigator.clipboard) {
        navigator.clipboard.writeText(shareText).catch(() => {});
        toast('PNG 저장 + 공유 문구 복사 완료! 인스타/카톡에 바로 올려보세요 📸');
      } else {
        toast('📸 고화질 PNG(1080×1350) 저장 완료!');
      }
    };

    try {
      canvas.toBlob((blob) => handleBlob(blob), 'image/png', 1.0);
    } catch (err) {
      toast('브라우저 보안 정책으로 PNG 추출이 제한됐습니다. 로컬 서버(http)에서 실행해 주세요.');
    }
  }

  async function shareRecordedVideo() {
    if (!ui.lastRecordedBlob) {
      toast('먼저 동영상을 녹화해 주세요!');
      return;
    }
    const w = getSelectedWorkout();
    const file = new File([ui.lastRecordedBlob], ui.lastRecordedFilename, {
      type: ui.lastRecordedBlob.type || 'video/webm'
    });
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: 'RUNNERGIZER 위성 코스 릴스',
          text: `${w.distance.toFixed(2)}km 코스 완주! #러너자이져 #RUNNERGIZER`,
          files: [file]
        });
        toast('릴스 동영상 공유 완료! 🎬');
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    triggerDownload(ui.lastRecordedBlob, ui.lastRecordedFilename);
    toast('동영상 파일을 다시 저장했어요! 릴스/스토리에서 불러오세요 🎬');
  }

  // ---------------------------------------------------------------------------
  // Mode 3: Crew Feed Actions & Mini Route SVG
  // ---------------------------------------------------------------------------
  function buildMiniRouteSvg(track, seed) {
    const pts = track && track.length >= 2 ? track : synthesizeTrack(8, seed || 0);
    let minLat = Infinity,
      maxLat = -Infinity,
      minLng = Infinity,
      maxLng = -Infinity;
    pts.forEach((p) => {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lng < minLng) minLng = p.lng;
      if (p.lng > maxLng) maxLng = p.lng;
    });
    const latS = Math.max(0.0005, maxLat - minLat);
    const lngS = Math.max(0.0005, maxLng - minLng);
    const d = pts
      .map((p, i) => {
        const x = 10 + ((p.lng - minLng) / lngS) * 80;
        const y = 10 + ((maxLat - p.lat) / latS) * 52;
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    return `<svg viewBox="0 0 100 72" class="rg-sns-feed-svg" aria-hidden="true">
      <path d="${d}" fill="none" stroke="rgba(252,76,2,0.28)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="${d}" fill="none" stroke="#FC4C02" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
  }

  function publishWorkoutToFeed(customText) {
    const RG = getRG();
    const w = getSelectedWorkout();
    const feed = ensureFeedData();
    const text = (customText ?? ui.feedDraft ?? ui.comment ?? '').trim() || '오늘도 완충 러닝 완료! 🔋⚡';

    // Privacy-first payload: NEVER includes weight, height, age, or personal info
    const newPost = {
      id: `crew-${Date.now()}`,
      author: getProfileNickname(),
      avatarColor: '#FC4C02',
      timeAgo: '방금 전',
      location: w.location,
      distance: w.distance,
      pace: formatPace(w.avgPaceSec),
      duration: formatDuration(w.durationSec),
      shoe: w.shoeName,
      aiScore: w.aiScore,
      tag: ui.feedTag || '#완충러닝',
      comment: text,
      cheers: 1,
      energies: 1,
      likedFire: true,
      likedBolt: false,
      gpsTrack: w.gpsTrack,
      comments: []
    };

    feed.unshift(newPost);
    if (RG && RG.state) {
      RG.state.feed = feed;
      if (typeof RG.save === 'function') RG.save(true);
    }
    ui.feedDraft = '';
    ui.subMode = 'feed';
    render();
    toast('🔥 러너 크루 피드에 기록을 올렸어요! (신체정보 비공개 보호)');
  }

  // ---------------------------------------------------------------------------
  // Scoped Stylesheet Injection
  // ---------------------------------------------------------------------------
  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .rg-sns-wrap {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding-bottom: 18px;
        color: var(--rg-ink, var(--rg-text, #111827));
      }
      .rg-sns-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      .rg-sns-title-group {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .rg-sns-title {
        font-size: 20px;
        font-weight: 800;
        letter-spacing: -0.02em;
        margin: 0;
      }
      .rg-sns-badge-live {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 4px 10px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 700;
        background: rgba(252, 76, 2, 0.12);
        color: #FC4C02;
      }
      .rg-sns-workout-bar {
        display: flex;
        align-items: center;
        gap: 8px;
        overflow-x: auto;
        padding-bottom: 2px;
        scrollbar-width: none;
      }
      .rg-sns-workout-bar::-webkit-scrollbar { display: none; }
      .rg-sns-w-chip {
        flex: 0 0 auto;
        border: 1.5px solid var(--rg-border, #E5E7EB);
        background: var(--rg-surface, #FFFFFF);
        color: var(--rg-ink, #111827);
        border-radius: 14px;
        padding: 8px 12px;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
        transition: all .18s ease;
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .rg-sns-w-chip.active {
        background: #FC4C02;
        border-color: #FC4C02;
        color: #FFFFFF;
        box-shadow: 0 6px 16px rgba(252, 76, 2, 0.28);
      }
      .rg-sns-seg {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 6px;
        padding: 5px;
        border-radius: 16px;
        background: var(--rg-surface-2, #F3F4F6);
        border: 1px solid var(--rg-border, #E5E7EB);
      }
      .rg-sns-seg-btn {
        border: none;
        background: transparent;
        color: var(--rg-muted, #6B7280);
        font-size: 13px;
        font-weight: 700;
        padding: 10px 6px;
        border-radius: 12px;
        cursor: pointer;
        transition: all .18s ease;
      }
      .rg-sns-seg-btn.active {
        background: var(--rg-surface, #FFFFFF);
        color: #FC4C02;
        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.08);
      }
      .rg-sns-panel {
        background: var(--rg-surface, #FFFFFF);
        border: 1px solid var(--rg-border, #E5E7EB);
        border-radius: 22px;
        padding: 14px;
        display: flex;
        flex-direction: column;
        gap: 14px;
        box-shadow: var(--rg-shadow-sm, 0 4px 14px rgba(11, 15, 23, 0.06));
      }
      .rg-sns-tpl-grid {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 6px;
      }
      .rg-sns-tpl-btn {
        border: 1.5px solid var(--rg-border, rgba(148,163,184,0.25));
        background: transparent;
        color: var(--rg-text, #1E293B);
        border-radius: 12px;
        padding: 8px 4px;
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 3px;
        transition: all .16s ease;
      }
      .rg-sns-tpl-btn span:first-child { font-size: 16px; }
      .rg-sns-tpl-btn.active {
        border-color: #FC4C02;
        background: rgba(252, 76, 2, 0.1);
        color: #FC4C02;
      }
      .rg-sns-stage {
        position: relative;
        width: 100%;
        border-radius: 18px;
        overflow: hidden;
        background: #080C17;
        box-shadow: 0 12px 30px rgba(0, 0, 0, 0.22);
      }
      .rg-sns-stage.card-ratio {
        aspect-ratio: 4 / 5;
        max-width: 440px;
        margin: 0 auto;
      }
      .rg-sns-stage.reel-ratio {
        aspect-ratio: 9 / 16;
        max-width: 340px;
        margin: 0 auto;
      }
      .rg-sns-stage canvas {
        width: 100%;
        height: 100%;
        display: block;
      }
      .rg-sns-stage-overlay {
        position: absolute;
        top: 10px;
        left: 10px;
        right: 10px;
        display: flex;
        justify-content: space-between;
        align-items: center;
        pointer-events: none;
      }
      .rg-sns-pill-dark {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 4px 10px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 700;
        background: rgba(8, 12, 22, 0.72);
        color: #F8FAFC;
        backdrop-filter: blur(8px);
        border: 1px solid rgba(255,255,255,0.14);
      }
      .rg-sns-rec-pill {
        display: none;
        align-items: center;
        gap: 5px;
        padding: 4px 10px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 800;
        background: #DC2626;
        color: #FFFFFF;
        animation: rgSnsPulse 1s infinite;
      }
      @keyframes rgSnsPulse {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.55; }
      }
      .rg-sns-photo-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 10px 12px;
        border-radius: 14px;
        background: rgba(252, 76, 2, 0.08);
        border: 1px dashed rgba(252, 76, 2, 0.45);
        flex-wrap: wrap;
      }
      .rg-sns-upload-label {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 8px 14px;
        border-radius: 10px;
        background: #FC4C02;
        color: #FFFFFF;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
      }
      .rg-sns-scrim-group {
        display: flex;
        gap: 4px;
      }
      .rg-sns-mini-btn {
        border: 1px solid var(--rg-border, rgba(148,163,184,0.3));
        background: var(--rg-card, #FFFFFF);
        color: var(--rg-text, #334155);
        border-radius: 8px;
        padding: 5px 9px;
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
      }
      .rg-sns-mini-btn.active {
        background: #111827;
        color: #FFFFFF;
        border-color: #111827;
      }
      .rg-sns-toggles {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .rg-sns-toggle-chip {
        border: 1.5px solid var(--rg-border, rgba(148,163,184,0.28));
        background: transparent;
        color: var(--rg-text-muted, #64748B);
        border-radius: 999px;
        padding: 6px 12px;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
        transition: all .15s ease;
      }
      .rg-sns-toggle-chip.on {
        border-color: #FC4C02;
        background: rgba(252, 76, 2, 0.12);
        color: #FC4C02;
      }
      .rg-sns-input-row {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .rg-sns-input {
        width: 100%;
        box-sizing: border-box;
        border: 1.5px solid var(--rg-border, rgba(148,163,184,0.3));
        background: var(--rg-surface-muted, rgba(148,163,184,0.08));
        color: var(--rg-text, #111827);
        border-radius: 12px;
        padding: 10px 14px;
        font-size: 13px;
        font-weight: 600;
        outline: none;
      }
      .rg-sns-input:focus {
        border-color: #FC4C02;
      }
      .rg-sns-presets {
        display: flex;
        gap: 6px;
        overflow-x: auto;
        scrollbar-width: none;
      }
      .rg-sns-presets::-webkit-scrollbar { display: none; }
      .rg-sns-preset-chip {
        flex: 0 0 auto;
        border: 1px solid var(--rg-border, rgba(148,163,184,0.25));
        background: transparent;
        color: var(--rg-text-muted, #64748B);
        border-radius: 999px;
        padding: 5px 10px;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
      }
      .rg-sns-actions {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
      }
      .rg-sns-btn {
        border: none;
        border-radius: 14px;
        padding: 12px 14px;
        font-size: 13px;
        font-weight: 800;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        transition: transform .12s ease, opacity .15s ease;
      }
      .rg-sns-btn:active { transform: scale(0.98); }
      .rg-sns-btn:disabled { opacity: 0.5; cursor: not-allowed; }
      .rg-sns-btn-primary {
        background: linear-gradient(135deg, #FF6A1A, #FC4C02);
        color: #FFFFFF;
        box-shadow: 0 6px 18px rgba(252, 76, 2, 0.3);
      }
      .rg-sns-btn-dark {
        background: #111827;
        color: #FFFFFF;
      }
      .rg-sns-btn-outline {
        background: transparent;
        color: var(--rg-text, #111827);
        border: 1.5px solid var(--rg-border, rgba(148,163,184,0.35));
      }
      .rg-sns-btn-record {
        background: linear-gradient(135deg, #EF4444, #DC2626);
        color: #FFFFFF;
        box-shadow: 0 6px 18px rgba(220, 38, 38, 0.3);
        grid-column: 1 / -1;
      }
      .rg-sns-btn-record.is-recording {
        background: #111827;
        box-shadow: none;
      }
      .rg-sns-reel-toolbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }
      .rg-sns-pill-switch {
        display: inline-flex;
        padding: 3px;
        border-radius: 12px;
        background: var(--rg-surface-muted, rgba(148,163,184,0.14));
        gap: 3px;
      }
      .rg-sns-pill-switch button {
        border: none;
        background: transparent;
        color: var(--rg-text-muted, #64748B);
        padding: 6px 10px;
        border-radius: 9px;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
      }
      .rg-sns-pill-switch button.active {
        background: #FC4C02;
        color: #FFFFFF;
      }
      .rg-sns-scrub-row {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .rg-sns-scrub-row input[type="range"] {
        flex: 1;
        accent-color: #FC4C02;
        cursor: pointer;
      }
      .rg-sns-scrub-pct {
        font-size: 12px;
        font-weight: 800;
        color: #FC4C02;
        min-width: 38px;
        text-align: right;
      }
      /* Crew Feed */
      .rg-sns-privacy-banner {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 14px;
        border-radius: 14px;
        background: rgba(16, 185, 129, 0.1);
        border: 1px solid rgba(16, 185, 129, 0.28);
        color: #059669;
        font-size: 12px;
        font-weight: 700;
      }
      .rg-sns-feed-card {
        background: var(--rg-card, #FFFFFF);
        border: 1px solid var(--rg-border, rgba(148,163,184,0.2));
        border-radius: 20px;
        padding: 14px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .rg-sns-feed-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      .rg-sns-feed-user {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .rg-sns-avatar {
        width: 38px;
        height: 38px;
        border-radius: 50%;
        color: #FFFFFF;
        font-weight: 800;
        font-size: 15px;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .rg-sns-feed-name { font-size: 14px; font-weight: 800; }
      .rg-sns-feed-meta { font-size: 11px; color: var(--rg-text-muted, #64748B); }
      .rg-sns-feed-tag {
        font-size: 11px;
        font-weight: 700;
        color: #FC4C02;
        background: rgba(252, 76, 2, 0.1);
        padding: 4px 9px;
        border-radius: 999px;
      }
      .rg-sns-feed-body {
        display: grid;
        grid-template-columns: 1fr 96px;
        gap: 10px;
        align-items: center;
        background: var(--rg-surface-muted, rgba(148,163,184,0.08));
        border-radius: 14px;
        padding: 12px;
      }
      .rg-sns-feed-dist {
        font-size: 26px;
        font-weight: 900;
        letter-spacing: -0.02em;
      }
      .rg-sns-feed-dist span { font-size: 13px; color: #FC4C02; margin-left: 2px; }
      .rg-sns-feed-stats {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        font-size: 12px;
        font-weight: 700;
        color: var(--rg-text-muted, #475569);
        margin-top: 4px;
      }
      .rg-sns-feed-svg {
        width: 96px;
        height: 68px;
        background: rgba(15, 23, 42, 0.85);
        border-radius: 12px;
      }
      .rg-sns-feed-comment {
        font-size: 13px;
        font-weight: 600;
        line-height: 1.45;
        margin: 0;
      }
      .rg-sns-feed-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        padding-top: 4px;
        border-top: 1px solid var(--rg-border, rgba(148,163,184,0.16));
      }
      .rg-sns-react-btn {
        border: 1px solid var(--rg-border, rgba(148,163,184,0.28));
        background: transparent;
        color: var(--rg-text, #334155);
        border-radius: 999px;
        padding: 6px 12px;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
        transition: all .15s ease;
      }
      .rg-sns-react-btn.active {
        background: rgba(252, 76, 2, 0.14);
        border-color: #FC4C02;
        color: #FC4C02;
      }
      .rg-sns-comments-box {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 10px;
        border-radius: 12px;
        background: var(--rg-surface-muted, rgba(148,163,184,0.08));
      }
      .rg-sns-cmt-item {
        font-size: 12px;
        line-height: 1.4;
      }
      .rg-sns-cmt-form {
        display: flex;
        gap: 6px;
        margin-top: 4px;
      }
    `;
    document.head.appendChild(style);
  }

  // ---------------------------------------------------------------------------
  // HTML View Builders
  // ---------------------------------------------------------------------------
  function buildCardModeHtml() {
    const tpls = [
      { id: 'mascot', icon: '🔋', label: '마스코트 찰칵' },
      { id: 'photo', icon: '📷', label: '내 사진 합성' },
      { id: 'poster', icon: '🔥', label: '오렌지 포스터' },
      { id: 'minimal', icon: '✨', label: '미니멀 클린' }
    ];
    const toggleList = [
      { key: 'hr', label: '심박' },
      { key: 'cadence', label: '케이던스' },
      { key: 'shoe', label: '신발' },
      { key: 'ai', label: 'AI 점수' },
      { key: 'mascot', label: '마스코트' }
    ];

    return `
      <div class="rg-sns-panel">
        <div class="rg-sns-tpl-grid">
          ${tpls
            .map(
              (t) => `
            <button type="button" class="rg-sns-tpl-btn ${ui.template === t.id ? 'active' : ''}" data-tpl="${t.id}">
              <span>${t.icon}</span>
              <span>${t.label}</span>
            </button>`
            )
            .join('')}
        </div>

        ${
          ui.template === 'photo'
            ? `
          <div class="rg-sns-photo-bar">
            <label class="rg-sns-upload-label">
              📷 갤러리 사진 선택
              <input id="rg-sns-photo-input" type="file" accept="image/*" style="display:none;" />
            </label>
            <div class="rg-sns-scrim-group">
              ${[
                { id: 'light', txt: '밝게' },
                { id: 'normal', txt: '보통' },
                { id: 'dark', txt: '어둡게' }
              ]
                .map(
                  (s) =>
                    `<button type="button" class="rg-sns-mini-btn ${ui.photoScrim === s.id ? 'active' : ''}" data-scrim="${s.id}">${s.txt}</button>`
                )
                .join('')}
            </div>
          </div>`
            : ''
        }

        <div class="rg-sns-stage card-ratio">
          <canvas id="rg-sns-card-canvas" width="${CARD_W}" height="${CARD_H}"></canvas>
          <div class="rg-sns-stage-overlay">
            <span class="rg-sns-pill-dark">1080 × 1350 HD</span>
            <span class="rg-sns-pill-dark">인스타 · 카톡 최적화</span>
          </div>
        </div>

        <div class="rg-sns-toggles">
          ${toggleList
            .map(
              (tg) => `
            <button type="button" class="rg-sns-toggle-chip ${ui.toggles[tg.key] ? 'on' : ''}" data-toggle="${tg.key}">
              ${ui.toggles[tg.key] ? '✓ ' : ''}${tg.label}
            </button>`
            )
            .join('')}
        </div>

        <div class="rg-sns-input-row">
          <input id="rg-sns-comment-input" class="rg-sns-input" type="text" maxlength="44"
            placeholder="한 줄 러닝 코멘트 입력" value="${escapeHtml(ui.comment)}" />
          <div class="rg-sns-presets">
            ${COMMENT_PRESETS.map(
              (p) => `<button type="button" class="rg-sns-preset-chip" data-preset="${escapeHtml(p)}">${escapeHtml(p)}</button>`
            ).join('')}
          </div>
        </div>

        <div class="rg-sns-actions">
          <button type="button" id="rg-sns-save-png" class="rg-sns-btn rg-sns-btn-primary">📥 PNG 고화질 저장</button>
          <button type="button" id="rg-sns-share-png" class="rg-sns-btn rg-sns-btn-dark">📤 SNS 바로 공유</button>
          <button type="button" id="rg-sns-post-crew" class="rg-sns-btn rg-sns-btn-outline" style="grid-column:1/-1;">
            🔥 러너 크루 피드에 올리기
          </button>
        </div>
      </div>
    `;
  }

  function useCurrentLocationTrack() {
    if (!navigator.geolocation) {
      toast('이 브라우저는 위치 기능을 지원하지 않아 기본 코스로 표시합니다.');
      return;
    }
    ui.geoLoading = true;
    const geoBtn = document.getElementById('rg-sns-reel-geo');
    if (geoBtn) geoBtn.textContent = '📍 위치 확인 중…';

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        ui.geoLoading = false;
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        if (!isValidCoord(lat, lng)) {
          toast('유효한 GPS 좌표를 받지 못해 기본 코스로 유지합니다.');
          render();
          return;
        }
        const base = getSelectedWorkout();
        ui.customTrack = {
          track: synthesizeTrackAround(lat, lng, base.distance),
          label: `내 위치 (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
          source: 'geo',
          distanceKm: base.distance
        };
        ui.progress = 0.72;
        render();
        toast('📍 내 현재 위치 위성지도로 코스를 맞췄어요!');
      },
      () => {
        ui.geoLoading = false;
        toast('위치 권한이 거부되어 기존 러닝 GPS 코스로 안전하게 표시합니다.');
        if (geoBtn) geoBtn.textContent = '📍 내 위치';
      },
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 60000 }
    );
  }

  function buildReelModeHtml() {
    const w = getSelectedWorkout();
    const gpsLabel =
      w.gpsSource === 'gpx'
        ? `📂 GPX 실측 (${w.gpsTrack.length}pt)`
        : w.gpsSource === 'geo'
        ? `📍 내 위치 위성 (${w.gpsTrack.length}pt)`
        : w.gpsSource === 'real'
        ? `📡 GPS 실측 (${w.gpsTrack.length}pt)`
        : `⚠️ 실제 GPS 경로 없음 · 예시 코스 (GPX 올리기 또는 내 위치로 바꿔 주세요)`;

    return `
      <div class="rg-sns-panel">
        <div class="rg-sns-reel-toolbar">
          <div class="rg-sns-pill-switch">
            <button type="button" data-mapmode="satellite" class="${ui.mapMode === 'satellite' ? 'active' : ''}">🛰️ 위성사진</button>
            <button type="button" data-mapmode="dark" class="${ui.mapMode === 'dark' ? 'active' : ''}">🗺️ 다크맵</button>
          </div>
          <div class="rg-sns-pill-switch">
            ${[1, 1.5, 2]
              .map(
                (sp) =>
                  `<button type="button" data-speed="${sp}" class="${ui.speed === sp ? 'active' : ''}">${sp}x</button>`
              )
              .join('')}
          </div>
        </div>

        <div class="rg-sns-reel-toolbar" style="font-size:11px;">
          <span class="rg-sns-badge-live">${escapeHtml(gpsLabel)}</span>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
            <label class="rg-sns-mini-btn" style="cursor:pointer;">
              📂 GPX 불러오기
              <input id="rg-sns-reel-gpx" type="file" accept=".gpx,application/gpx+xml,text/xml" style="display:none;" />
            </label>
            ${
              w.gpsSource === 'sample' && String(w.id || '').indexOf('hc_') === 0 &&
              window.RunnergizerNative && typeof window.RunnergizerNative.requestExerciseRoute === 'function'
                ? `<button type="button" id="rg-sns-reel-hcroute" class="rg-sns-mini-btn" data-wid="${escapeHtml(w.id)}">🛰️ 실제 경로 불러오기</button>`
                : ''
            }
            <button type="button" id="rg-sns-reel-geo" class="rg-sns-mini-btn">${ui.geoLoading ? '📍 확인 중…' : '📍 내 위치'}</button>
            ${
              ui.customTrack
                ? `<button type="button" id="rg-sns-reel-clear-custom" class="rg-sns-mini-btn">↺ 원래 코스</button>`
                : ''
            }
          </div>
        </div>

        <div class="rg-sns-stage reel-ratio">
          <canvas id="rg-sns-reel-canvas" width="${REEL_W}" height="${REEL_H}"></canvas>
          <div class="rg-sns-stage-overlay">
            <span id="rg-sns-tile-badge" class="rg-sns-pill-dark">🛰️ 위성사진 준비 중</span>
            <span id="rg-sns-rec-badge" class="rg-sns-rec-pill"><span id="rg-sns-rec-timer">● REC 00:00</span></span>
          </div>
        </div>

        <div class="rg-sns-scrub-row">
          <button type="button" id="rg-sns-reel-reset" class="rg-sns-mini-btn" title="처음부터">↺</button>
          <input id="rg-sns-reel-scrub" type="range" min="0" max="1000" value="${Math.round(ui.progress * 1000)}" />
          <span id="rg-sns-reel-pct" class="rg-sns-scrub-pct">${Math.round(ui.progress * 100)}%</span>
        </div>

        <div class="rg-sns-actions">
          <button type="button" id="rg-sns-reel-play" class="rg-sns-btn rg-sns-btn-dark">
            ${ui.isPlaying ? '⏸ 일시정지' : '▶ 미리보기 재생'}
          </button>
          <button type="button" id="rg-sns-reel-snap" class="rg-sns-btn rg-sns-btn-outline">
            📸 위성 스냅샷 PNG
          </button>
          <button type="button" id="rg-sns-reel-rec" class="rg-sns-btn rg-sns-btn-record ${ui.isRecording ? 'is-recording' : ''}">
            ${ui.isRecording ? '⏹ 녹화 중단' : '🔴 동영상 녹화 & 저장'}
          </button>
          <button type="button" id="rg-sns-reel-share" class="rg-sns-btn rg-sns-btn-primary" style="grid-column:1/-1;display:${ui.lastRecordedBlob ? 'inline-flex' : 'none'};">
            📤 녹화한 동영상 SNS 공유
          </button>
        </div>
      </div>
    `;
  }

  function buildFeedModeHtml() {
    const w = getSelectedWorkout();
    const feed = ensureFeedData();

    return `
      <div class="rg-sns-privacy-banner">
        <span>🔒</span>
        <span>신체정보 비공개 보호 중 · 체중·키·나이는 피드에 노출되지 않습니다</span>
      </div>

      <div class="rg-sns-panel">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <strong style="font-size:14px;">내 기록 크루에 자랑하기</strong>
          <span class="rg-sns-badge-live">${w.distance.toFixed(2)}km · ${formatPace(w.avgPaceSec)}</span>
        </div>
        <div class="rg-sns-presets">
          ${FEED_TAGS.map(
            (tg) =>
              `<button type="button" class="rg-sns-toggle-chip ${ui.feedTag === tg ? 'on' : ''}" data-feedtag="${tg}">${tg}</button>`
          ).join('')}
        </div>
        <input id="rg-sns-feed-input" class="rg-sns-input" type="text" maxlength="80"
          placeholder="오늘 러닝 소감을 짧게 남겨보세요!" value="${escapeHtml(ui.feedDraft)}" />
        <button type="button" id="rg-sns-feed-submit" class="rg-sns-btn rg-sns-btn-primary">
          🚀 크루 피드에 공유
        </button>
      </div>

      ${feed
        .map((post) => {
          const commentsOpen = ui.openCommentPostIds.has(post.id);
          return `
          <article class="rg-sns-feed-card" data-post-id="${escapeHtml(post.id)}">
            <div class="rg-sns-feed-head">
              <div class="rg-sns-feed-user">
                <div class="rg-sns-avatar" style="background:${escapeHtml(post.avatarColor || '#FC4C02')};">
                  ${escapeHtml((post.author || 'R').slice(0, 1))}
                </div>
                <div>
                  <div class="rg-sns-feed-name">${escapeHtml(post.author)}</div>
                  <div class="rg-sns-feed-meta">${escapeHtml(post.timeAgo)} · 📍 ${escapeHtml(post.location)}</div>
                </div>
              </div>
              <span class="rg-sns-feed-tag">${escapeHtml(post.tag || '#오운완')}</span>
            </div>

            <div class="rg-sns-feed-body">
              <div>
                <div class="rg-sns-feed-dist">${Number(post.distance).toFixed(2)}<span>km</span></div>
                <div class="rg-sns-feed-stats">
                  <span>⏱ ${escapeHtml(post.duration)}</span>
                  <span>⚡ ${escapeHtml(post.pace)}/km</span>
                  <span>👟 ${escapeHtml(post.shoe)}</span>
                  <span style="color:#FC4C02;">🏆 AI ${post.aiScore}점</span>
                </div>
              </div>
              ${buildMiniRouteSvg(post.gpsTrack, post.routeSeed)}
            </div>

            <p class="rg-sns-feed-comment">${escapeHtml(post.comment)}</p>

            <div class="rg-sns-feed-actions">
              <button type="button" class="rg-sns-react-btn ${post.likedFire ? 'active' : ''}" data-react="fire" data-id="${escapeHtml(post.id)}">
                🔥 응원 ${post.cheers}
              </button>
              <button type="button" class="rg-sns-react-btn ${post.likedBolt ? 'active' : ''}" data-react="bolt" data-id="${escapeHtml(post.id)}">
                ⚡ 에너지 ${post.energies}
              </button>
              <button type="button" class="rg-sns-react-btn" data-toggle-cmt="${escapeHtml(post.id)}" style="margin-left:auto;">
                💬 댓글 ${post.comments.length}
              </button>
            </div>

            ${
              commentsOpen
                ? `
              <div class="rg-sns-comments-box">
                ${
                  post.comments.length === 0
                    ? `<div class="rg-sns-cmt-item" style="color:var(--rg-text-muted,#64748B);">첫 응원의 댓글을 남겨보세요!</div>`
                    : post.comments
                        .map(
                          (c) => `
                    <div class="rg-sns-cmt-item">
                      <strong>${escapeHtml(c.author)}</strong> ${escapeHtml(c.text)}
                      <span style="font-size:10px;color:#94A3B8;margin-left:4px;">${escapeHtml(c.time)}</span>
                    </div>`
                        )
                        .join('')
                }
                <form class="rg-sns-cmt-form" data-cmt-form="${escapeHtml(post.id)}">
                  <input class="rg-sns-input" type="text" placeholder="응원 한마디..." maxlength="60" style="padding:8px 10px;font-size:12px;" />
                  <button type="submit" class="rg-sns-btn rg-sns-btn-primary" style="padding:8px 14px;font-size:12px;">등록</button>
                </form>
              </div>`
                : ''
            }
          </article>`;
        })
        .join('')}
    `;
  }

  // ---------------------------------------------------------------------------
  // Main Render & DOM Binding
  // ---------------------------------------------------------------------------
  function render() {
    const slot = document.getElementById(SLOT_ID);
    if (!slot) return;

    injectStyles();
    if (ui.subMode !== 'reel') {
      stopReelAnimation();
    }

    const workouts = getWorkouts();
    if (ui.selectedWorkoutIdx >= workouts.length) ui.selectedWorkoutIdx = 0;

    slot.innerHTML = `
      <div class="rg-sns-wrap">
        <div class="rg-sns-header">
          <div class="rg-sns-title-group">
            <h2 class="rg-sns-title">SNS 스튜디오</h2>
            <span class="rg-sns-badge-live">⚡ HD · 릴스</span>
          </div>
        </div>

        <div class="rg-sns-workout-bar" role="listbox" aria-label="공유할 러닝 기록 선택">
          ${workouts
            .slice(0, 8)
            .map(
              (w, idx) => `
            <button type="button" class="rg-sns-w-chip ${idx === ui.selectedWorkoutIdx ? 'active' : ''}" data-widx="${idx}">
              <span>🏃</span>
              <span>${w.distance.toFixed(2)}km</span>
              <span style="opacity:.78;font-weight:600;">${formatDateDot(w.date).slice(5)}</span>
            </button>`
            )
            .join('')}
        </div>

        <div class="rg-sns-seg" role="tablist">
          <button type="button" class="rg-sns-seg-btn ${ui.subMode === 'card' ? 'active' : ''}" data-submode="card">📸 카드 스튜디오</button>
          <button type="button" class="rg-sns-seg-btn ${ui.subMode === 'reel' ? 'active' : ''}" data-submode="reel">🛰️ 위성 코스 릴스</button>
          <button type="button" class="rg-sns-seg-btn ${ui.subMode === 'feed' ? 'active' : ''}" data-submode="feed">🔥 크루 피드</button>
        </div>

        ${
          ui.subMode === 'card'
            ? buildCardModeHtml()
            : ui.subMode === 'reel'
            ? buildReelModeHtml()
            : buildFeedModeHtml()
        }
      </div>
    `;

    bindSlotEvents(slot);

    if (ui.subMode === 'card') {
      renderCardCanvas();
    } else if (ui.subMode === 'reel') {
      renderReelFrame(ui.progress);
      syncReelControlsUI();
    }
  }

  function bindSlotEvents(slot) {
    // Workout selector chips
    slot.querySelectorAll('[data-widx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-widx'), 10);
        if (Number.isFinite(idx)) {
          stopReelAnimation();
          ui.selectedWorkoutIdx = idx;
          ui.customTrack = null;
          ui.progress = ui.subMode === 'reel' ? 0.72 : ui.progress;
          render();
        }
      });
    });

    // Sub-mode tabs
    slot.querySelectorAll('[data-submode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.getAttribute('data-submode');
        if (next && next !== ui.subMode) {
          if (ui.isRecording) finishRecording();
          stopReelAnimation();
          ui.subMode = next;
          render();
        }
      });
    });

    // Mode 1: Card Studio events
    if (ui.subMode === 'card') {
      slot.querySelectorAll('[data-tpl]').forEach((btn) => {
        btn.addEventListener('click', () => {
          ui.template = btn.getAttribute('data-tpl');
          render();
        });
      });

      slot.querySelectorAll('[data-scrim]').forEach((btn) => {
        btn.addEventListener('click', () => {
          ui.photoScrim = btn.getAttribute('data-scrim');
          slot.querySelectorAll('[data-scrim]').forEach((b) => b.classList.toggle('active', b === btn));
          renderCardCanvas();
        });
      });

      const photoInput = slot.querySelector('#rg-sns-photo-input');
      if (photoInput) {
        photoInput.addEventListener('change', (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            const img = new Image();
            img.onload = () => {
              ui.photoDataUrl = reader.result;
              ui.photoImg = img;
              renderCardCanvas();
              toast('📷 내 러닝 사진이 합성됐어요!');
            };
            img.src = reader.result;
          };
          reader.readAsDataURL(file);
        });
      }

      slot.querySelectorAll('[data-toggle]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const k = btn.getAttribute('data-toggle');
          if (k in ui.toggles) {
            ui.toggles[k] = !ui.toggles[k];
            btn.classList.toggle('on', ui.toggles[k]);
            const baseLabel = btn.textContent.replace(/^✓\s*/, '');
            btn.textContent = (ui.toggles[k] ? '✓ ' : '') + baseLabel;
            renderCardCanvas();
          }
        });
      });

      const commentInput = slot.querySelector('#rg-sns-comment-input');
      if (commentInput) {
        commentInput.addEventListener('input', (e) => {
          ui.comment = e.target.value;
          renderCardCanvas();
        });
      }

      slot.querySelectorAll('[data-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          ui.comment = btn.getAttribute('data-preset');
          if (commentInput) commentInput.value = ui.comment;
          renderCardCanvas();
        });
      });

      const saveBtn = slot.querySelector('#rg-sns-save-png');
      if (saveBtn) saveBtn.addEventListener('click', () => exportCardPng('download'));

      const shareBtn = slot.querySelector('#rg-sns-share-png');
      if (shareBtn) shareBtn.addEventListener('click', () => exportCardPng('share'));

      const postCrewBtn = slot.querySelector('#rg-sns-post-crew');
      if (postCrewBtn) postCrewBtn.addEventListener('click', () => publishWorkoutToFeed(ui.comment));
    }

    // Mode 2: Satellite Course Reel events
    if (ui.subMode === 'reel') {
      slot.querySelectorAll('[data-mapmode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          ui.mapMode = btn.getAttribute('data-mapmode');
          slot.querySelectorAll('[data-mapmode]').forEach((b) => b.classList.toggle('active', b === btn));
          renderReelFrame(ui.progress);
          updateTileStatusBadge();
        });
      });

      slot.querySelectorAll('[data-speed]').forEach((btn) => {
        btn.addEventListener('click', () => {
          ui.speed = parseFloat(btn.getAttribute('data-speed')) || 1;
          slot.querySelectorAll('[data-speed]').forEach((b) => b.classList.toggle('active', b === btn));
        });
      });

      const scrub = slot.querySelector('#rg-sns-reel-scrub');
      if (scrub) {
        scrub.addEventListener('input', (e) => {
          if (ui.isRecording) return;
          stopReelAnimation();
          ui.progress = clamp(parseInt(e.target.value, 10) / 1000, 0, 1);
          renderReelFrame(ui.progress);
          syncReelControlsUI();
        });
      }

      const resetBtn = slot.querySelector('#rg-sns-reel-reset');
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          if (ui.isRecording) return;
          stopReelAnimation();
          ui.progress = 0;
          renderReelFrame(0);
          syncReelControlsUI();
        });
      }

      const playBtn = slot.querySelector('#rg-sns-reel-play');
      if (playBtn) {
        playBtn.addEventListener('click', () => {
          if (ui.isRecording) return;
          if (ui.isPlaying) {
            stopReelAnimation();
            syncReelControlsUI();
          } else {
            startReelPlayback(false);
          }
        });
      }

      const recBtn = slot.querySelector('#rg-sns-reel-rec');
      if (recBtn) {
        recBtn.addEventListener('click', () => {
          if (ui.isRecording) {
            finishRecording();
          } else {
            startVideoRecording();
          }
        });
      }

      const shareVidBtn = slot.querySelector('#rg-sns-reel-share');
      if (shareVidBtn) {
        shareVidBtn.addEventListener('click', () => shareRecordedVideo());
      }

      const snapBtn = slot.querySelector('#rg-sns-reel-snap');
      if (snapBtn) {
        snapBtn.addEventListener('click', () => exportReelSnapshotPng());
      }

      const hcRouteBtn = slot.querySelector('#rg-sns-reel-hcroute');
      if (hcRouteBtn) {
        hcRouteBtn.addEventListener('click', () => {
          ui.customTrack = null;
          toast('헬스 커넥트 창에서 경로 공유를 허용해 주세요.');
          try {
            window.RunnergizerNative.requestExerciseRoute(hcRouteBtn.getAttribute('data-wid'));
          } catch (e) {
            toast('경로 요청에 실패했어요.');
          }
        });
      }

      const geoBtn = slot.querySelector('#rg-sns-reel-geo');
      if (geoBtn) {
        geoBtn.addEventListener('click', () => useCurrentLocationTrack());
      }

      const clearCustomBtn = slot.querySelector('#rg-sns-reel-clear-custom');
      if (clearCustomBtn) {
        clearCustomBtn.addEventListener('click', () => {
          ui.customTrack = null;
          render();
          toast('원래 러닝 기록 코스로 복원했어요.');
        });
      }

      const gpxInput = slot.querySelector('#rg-sns-reel-gpx');
      if (gpxInput) {
        gpxInput.addEventListener('change', (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            const parsed = parseGpxToTrack(String(reader.result || ''));
            if (!parsed) {
              toast('유효한 GPX 좌표가 없는 파일이에요.');
              return;
            }
            ui.customTrack = {
              track: parsed.track,
              label: parsed.label,
              source: 'gpx',
              distanceKm: parsed.distanceKm
            };
            ui.progress = 0.75;
            render();
            toast(`📂 GPX 코스(${parsed.track.length}포인트) 위성지도에 반영 완료!`);
          };
          reader.readAsText(file, 'utf-8');
        });
      }
    }

    // Mode 3: Crew Feed events
    if (ui.subMode === 'feed') {
      slot.querySelectorAll('[data-feedtag]').forEach((btn) => {
        btn.addEventListener('click', () => {
          ui.feedTag = btn.getAttribute('data-feedtag');
          slot.querySelectorAll('[data-feedtag]').forEach((b) => b.classList.toggle('on', b === btn));
        });
      });

      const feedInput = slot.querySelector('#rg-sns-feed-input');
      if (feedInput) {
        feedInput.addEventListener('input', (e) => {
          ui.feedDraft = e.target.value;
        });
      }

      const submitBtn = slot.querySelector('#rg-sns-feed-submit');
      if (submitBtn) {
        submitBtn.addEventListener('click', () => publishWorkoutToFeed(ui.feedDraft));
      }

      slot.querySelectorAll('[data-react]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const type = btn.getAttribute('data-react');
          const id = btn.getAttribute('data-id');
          const feed = ensureFeedData();
          const post = feed.find((p) => p.id === id);
          if (!post) return;
          if (type === 'fire') {
            post.likedFire = !post.likedFire;
            post.cheered = post.likedFire;
            post.cheers += post.likedFire ? 1 : -1;
          } else if (type === 'bolt') {
            post.likedBolt = !post.likedBolt;
            post.bolted = post.likedBolt;
            post.energies += post.likedBolt ? 1 : -1;
            post.bolts = post.energies;
          }
          const RG = getRG();
          if (RG && typeof RG.save === 'function') RG.save(true);
          render();
        });
      });

      slot.querySelectorAll('[data-toggle-cmt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-toggle-cmt');
          if (ui.openCommentPostIds.has(id)) ui.openCommentPostIds.delete(id);
          else ui.openCommentPostIds.add(id);
          render();
        });
      });

      slot.querySelectorAll('[data-cmt-form]').forEach((form) => {
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const id = form.getAttribute('data-cmt-form');
          const input = form.querySelector('input');
          const text = input ? input.value.trim() : '';
          if (!text) return;
          const feed = ensureFeedData();
          const post = feed.find((p) => p.id === id);
          if (!post) return;
          post.comments.push({
            author: getProfileNickname(),
            text,
            time: '방금 전'
          });
          ui.openCommentPostIds.add(id);
          const RG = getRG();
          if (RG && typeof RG.save === 'function') RG.save(true);
          render();
          toast('💬 응원 댓글을 남겼어요!');
        });
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Global Event Integration & Module Registration
  // ---------------------------------------------------------------------------
  function init() {
    if (ui.eventsBound) return;
    ui.eventsBound = true;
    ui.initialized = true;

    // Preload mascot image for crisp first-paint on Card Studio
    loadMascotImage('sns', () => {
      if (ui.subMode === 'card') renderCardCanvas();
    });

    const onDataRefresh = () => {
      ui.selectedWorkoutIdx = 0;
      ui.customTrack = null;
      render();
    };

    window.addEventListener('rg:workout-synced', onDataRefresh);
    window.addEventListener('rg:shoe-updated', () => render());
    window.addEventListener('rg:goal-changed', () => render());
    window.addEventListener('rg:state-changed', () => {
      // Avoid interrupting active video recording
      if (!ui.isRecording && !ui.isPlaying) render();
    });
    window.addEventListener('rg:tab-changed', (e) => {
      const tab = e?.detail?.tab || e?.detail;
      if (tab !== 'sns') {
        if (ui.isRecording) finishRecording();
        stopReelAnimation();
      } else {
        render();
      }
    });
  }

  function register() {
    const RG = getRG();
    if (RG && typeof RG.registerModule === 'function') {
      RG.registerModule(MODULE_NAME, { init, render });
      return true;
    }
    return false;
  }

  if (!register()) {
    document.addEventListener('DOMContentLoaded', () => {
      if (!register()) {
        init();
        render();
      }
    });
  }
})();
