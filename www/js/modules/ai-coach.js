/**
 * RUNNERGIZER — Worker 4: AI Running Coach Engine & UI
 * Owned file: www/js/modules/ai-coach.js
 *
 * Mounts:
 *  - #slot-home-ai-coach (Home screen summary card)
 *  - #slot-coach-main    (Full AI Coach tab)
 *
 * Events listened:
 *  - rg:workout-synced, rg:goal-changed, rg:state-changed, rg:shoe-updated, rg:tab-changed
 */
(function () {
  'use strict';

  var MODULE_NAME = 'ai-coach';
  var STYLE_ID = 'rg-ai-coach-styles';

  // Local UI state (non-persistent view state)
  var uiState = {
    selectedWorkoutId: null,
    selectedSplitIdx: null,
    chatHistory: [],
    chatWorkoutKey: null,
    initialized: false
  };

  /* ============================================================================
   * 1. Utilities & Defensive Normalizers
   * ========================================================================== */

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatPace(secPerKm) {
    if (!isFinite(secPerKm) || secPerKm <= 0) return "--'--\"";
    var s = Math.round(secPerKm);
    var m = Math.floor(s / 60);
    var r = s % 60;
    return m + "'" + pad2(r) + '"';
  }

  function formatDuration(totalSec) {
    if (!isFinite(totalSec) || totalSec <= 0) return '--:--';
    var s = Math.round(totalSec);
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var r = s % 60;
    if (h > 0) return h + ':' + pad2(m) + ':' + pad2(r);
    return m + ':' + pad2(r);
  }

  function formatDurationKr(totalSec) {
    if (!isFinite(totalSec) || totalSec <= 0) return '-';
    var s = Math.round(Math.abs(totalSec));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var r = s % 60;
    if (h > 0) return h + '시간 ' + m + '분' + (r > 0 ? ' ' + r + '초' : '');
    if (m > 0) return m + '분 ' + (r > 0 ? r + '초' : '');
    return r + '초';
  }

  function parsePaceToSec(val) {
    if (typeof val === 'number' && isFinite(val) && val > 0) {
      if (val < 20) return Math.round(val * 60); // decimal minutes e.g. 5.25
      return Math.round(val);
    }
    if (typeof val === 'string') {
      var m = val.match(/(\d+)\s*[:'분]\s*(\d{1,2})/);
      if (m) return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
      var num = parseFloat(val);
      if (isFinite(num) && num > 0) return num < 20 ? Math.round(num * 60) : Math.round(num);
    }
    return 0;
  }

  function parseTimeToSec(val) {
    if (typeof val === 'number' && isFinite(val) && val > 0) return Math.round(val);
    if (typeof val === 'string') {
      var trimmed = val.trim();
      var parts = trimmed.split(':').map(function (p) { return parseInt(p, 10); });
      if (parts.length === 3 && parts.every(function (x) { return !isNaN(x); })) {
        return parts[0] * 3600 + parts[1] * 60 + parts[2];
      }
      if (parts.length === 2 && parts.every(function (x) { return !isNaN(x); })) {
        return parts[0] * 60 + parts[1];
      }
      var hMatch = trimmed.match(/(\d+)\s*시간/);
      var mMatch = trimmed.match(/(\d+)\s*분/);
      var sMatch = trimmed.match(/(\d+)\s*초/);
      if (hMatch || mMatch || sMatch) {
        return (hMatch ? parseInt(hMatch[1], 10) * 3600 : 0) +
               (mMatch ? parseInt(mMatch[1], 10) * 60 : 0) +
               (sMatch ? parseInt(sMatch[1], 10) : 0);
      }
    }
    return 0;
  }

  function parseDistanceKm(val) {
    if (typeof val === 'number' && isFinite(val) && val > 0) return val;
    if (typeof val === 'string') {
      var s = val.toLowerCase().trim();
      if (s.indexOf('풀') !== -1 || s.indexOf('full') !== -1 || s === '42k' || s === '42.195') return 42.195;
      if (s.indexOf('하프') !== -1 || s.indexOf('half') !== -1 || s === '21k' || s === '21.1') return 21.0975;
      var m = s.match(/(\d+(?:\.\d+)?)/);
      if (m) return parseFloat(m[1]);
    }
    return 42.195;
  }

  function distanceToLabel(km) {
    if (Math.abs(km - 42.195) < 0.6) return '풀코스';
    if (Math.abs(km - 21.0975) < 0.5) return '하프';
    if (Math.abs(km - 10) < 0.3) return '10K';
    if (Math.abs(km - 5) < 0.3) return '5K';
    return km.toFixed(1) + 'K';
  }

  function daysUntil(dateStr) {
    if (!dateStr) return null;
    var target = new Date(dateStr);
    if (isNaN(target.getTime())) return null;
    var now = new Date();
    var t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    var t1 = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
    return Math.round((t1 - t0) / 86400000);
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    var R = 6371;
    var dLat = (lat2 - lat1) * Math.PI / 180;
    var dLon = (lon2 - lon1) * Math.PI / 180;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function getRG() {
    return window.RG || { state: {}, mascot: function (k) { return 'assets/mascots/' + k + '.webp'; } };
  }

  function getMascotSrc(key) {
    var rg = getRG();
    if (typeof rg.mascot === 'function') return rg.mascot(key || 'coach');
    return 'assets/mascots/' + (key || 'coach') + '.webp';
  }

  function normalizeProfile(raw) {
    var p = raw || {};
    var age = Number(p.age) > 10 && Number(p.age) < 95 ? Number(p.age) : 34;
    var weight = Number(p.weight) > 30 && Number(p.weight) < 160 ? Number(p.weight) : 68;
    var height = Number(p.height) > 130 && Number(p.height) < 220 ? Number(p.height) : 174;
    var estMaxHr = Number(p.maxHr) > 130 ? Number(p.maxHr) : Math.round(208 - 0.7 * age);
    var bmi = weight / Math.pow(height / 100, 2);
    return {
      nickname: p.nickname || p.name || '러너',
      age: age,
      weight: weight,
      height: height,
      bmi: Number(bmi.toFixed(1)),
      estMaxHr: estMaxHr,
      pb10k: parseTimeToSec(p.pb10k || (p.pb && p.pb['10k']) || (p.pb && p.pb.tenK)),
      pbHalf: parseTimeToSec(p.pbHalf || (p.pb && p.pb.half)),
      pbFull: parseTimeToSec(p.pbFull || (p.pb && p.pb.full))
    };
  }

  function normalizeGoal(raw) {
    var g = raw || {};
    var name = g.name || g.raceName || g.title || '목표 마라톤 대회';
    var distKm = parseDistanceKm(g.distanceKm || g.distance || g.category || 42.195);
    var defaultTarget = distKm >= 40 ? 3 * 3600 + 45 * 60 :
                        distKm >= 20 ? 1 * 3600 + 45 * 60 :
                        distKm >= 9 ? 48 * 60 : 23 * 60;
    var targetSec = parseTimeToSec(g.targetSec || g.targetTimeSec || g.targetTime || g.goalTime) || defaultTarget;
    var dDay = daysUntil(g.date || g.raceDate);
    return {
      id: g.id || 'primary-goal',
      name: name,
      date: g.date || g.raceDate || '',
      distanceKm: distKm,
      distanceLabel: g.distanceLabel || distanceToLabel(distKm),
      targetSec: targetSec,
      targetPaceSec: Math.round(targetSec / distKm),
      dDay: dDay
    };
  }

  function deriveSplitsFromTrack(track, fallbackHr, fallbackCad) {
    if (!Array.isArray(track) || track.length < 3) return [];
    var splits = [];
    var accDist = 0;
    var segDist = 0;
    var segElev = 0;
    var kmIdx = 1;
    var segStartTime = track[0].t != null ? Number(track[0].t) : 0;

    for (var i = 1; i < track.length; i++) {
      var prev = track[i - 1];
      var cur = track[i];
      var d = haversineKm(prev.lat, prev.lng, cur.lat, cur.lng);
      accDist += d;
      segDist += d;
      var de = (Number(cur.ele) || 0) - (Number(prev.ele) || 0);
      if (de > 0) segElev += de;

      if (segDist >= 1.0) {
        var curTime = cur.t != null ? Number(cur.t) : kmIdx * 315;
        var dt = curTime - segStartTime;
        if (dt <= 60 || dt > 1200) dt = 315;
        var paceSec = Math.round(dt / segDist);
        splits.push({
          km: kmIdx,
          paceSec: paceSec,
          hr: Math.round((fallbackHr || 152) + (kmIdx - 1) * 1.2),
          elev: Math.round(segElev),
          cadence: fallbackCad || 174
        });
        kmIdx++;
        segDist = 0;
        segElev = 0;
        segStartTime = curTime;
      }
    }
    return splits;
  }

  function synthesizeSplits(distKm, avgPaceSec, avgHr, elevGain, cadence) {
    var count = clamp(Math.floor(distKm), 1, 45);
    var splits = [];
    var perKmElev = count > 0 ? elevGain / count : 0;
    for (var i = 0; i < count; i++) {
      // Deterministic gentle wave so chart renders sensibly when source omits split array
      var ratio = count > 1 ? i / (count - 1) : 0.5;
      var offset = Math.round(Math.sin(ratio * Math.PI * 1.6) * 4 + (ratio - 0.5) * 4);
      var hrVal = avgHr ? Math.round(avgHr - 6 + ratio * 12) : 0;
      splits.push({
        km: i + 1,
        paceSec: clamp(avgPaceSec + offset, 180, 720),
        hr: hrVal,
        elev: Math.round(perKmElev * (0.7 + (i % 3) * 0.3)),
        cadence: cadence || 0
      });
    }
    return splits;
  }

  function normalizeWorkout(raw, idx) {
    if (!raw) return null;
    var distKm = Number(raw.distanceKm || raw.distance || 0);
    if (!isFinite(distKm) || distKm <= 0) distKm = 5.0;

    var durationSec = parseTimeToSec(raw.durationSec || raw.duration || raw.timeSec || raw.elapsedTime);
    var avgPaceSec = parsePaceToSec(raw.avgPaceSec || raw.paceSec || raw.avgPace || raw.pace);
    if (!durationSec && avgPaceSec) durationSec = Math.round(avgPaceSec * distKm);
    if (!avgPaceSec && durationSec) avgPaceSec = Math.round(durationSec / distKm);
    if (!avgPaceSec) { avgPaceSec = 320; durationSec = Math.round(320 * distKm); }

    var avgHr = Number(raw.avgHr || raw.heartRate || raw.hr || 0);
    var maxHr = Number(raw.maxHr || (avgHr ? avgHr + 14 : 0));
    var cadence = Number(raw.cadence || raw.avgCadence || 0);
    var elevGain = Number(raw.elevationGain != null ? raw.elevationGain :
                    raw.elevGain != null ? raw.elevGain :
                    raw.elevation != null ? raw.elevation : 0);

    var splits = [];
    var estimatedSplits = false;
    if (Array.isArray(raw.splits) && raw.splits.length > 0) {
      splits = raw.splits.map(function (sp, i) {
        var pSec = parsePaceToSec(sp.paceSec || sp.pace || sp.avgPace) || avgPaceSec;
        return {
          km: Number(sp.km || sp.lap || (i + 1)),
          paceSec: pSec,
          hr: Number(sp.hr || sp.avgHr || sp.heartRate || avgHr || 0),
          elev: Number(sp.eleDiff != null ? sp.eleDiff :
                sp.elev != null ? sp.elev :
                sp.elevDiff != null ? sp.elevDiff :
                sp.elevationGain != null ? sp.elevationGain :
                sp.ele != null ? sp.ele : 0),
          cadence: Number(sp.cadence || cadence || 0)
        };
      });
    } else if (Array.isArray(raw.gpsTrack) && raw.gpsTrack.length >= 4) {
      splits = deriveSplitsFromTrack(raw.gpsTrack, avgHr, cadence);
      if (splits.length === 0) {
        splits = synthesizeSplits(distKm, avgPaceSec, avgHr, elevGain, cadence);
        estimatedSplits = true;
      }
    } else {
      splits = synthesizeSplits(distKm, avgPaceSec, avgHr, elevGain, cadence);
      estimatedSplits = true;
    }

    // Refine avgHr / cadence / elevGain from splits if top-level missing
    if (!avgHr && splits.length) {
      var hrList = splits.filter(function (s) { return s.hr > 0; });
      if (hrList.length) {
        avgHr = Math.round(hrList.reduce(function (a, b) { return a + b.hr; }, 0) / hrList.length);
      }
    }
    if (!cadence && splits.length) {
      var cadList = splits.filter(function (s) { return s.cadence > 0; });
      if (cadList.length) {
        cadence = Math.round(cadList.reduce(function (a, b) { return a + b.cadence; }, 0) / cadList.length);
      }
    }
    if (!elevGain && splits.length) {
      elevGain = Math.round(splits.reduce(function (a, b) { return a + (b.elev > 0 ? b.elev : 0); }, 0));
    }

    var dateStr = raw.date || raw.startTime || new Date().toISOString().slice(0, 10);
    if (typeof dateStr === 'string' && dateStr.length > 10) dateStr = dateStr.slice(0, 10);

    return {
      id: raw.id || ('w-' + idx + '-' + dateStr),
      title: raw.title || raw.name || (distKm >= 15 ? '장거리 LSD 러닝' : distKm >= 8 ? '데일리 빌드업 런' : '가벼운 조깅'),
      date: dateStr,
      distanceKm: Number(distKm.toFixed(2)),
      durationSec: durationSec,
      avgPaceSec: avgPaceSec,
      avgHr: avgHr,
      maxHr: maxHr,
      cadence: cadence,
      elevGain: Math.round(elevGain),
      calories: Number(raw.calories || Math.round(distKm * 65)),
      shoeId: raw.shoeId || null,
      source: raw.source || raw.provider || 'Runnergizer',
      splits: splits,
      estimatedSplits: estimatedSplits,
      raw: raw
    };
  }

  /* ============================================================================
   * 2. Core Objective Analysis Engine (5-Axis 100pt Scoring + Riegel + GAP)
   * ========================================================================== */

  function scoreToGrade(score) {
    if (score >= 92) return { grade: 'S', label: '마스터 폼', color: '#FC4C02', bg: 'rgba(252,76,2,0.14)' };
    if (score >= 83) return { grade: 'A', label: '탄탄한 주행', color: '#FF6B1A', bg: 'rgba(255,107,26,0.14)' };
    if (score >= 73) return { grade: 'B', label: '성장 가속 중', color: '#0EA5E9', bg: 'rgba(14,165,233,0.14)' };
    if (score >= 62) return { grade: 'C', label: '기초 보완기', color: '#F59E0B', bg: 'rgba(245,158,11,0.15)' };
    return { grade: 'D', label: '회복·리셋 권장', color: '#EF4444', bg: 'rgba(239,68,68,0.14)' };
  }

  function riegelPredict(dist1Km, time1Sec, dist2Km) {
    if (!dist1Km || !time1Sec || !dist2Km) return 0;
    return Math.round(time1Sec * Math.pow(dist2Km / dist1Km, 1.06));
  }

  /**
   * Adjusts a training run's time to an estimated race-effort equivalent
   * based on relative HR intensity (so an easy Zone 2 jog doesn't unrealistically
   * look like max-effort race pace).
   */
  function estimateRaceEquivalentSec(workout, profile, targetDistKm) {
    var baseSec = workout.durationSec;
    var hrPct = workout.avgHr && profile.estMaxHr ? (workout.avgHr / profile.estMaxHr) : 0.80;
    // Race effort for 10K-Half is typically ~86-90% max HR.
    // If runner ran easily at 72% HR, their true all-out pace for the same distance is ~10-13% faster.
    var effortFactor = 1.0;
    if (hrPct > 0.55 && hrPct < 0.87) {
      effortFactor = clamp(1 - (0.87 - hrPct) * 0.72, 0.85, 1.0);
    } else if (hrPct > 0.92) {
      effortFactor = 1.01;
    }
    var adjustedTime = Math.round(baseSec * effortFactor);
    return riegelPredict(Math.max(workout.distanceKm, 1), adjustedTime, targetDistKm);
  }

  function analyzeWorkout(rawWorkout, state) {
    var st = state || getRG().state || {};
    var profile = normalizeProfile(st.profile);
    var goal = normalizeGoal(st.primaryGoal);
    var w = normalizeWorkout(rawWorkout, 0);
    if (!w) return null;

    var splits = w.splits;
    var n = splits.length;
    var halfIdx = Math.max(1, Math.floor(n / 2));

    // ---- 1. PACE CONSISTENCY & NEGATIVE SPLIT (0~20) ----
    var paces = splits.map(function (s) { return s.paceSec; });
    var meanPace = paces.reduce(function (a, b) { return a + b; }, 0) / Math.max(1, n);
    var variance = paces.reduce(function (a, p) { return a + Math.pow(p - meanPace, 2); }, 0) / Math.max(1, n);
    var stdPace = Math.sqrt(variance);
    var cvPct = (stdPace / Math.max(1, meanPace)) * 100;

    var firstHalfSplits = splits.slice(0, halfIdx);
    var secondHalfSplits = splits.slice(halfIdx);
    if (secondHalfSplits.length === 0) secondHalfSplits = firstHalfSplits;

    var firstHalfPace = firstHalfSplits.reduce(function (a, s) { return a + s.paceSec; }, 0) / firstHalfSplits.length;
    var secondHalfPace = secondHalfSplits.reduce(function (a, s) { return a + s.paceSec; }, 0) / secondHalfSplits.length;
    // Negative delta means 2nd half was FASTER (Negative Split!)
    var splitDeltaSec = Math.round(secondHalfPace - firstHalfPace);

    var earlyCount = Math.max(1, Math.round(n * 0.25));
    var earlyPace = splits.slice(0, earlyCount).reduce(function (a, s) { return a + s.paceSec; }, 0) / earlyCount;
    var latePace = splits.slice(Math.max(0, n - earlyCount)).reduce(function (a, s) { return a + s.paceSec; }, 0) / earlyCount;
    var earlyOverpaceSec = Math.round(meanPace - earlyPace); // positive = started faster than avg
    var lateFadeSec = Math.round(latePace - firstHalfPace);  // positive = slowed down at the end

    var fastestSplit = splits.reduce(function (best, s) { return s.paceSec < best.paceSec ? s : best; }, splits[0]);
    var slowestSplit = splits.reduce(function (worst, s) { return s.paceSec > worst.paceSec ? s : worst; }, splits[0]);

    var paceConsistencyPts = cvPct <= 2.2 ? 14.5 :
                             cvPct <= 3.5 ? 13.0 :
                             cvPct <= 5.0 ? 11.0 :
                             cvPct <= 7.0 ? 8.5 :
                             cvPct <= 9.5 ? 6.5 : 4.5;
    var splitBonus = 0;
    var pacePattern = 'even';
    var paceTag = '안정적 이븐 페이스';
    if (splitDeltaSec <= -3 && cvPct <= 7.5) {
      splitBonus = 5.5;
      pacePattern = 'negative';
      paceTag = '완벽한 네거티브 스플릿';
    } else if (splitDeltaSec >= -2 && splitDeltaSec <= 3) {
      splitBonus = 4.2;
      pacePattern = 'even';
      paceTag = '안정적 이븐 페이스';
    } else if (splitDeltaSec > 3 && splitDeltaSec <= 10) {
      splitBonus = 1.8;
      pacePattern = 'mild_positive';
      paceTag = '후반 소폭 감속';
    } else if (splitDeltaSec > 10 || (earlyOverpaceSec >= 10 && lateFadeSec >= 12)) {
      splitBonus = -1.5;
      pacePattern = 'overpace_fade';
      paceTag = '초반 오버페이스·후반 실속';
    } else {
      splitBonus = 1.5;
      pacePattern = 'variable';
      paceTag = '구간 편차 다소 큼';
    }
    var paceScore = clamp(Math.round(paceConsistencyPts + splitBonus), 4, 20);

    // ---- 2. HEART RATE EFFICIENCY & CARDIAC DRIFT (0~20) ----
    var hasHr = w.avgHr > 0;
    var hrPct = hasHr ? Math.round((w.avgHr / profile.estMaxHr) * 100) : 78;
    var hrZone = hrPct < 65 ? 1 : hrPct < 75 ? 2 : hrPct < 84 ? 3 : hrPct < 91 ? 4 : 5;
    var driftPct = 0;
    if (hasHr && splits.length >= 2) {
      var h1Hr = firstHalfSplits.reduce(function (a, s) { return a + (s.hr || w.avgHr); }, 0) / firstHalfSplits.length;
      var h2Hr = secondHalfSplits.reduce(function (a, s) { return a + (s.hr || w.avgHr); }, 0) / secondHalfSplits.length;
      var ef1 = (1000 / Math.max(180, firstHalfPace)) / Math.max(80, h1Hr);
      var ef2 = (1000 / Math.max(180, secondHalfPace)) / Math.max(80, h2Hr);
      driftPct = ef1 > 0 ? Number((((ef1 - ef2) / ef1) * 100).toFixed(1)) : 0;
      driftPct = clamp(driftPct, -6, 18);
    } else {
      driftPct = 4.2;
    }

    var hrScore = 14;
    var hrTag = '심박 안정';
    if (!hasHr) {
      hrScore = 13;
      hrTag = '심박 데이터 미연동';
    } else {
      var driftPts = driftPct <= 3.0 ? 11.5 :
                     driftPct <= 5.0 ? 9.5 :
                     driftPct <= 6.5 ? 7.5 :
                     driftPct <= 9.0 ? 5.2 : 3.5;
      var zonePts = (hrPct >= 66 && hrPct <= 85) ? 8.5 :
                    (hrPct > 85 && hrPct <= 90) ? 7.0 :
                    (hrPct > 90) ? 4.8 : 6.8;
      hrScore = clamp(Math.round(driftPts + zonePts), 4, 20);
      if (driftPct > 6.0) hrTag = '심박 드리프트 +' + driftPct + '% 주의';
      else if (hrPct > 90) hrTag = '고심박 Zone 5 과부하';
      else if (driftPct <= 3.5) hrTag = '심폐 유산소 효율 최상';
      else hrTag = 'Zone ' + hrZone + ' 안정 주행';
    }

    // ---- 3. CADENCE & STRIDE MECHANICS (0~20) ----
    var hasCadence = w.cadence > 0;
    var cad = hasCadence ? w.cadence : 172;
    var speedMps = 1000 / Math.max(150, w.avgPaceSec);
    var strideCm = Math.round((speedMps / (cad / 60)) * 100);
    var strideHeightRatio = Number((strideCm / profile.height).toFixed(2));
    // Target cadence scales slightly with pace (faster = higher)
    var idealCad = w.avgPaceSec <= 270 ? 184 : w.avgPaceSec <= 320 ? 180 : 176;
    var cadDiff = Math.abs(cad - idealCad);

    var cadScore = 14;
    var cadTag = '양호한 회전수';
    if (!hasCadence) {
      cadScore = 13;
      cadTag = '케이던스 미측정';
    } else {
      if (cad >= 176 && cad <= 188) {
        cadScore = cadDiff <= 3 ? 20 : cadDiff <= 6 ? 18 : 17;
        cadTag = '탄탄한 고효율 케이던스';
      } else if (cad >= 170 && cad < 176) {
        cadScore = 15;
        cadTag = '무난함 (+4~6spm 여지)';
      } else if (cad >= 164 && cad < 170) {
        cadScore = 11;
        cadTag = '케이던스 170 미만 · 무릎 부담';
      } else if (cad < 164) {
        cadScore = 7;
        cadTag = '오버스트라이드 주의';
      } else {
        cadScore = 15;
        cadTag = '고회전 리듬 (' + cad + 'spm)';
      }
      if (cad < 170 && strideHeightRatio > 0.72) {
        cadScore = clamp(cadScore - 1, 5, 20);
      }
    }

    // ---- 4. ELEVATION & GAP RESILIENCE (0~20) ----
    var gainPerKm = w.elevGain / Math.max(0.5, w.distanceKm);
    var avgGradePct = (w.elevGain / Math.max(500, w.distanceKm * 1000)) * 100;
    // Grade Adjusted Pace (approx 13 sec/km faster equivalent per 1% average ascent)
    var gapSec = Math.max(180, Math.round(w.avgPaceSec - avgGradePct * 13));
    var gapSavedSec = Math.max(0, w.avgPaceSec - gapSec);

    var uphillSplits = splits.filter(function (s) { return s.elev >= 8; });
    var uphillPenaltyAvg = 0;
    if (uphillSplits.length > 0) {
      uphillPenaltyAvg = uphillSplits.reduce(function (a, s) {
        var expectedSlowdown = (s.elev / 10) * 13; // 10m climb/km ≈ 1% grade ≈ +13s
        var actualSlowdown = s.paceSec - meanPace;
        return a + (actualSlowdown - expectedSlowdown);
      }, 0) / uphillSplits.length;
    }

    var elevScore = 16;
    var elevTag = '평지 크루징 안정';
    if (gainPerKm < 4) {
      // Flat course: reward consistent cruising
      elevScore = cvPct <= 4.0 ? 17 : cvPct <= 6.5 ? 15 : 13;
      elevTag = '평지 코스 (GAP ' + formatPace(gapSec) + ')';
    } else {
      if (uphillPenaltyAvg <= 2) {
        elevScore = gainPerKm >= 10 ? 20 : 18;
        elevTag = '오르막 GAP 방어 탁월';
      } else if (uphillPenaltyAvg <= 8) {
        elevScore = 16;
        elevTag = '기복 코스 안정 대응';
      } else {
        elevScore = 11;
        elevTag = '업힐 페이스 급락 주의';
      }
    }

    // ---- 5. GOAL ALIGNMENT & RIEGEL PREDICTION (0~20) ----
    var allWorkouts = Array.isArray(st.workouts) && st.workouts.length
      ? st.workouts.map(normalizeWorkout).filter(Boolean)
      : [w];

    // Pick best physiological predictor across recent workouts (>= 3km) for Goal Prediction
    var predictedGoalSec = estimateRaceEquivalentSec(w, profile, goal.distanceKm);
    var bestRecentPred = predictedGoalSec;
    allWorkouts.slice(0, 8).forEach(function (rw) {
      if (rw.distanceKm >= 3) {
        var p = estimateRaceEquivalentSec(rw, profile, goal.distanceKm);
        if (p > 0 && p < bestRecentPred) bestRecentPred = p;
      }
    });
    // Blend current run (45%) + best recent indicator (55%) for realistic current fitness
    var blendedPredSec = Math.round(predictedGoalSec * 0.45 + bestRecentPred * 0.55);
    var gapToGoalSec = blendedPredSec - goal.targetSec; // negative = ahead of goal!
    var gapPct = (gapToGoalSec / Math.max(1, goal.targetSec)) * 100;

    var goalScore = 14;
    var goalTag = '목표 빌드업 중';
    if (gapPct <= 0) {
      goalScore = 19;
      goalTag = '목표 달성권 진입';
    } else if (gapPct <= 3.5) {
      goalScore = 17;
      goalTag = '목표 사정권 (' + formatDurationKr(gapToGoalSec) + ' 차)';
    } else if (gapPct <= 7.5) {
      goalScore = 14;
      goalTag = '유산소 빌드업 진행 중';
    } else if (gapPct <= 13) {
      goalScore = 11;
      goalTag = '목표 페이스 격차 축소 필요';
    } else {
      goalScore = 8;
      goalTag = '기초 체력 집중 구간';
    }
    // Bonus if workout distance/pace shows quality progression
    if (w.distanceKm >= Math.min(12, goal.distanceKm * 0.35) && gapPct <= 5) {
      goalScore = clamp(goalScore + 1, 6, 20);
    }

    var totalScore = clamp(paceScore + hrScore + cadScore + elevScore + goalScore, 0, 100);
    var gradeInfo = scoreToGrade(totalScore);

    var axes = [
      {
        key: 'pace',
        label: '페이스·스플릿',
        shortLabel: '페이스',
        score: paceScore,
        pct: Math.round((paceScore / 20) * 100),
        tag: paceTag,
        detail: (splitDeltaSec <= 0 ? '후반 ' + Math.abs(splitDeltaSec) + '초 단축' : '후반 +' + splitDeltaSec + '초 감속') +
                ' · 편차 ±' + Math.round(stdPace) + '초'
      },
      {
        key: 'hr',
        label: '심박·드리프트',
        shortLabel: '심박',
        score: hrScore,
        pct: Math.round((hrScore / 20) * 100),
        tag: hrTag,
        detail: hasHr
          ? ('평균 ' + w.avgHr + 'bpm (Zone ' + hrZone + ') · 드리프트 ' + (driftPct >= 0 ? '+' : '') + driftPct + '%')
          : '심박계 연동 시 드리프트 정밀 분석'
      },
      {
        key: 'cadence',
        label: '케이던스·보폭',
        shortLabel: '케이던스',
        score: cadScore,
        pct: Math.round((cadScore / 20) * 100),
        tag: cadTag,
        detail: hasCadence
          ? (cad + 'spm · 보폭 ' + strideCm + 'cm (신장비 ' + strideHeightRatio + ')')
          : '워치 연동 시 케이던스·보폭 자동 측정'
      },
      {
        key: 'elevation',
        label: '고도(GAP) 대응',
        shortLabel: '고도GAP',
        score: elevScore,
        pct: Math.round((elevScore / 20) * 100),
        tag: elevTag,
        detail: '상승 +' + w.elevGain + 'm · GAP ' + formatPace(gapSec) + (gapSavedSec > 0 ? ' (-' + gapSavedSec + '초 보정)' : '')
      },
      {
        key: 'goal',
        label: '목표 달성도',
        shortLabel: '목표적합',
        score: goalScore,
        pct: Math.round((goalScore / 20) * 100),
        tag: goalTag,
        detail: goal.distanceLabel + ' 목표 ' + formatPace(goal.targetPaceSec) + ' · 예상 ' + formatDuration(blendedPredSec)
      }
    ];

    // Identify strongest and weakest axis
    var sortedAxes = axes.slice().sort(function (a, b) { return b.score - a.score; });
    var strongestAxis = sortedAxes[0];
    var weakestAxis = sortedAxes[sortedAxes.length - 1];

    // Weekly load & condition check
    var nowMs = Date.now();
    var recent7d = allWorkouts.filter(function (rw) {
      var t = new Date(rw.date).getTime();
      return !isNaN(t) && (nowMs - t) <= 7 * 86400000 && (nowMs - t) >= -86400000;
    });
    var weekKm = Number(recent7d.reduce(function (a, rw) { return a + rw.distanceKm; }, 0).toFixed(1));
    var weekRuns = recent7d.length;
    var condition = { status: '양호 · 훈련 적기', color: '#10B981', pct: 82, note: '최근 7일 ' + weekRuns + '회 · ' + weekKm + 'km 누적' };
    if (hrPct >= 90 || driftPct >= 8 || weekKm >= 75) {
      condition = { status: '피로 누적 · 회복 우선', color: '#F59E0B', pct: 58, note: '심박 부하·주간 볼륨(' + weekKm + 'km)이 높아 하루 가벼운 회복 필요' };
    } else if (totalScore >= 86 && driftPct <= 4.5) {
      condition = { status: '최상 · 레이스 폼', color: '#FC4C02', pct: 94, note: '심폐 회복력과 페이스 탄력이 모두 올라온 상태' };
    } else if (weekRuns <= 1) {
      condition = { status: '시동 거는 중', color: '#0EA5E9', pct: 74, note: '최근 7일 ' + weekKm + 'km · 리듬을 깨우기 좋은 시점' };
    }

    var result = {
      workout: w,
      profile: profile,
      goal: goal,
      totalScore: totalScore,
      grade: gradeInfo,
      axes: axes,
      strongestAxis: strongestAxis,
      weakestAxis: weakestAxis,
      metrics: {
        stdPace: Math.round(stdPace),
        cvPct: Number(cvPct.toFixed(1)),
        firstHalfPace: Math.round(firstHalfPace),
        secondHalfPace: Math.round(secondHalfPace),
        splitDeltaSec: splitDeltaSec,
        earlyOverpaceSec: earlyOverpaceSec,
        lateFadeSec: lateFadeSec,
        pacePattern: pacePattern,
        fastestSplit: fastestSplit,
        slowestSplit: slowestSplit,
        hrPct: hrPct,
        hrZone: hrZone,
        driftPct: driftPct,
        cadence: cad,
        hasCadence: hasCadence,
        hasHr: hasHr,
        strideCm: strideCm,
        strideHeightRatio: strideHeightRatio,
        gapSec: gapSec,
        gapSavedSec: gapSavedSec,
        gainPerKm: Number(gainPerKm.toFixed(1)),
        predictedGoalSec: blendedPredSec,
        gapToGoalSec: gapToGoalSec,
        weekKm: weekKm,
        weekRuns: weekRuns
      },
      condition: condition
    };

    result.briefing = buildCoachBriefing(result);
    return result;
  }

  /* ============================================================================
   * 3. Human-Like Marathon Coach Briefing Generator
   *    Zero robotic clichés. Specific numbers + candid advice + concrete drill.
   * ========================================================================== */

  function buildCoachBriefing(an) {
    var w = an.workout;
    var m = an.metrics;
    var g = an.goal;
    var p = an.profile;
    var easyLow = formatPace(Math.max(w.avgPaceSec + 25, g.targetPaceSec + 35));
    var easyHigh = formatPace(Math.max(w.avgPaceSec + 42, g.targetPaceSec + 55));
    var rpPace = formatPace(g.targetPaceSec);
    var ltPace = formatPace(Math.max(210, g.targetPaceSec - 15));

    // ---- 1) One-liner Headline (for Home & Hero) ----
    var headline = '';
    if (m.pacePattern === 'negative') {
      headline = '후반에 ' + Math.abs(m.splitDeltaSec) + '초 끌어올린 깔끔한 네거티브! 체력 안배 감각이 올라왔어요.';
    } else if (m.pacePattern === 'overpace_fade') {
      headline = '초반 ' + m.earlyOverpaceSec + '초 과속 여파가 후반에 왔어요. 첫 2km만 참아도 기록이 확 달라져요.';
    } else if (m.hasHr && m.driftPct > 6.0) {
      headline = '심박 드리프트가 +' + m.driftPct + '%까지 뛰었어요. 지금은 속도보다 유산소 지구력 바닥을 다질 때예요.';
    } else if (m.hasCadence && m.cadence < 170) {
      headline = '케이던스 ' + m.cadence + 'spm으로 보폭이 살짝 길어요. 발 구름만 6회 올려도 무릎이 훨씬 편해져요.';
    } else if (an.totalScore >= 88) {
      headline = w.distanceKm + 'km를 ' + formatPace(w.avgPaceSec) + '로 흔들림 없이 밀어냈네요. 실전 감각이 단단해요.';
    } else {
      headline = w.distanceKm + 'km 완주! 평균 ' + formatPace(w.avgPaceSec) + ' 흐름은 좋은데, ' + an.weakestAxis.shortLabel + '만 잡으면 한 단계 더 올라가요.';
    }

    // ---- 2) Card 1: Strength (잘한 점) ----
    var strengthTitle = '';
    var strengthBody = '';
    var strengthChip = '';
    if (m.pacePattern === 'negative') {
      strengthTitle = '후반에 더 빨라진 네거티브 스플릿';
      strengthBody = '전반 ' + formatPace(m.firstHalfPace) + '에서 후반 ' + formatPace(m.secondHalfPace) + '로 ' + Math.abs(m.splitDeltaSec) + '초 당겼어요. ' + m.fastestSplit.km + 'km 구간(' + formatPace(m.fastestSplit.paceSec) + ') 킥이 살아있네요.';
      strengthChip = '후반 -' + Math.abs(m.splitDeltaSec) + '초/km';
    } else if (m.hasHr && m.driftPct <= 3.5 && m.hrPct <= 84) {
      strengthTitle = '심폐 엔진 효율이 아주 단단해요';
      strengthBody = '평균 ' + w.avgHr + 'bpm(Zone ' + m.hrZone + ')에 드리프트가 +' + m.driftPct + '%뿐이에요. 후반까지 심장이 여유를 잃지 않았다는 확실한 증거예요.';
      strengthChip = '드리프트 +' + m.driftPct + '%';
    } else if (m.hasCadence && m.cadence >= 176 && m.cadence <= 188) {
      strengthTitle = '부상 적은 고효율 리듬 유지';
      strengthBody = '평균 ' + m.cadence + 'spm, 보폭 ' + m.strideCm + 'cm로 지면 접촉이 경쾌해요. 후반 피로가 와도 폼이 무너지지 않는 좋은 습관이에요.';
      strengthChip = m.cadence + ' spm';
    } else if (m.gainPerKm >= 7 && an.axes[3].score >= 16) {
      strengthTitle = '오르막에서도 페이스를 안 놓쳤어요';
      strengthBody = '누적 상승 +' + w.elevGain + 'm 코스를 GAP ' + formatPace(m.gapSec) + ' 수준으로 버텨냈어요. 평지 대회 가면 체감 페이스가 훨씬 가벼워질 거예요.';
      strengthChip = 'GAP ' + formatPace(m.gapSec);
    } else {
      strengthTitle = '기복 적은 꾸준한 페이스 컨트롤';
      strengthBody = w.distanceKm + 'km 동안 구간 편차가 ±' + m.stdPace + '초로 안정적이에요. 자기 리듬을 알고 뛸 줄 아는 러너의 기록이에요.';
      strengthChip = '편차 ±' + m.stdPace + '초';
    }

    // ---- 3) Card 2: Candid Critique (솔직한 쓴소리) ----
    var critiqueTitle = '';
    var critiqueBody = '';
    var critiqueChip = '';
    var priorityTask = '';

    if (m.pacePattern === 'overpace_fade') {
      critiqueTitle = '초반 오버페이스 후 후반 실속';
      critiqueBody = '앞 구간을 평균보다 ' + m.earlyOverpaceSec + '초 빨리 밟아서 후반에 +' + m.splitDeltaSec + '초 밀렸어요. ' + m.slowestSplit.km + 'km(' + formatPace(m.slowestSplit.paceSec) + ')에서 다리가 무거워졌죠?';
      critiqueChip = '후반 +' + m.splitDeltaSec + '초';
      priorityTask = '첫 2km 목표 페이스보다 10초 천천히 출발하는 워밍업 습관';
    } else if (m.hasHr && m.driftPct > 6.0) {
      critiqueTitle = '심박 드리프트 6% 선 초과';
      critiqueBody = '페이스는 비슷한데 후반 심박이 +' + m.driftPct + '% 치솟았어요. 수분 부족이거나 현재 속도 대비 유산소 지구력이 아직 살짝 부족하다는 신호예요.';
      critiqueChip = '드리프트 +' + m.driftPct + '%';
      priorityTask = 'Zone 2(' + Math.round(p.estMaxHr * 0.68) + '~' + Math.round(p.estMaxHr * 0.76) + 'bpm) 저심박 유산소 주행으로 심박 드리프트 5% 이하 낮추기';
    } else if (m.hasCadence && m.cadence < 170) {
      critiqueTitle = '케이던스 170 미만 · 무릎 충격 주의';
      critiqueBody = '평균 ' + m.cadence + 'spm에 보폭 ' + m.strideCm + 'cm는 살짝 쿵쿵 찍는 패턴이에요. 장거리로 갈수록 무릎·정강이에 피로가 빨리 쌓일 수 있어요.';
      critiqueChip = m.cadence + ' spm';
      priorityTask = '보폭을 3~4cm 줄이고 발 회전수를 176spm 이상으로 끌어올리기';
    } else if (m.hasHr && m.hrPct > 89) {
      critiqueTitle = '훈련 강도가 너무 높았어요';
      critiqueBody = '최대심박의 ' + m.hrPct + '%(' + w.avgHr + 'bpm)로 계속 밀어붙였네요. 매번 이렇게 뛰면 실력보다 피로가 먼저 쌓여요. 강약 조절이 필요해요.';
      critiqueChip = '심박 ' + m.hrPct + '%';
      priorityTask = '주간 훈련의 80%를 대화 가능한 이지 페이스로 묶어 회복력 확보';
    } else if (m.gapToGoalSec > 180) {
      critiqueTitle = '목표 대회까지 아직 페이스 격차 존재';
      critiqueBody = g.name + ' 목표(' + formatDuration(g.targetSec) + ')까지 현재 기준 약 ' + formatDurationKr(m.gapToGoalSec) + ' 차이가 나요. 조깅만으로는 이 벽을 못 넘어요.';
      critiqueChip = '+' + formatDurationKr(m.gapToGoalSec);
      priorityTask = '주 1회 역치 템포런(' + ltPace + ')으로 젖산 한계 끌어올리기';
    } else {
      critiqueTitle = '좋지만 한 단계 더 밀어붙일 포인트';
      critiqueBody = '큰 구멍은 없어요. 다만 ' + an.weakestAxis.label + '(' + an.weakestAxis.score + '/20)이 상대적으로 제일 낮아요. 여기 2~3점만 올려도 바로 S등급이에요.';
      critiqueChip = an.weakestAxis.shortLabel + ' ' + an.weakestAxis.score + '/20';
      priorityTask = g.distanceLabel + ' 목표 페이스(' + rpPace + ') 지속 주행 거리 점진 확장';
    }

    // ---- 4) Card 3: Concrete Next Prescription (다음 훈련 처방) ----
    var rxTitle = '';
    var rxBody = '';
    var rxChip = '';

    if (m.hasHr && (m.driftPct > 6.0 || m.hrPct > 89)) {
      var z2Cap = Math.round(p.estMaxHr * 0.76);
      rxTitle = 'Zone 2 이지런 7km + 스트라이드';
      rxBody = easyLow + '~' + easyHigh + ' 페이스로 심박 ' + z2Cap + 'bpm 이하를 꼭 지키며 7km 뛰세요. 끝나고 80m 가벼운 질주 4회로 다리 탄력만 깨워주세요.';
      rxChip = '심박 ≤ ' + z2Cap + 'bpm';
    } else if (m.hasCadence && m.cadence < 170) {
      var targetCad = Math.min(180, m.cadence + 6);
      rxTitle = '케이던스 교정 조깅 6km';
      rxBody = '보폭을 살짝 줄이고 ' + targetCad + 'bpm 메트로놈에 맞춰 6km 달려보세요. 발을 몸 아래에 툭툭 놓는 느낌에 집중하면 무릎 부담이 확 줄어요.';
      rxChip = '목표 ' + targetCad + 'spm';
    } else if (m.pacePattern === 'overpace_fade') {
      rxTitle = '프로그레션(빌드업) 런 8km';
      rxBody = '첫 3km는 ' + easyLow + '로 꾹 참고, 중간 3km는 ' + formatPace(w.avgPaceSec) + ', 마지막 2km만 ' + rpPace + '로 올려 마무리하세요. 후반 힘을 남기는 연습이에요.';
      rxChip = '빌드업 3-3-2km';
    } else if (g.dDay !== null && g.dDay >= 0 && g.dDay <= 10) {
      rxTitle = '테이퍼링 셰이크아웃 5km';
      rxBody = '대회 D-' + g.dDay + '! 무리해서 실력 올릴 시기는 지났어요. ' + easyLow + '로 4km 풀고 마지막 1km만 레이스 페이스(' + rpPace + ') 감각 체크하고 끝내세요.';
      rxChip = 'D-' + g.dDay + ' 컨디셔닝';
    } else {
      rxTitle = '크루즈 템포 2km × 3세트';
      rxBody = '워밍업 2km 후 ' + ltPace + ' 페이스로 2km씩 3번(사이 2분 조깅 휴식) 밀어보세요. 목표 페이스(' + rpPace + ')가 훨씬 편하게 느껴지기 시작해요.';
      rxChip = '템포 ' + ltPace;
    }

    return {
      headline: headline,
      priorityTask: priorityTask,
      strength: { title: strengthTitle, body: strengthBody, chip: strengthChip },
      critique: { title: critiqueTitle, body: critiqueBody, chip: critiqueChip },
      prescription: { title: rxTitle, body: rxBody, chip: rxChip }
    };
  }

  /* ============================================================================
   * 4. Interactive Coach Q&A Engine (Data-Grounded Conversational Answers)
   * ========================================================================== */

  var QUICK_CHIPS = [
    '오늘 페이스 어땠어?',
    '무릎이 살짝 뻐근해',
    '다음 대회 전략 짜줘',
    '살 빼면 기록 얼마나 줄어?',
    '심박이 너무 높게 나와',
    '내일 뭐 뛰면 좋을까?'
  ];

  function answerCoachQuestion(rawQuestion, an) {
    var q = (rawQuestion || '').trim();
    if (!q) return '궁금한 걸 편하게 물어보세요. 페이스, 통증, 대회 전략, 체중 관리 뭐든 내 기록 보고 바로 답해드릴게요.';

    var low = q.toLowerCase();
    var w = an.workout;
    var m = an.metrics;
    var p = an.profile;
    var g = an.goal;
    var st = getRG().state || {};
    var shoes = Array.isArray(st.shoes) ? st.shoes : [];
    var activeShoe = shoes.find(function (s) { return s.id === w.shoeId; }) || shoes[0];

    // 1. Knee / Pain / Injury (highest priority)
    if (/무릎|뻐근|아파|통증|정강이|발목|아킬레스|족저|부상|허리|종아리/.test(low)) {
      var causeHints = [];
      if (m.hasCadence && m.cadence < 172) {
        causeHints.push('오늘 케이던스가 ' + m.cadence + 'spm으로 살짝 낮아 착지 충격이 무릎에 갔을 가능성이 커요');
      }
      if (activeShoe) {
        var mile = Number(activeShoe.currentMileage || activeShoe.mileage || 0);
        var maxM = Number(activeShoe.maxMileage || activeShoe.defaultLife || 600);
        if (mile / maxM >= 0.8) {
          causeHints.push('신고 있는 ' + (activeShoe.model || '러닝화') + ' 마일리지가 ' + Math.round(mile) + 'km라 쿠션이 꽤 빠졌어요');
        }
      }
      if (m.weekKm >= 45) {
        causeHints.push('최근 7일 ' + m.weekKm + 'km로 주간 누적 피로도 있어요');
      }
      var hintText = causeHints.length ? '데이터를 보니 ' + causeHints.join(', ') + '.' : '큰 과부하 패턴은 없지만 미세 피로가 쌓였을 수 있어요.';
      return '뻐근할 땐 절대 참고 뛰면 안 돼요! ' + hintText + '\n' +
        '① 내일은 러닝 쉬고 15분 냉찜질 + 허벅지 앞·엉덩이 폼롤링 해주세요.\n' +
        '② 걸을 때도 찌릿하면 3~4일 완전 휴식, 뻐근함만 남으면 복귀 첫날은 4km 가벼운 조깅 + 케이던스 176+ 짧게 밟기로 체크하세요.';
    }

    // 2. Weight loss & race time impact (check before generic "기록")
    if (/살|체중|몸무게|다이어트|감량|키로|kg/.test(low)) {
      var gainPerKgSecKm = 2.4; // ~2~3 sec/km per 1kg body weight
      var save2kgDist = Math.round(gainPerKgSecKm * 2 * g.distanceKm);
      var save3kgDist = Math.round(gainPerKgSecKm * 3 * g.distanceKm);
      var bmiComment = p.bmi < 20.5
        ? '지금 체중 ' + p.weight + 'kg (BMI ' + p.bmi + ')이면 이미 아주 날씬한 편이에요! 여기서 더 빼면 근손실로 오히려 후반에 퍼지니까 감량 대신 근력·보급에 집중하세요.'
        : p.bmi <= 23.5
          ? '현재 ' + p.weight + 'kg (BMI ' + p.bmi + ')으로 균형이 좋아요. 무리한 절식 말고 야식만 줄여 2kg 정도 가벼워지면 딱 이상적이에요.'
          : '현재 ' + p.weight + 'kg (BMI ' + p.bmi + ') 기준, 주 3~4회 Zone 2 유산소와 식단으로 2~3kg만 덜어내도 관절 부담과 기록이 동시에 확 좋아져요.';
      return '러닝 생리학상 체중 1kg이 줄면 보통 1km당 2~3초 빨라져요.\n' +
        g.distanceLabel + ' 기준 2kg 감량 시 약 ' + formatDurationKr(save2kgDist) + ', 3kg 감량 시 약 ' + formatDurationKr(save3kgDist) + ' 단축 효과!\n' +
        bmiComment;
    }

    // 3. Race Strategy
    if (/전략|대회|마라톤|레이스|완주|서브|d-?day|목표/.test(low)) {
      var rp = g.targetPaceSec;
      var dStr = g.dDay !== null ? ('D-' + Math.max(0, g.dDay)) : '목표 대회';
      var warn = m.pacePattern === 'overpace_fade'
        ? '특히 평소 초반 오버페이스 경향이 있으니 출발 총소리 나도 절대 흥분 금지!'
        : '후반 집중력이 좋으니 중반까지만 힘을 아끼면 후반에 추월하는 재미가 클 거예요.';
      if (g.distanceKm >= 40) {
        return g.name + ' (' + dStr + ', 목표 ' + formatDuration(g.targetSec) + ' · 평균 ' + formatPace(rp) + ') 4단계 전략이에요:\n' +
          '• 0~5km: ' + formatPace(rp + 8) + ' (워밍업, 남들 지나가도 무시!)\n' +
          '• 5~25km: ' + formatPace(rp) + ' (크루즈 모드, 30분마다 에너지젤+물)\n' +
          '• 25~35km: ' + formatPace(rp - 2) + ' (케이던스 유지, 보폭 줄이지 않기)\n' +
          '• 35~42.2km: ' + formatPace(rp - 5) + ' (남은 에너지 전부 해방!)\n' + warn;
      }
      return g.name + ' (' + dStr + ', ' + g.distanceLabel + ' 목표 ' + formatDuration(g.targetSec) + ') 전략이에요:\n' +
        '• 초반 25%: ' + formatPace(rp + 6) + '로 호흡부터 안정시키기\n' +
        '• 중반 50%: ' + formatPace(rp) + '로 시계처럼 일정하게 순항\n' +
        '• 후반 25%: ' + formatPace(rp - 6) + '로 팔치기 높여 스퍼트!\n' + warn;
    }

    // 4. Heart rate / Drift / Breathing
    if (/심박|맥박|드리프트|존|zone|숨|호흡/.test(low)) {
      var z2Low = Math.round(p.estMaxHr * 0.68);
      var z2High = Math.round(p.estMaxHr * 0.76);
      return p.nickname + '님 추정 최대심박은 ' + p.estMaxHr + 'bpm이에요. 오늘 평균 ' + (w.avgHr || '--') + 'bpm(최대의 ' + m.hrPct + '%, Zone ' + m.hrZone + '), 드리프트는 +' + m.driftPct + '%였어요.\n' +
        '심박이 높게 뜬다고 걱정 마세요—수면·카페인·기온만 달라져도 +8bpm은 쉽게 튀어요. ' +
        '당분간 조깅 날엔 속도계 보지 말고 ' + z2Low + '~' + z2High + 'bpm(코·입 편하게 2-2 호흡) 안에 묶어두면 3주 뒤 같은 페이스에서 심박이 뚝 떨어져 있을 거예요.';
    }

    // 5. Cadence / Form
    if (/케이던스|보폭|자세|폼|착지|피치/.test(low)) {
      return '오늘 케이던스 ' + (m.hasCadence ? m.cadence + 'spm' : '미측정') + ', 보폭 ' + m.strideCm + 'cm(신장 대비 ' + m.strideHeightRatio + ')예요.\n' +
        (m.cadence < 174
          ? '발을 앞으로 뻗어 뒤꿈치로 브레이크 밟지 말고, 골반 바로 아래에 톡톡 떨어뜨린다는 느낌으로 회전수만 +5spm 올려보세요. 팔을 90도로 접어 뒤로 빠르게 당기면 다리는 저절로 따라와요.'
          : '지금 회전수(' + m.cadence + 'spm)가 아주 좋아요! 여기서 속도를 더 내려면 상체를 발목부터 살짝만 앞으로 기울여 보폭이 자연스럽게 열리게 해주세요.');
    }

    // 6. Shoes
    if (/신발|러닝화|카본|쿠션|교체|마일리지/.test(low)) {
      if (activeShoe) {
        var curM = Math.round(Number(activeShoe.currentMileage || activeShoe.mileage || 0));
        var maxLife = Math.round(Number(activeShoe.maxMileage || activeShoe.defaultLife || 600));
        var left = Math.max(0, maxLife - curM);
        return '최근 착용 신발은 ' + (activeShoe.brand ? activeShoe.brand + ' ' : '') + (activeShoe.model || '내 러닝화') + ' (' + curM + '/' + maxLife + 'km, 잔여 ' + left + 'km)예요.\n' +
          (left < 100 ? '쿠션 수명이 거의 다 됐어요! 장거리 전에 새 데일리화를 로테이션으로 들이는 걸 추천해요.' : '아직 쿠션 탄력이 넉넉해요. 템포/레이스 날과 데일리 조깅 날 신발을 번갈아 신으면 수명이 훨씬 오래가요.');
      }
      return '아직 등록된 신발이 없네요! 하단 [신발·더보기] 탭에서 신발을 등록해 두면 마일리지와 부상 위험까지 같이 챙겨드릴게요.';
    }

    // 7. Nutrition / Hydration / Weather
    if (/보급|젤|에너지|물|식단|카보|더위|추위|비|날씨/.test(low)) {
      return '60분 넘는 장거리나 하프 이상 대회에선 목마르기 전에 마셔야 해요.\n' +
        '• 45분 이상 러닝: 20~25분마다 물 한 모금\n' +
        '• 하프/풀 대회: 30~35분마다 탄수화물 젤 1포(카페인 젤은 후반 25km 이후 추천)\n' +
        '• 대회 3일 전부터는 밥·파스타 등 탄수화물 비중을 65~70%로 채워두면 30km 벽이 훨씬 부드러워져요.';
    }

    // 8. Tomorrow's workout / Recovery / Plan
    if (/내일|뭐 뛸|훈련|휴식|쉬|인터벌|템포|lsd|조깅|추천/.test(low)) {
      return '오늘 기록(' + an.totalScore + '점 · ' + an.condition.status + ') 기준으로 내일 추천은 이거예요:\n' +
        '👉 ' + an.briefing.prescription.title + ' — ' + an.briefing.prescription.body;
    }

    // 9. Pace / Split check
    if (/페이스|스플릿|속도|어땠|기록|분석/.test(low)) {
      var splitLine = m.splitDeltaSec <= -3
        ? '전반(' + formatPace(m.firstHalfPace) + ')보다 후반(' + formatPace(m.secondHalfPace) + ')을 ' + Math.abs(m.splitDeltaSec) + '초 당긴 교과서 같은 네거티브예요.'
        : m.splitDeltaSec > 8
          ? '초반을 ' + formatPace(m.firstHalfPace) + '로 조금 세게 열어서 후반이 +' + m.splitDeltaSec + '초 밀렸어요.'
          : '전반 ' + formatPace(m.firstHalfPace) + ', 후반 ' + formatPace(m.secondHalfPace) + '로 아주 고르게 잘 유지했어요.';
      return '오늘 ' + w.distanceKm + 'km 평균 ' + formatPace(w.avgPaceSec) + ' (페이스 점수 ' + an.axes[0].score + '/20)!\n' +
        splitLine + ' 제일 빠른 구간은 ' + m.fastestSplit.km + 'km(' + formatPace(m.fastestSplit.paceSec) + '), 가장 힘들었던 구간은 ' + m.slowestSplit.km + 'km(' + formatPace(m.slowestSplit.paceSec) + ')였네요. ' +
        (m.pacePattern === 'overpace_fade' ? '다음엔 첫 2km만 10초 아껴보세요!' : '이 감각 그대로 가져가면 좋아요.');
    }

    // 10. Grounded fallback
    return p.nickname + '님, 오늘 ' + w.distanceKm + 'km(' + formatPace(w.avgPaceSec) + ', 종합 ' + an.totalScore + '점) 데이터 기준으로 보면 ' +
      '가장 먼저 챙길 포인트는 「' + an.weakestAxis.label + '」(' + an.weakestAxis.tag + ')이에요.\n' +
      '추천 액션: ' + an.briefing.prescription.title + ' (' + an.briefing.prescription.chip + ').\n' +
      '더 구체적으로 알고 싶으면 "오늘 페이스 어땠어?", "다음 대회 전략 짜줘", "무릎이 뻐근해"처럼 편하게 물어보세요!';
  }

  /* ============================================================================
   * 5. SVG Visualizers (Score Donut, 5-Axis Radar, 1km Pace+HR Combo Chart)
   * ========================================================================== */

  function renderScoreDonutSvg(score, gradeInfo, size) {
    var s = size || 112;
    var r = (s - 16) / 2;
    var c = 2 * Math.PI * r;
    var dash = c * (clamp(score, 0, 100) / 100);
    var cx = s / 2;
    var cy = s / 2;
    return '' +
      '<svg class="rgc-donut" width="' + s + '" height="' + s + '" viewBox="0 0 ' + s + ' ' + s + '" aria-label="AI 종합 점수 ' + score + '점">' +
        '<defs>' +
          '<linearGradient id="rgcScoreGrad" x1="0%" y1="0%" x2="100%" y2="100%">' +
            '<stop offset="0%" stop-color="#FC4C02"/>' +
            '<stop offset="100%" stop-color="#FF9A3C"/>' +
          '</linearGradient>' +
        '</defs>' +
        '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="rgba(252,76,2,0.13)" stroke-width="10"/>' +
        '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="url(#rgcScoreGrad)" stroke-width="10" stroke-linecap="round"' +
          ' stroke-dasharray="' + dash.toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')"/>' +
        '<text x="' + cx + '" y="' + (cy - 2) + '" text-anchor="middle" class="rgc-donut-num">' + score + '</text>' +
        '<text x="' + cx + '" y="' + (cy + 16) + '" text-anchor="middle" class="rgc-donut-sub">/ 100 · ' + gradeInfo.grade + '</text>' +
      '</svg>';
  }

  function renderRadarSvg(axes) {
    var size = 236;
    var cx = size / 2;
    var cy = size / 2 + 4;
    var maxR = 76;
    var count = axes.length;

    function pt(idx, ratio) {
      var angle = -Math.PI / 2 + (idx * 2 * Math.PI) / count;
      return {
        x: cx + Math.cos(angle) * maxR * ratio,
        y: cy + Math.sin(angle) * maxR * ratio
      };
    }

    var rings = [0.25, 0.5, 0.75, 1.0].map(function (r) {
      var pts = axes.map(function (_, i) {
        var p = pt(i, r);
        return p.x.toFixed(1) + ',' + p.y.toFixed(1);
      }).join(' ');
      return '<polygon points="' + pts + '" fill="none" stroke="rgba(148,163,184,0.22)" stroke-width="1"/>';
    }).join('');

    var spokes = axes.map(function (_, i) {
      var p = pt(i, 1);
      return '<line x1="' + cx + '" y1="' + cy + '" x2="' + p.x.toFixed(1) + '" y2="' + p.y.toFixed(1) + '" stroke="rgba(148,163,184,0.22)" stroke-width="1"/>';
    }).join('');

    var dataPts = axes.map(function (ax, i) {
      var p = pt(i, clamp(ax.pct / 100, 0.15, 1));
      return p.x.toFixed(1) + ',' + p.y.toFixed(1);
    }).join(' ');

    var dots = axes.map(function (ax, i) {
      var p = pt(i, clamp(ax.pct / 100, 0.15, 1));
      return '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="4" fill="#FC4C02" stroke="#FFFFFF" stroke-width="1.8"/>';
    }).join('');

    var labels = axes.map(function (ax, i) {
      var p = pt(i, 1.27);
      var anchor = Math.abs(p.x - cx) < 10 ? 'middle' : (p.x > cx ? 'start' : 'end');
      var dy = p.y < cy - 30 ? -2 : (p.y > cy + 40 ? 6 : 2);
      return '<text x="' + p.x.toFixed(1) + '" y="' + (p.y + dy).toFixed(1) + '" text-anchor="' + anchor + '" class="rgc-radar-lbl">' +
        escapeHtml(ax.shortLabel) + ' <tspan class="rgc-radar-val">' + ax.score + '</tspan></text>';
    }).join('');

    return '' +
      '<svg class="rgc-radar-svg" viewBox="0 0 ' + size + ' ' + size + '" aria-label="5대 러닝 지표 레이더 차트">' +
        rings + spokes +
        '<polygon points="' + dataPts + '" fill="rgba(252,76,2,0.20)" stroke="#FC4C02" stroke-width="2.2" stroke-linejoin="round"/>' +
        dots + labels +
      '</svg>';
  }

  function renderSplitChartSvg(splits, avgPaceSec, selectedIdx) {
    if (!splits || !splits.length) return '';
    var W = 340;
    var H = 168;
    var padL = 12;
    var padR = 12;
    var padT = 22;
    var padB = 26;
    var chartW = W - padL - padR;
    var chartH = H - padT - padB;

    var paces = splits.map(function (s) { return s.paceSec; });
    var minPace = Math.min.apply(null, paces); // fastest
    var maxPace = Math.max.apply(null, paces); // slowest
    var paceRange = Math.max(18, maxPace - minPace);

    var hrs = splits.map(function (s) { return s.hr || 0; });
    var hasHr = hrs.some(function (h) { return h > 0; });
    var minHr = hasHr ? Math.min.apply(null, hrs.filter(function (h) { return h > 0; })) : 130;
    var maxHr = hasHr ? Math.max.apply(null, hrs) : 175;
    var hrRange = Math.max(12, maxHr - minHr);

    var n = splits.length;
    var gap = n > 15 ? 2 : 5;
    var barW = Math.max(6, (chartW - gap * (n - 1)) / n);

    var bars = '';
    var hrPoints = [];
    var hrDots = '';
    var xLabels = '';

    splits.forEach(function (sp, i) {
      var x = padL + i * (barW + gap);
      // Faster pace (lower sec) => TALLER bar
      var normPace = 1 - ((sp.paceSec - (minPace - paceRange * 0.25)) / (paceRange * 1.45));
      var bh = clamp(normPace, 0.22, 0.96) * chartH;
      var y = padT + (chartH - bh);

      var isFastest = sp.paceSec === minPace;
      var isSelected = selectedIdx === i;
      var fill = isSelected ? '#111827' : isFastest ? '#FC4C02' : 'rgba(252,76,2,0.34)';

      bars += '<rect class="rgc-split-bar" data-split-idx="' + i + '" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) +
        '" width="' + barW.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="' + Math.min(5, barW / 2).toFixed(1) +
        '" fill="' + fill + '" style="cursor:pointer;"/>';

      if (hasHr && sp.hr > 0) {
        var cx = x + barW / 2;
        var normHr = (sp.hr - (minHr - hrRange * 0.2)) / (hrRange * 1.4);
        var hy = padT + chartH - clamp(normHr, 0.12, 0.94) * chartH;
        hrPoints.push(cx.toFixed(1) + ',' + hy.toFixed(1));
        hrDots += '<circle cx="' + cx.toFixed(1) + '" cy="' + hy.toFixed(1) + '" r="' + (isSelected ? 4.5 : 3) +
          '" fill="#FF2E5B" stroke="#FFFFFF" stroke-width="1.4" pointer-events="none"/>';
      }

      var showLbl = n <= 12 || i === 0 || i === n - 1 || (i + 1) % Math.ceil(n / 8) === 0;
      if (showLbl) {
        xLabels += '<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (H - 7) + '" text-anchor="middle" class="rgc-chart-xlbl">' + sp.km + 'K</text>';
      }
    });

    // Average pace horizontal guide line
    var avgNorm = 1 - ((avgPaceSec - (minPace - paceRange * 0.25)) / (paceRange * 1.45));
    var avgY = padT + chartH - clamp(avgNorm, 0.2, 0.9) * chartH;
    var avgLine = '<line x1="' + padL + '" y1="' + avgY.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + avgY.toFixed(1) +
      '" stroke="rgba(252,76,2,0.55)" stroke-width="1.1" stroke-dasharray="4 3"/>' +
      '<text x="' + (W - padR) + '" y="' + (avgY - 4).toFixed(1) + '" text-anchor="end" class="rgc-chart-avg">평균 ' + formatPace(avgPaceSec) + '</text>';

    var hrLine = hrPoints.length > 1
      ? '<polyline points="' + hrPoints.join(' ') + '" fill="none" stroke="#FF2E5B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"/>'
      : '';

    return '' +
      '<svg class="rgc-split-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet">' +
        bars + avgLine + hrLine + hrDots + xLabels +
      '</svg>';
  }

  /* ============================================================================
   * 6. Scoped Styles (Harmonized with Strava Orange Theme)
   * ========================================================================== */

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var css = '' +
      '.rgc-wrap{font-family:var(--rg-font-sans, "Pretendard", -apple-system, BlinkMacSystemFont, sans-serif);color:var(--rg-ink, #111827);display:flex;flex-direction:column;gap:14px;}' +
      '.rgc-card{background:var(--rg-surface, #FFFFFF);border:1px solid var(--rg-border, #E5E7EB);border-radius:20px;padding:18px;box-shadow:var(--rg-shadow-sm, 0 4px 14px rgba(11,15,23,0.06));}' +
      '.rgc-home-card{background:linear-gradient(135deg, #11151E 0%, #231814 100%);color:#FFFFFF;border:1px solid rgba(252,76,2,0.32);border-radius:22px;padding:18px;position:relative;overflow:hidden;box-shadow:0 12px 28px rgba(252,76,2,0.14);}' +
      '.rgc-home-card::after{content:"";position:absolute;top:-40px;right:-40px;width:130px;height:130px;border-radius:50%;background:radial-gradient(circle, rgba(252,76,2,0.32), transparent 70%);pointer-events:none;}' +
      '.rgc-home-top{display:flex;align-items:center;gap:12px;}' +
      '.rgc-mascot-sm{width:54px;height:54px;border-radius:16px;object-fit:contain;background:rgba(255,255,255,0.08);padding:4px;flex-shrink:0;border:1px solid rgba(252,76,2,0.35);}' +
      '.rgc-mascot-md{width:64px;height:64px;border-radius:18px;object-fit:contain;background:rgba(252,76,2,0.09);padding:4px;flex-shrink:0;border:1.5px solid rgba(252,76,2,0.28);}' +
      '.rgc-kicker{font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#FC4C02;}' +
      '.rgc-home-headline{margin:4px 0 0;font-size:14px;line-height:1.45;font-weight:600;color:#F8FAFC;}' +
      '.rgc-score-pill{margin-left:auto;text-align:center;background:rgba(252,76,2,0.18);border:1px solid rgba(252,76,2,0.5);border-radius:14px;padding:6px 11px;flex-shrink:0;}' +
      '.rgc-score-pill strong{display:block;font-family:"Montserrat",sans-serif;font-size:20px;line-height:1;color:#FF7A38;}' +
      '.rgc-score-pill span{font-size:10px;font-weight:700;color:#FFD5BF;}' +
      '.rgc-chip-row{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px;}' +
      '.rgc-chip{font-size:11px;font-weight:700;padding:4px 9px;border-radius:999px;background:rgba(255,255,255,0.1);color:#E2E8F0;}' +
      '.rgc-chip-orange{background:rgba(252,76,2,0.12);color:#FC4C02;}' +
      '.rgc-home-foot{display:flex;align-items:center;justify-content:space-between;margin-top:14px;padding-top:12px;border-top:1px solid rgba(255,255,255,0.1);gap:10px;}' +
      '.rgc-home-meta{font-size:12px;color:#CBD5E1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
      '.rgc-btn{border:none;border-radius:12px;padding:9px 14px;font-size:12px;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;gap:5px;transition:transform .12s,opacity .12s;}' +
      '.rgc-btn:active{transform:scale(0.97);}' +
      '.rgc-btn-primary{background:#FC4C02;color:#FFFFFF;box-shadow:0 6px 14px rgba(252,76,2,0.28);}' +
      '.rgc-btn-ghost{background:rgba(252,76,2,0.1);color:#FC4C02;}' +

      /* Workout picker strip */
      '.rgc-picker{display:flex;gap:8px;overflow-x:auto;padding-bottom:4px;scrollbar-width:none;}' +
      '.rgc-picker::-webkit-scrollbar{display:none;}' +
      '.rgc-pick-btn{flex-shrink:0;border:1px solid var(--rg-border, #E5E7EB);background:var(--rg-surface, #FFF);color:var(--rg-ink, #111827);border-radius:14px;padding:8px 12px;text-align:left;cursor:pointer;transition:all .15s;}' +
      '.rgc-pick-btn.active{background:#FC4C02;color:#FFF;border-color:#FC4C02;box-shadow:0 6px 14px rgba(252,76,2,0.24);}' +
      '.rgc-pick-btn strong{display:block;font-size:12px;font-weight:800;}' +
      '.rgc-pick-btn span{font-size:11px;opacity:0.82;}' +

      /* Hero & 5-axis scoring */
      '.rgc-hero{display:flex;align-items:center;gap:12px;}' +
      '.rgc-hero-copy{flex:1;min-width:0;}' +
      '.rgc-hero-title{margin:4px 0 6px;font-size:15px;font-weight:800;line-height:1.4;letter-spacing:-0.02em;color:var(--rg-ink, #111827);}' +
      '.rgc-hero-meta{font-size:12px;color:var(--rg-muted, #6B7280);display:flex;flex-wrap:wrap;gap:8px;}' +
      '.rgc-donut-num{font-family:var(--rg-font-display, "Montserrat", sans-serif);font-size:28px;font-weight:900;fill:var(--rg-ink, #111827);}' +
      '.rgc-donut-sub{font-family:var(--rg-font-display, "Montserrat", sans-serif);font-size:10px;font-weight:700;fill:#FC4C02;}' +
      '.rgc-grade-badge{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:800;}' +

      '.rgc-sec-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;gap:8px;}' +
      '.rgc-sec-title{font-size:15px;font-weight:800;margin:0;letter-spacing:-0.02em;}' +
      '.rgc-sec-sub{font-size:11px;color:var(--rg-muted, #64748B);font-weight:600;}' +

      '.rgc-axes-grid{display:grid;grid-template-columns:1fr;gap:14px;align-items:center;}' +
      '@media(min-width:560px){.rgc-axes-grid{grid-template-columns:220px 1fr;}}' +
      '.rgc-radar-wrap{display:flex;justify-content:center;align-items:center;}' +
      '.rgc-radar-svg{width:100%;max-width:236px;height:auto;}' +
      '.rgc-radar-lbl{font-size:10.5px;font-weight:700;fill:var(--rg-muted, #475569);}' +
      '.rgc-radar-val{fill:#FC4C02;font-weight:900;}' +
      '.rgc-bars{display:flex;flex-direction:column;gap:10px;}' +
      '.rgc-bar-item{display:flex;flex-direction:column;gap:4px;}' +
      '.rgc-bar-top{display:flex;justify-content:space-between;align-items:center;font-size:12px;}' +
      '.rgc-bar-name{font-weight:800;}' +
      '.rgc-bar-num{font-family:"Montserrat",sans-serif;font-weight:800;color:#FC4C02;}' +
      '.rgc-bar-track{height:7px;border-radius:999px;background:rgba(148,163,184,0.18);overflow:hidden;}' +
      '.rgc-bar-fill{height:100%;border-radius:999px;background:linear-gradient(90deg, #FC4C02, #FF944D);transition:width .35s ease;}' +
      '.rgc-bar-desc{font-size:11px;color:var(--rg-muted, #64748B);display:flex;justify-content:space-between;gap:6px;}' +

      /* 3 Briefing cards */
      '.rgc-brief-grid{display:grid;grid-template-columns:1fr;gap:10px;}' +
      '.rgc-brief-card{border-radius:16px;padding:14px 15px;border:1px solid var(--rg-border, #E5E7EB);background:var(--rg-surface, #FFF);}' +
      '.rgc-brief-card.good{border-left:4px solid #10B981;background:linear-gradient(90deg, rgba(16,185,129,0.06), transparent 55%);}' +
      '.rgc-brief-card.warn{border-left:4px solid #FC4C02;background:linear-gradient(90deg, rgba(252,76,2,0.06), transparent 55%);}' +
      '.rgc-brief-card.plan{border-left:4px solid #2563EB;background:linear-gradient(90deg, rgba(37,99,235,0.06), transparent 55%);}' +
      '.rgc-brief-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;}' +
      '.rgc-brief-kind{font-size:11px;font-weight:800;}' +
      '.rgc-brief-chip{font-size:11px;font-weight:800;padding:2px 8px;border-radius:999px;background:rgba(15,23,42,0.06);}' +
      '.rgc-brief-h{font-size:14px;font-weight:800;margin:0 0 4px;color:var(--rg-ink, #111827);}' +
      '.rgc-brief-p{font-size:13px;line-height:1.5;margin:0;color:var(--rg-ink-2, #374151);}' +

      /* Split chart & table */
      '.rgc-chart-legend{display:flex;gap:12px;font-size:11px;font-weight:700;color:var(--rg-muted, #64748B);margin-bottom:4px;}' +
      '.rgc-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px;vertical-align:middle;}' +
      '.rgc-split-svg{width:100%;height:auto;display:block;}' +
      '.rgc-chart-xlbl{font-size:9.5px;fill:var(--rg-muted, #64748B);font-weight:700;}' +
      '.rgc-chart-avg{font-size:9.5px;fill:#FC4C02;font-weight:800;}' +
      '.rgc-split-focus{margin:8px 0;padding:8px 12px;border-radius:12px;background:rgba(252,76,2,0.08);font-size:12px;font-weight:700;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;}' +
      '.rgc-tbl-wrap{max-height:220px;overflow-y:auto;margin-top:8px;border-radius:12px;border:1px solid var(--rg-border, rgba(15,23,42,0.07));}' +
      '.rgc-tbl{width:100%;border-collapse:collapse;font-size:12px;}' +
      '.rgc-tbl th{position:sticky;top:0;background:var(--rg-bg, #F8FAFC);color:var(--rg-muted, #64748B);font-weight:700;padding:7px 8px;text-align:left;font-size:11px;}' +
      '.rgc-tbl td{padding:7px 8px;border-top:1px solid var(--rg-border, rgba(15,23,42,0.06));font-variant-numeric:tabular-nums;}' +
      '.rgc-tbl tr.is-fast td:first-child{color:#FC4C02;font-weight:900;}' +
      '.rgc-tbl tr.is-sel{background:rgba(252,76,2,0.09);}' +
      '.rgc-delta-pos{color:#10B981;font-weight:800;}' +
      '.rgc-delta-neg{color:#EF4444;font-weight:800;}' +

      /* Goal predictor & condition */
      '.rgc-goal-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px;}' +
      '.rgc-stat-box{background:var(--rg-bg, #F8FAFC);border-radius:14px;padding:12px;border:1px solid var(--rg-border, rgba(15,23,42,0.06));}' +
      '.rgc-stat-lbl{font-size:11px;color:var(--rg-muted, #64748B);font-weight:700;}' +
      '.rgc-stat-val{font-family:"Montserrat",sans-serif;font-size:19px;font-weight:900;margin-top:3px;letter-spacing:-0.02em;}' +
      '.rgc-stat-sub{font-size:11px;margin-top:2px;font-weight:700;}' +
      '.rgc-priority{background:linear-gradient(135deg, rgba(252,76,2,0.11), rgba(255,154,60,0.08));border:1px solid rgba(252,76,2,0.24);border-radius:14px;padding:12px 14px;display:flex;align-items:flex-start;gap:10px;}' +
      '.rgc-priority-badge{background:#FC4C02;color:#FFF;font-size:10px;font-weight:900;padding:3px 7px;border-radius:8px;flex-shrink:0;margin-top:2px;}' +
      '.rgc-priority-text{font-size:12.5px;font-weight:700;line-height:1.45;}' +

      /* Interactive Q&A */
      '.rgc-qa-chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;}' +
      '.rgc-qa-chip{border:1px solid rgba(252,76,2,0.28);background:rgba(252,76,2,0.06);color:#D93E00;font-size:12px;font-weight:700;padding:6px 11px;border-radius:999px;cursor:pointer;transition:all .14s;}' +
      '.rgc-qa-chip:hover,.rgc-qa-chip:active{background:#FC4C02;color:#FFF;}' +
      '.rgc-chat-log{display:flex;flex-direction:column;gap:9px;max-height:280px;overflow-y:auto;padding:4px 2px 10px;}' +
      '.rgc-msg{display:flex;gap:8px;align-items:flex-start;}' +
      '.rgc-msg.user{justify-content:flex-end;}' +
      '.rgc-msg-ava{width:30px;height:30px;border-radius:10px;object-fit:contain;background:rgba(252,76,2,0.1);padding:2px;flex-shrink:0;}' +
      '.rgc-bubble{max-width:84%;padding:10px 13px;border-radius:16px;font-size:12.8px;line-height:1.5;white-space:pre-line;}' +
      '.rgc-msg.coach .rgc-bubble{background:var(--rg-bg, #F5F6F8);color:var(--rg-ink, #111827);border-top-left-radius:4px;}' +
      '.rgc-msg.user .rgc-bubble{background:#FC4C02;color:#FFFFFF;border-top-right-radius:4px;font-weight:600;}' +
      '.rgc-qa-form{display:flex;gap:8px;margin-top:8px;}' +
      '.rgc-qa-input{flex:1;border:1px solid var(--rg-border, #E5E7EB);background:var(--rg-bg, #F5F6F8);color:var(--rg-ink, #111827);border-radius:12px;padding:10px 12px;font-size:13px;outline:none;}' +
      '.rgc-qa-input:focus{border-color:#FC4C02;background:var(--rg-surface, #FFF);}' +
      '.rgc-empty{text-align:center;padding:28px 18px;}' +
      '.rgc-empty img{width:84px;height:84px;object-fit:contain;margin-bottom:10px;}' +
      '.rgc-empty h3{margin:0 0 6px;font-size:16px;font-weight:800;}' +
      '.rgc-empty p{margin:0 0 14px;font-size:13px;color:var(--rg-muted, #64748B);}';

    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = css;
    document.head.appendChild(style);
  }

  /* ============================================================================
   * 7. Rendering: Home Slot (#slot-home-ai-coach) & Main Tab (#slot-coach-main)
   * ========================================================================== */

  function getWorkoutsList() {
    var st = getRG().state || {};
    var rawList = Array.isArray(st.workouts) ? st.workouts : [];
    return rawList.map(normalizeWorkout).filter(Boolean);
  }

  function getSelectedAnalysis() {
    var list = getWorkoutsList();
    if (!list.length) return null;
    var chosen = list[0];
    if (uiState.selectedWorkoutId) {
      var found = list.find(function (w) { return w.id === uiState.selectedWorkoutId; });
      if (found) chosen = found;
    }
    uiState.selectedWorkoutId = chosen.id;
    return analyzeWorkout(chosen.raw || chosen, getRG().state);
  }

  function syncLatestScoresToState() {
    // Non-destructive enrichment so SNS studio / other modules can read latest aiScore easily
    var st = getRG().state;
    if (!st || !Array.isArray(st.workouts)) return;
    st.workouts.slice(0, 5).forEach(function (rawW) {
      try {
        var an = analyzeWorkout(rawW, st);
        if (an) {
          rawW.aiScore = an.totalScore;
          rawW.aiGrade = an.grade.grade;
        }
      } catch (e) { /* ignore */ }
    });
  }

  function renderHomeCard() {
    var el = document.getElementById('slot-home-ai-coach');
    if (!el) return;

    var list = getWorkoutsList();
    var mascot = getMascotSrc('coach');

    if (!list.length) {
      el.innerHTML = '' +
        '<div class="rgc-home-card">' +
          '<div class="rgc-home-top">' +
            '<img class="rgc-mascot-sm" src="' + escapeHtml(mascot) + '" alt="AI 코치" onerror="this.style.display=\'none\'"/>' +
            '<div>' +
              '<div class="rgc-kicker">AI RUNNING COACH</div>' +
              '<p class="rgc-home-headline">첫 러닝을 동기화하면 5대 지표 채점과 맞춤 처방을 바로 뽑아드릴게요!</p>' +
            '</div>' +
          '</div>' +
          '<div class="rgc-home-foot">' +
            '<span class="rgc-home-meta">상단 동기화 버튼으로 기록 불러오기</span>' +
            '<button type="button" class="rgc-btn rgc-btn-primary" data-rgc-action="go-coach">코치 탭 열기 →</button>' +
          '</div>' +
        '</div>';
      bindHomeEvents(el);
      return;
    }

    var latestAn = analyzeWorkout(list[0].raw || list[0], getRG().state);
    var w = latestAn.workout;
    var m = latestAn.metrics;

    var pills = [
      latestAn.axes[0].tag,
      m.hasHr ? ('심박 ' + w.avgHr + 'bpm · 드리프트 ' + (m.driftPct >= 0 ? '+' : '') + m.driftPct + '%') : ('GAP ' + formatPace(m.gapSec)),
      m.hasCadence ? ('케이던스 ' + m.cadence + 'spm') : ('거리 ' + w.distanceKm + 'km')
    ];

    el.innerHTML = '' +
      '<div class="rgc-home-card">' +
        '<div class="rgc-home-top">' +
          '<img class="rgc-mascot-sm" src="' + escapeHtml(mascot) + '" alt="AI 코치" onerror="this.style.display=\'none\'"/>' +
          '<div style="flex:1;min-width:0;">' +
            '<div class="rgc-kicker">AI COACH BRIEFING · ' + escapeHtml(w.date) + '</div>' +
            '<p class="rgc-home-headline">' + escapeHtml(latestAn.briefing.headline) + '</p>' +
          '</div>' +
          '<div class="rgc-score-pill">' +
            '<strong>' + latestAn.totalScore + '</strong>' +
            '<span>' + latestAn.grade.grade + ' · ' + latestAn.grade.label + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="rgc-chip-row">' +
          pills.map(function (t) { return '<span class="rgc-chip">' + escapeHtml(t) + '</span>'; }).join('') +
        '</div>' +
        '<div class="rgc-home-foot">' +
          '<span class="rgc-home-meta">' + escapeHtml(w.title) + ' · ' + w.distanceKm + 'km · ' + formatPace(w.avgPaceSec) + '</span>' +
          '<button type="button" class="rgc-btn rgc-btn-primary" data-rgc-action="go-coach">심층 분석 보기 →</button>' +
        '</div>' +
      '</div>';

    bindHomeEvents(el);
  }

  function bindHomeEvents(el) {
    var btn = el.querySelector('[data-rgc-action="go-coach"]');
    if (btn) {
      btn.addEventListener('click', function () {
        var rg = getRG();
        if (typeof rg.navigate === 'function') rg.navigate('coach');
      });
    }
  }

  function ensureInitialChat(an) {
    var key = an.workout.id + '|' + an.goal.id + '|' + an.goal.targetSec;
    if (uiState.chatWorkoutKey !== key) {
      uiState.chatWorkoutKey = key;
      uiState.chatHistory = [
        {
          role: 'coach',
          text: an.profile.nickname + '님, ' + an.workout.date + ' ' + an.workout.distanceKm + 'km(' + formatPace(an.workout.avgPaceSec) + ') 기록 다 살펴봤어요.\n아래 칩을 누르거나 궁금한 걸 바로 물어보세요!'
        }
      ];
    }
  }

  function renderMainCoachTab() {
    var el = document.getElementById('slot-coach-main');
    if (!el) return;

    var list = getWorkoutsList();
    var mascot = getMascotSrc('coach');

    if (!list.length) {
      el.innerHTML = '' +
        '<div class="rgc-wrap">' +
          '<div class="rgc-card rgc-empty">' +
            '<img src="' + escapeHtml(mascot) + '" alt="AI 코치" onerror="this.style.display=\'none\'"/>' +
            '<h3>아직 분석할 러닝 기록이 없어요</h3>' +
            '<p>홈에서 실시간 동기화를 누르거나 GPX/TCX 파일을 올리면 100점 정밀 분석과 1:1 코칭을 바로 시작할게요.</p>' +
            '<button type="button" class="rgc-btn rgc-btn-primary" data-rgc-action="go-home">홈에서 기록 동기화하기</button>' +
          '</div>' +
        '</div>';
      var goHome = el.querySelector('[data-rgc-action="go-home"]');
      if (goHome) goHome.addEventListener('click', function () {
        if (typeof getRG().navigate === 'function') getRG().navigate('home');
      });
      return;
    }

    var an = getSelectedAnalysis();
    var w = an.workout;
    var m = an.metrics;
    var g = an.goal;
    var br = an.briefing;
    ensureInitialChat(an);

    // 1. Workout selector strip
    var pickerHtml = '' +
      '<div class="rgc-picker" role="tablist" aria-label="분석할 기록 선택">' +
        list.slice(0, 8).map(function (item) {
          var isActive = item.id === w.id;
          return '<button type="button" class="rgc-pick-btn' + (isActive ? ' active' : '') + '" data-pick-id="' + escapeHtml(item.id) + '">' +
            '<strong>' + item.distanceKm + 'km · ' + formatPace(item.avgPaceSec) + '</strong>' +
            '<span>' + escapeHtml(item.date) + ' · ' + escapeHtml(item.title) + '</span>' +
          '</button>';
        }).join('') +
      '</div>';

    // 2. Hero Coach Verdict + Score Donut
    var heroHtml = '' +
      '<div class="rgc-card">' +
        '<div class="rgc-hero">' +
          '<img class="rgc-mascot-md" src="' + escapeHtml(mascot) + '" alt="코치 마스코트" onerror="this.style.display=\'none\'"/>' +
          '<div class="rgc-hero-copy">' +
            '<span class="rgc-grade-badge" style="color:' + an.grade.color + ';background:' + an.grade.bg + ';">' +
              an.grade.grade + '등급 · ' + an.grade.label +
            '</span>' +
            '<h2 class="rgc-hero-title">' + escapeHtml(br.headline) + '</h2>' +
            '<div class="rgc-hero-meta">' +
              '<span>' + w.distanceKm + 'km</span>' +
              '<span>' + formatDuration(w.durationSec) + '</span>' +
              '<span>평균 ' + formatPace(w.avgPaceSec) + '</span>' +
              (m.hasHr ? '<span>♥ ' + w.avgHr + 'bpm</span>' : '') +
            '</div>' +
          '</div>' +
          '<div style="flex-shrink:0;">' + renderScoreDonutSvg(an.totalScore, an.grade, 102) + '</div>' +
        '</div>' +
      '</div>';

    // 3. 3-Card Human Coach Briefing
    var briefingHtml = '' +
      '<div class="rgc-brief-grid">' +
        '<div class="rgc-brief-card good">' +
          '<div class="rgc-brief-top">' +
            '<span class="rgc-brief-kind" style="color:#059669;">🔥 잘한 점 (강점)</span>' +
            '<span class="rgc-brief-chip">' + escapeHtml(br.strength.chip) + '</span>' +
          '</div>' +
          '<h3 class="rgc-brief-h">' + escapeHtml(br.strength.title) + '</h3>' +
          '<p class="rgc-brief-p">' + escapeHtml(br.strength.body) + '</p>' +
        '</div>' +
        '<div class="rgc-brief-card warn">' +
          '<div class="rgc-brief-top">' +
            '<span class="rgc-brief-kind" style="color:#FC4C02;">⚡ 아쉬운 점 (솔직한 쓴소리)</span>' +
            '<span class="rgc-brief-chip">' + escapeHtml(br.critique.chip) + '</span>' +
          '</div>' +
          '<h3 class="rgc-brief-h">' + escapeHtml(br.critique.title) + '</h3>' +
          '<p class="rgc-brief-p">' + escapeHtml(br.critique.body) + '</p>' +
        '</div>' +
        '<div class="rgc-brief-card plan">' +
          '<div class="rgc-brief-top">' +
            '<span class="rgc-brief-kind" style="color:#2563EB;">🎯 다음 훈련 처방</span>' +
            '<span class="rgc-brief-chip">' + escapeHtml(br.prescription.chip) + '</span>' +
          '</div>' +
          '<h3 class="rgc-brief-h">' + escapeHtml(br.prescription.title) + '</h3>' +
          '<p class="rgc-brief-p">' + escapeHtml(br.prescription.body) + '</p>' +
        '</div>' +
      '</div>';

    // 4. 5-Axis Objective Scoring (Radar + Bars)
    var axesBarsHtml = an.axes.map(function (ax) {
      return '' +
        '<div class="rgc-bar-item">' +
          '<div class="rgc-bar-top">' +
            '<span class="rgc-bar-name">' + escapeHtml(ax.label) + '</span>' +
            '<span class="rgc-bar-num">' + ax.score + ' <small style="font-weight:600;opacity:0.6;">/ 20</small></span>' +
          '</div>' +
          '<div class="rgc-bar-track"><div class="rgc-bar-fill" style="width:' + ax.pct + '%;"></div></div>' +
          '<div class="rgc-bar-desc">' +
            '<span>' + escapeHtml(ax.detail) + '</span>' +
            '<strong style="color:#FC4C02;flex-shrink:0;">' + escapeHtml(ax.tag) + '</strong>' +
          '</div>' +
        '</div>';
    }).join('');

    var scoringCardHtml = '' +
      '<div class="rgc-card">' +
        '<div class="rgc-sec-head">' +
          '<h3 class="rgc-sec-title">5대 객관 지표 채점</h3>' +
          '<span class="rgc-sec-sub">각 20점 · 총 100점</span>' +
        '</div>' +
        '<div class="rgc-axes-grid">' +
          '<div class="rgc-radar-wrap">' + renderRadarSvg(an.axes) + '</div>' +
          '<div class="rgc-bars">' + axesBarsHtml + '</div>' +
        '</div>' +
      '</div>';

    // 5. 1km Splits SVG Chart + Table
    var selIdx = uiState.selectedSplitIdx != null && uiState.selectedSplitIdx < w.splits.length
      ? uiState.selectedSplitIdx
      : null;
    var focusHtml = '';
    if (selIdx !== null) {
      var fs = w.splits[selIdx];
      var dSec = fs.paceSec - w.avgPaceSec;
      focusHtml = '<div class="rgc-split-focus">' +
        '<span>선택 구간: ' + fs.km + 'km</span>' +
        '<span>페이스 ' + formatPace(fs.paceSec) + ' (' + (dSec <= 0 ? dSec : '+' + dSec) + '초)</span>' +
        (fs.hr ? '<span>심박 ' + fs.hr + 'bpm</span>' : '') +
        '<span>고도 ' + (fs.elev >= 0 ? '+' : '') + fs.elev + 'm</span>' +
      '</div>';
    }

    var minPace = m.fastestSplit.paceSec;
    var splitRowsHtml = w.splits.map(function (sp, i) {
      var dSec = sp.paceSec - w.avgPaceSec;
      var deltaStr = dSec === 0 ? '평균' : (dSec < 0 ? dSec + '초' : '+' + dSec + '초');
      var deltaCls = dSec < -2 ? 'rgc-delta-pos' : dSec > 4 ? 'rgc-delta-neg' : '';
      var memo = sp.paceSec === minPace ? '🔥 최고 구간' :
                 sp.elev >= 12 ? '⛰️ 업힐 구간' :
                 dSec >= 10 ? '⚠️ 감속 구간' :
                 dSec <= -5 ? '⚡ 가속' : '안정';
      var trCls = (sp.paceSec === minPace ? 'is-fast ' : '') + (selIdx === i ? 'is-sel' : '');
      return '<tr class="' + trCls + '" data-split-row="' + i + '" style="cursor:pointer;">' +
        '<td>' + sp.km + 'km</td>' +
        '<td><strong>' + formatPace(sp.paceSec) + '</strong> <small class="' + deltaCls + '">(' + deltaStr + ')</small></td>' +
        '<td>' + (sp.hr ? sp.hr + 'bpm' : '-') + '</td>' +
        '<td>' + (sp.elev >= 0 ? '+' : '') + sp.elev + 'm</td>' +
        '<td>' + memo + '</td>' +
      '</tr>';
    }).join('');

    var splitCardHtml = '' +
      '<div class="rgc-card">' +
        '<div class="rgc-sec-head">' +
          '<h3 class="rgc-sec-title">1km 구간 페이스 · 심박 분석</h3>' +
          '<span class="rgc-sec-sub">' + (w.estimatedSplits ? '구간 추정치 · ' : '') + '막대 탭으로 상세 보기</span>' +
        '</div>' +
        '<div class="rgc-chart-legend">' +
          '<span><i class="rgc-dot" style="background:#FC4C02;"></i>1km 페이스 (높을수록 빠름)</span>' +
          (m.hasHr ? '<span><i class="rgc-dot" style="background:#FF2E5B;"></i>심박(bpm)</span>' : '') +
        '</div>' +
        renderSplitChartSvg(w.splits, w.avgPaceSec, selIdx) +
        focusHtml +
        '<div class="rgc-tbl-wrap">' +
          '<table class="rgc-tbl">' +
            '<thead><tr><th>구간</th><th>페이스</th><th>심박</th><th>고도</th><th>코치 메모</th></tr></thead>' +
            '<tbody>' + splitRowsHtml + '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>';

    // 6. Goal Race Prediction (Riegel) & Condition Check
    var gapAbs = formatDurationKr(Math.abs(m.gapToGoalSec));
    var gapBadge = m.gapToGoalSec <= 0
      ? '<span style="color:#10B981;">목표보다 ' + gapAbs + ' 여유!</span>'
      : '<span style="color:#FC4C02;">목표까지 ' + gapAbs + ' 단축 필요</span>';
    var dDayBadge = g.dDay !== null
      ? (g.dDay > 0 ? 'D-' + g.dDay : (g.dDay === 0 ? 'D-DAY' : '종료'))
      : '일정 미정';

    var goalCardHtml = '' +
      '<div class="rgc-card">' +
        '<div class="rgc-sec-head">' +
          '<h3 class="rgc-sec-title">목표 대회 예측 & 컨디션</h3>' +
          '<span class="rgc-chip rgc-chip-orange">' + escapeHtml(g.name) + ' · ' + dDayBadge + '</span>' +
        '</div>' +
        '<div class="rgc-goal-grid">' +
          '<div class="rgc-stat-box">' +
            '<div class="rgc-stat-lbl">Riegel 예상 완주 (' + escapeHtml(g.distanceLabel) + ')</div>' +
            '<div class="rgc-stat-val">' + formatDuration(m.predictedGoalSec) + '</div>' +
            '<div class="rgc-stat-sub">' + gapBadge + '</div>' +
          '</div>' +
          '<div class="rgc-stat-box">' +
            '<div class="rgc-stat-lbl">현재 컨디션 · 최근 7일</div>' +
            '<div class="rgc-stat-val" style="color:' + an.condition.color + ';font-size:15px;">' + escapeHtml(an.condition.status) + '</div>' +
            '<div class="rgc-stat-sub" style="color:var(--rg-muted,#64748B);">' + escapeHtml(an.condition.note) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="rgc-priority">' +
          '<span class="rgc-priority-badge">1순위 과제</span>' +
          '<div class="rgc-priority-text">' + escapeHtml(br.priorityTask) + '</div>' +
        '</div>' +
      '</div>';

    // 7. Interactive Quick Q&A
    var chatMessagesHtml = uiState.chatHistory.map(function (msg) {
      if (msg.role === 'user') {
        return '<div class="rgc-msg user"><div class="rgc-bubble">' + escapeHtml(msg.text) + '</div></div>';
      }
      return '<div class="rgc-msg coach">' +
        '<img class="rgc-msg-ava" src="' + escapeHtml(mascot) + '" alt="코치" onerror="this.style.display=\'none\'"/>' +
        '<div class="rgc-bubble">' + escapeHtml(msg.text) + '</div>' +
      '</div>';
    }).join('');

    var qaCardHtml = '' +
      '<div class="rgc-card">' +
        '<div class="rgc-sec-head">' +
          '<h3 class="rgc-sec-title">코치에게 바로 물어보기</h3>' +
          '<span class="rgc-sec-sub">내 기록·신체·목표 기반 즉답</span>' +
        '</div>' +
        '<div class="rgc-qa-chips">' +
          QUICK_CHIPS.map(function (qText) {
            return '<button type="button" class="rgc-qa-chip" data-qa-chip="' + escapeHtml(qText) + '">' + escapeHtml(qText) + '</button>';
          }).join('') +
        '</div>' +
        '<div class="rgc-chat-log" id="rgc-chat-log">' + chatMessagesHtml + '</div>' +
        '<form class="rgc-qa-form" id="rgc-qa-form">' +
          '<input type="text" class="rgc-qa-input" id="rgc-qa-input" placeholder="예: 30km 벽 어떻게 넘어? / 다음 주 볼륨 얼마가 좋아?" autocomplete="off"/>' +
          '<button type="submit" class="rgc-btn rgc-btn-primary">질문</button>' +
        '</form>' +
      '</div>';

    el.innerHTML = '<div class="rgc-wrap">' +
      pickerHtml +
      heroHtml +
      briefingHtml +
      scoringCardHtml +
      splitCardHtml +
      goalCardHtml +
      qaCardHtml +
    '</div>';

    bindMainEvents(el, an);
  }

  function bindMainEvents(el, an) {
    // Workout picker
    el.querySelectorAll('[data-pick-id]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        uiState.selectedWorkoutId = btn.getAttribute('data-pick-id');
        uiState.selectedSplitIdx = null;
        renderMainCoachTab();
      });
    });

    // Split bar / row selection
    function selectSplit(idx) {
      uiState.selectedSplitIdx = (uiState.selectedSplitIdx === idx) ? null : idx;
      renderMainCoachTab();
    }
    el.querySelectorAll('[data-split-idx]').forEach(function (bar) {
      bar.addEventListener('click', function () {
        selectSplit(parseInt(bar.getAttribute('data-split-idx'), 10));
      });
    });
    el.querySelectorAll('[data-split-row]').forEach(function (row) {
      row.addEventListener('click', function () {
        selectSplit(parseInt(row.getAttribute('data-split-row'), 10));
      });
    });

    // Q&A interaction
    function submitQuestion(qText) {
      var trimmed = (qText || '').trim();
      if (!trimmed) return;
      uiState.chatHistory.push({ role: 'user', text: trimmed });
      var reply = answerCoachQuestion(trimmed, an);
      uiState.chatHistory.push({ role: 'coach', text: reply });
      if (uiState.chatHistory.length > 20) {
        uiState.chatHistory = uiState.chatHistory.slice(-20);
      }
      renderMainCoachTab();
      var log = document.getElementById('rgc-chat-log');
      if (log) log.scrollTop = log.scrollHeight;
    }

    el.querySelectorAll('[data-qa-chip]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        submitQuestion(chip.getAttribute('data-qa-chip'));
      });
    });

    var form = el.querySelector('#rgc-qa-form');
    var input = el.querySelector('#rgc-qa-input');
    if (form && input) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        submitQuestion(input.value);
      });
    }
  }

  /* ============================================================================
   * 8. Module Lifecycle & Event Bus Registration
   * ========================================================================== */

  function render() {
    injectStyles();
    syncLatestScoresToState();
    renderHomeCard();
    renderMainCoachTab();
  }

  function init() {
    if (uiState.initialized) return;
    uiState.initialized = true;
    injectStyles();

    // Expose read-only helper on RG so SNS Studio or other modules can reuse scores
    if (window.RG) {
      window.RG.aiCoach = {
        analyzeWorkout: function (w) { return analyzeWorkout(w, window.RG.state); },
        getLatestSummary: function () {
          var list = getWorkoutsList();
          if (!list.length) return null;
          return analyzeWorkout(list[0].raw || list[0], window.RG.state);
        },
        scoreToGrade: scoreToGrade
      };
    }

    window.addEventListener('rg:workout-synced', function (ev) {
      // Auto-focus newly synced workout
      var synced = ev && ev.detail && ev.detail.workout;
      uiState.selectedWorkoutId = synced && synced.id ? synced.id : null;
      uiState.selectedSplitIdx = null;
      uiState.chatWorkoutKey = null;
      render();
    });

    window.addEventListener('rg:goal-changed', function () {
      uiState.chatWorkoutKey = null;
      render();
    });

    window.addEventListener('rg:state-changed', function () {
      render();
    });

    window.addEventListener('rg:shoe-updated', function () {
      render();
    });

    window.addEventListener('rg:tab-changed', function (ev) {
      var tab = ev && ev.detail && ev.detail.tab;
      if (tab === 'coach' || tab === 'home') render();
    });
  }

  function register() {
    if (window.RG && typeof window.RG.registerModule === 'function') {
      window.RG.registerModule(MODULE_NAME, { init: init, render: render });
    } else {
      // Safe fallback if core.js loads slightly later
      window.addEventListener('DOMContentLoaded', function () {
        if (window.RG && typeof window.RG.registerModule === 'function') {
          window.RG.registerModule(MODULE_NAME, { init: init, render: render });
        } else {
          init();
          render();
        }
      });
    }
  }

  register();
})();
