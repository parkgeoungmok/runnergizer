/**
 * RUNNERGIZER (러너자이져) — Core State, Event Bus, Module Registry & App Shell Controller
 * Shared Global Contract: window.RG
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'runnergizer_state_v2';
  var MASCOT_KEYS = ['run', 'welcome', 'coach', 'calendar', 'shoe', 'profile', 'community', 'sns', 'hero'];

  /* --------------------------------------------------------------------------
     Date & Sample Data Helpers (실제 한국 러닝 코스 위경도 트랙 + 1km 스플릿)
     -------------------------------------------------------------------------- */
  function isoDateOffset(daysOffset) {
    var d = new Date();
    d.setDate(d.getDate() + daysOffset);
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function formatPace(secPerKm) {
    if (!secPerKm || !isFinite(secPerKm)) return "-'--\"";
    var s = Math.round(secPerKm);
    var min = Math.floor(s / 60);
    var rem = s % 60;
    return min + ':' + String(rem).padStart(2, '0');
  }

  function formatDuration(totalSec) {
    var s = Math.max(0, Math.round(totalSec || 0));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    if (h > 0) {
      return h + ':' + String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
    }
    return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
  }

  function calcDDay(dateStr) {
    if (!dateStr) return null;
    var parts = String(dateStr).split('-');
    if (parts.length !== 3) return null;
    var target = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    var now = new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((target - today) / 86400000);
  }

  function formatDDay(dateStr) {
    var diff = calcDDay(dateStr);
    if (diff === null) return '목표 설정';
    if (diff > 0) return 'D-' + diff;
    if (diff === 0) return 'D-DAY';
    return 'D+' + Math.abs(diff);
  }

  /**
   * Generate realistic curved GPS track interpolating through real-world Korean waypoints
   */
  function buildTrack(waypoints, totalPoints, baseEle, totalSec, avgHr, avgPaceSec) {
    var track = [];
    var segCount = waypoints.length - 1;
    for (var i = 0; i < totalPoints; i++) {
      var u = i / Math.max(1, totalPoints - 1);
      var scaled = u * segCount;
      var idx = Math.min(segCount - 1, Math.floor(scaled));
      var local = scaled - idx;
      var p0 = waypoints[idx];
      var p1 = waypoints[idx + 1];
      var jitterLat = Math.sin(i * 0.85) * 0.00018;
      var jitterLng = Math.cos(i * 0.72) * 0.00018;
      var lat = p0[0] + (p1[0] - p0[0]) * local + jitterLat;
      var lng = p0[1] + (p1[1] - p0[1]) * local + jitterLng;
      var ele = Math.round((baseEle + Math.sin(u * Math.PI * 3) * 8 + u * 6) * 10) / 10;
      var hr = Math.round(avgHr - 12 + u * 18 + Math.sin(i * 0.5) * 3);
      var paceSec = Math.round(avgPaceSec + (0.5 - u) * 14 + Math.cos(i * 0.6) * 4);
      track.push({
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        ele: ele,
        t: Math.round(u * totalSec),
        hr: hr,
        paceSec: paceSec
      });
    }
    return track;
  }

  function buildSplits(paceArray, hrArray, eleArray) {
    var list = [];
    for (var i = 0; i < paceArray.length; i++) {
      list.push({
        km: i + 1,
        paceSec: paceArray[i],
        pace: formatPace(paceArray[i]),
        hr: hrArray[i] || 155,
        eleDiff: eleArray[i] || 0
      });
    }
    return list;
  }

  function createDefaultState() {
    var goalDate = '2027-02-28';
    var primaryGoal = {
      id: 'race-daegu-2027',
      name: '2027 대구국제마라톤',
      date: goalDate,
      distance: '풀',
      distanceKm: 42.195,
      targetTime: '3:45:00',
      region: '영남',
      venue: '대구 스타디움'
    };

    /* 1) 대구 신천 수변 템포런 10.12km */
    var sincheonPts = [
      [35.8542, 128.6068], [35.8605, 128.6054], [35.8672, 128.6041],
      [35.8745, 128.6022], [35.8818, 128.6009], [35.8884, 128.5998],
      [35.8815, 128.6024], [35.8738, 128.6038], [35.8655, 128.6056],
      [35.8551, 128.6071]
    ];
    var w1Paces = [318, 314, 310, 307, 305, 304, 302, 299, 297, 294];
    var w1Hrs   = [143, 149, 153, 156, 158, 160, 162, 165, 168, 172];
    var w1Eles  = [2, 4, 3, -1, 5, 4, -2, 3, 2, -1];

    /* 2) 서울 여의도 한강공원 빌드업 16.05km */
    var hangangPts = [
      [37.5284, 126.9329], [37.5326, 126.9242], [37.5364, 126.9151],
      [37.5398, 126.9058], [37.5361, 126.9168], [37.5318, 126.9278],
      [37.5262, 126.9385], [37.5218, 126.9488], [37.5256, 126.9401],
      [37.5286, 126.9332]
    ];
    var w2Paces = [334, 330, 328, 326, 324, 323, 322, 321, 320, 319, 318, 317, 316, 315, 314, 310];
    var w2Hrs   = [138, 142, 145, 147, 148, 150, 151, 152, 153, 154, 156, 158, 159, 161, 164, 168];
    var w2Eles  = [1, 2, 1, 0, -1, 3, 2, 1, -2, 0, 2, 3, 1, -1, 2, 1];

    /* 3) 올림픽공원 몽촌토성 6.24km 스피드런 */
    var olympicPts = [
      [37.5209, 127.1214], [37.5236, 127.1248], [37.5228, 127.1286],
      [37.5192, 127.1279], [37.5169, 127.1235], [37.5184, 127.1182],
      [37.5212, 127.1208]
    ];
    var w3Paces = [298, 290, 286, 284, 282, 278];
    var w3Hrs   = [152, 161, 166, 170, 174, 179];
    var w3Eles  = [4, 7, -3, 5, -4, 3];

    var d0 = isoDateOffset(0);
    var d3 = isoDateOffset(-3);
    var d5 = isoDateOffset(-5);

    return {
      profile: {
        nickname: '러너자이져',
        weight: 72,
        height: 176,
        age: 34,
        gender: 'M',
        pb10k: '46:30',
        pbHalf: '1:43:20',
        pbFull: '3:52:00',
        weeklyGoalKm: 42,
        runDaysPerWeek: 4
      },
      primaryGoal: primaryGoal,
      goals: [
        primaryGoal,
        {
          id: 'race-seoul-2027',
          name: '2027 서울마라톤 (동아마라톤)',
          date: '2027-03-21',
          distance: '풀',
          distanceKm: 42.195,
          targetTime: '3:40:00',
          region: '수도권',
          venue: '광화문광장'
        }
      ],
      shoes: [
        {
          id: 'shoe-asics-sb2',
          brand: '아식스',
          model: '슈퍼블라스트 2',
          category: '데일리',
          currentMileage: 214.5,
          maxMileage: 650,
          defaultLife: 650,
          isDefault: true,
          addedAt: isoDateOffset(-75),
          history: [
            { workoutId: 'wk-sample-1', date: d0, km: 10.12, title: '신천 수변 네거티브 템포런' },
            { workoutId: 'wk-sample-2', date: d3, km: 16.05, title: '여의도 한강 빌드업 16K' }
          ]
        },
        {
          id: 'shoe-nike-af3',
          brand: '나이키',
          model: '알파플라이 3',
          category: '레이싱(카본)',
          currentMileage: 68.2,
          maxMileage: 350,
          defaultLife: 350,
          isDefault: false,
          addedAt: isoDateOffset(-40),
          history: [
            { workoutId: 'wk-sample-3', date: d5, km: 6.24, title: '올림픽공원 스피드 6K' }
          ]
        }
      ],
      workouts: [
        {
          id: 'wk-sample-1',
          title: '신천 수변 네거티브 템포런',
          date: d0,
          startTime: '06:42',
          source: '삼성헬스',
          location: '대구 신천 수변코스',
          weather: '맑음 8°C',
          distanceKm: 10.12,
          distance: 10.12,
          durationSec: 3097,
          duration: 3097,
          avgPaceSec: 306,
          avgPace: '5:06',
          avgHr: 158,
          maxHr: 174,
          cadence: 177,
          elevationGain: 48,
          elevation: 48,
          calories: 698,
          shoeId: 'shoe-asics-sb2',
          memo: '후반 3km 깔끔하게 당긴 기분 좋은 아침 런!',
          splits: buildSplits(w1Paces, w1Hrs, w1Eles),
          gpsTrack: buildTrack(sincheonPts, 52, 42, 3097, 158, 306)
        },
        {
          id: 'wk-sample-2',
          title: '여의도 한강 빌드업 16K',
          date: d3,
          startTime: '07:15',
          source: '가민',
          location: '서울 여의도 한강공원',
          weather: '구름 조금 10°C',
          distanceKm: 16.05,
          distance: 16.05,
          durationSec: 5168,
          duration: 5168,
          avgPaceSec: 322,
          avgPace: '5:22',
          avgHr: 151,
          maxHr: 169,
          cadence: 174,
          elevationGain: 62,
          elevation: 62,
          calories: 1118,
          shoeId: 'shoe-asics-sb2',
          memo: 'Zone 2~3 안정적으로 유지하며 지구력 체크.',
          splits: buildSplits(w2Paces, w2Hrs, w2Eles),
          gpsTrack: buildTrack(hangangPts, 60, 14, 5168, 151, 322)
        },
        {
          id: 'wk-sample-3',
          title: '올림픽공원 스피드 6K',
          date: d5,
          startTime: '19:30',
          source: 'NRC',
          location: '서울 올림픽공원',
          weather: '선선 7°C',
          distanceKm: 6.24,
          distance: 6.24,
          durationSec: 1797,
          duration: 1797,
          avgPaceSec: 288,
          avgPace: '4:48',
          avgHr: 166,
          maxHr: 183,
          cadence: 182,
          elevationGain: 34,
          elevation: 34,
          calories: 446,
          shoeId: 'shoe-nike-af3',
          memo: '카본화 반발력 테스트! 케이던스 182 유지.',
          splits: buildSplits(w3Paces, w3Hrs, w3Eles),
          gpsTrack: buildTrack(olympicPts, 42, 26, 1797, 166, 288)
        }
      ],
      weeklyPlan: null,
      feed: [
        {
          id: 'feed-1',
          author: '신천번개',
          badge: 'SUB-3 도전',
          date: d0,
          location: '대구 신천',
          distanceKm: 12.4,
          avgPace: '4:42',
          aiScore: 93,
          comment: '새벽 공기 마시며 네거티브 스플릿 성공! 오늘 에너지 100% 충전 ⚡',
          cheers: 18,
          bolts: 11,
          cheered: false,
          bolted: false,
          comments: [{ author: '한강러너', text: '후반 페이스 미쳤네요 🔥' }]
        },
        {
          id: 'feed-2',
          author: '서브4지니',
          badge: '대구마라톤 D-Day',
          date: isoDateOffset(-1),
          location: '잠실 한강공원',
          distanceKm: 15.0,
          avgPace: '5:28',
          aiScore: 88,
          comment: '슈퍼블라스트2 200km 돌파! 무릎 부담 없이 쭉쭉 나갑니다.',
          cheers: 24,
          bolts: 15,
          cheered: false,
          bolted: false,
          comments: []
        },
        {
          id: 'feed-3',
          author: '광안리런',
          badge: '매일조깅',
          date: isoDateOffset(-2),
          location: '부산 광안리 해변',
          distanceKm: 8.1,
          avgPace: '5:45',
          aiScore: 85,
          comment: '바다 보며 리커버리 조깅 완료. 지치지 않고 꾸준히!',
          cheers: 14,
          bolts: 9,
          cheered: false,
          bolted: false,
          comments: []
        }
      ],
      syncConfig: {
        connected: {
          samsung: true,
          garmin: false,
          nrc: false,
          strava: false,
          apple: false
        },
        lastSyncAt: new Date().toISOString()
      },
      activeTab: 'home',
      subTabs: {
        plan: 'weekly',
        gear: 'shoes'
      },
      hasEnteredApp: false
    };
  }

  /* --------------------------------------------------------------------------
     Core RG Singleton
     -------------------------------------------------------------------------- */
  var _modules = {};
  var _moduleOrder = [];
  var _booted = false;
  var _saving = false;
  var _toastTimer = null;

  var RG = {
    version: '2.0.0',
    state: createDefaultState(),
    fmt: {
      pace: formatPace,
      duration: formatDuration,
      dDay: calcDDay,
      dDayText: formatDDay,
      km: function (v) { return (Number(v) || 0).toFixed(2); },
      dateShort: function (iso) {
        if (!iso) return '';
        var p = String(iso).split('-');
        return p.length === 3 ? (Number(p[1]) + '월 ' + Number(p[2]) + '일') : iso;
      }
    },

    mascot: function (key) {
      var safe = MASCOT_KEYS.indexOf(key) !== -1 ? key : 'run';
      return 'assets/mascots/' + safe + '.webp';
    },

    load: function () {
      var def = createDefaultState();
      try {
        var raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) {
          RG.state = def;
          return RG.state;
        }
        var parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') {
          RG.state = def;
          return RG.state;
        }
        RG.state = Object.assign({}, def, parsed);
        RG.state.profile = Object.assign({}, def.profile, parsed.profile || {});
        RG.state.subTabs = Object.assign({}, def.subTabs, parsed.subTabs || {});
        RG.state.syncConfig = Object.assign({}, def.syncConfig, parsed.syncConfig || {});
        RG.state.syncConfig.connected = Object.assign(
          {},
          def.syncConfig.connected,
          (parsed.syncConfig && parsed.syncConfig.connected) || {}
        );
        if (!Array.isArray(RG.state.workouts) || RG.state.workouts.length === 0) {
          RG.state.workouts = def.workouts;
        }
        if (!Array.isArray(RG.state.shoes)) RG.state.shoes = def.shoes;
        if (!Array.isArray(RG.state.goals) || RG.state.goals.length === 0) RG.state.goals = def.goals;
        if (!Array.isArray(RG.state.feed)) RG.state.feed = def.feed;
        if (RG.state.subTabs && RG.state.subTabs.gear === 'ideas') RG.state.subTabs.gear = 'shoes';
        if (!RG.state.primaryGoal) RG.state.primaryGoal = def.primaryGoal;
      } catch (e) {
        console.warn('[RG] load fallback to defaults:', e);
        RG.state = def;
      }
      return RG.state;
    },

    save: function (silent) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(RG.state));
      } catch (e) {
        console.warn('[RG] localStorage save failed:', e);
      }
      updateShellChrome();
      if (!silent && !_saving) {
        _saving = true;
        try {
          window.dispatchEvent(new CustomEvent('rg:state-changed', { detail: { state: RG.state } }));
        } finally {
          _saving = false;
        }
      }
    },

    emit: function (eventName, detail) {
      window.dispatchEvent(new CustomEvent(eventName, { detail: detail || {} }));
    },

    toast: function (msg) {
      var el = document.getElementById('rg-toast');
      if (!el) return;
      var textEl = el.querySelector('.rg-toast-text');
      if (textEl) textEl.textContent = String(msg || '');
      else el.textContent = String(msg || '');
      el.classList.add('is-show');
      if (_toastTimer) clearTimeout(_toastTimer);
      _toastTimer = setTimeout(function () {
        el.classList.remove('is-show');
      }, 2600);
    },

    openModal: function (html) {
      var root = document.getElementById('rg-modal-root');
      if (!root) return;
      root.innerHTML =
        '<div class="rg-modal-backdrop" data-rg-close="1"></div>' +
        '<div class="rg-modal-sheet" role="dialog" aria-modal="true">' +
          '<div class="rg-modal-handle"></div>' +
          '<div class="rg-modal-body">' + (html || '') + '</div>' +
        '</div>';
      root.classList.add('is-open');
      document.body.style.overflow = 'hidden';

      root.querySelectorAll('[data-rg-close]').forEach(function (el) {
        el.addEventListener('click', function () { RG.closeModal(); });
      });
    },

    closeModal: function () {
      var root = document.getElementById('rg-modal-root');
      if (!root) return;
      root.classList.remove('is-open');
      root.innerHTML = '';
      document.body.style.overflow = '';
    },

    navigate: function (tab, subTab) {
      var validTabs = ['home', 'plan', 'coach', 'sns', 'gear'];
      if (validTabs.indexOf(tab) === -1) tab = 'home';

      RG.state.activeTab = tab;

      // Sub-tab switching for plan / gear
      if (tab === 'plan') {
        var planSub = (subTab === 'races' || subTab === 'weekly') ? subTab : (RG.state.subTabs.plan || 'weekly');
        RG.state.subTabs.plan = planSub;
        applySubTab('plan', planSub);
      } else if (tab === 'gear') {
        var gearSub = (subTab === 'shoes' || subTab === 'sync') ? subTab : ((RG.state.subTabs.gear === 'sync') ? 'sync' : 'shoes');
        RG.state.subTabs.gear = gearSub;
        applySubTab('gear', gearSub);
      }

      // Activate view
      document.querySelectorAll('.rg-view').forEach(function (v) {
        v.classList.toggle('is-active', v.id === 'view-' + tab);
      });

      // Activate bottom nav item
      document.querySelectorAll('.rg-nav-item').forEach(function (btn) {
        var active = btn.getAttribute('data-tab') === tab;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });

      window.scrollTo({ top: 0, behavior: 'instant' });
      RG.save(true);
      RG.renderAll();
      RG.emit('rg:tab-changed', { tab: tab, subTab: subTab || RG.state.subTabs[tab] || null });
    },

    registerModule: function (name, mod) {
      if (!name || !mod) return;
      _modules[name] = mod;
      if (_moduleOrder.indexOf(name) === -1) _moduleOrder.push(name);

      if (_booted) {
        safeRun(name, 'init', mod.init);
        safeRun(name, 'render', mod.render);
      }
    },

    renderAll: function () {
      updateShellChrome();
      for (var i = 0; i < _moduleOrder.length; i++) {
        var name = _moduleOrder[i];
        var mod = _modules[name];
        if (mod && typeof mod.render === 'function') {
          safeRun(name, 'render', mod.render);
        }
      }
    },

    openProfileModal: function () {
      var p = RG.state.profile || {};
      var html =
        '<div class="rg-modal-close-row">' +
          '<div style="display:flex;align-items:center;gap:10px;">' +
            '<img src="' + RG.mascot('profile') + '" alt="프로필 마스코트" style="width:42px;height:42px;object-fit:contain;">' +
            '<div>' +
              '<h3 class="rg-modal-title">러너 프로필 설정</h3>' +
              '<div style="font-size:11.5px;color:var(--rg-muted);">신체·PB 정보는 AI 코치와 신발 수명 계산에 반영돼요</div>' +
            '</div>' +
          '</div>' +
          '<button type="button" class="rg-modal-x" id="rg-prof-close" aria-label="닫기">✕</button>' +
        '</div>' +
        '<form id="rg-profile-form" class="rg-form-grid">' +
          '<div class="rg-field full">' +
            '<label for="pf-nick">러너 별명</label>' +
            '<input id="pf-nick" class="rg-input" type="text" maxlength="16" value="' + escapeAttr(p.nickname || '러너자이져') + '" required>' +
          '</div>' +
          '<div class="rg-field">' +
            '<label for="pf-weight">체중 (kg)</label>' +
            '<input id="pf-weight" class="rg-input" type="number" step="0.5" min="35" max="150" value="' + (p.weight || 70) + '">' +
          '</div>' +
          '<div class="rg-field">' +
            '<label for="pf-height">키 (cm)</label>' +
            '<input id="pf-height" class="rg-input" type="number" min="130" max="220" value="' + (p.height || 175) + '">' +
          '</div>' +
          '<div class="rg-field">' +
            '<label for="pf-age">나이 (세)</label>' +
            '<input id="pf-age" class="rg-input" type="number" min="12" max="90" value="' + (p.age || 34) + '">' +
          '</div>' +
          '<div class="rg-field">' +
            '<label for="pf-wgoal">주간 목표 (km)</label>' +
            '<input id="pf-wgoal" class="rg-input" type="number" min="5" max="200" value="' + (p.weeklyGoalKm || 42) + '">' +
          '</div>' +
          '<div class="rg-field">' +
            '<label for="pf-pb10k">10K PB</label>' +
            '<input id="pf-pb10k" class="rg-input" type="text" placeholder="46:30" value="' + escapeAttr(p.pb10k || '') + '">' +
          '</div>' +
          '<div class="rg-field">' +
            '<label for="pf-pbhalf">하프 PB</label>' +
            '<input id="pf-pbhalf" class="rg-input" type="text" placeholder="1:43:20" value="' + escapeAttr(p.pbHalf || '') + '">' +
          '</div>' +
          '<div class="rg-field full">' +
            '<label for="pf-pbfull">풀코스 PB</label>' +
            '<input id="pf-pbfull" class="rg-input" type="text" placeholder="3:52:00" value="' + escapeAttr(p.pbFull || '') + '">' +
          '</div>' +
          '<div class="rg-field full" style="display:flex;gap:8px;margin-top:6px;">' +
            '<button type="submit" class="rg-btn rg-btn-primary" style="flex:1;">저장하기</button>' +
            '<button type="button" id="rg-replay-intro-btn" class="rg-btn rg-btn-secondary">인트로 보기</button>' +
          '</div>' +
          '<div class="rg-field full" style="text-align:center;margin-top:4px;">' +
            '<button type="button" id="rg-reset-all-btn" style="background:none;border:0;color:#9CA3AF;font-size:11.5px;text-decoration:underline;">초기 샘플 데이터로 되돌리기</button>' +
          '</div>' +
        '</form>';

      RG.openModal(html);

      var closeBtn = document.getElementById('rg-prof-close');
      if (closeBtn) closeBtn.addEventListener('click', RG.closeModal);

      var replayBtn = document.getElementById('rg-replay-intro-btn');
      if (replayBtn) {
        replayBtn.addEventListener('click', function () {
          RG.closeModal();
          RG.replayIntro();
        });
      }

      var resetBtn = document.getElementById('rg-reset-all-btn');
      if (resetBtn) {
        resetBtn.addEventListener('click', function () {
          if (window.confirm('저장된 기록과 설정을 초기 샘플 상태로 되돌릴까요?')) {
            localStorage.removeItem(STORAGE_KEY);
            RG.state = createDefaultState();
            RG.state.hasEnteredApp = true;
            RG.save();
            RG.closeModal();
            RG.renderAll();
            RG.toast('초기 상태로 되돌렸어요 ⚡');
          }
        });
      }

      var form = document.getElementById('rg-profile-form');
      if (form) {
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          RG.state.profile.nickname = (document.getElementById('pf-nick').value || '러너자이져').trim();
          RG.state.profile.weight = Number(document.getElementById('pf-weight').value) || 70;
          RG.state.profile.height = Number(document.getElementById('pf-height').value) || 175;
          RG.state.profile.age = Number(document.getElementById('pf-age').value) || 34;
          RG.state.profile.weeklyGoalKm = Number(document.getElementById('pf-wgoal').value) || 40;
          RG.state.profile.pb10k = (document.getElementById('pf-pb10k').value || '').trim();
          RG.state.profile.pbHalf = (document.getElementById('pf-pbhalf').value || '').trim();
          RG.state.profile.pbFull = (document.getElementById('pf-pbfull').value || '').trim();
          RG.save();
          RG.closeModal();
          RG.renderAll();
          RG.toast('프로필 저장 완료 ⚡');
        });
      }
    },

    replayIntro: function () {
      var welcome = document.getElementById('screen-welcome');
      var splash = document.getElementById('screen-splash');
      if (welcome) {
        welcome.classList.remove('rg-hidden', 'is-leaving');
      }
      if (splash) {
        splash.classList.remove('rg-hidden', 'is-leaving');
        runSplashAnimation(true);
      }
    }
  };

  function escapeAttr(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  }

  function safeRun(modName, fnName, fn) {
    if (typeof fn !== 'function') return;
    try {
      fn();
    } catch (err) {
      console.error('[RG] Module "' + modName + '" ' + fnName + '() error:', err);
    }
  }

  function applySubTab(group, sub) {
    var btns = document.querySelectorAll('[data-sub-group="' + group + '"]');
    btns.forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-subtab') === sub);
    });
    var slots = document.querySelectorAll('[data-slot-group="' + group + '"]');
    slots.forEach(function (s) {
      s.classList.toggle('is-active', s.getAttribute('data-subslot') === sub);
    });
  }

  /* --------------------------------------------------------------------------
     Shell Header & Home Hero Live Sync
     -------------------------------------------------------------------------- */
  function updateShellChrome() {
    var state = RG.state || {};
    var goal = state.primaryGoal || {};
    var profile = state.profile || {};
    var workouts = Array.isArray(state.workouts) ? state.workouts : [];

    // Header D-Day pill
    var headerDday = document.getElementById('rg-header-dday');
    if (headerDday) {
      headerDday.textContent = formatDDay(goal.date);
    }

    // Home Hero Greeting & Stats
    var nickEl = document.getElementById('rg-hero-nick');
    if (nickEl) nickEl.textContent = (profile.nickname || '러너자이져') + '님, 오늘도 달려볼까요?';

    // Weekly km (last 7 days)
    var now = new Date();
    var weekAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    var weeklyKm = 0;
    workouts.forEach(function (w) {
      if (!w || !w.date) return;
      var parts = String(w.date).split('-');
      if (parts.length === 3) {
        var wd = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        if (wd >= weekAgo) weeklyKm += Number(w.distanceKm || w.distance || 0);
      }
    });

    var latest = workouts[0];
    var elWeek = document.getElementById('rg-hero-week-km');
    var elPace = document.getElementById('rg-hero-last-pace');
    var elCount = document.getElementById('rg-hero-run-count');
    var elGoalName = document.getElementById('rg-hero-goal-name');
    var elGoalTag = document.getElementById('rg-hero-goal-dday');

    if (elWeek) elWeek.innerHTML = weeklyKm.toFixed(1) + '<span class="rg-hero-stat-unit">km</span>';
    if (elPace) elPace.textContent = latest ? (latest.avgPace || formatPace(latest.avgPaceSec)) : "-'--\"";
    if (elCount) elCount.innerHTML = workouts.length + '<span class="rg-hero-stat-unit">회</span>';
    if (elGoalName) {
      elGoalName.textContent = '🎯 ' + (goal.name || '목표 대회를 선택하세요') + (goal.targetTime ? ' · ' + goal.targetTime : '');
    }
    if (elGoalTag) elGoalTag.textContent = formatDDay(goal.date);
  }

  /* --------------------------------------------------------------------------
     Splash Animation (0% -> 100% Battery Charge) & Welcome Transition
     -------------------------------------------------------------------------- */
  var _splashRaf = null;
  var _splashDone = false;

  function finishSplash(forceWelcome) {
    if (_splashDone && !forceWelcome) return;
    _splashDone = true;
    if (_splashRaf) cancelAnimationFrame(_splashRaf);

    var splash = document.getElementById('screen-splash');
    var welcome = document.getElementById('screen-welcome');
    var shell = document.getElementById('app-shell');

    var showWelcome = forceWelcome || !RG.state.hasEnteredApp;

    if (showWelcome) {
      if (welcome) welcome.classList.remove('rg-hidden', 'is-leaving');
      if (shell) shell.classList.add('rg-hidden');
    } else {
      if (welcome) welcome.classList.add('rg-hidden');
      if (shell) shell.classList.remove('rg-hidden');
    }

    if (splash) {
      splash.classList.add('is-leaving');
      setTimeout(function () {
        splash.classList.add('rg-hidden');
      }, 460);
    }
  }

  function runSplashAnimation(forceWelcome) {
    _splashDone = false;
    var fill = document.getElementById('splash-battery-fill');
    var cap = document.getElementById('splash-battery-cap');
    var pctNum = document.getElementById('splash-pct');
    var pctMeta = document.getElementById('splash-meta-pct');
    var bar = document.getElementById('splash-bar');
    var sub = document.getElementById('splash-sub');

    if (cap) cap.classList.remove('is-full');

    var duration = 2000;
    var startTs = null;

    function tick(ts) {
      if (!startTs) startTs = ts;
      var elapsed = ts - startTs;
      var raw = Math.min(1, elapsed / duration);
      // Ease out cubic for snappy athletic charge feel
      var eased = 1 - Math.pow(1 - raw, 2.4);
      var pct = Math.min(100, Math.round(eased * 100));

      if (fill) fill.style.height = pct + '%';
      if (bar) bar.style.width = pct + '%';
      if (pctNum) pctNum.textContent = pct + '%';
      if (pctMeta) pctMeta.textContent = pct + '%';

      if (sub) {
        if (pct < 40) sub.textContent = '지치지 않는 러너의 에너지를 충전하고 있어요';
        else if (pct < 82) sub.textContent = 'AI 코치 & 실시간 러닝 엔진 연결 중';
        else sub.textContent = '100% CHARGED! 달릴 준비 완료 ⚡';
      }

      if (pct >= 98 && cap) cap.classList.add('is-full');

      if (raw < 1 && !_splashDone) {
        _splashRaf = requestAnimationFrame(tick);
      } else if (!_splashDone) {
        setTimeout(function () {
          finishSplash(forceWelcome);
        }, 280);
      }
    }

    _splashRaf = requestAnimationFrame(tick);
  }

  /* --------------------------------------------------------------------------
     Wire Shell Events & Boot All Registered Modules
     -------------------------------------------------------------------------- */
  function bindShellControls() {
    // Skip Splash
    var skipBtn = document.getElementById('btn-skip-splash');
    if (skipBtn) {
      skipBtn.addEventListener('click', function () {
        finishSplash(false);
      });
    }

    // Enter App from Welcome
    var enterBtn = document.getElementById('btn-enter-app');
    if (enterBtn) {
      enterBtn.addEventListener('click', function () {
        RG.state.hasEnteredApp = true;
        RG.save(true);
        var welcome = document.getElementById('screen-welcome');
        var shell = document.getElementById('app-shell');
        if (shell) shell.classList.remove('rg-hidden');
        if (welcome) {
          welcome.classList.add('is-leaving');
          setTimeout(function () {
            welcome.classList.add('rg-hidden');
          }, 320);
        }
        RG.navigate(RG.state.activeTab || 'home');
      });
    }

    // Bottom Tab Bar
    document.querySelectorAll('.rg-nav-item').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tab = btn.getAttribute('data-tab');
        RG.navigate(tab);
      });
    });

    // Sub-tab Segmented Controls
    document.querySelectorAll('.rg-seg-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var group = btn.getAttribute('data-sub-group');
        var sub = btn.getAttribute('data-subtab');
        RG.navigate(group, sub);
      });
    });

    // Header Brand Logo -> Home
    var brandBtn = document.getElementById('rg-brand-home');
    if (brandBtn) {
      brandBtn.addEventListener('click', function () {
        RG.navigate('home');
      });
    }

    // Header D-Day Pill & Home Goal Bar -> Plan / Races
    var ddayBtn = document.getElementById('rg-header-dday-btn');
    if (ddayBtn) {
      ddayBtn.addEventListener('click', function () {
        RG.navigate('plan', 'races');
      });
    }
    var heroGoalBar = document.getElementById('rg-hero-goal-bar');
    if (heroGoalBar) {
      heroGoalBar.addEventListener('click', function () {
        RG.navigate('plan', 'races');
      });
    }

    // Profile Avatar Button
    var profBtn = document.getElementById('rg-profile-btn');
    if (profBtn) {
      profBtn.addEventListener('click', function () {
        RG.openProfileModal();
      });
    }

    // ESC closes modal
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') RG.closeModal();
    });

    // Global Event Bus Sync Listeners
    ['rg:workout-synced', 'rg:goal-changed', 'rg:shoe-updated', 'rg:plan-updated', 'rg:state-changed'].forEach(function (evName) {
      window.addEventListener(evName, function () {
        updateShellChrome();
      });
    });
  }

  function boot() {
    bindShellControls();

    // Ensure correct initial subtabs & active tab
    applySubTab('plan', (RG.state.subTabs && RG.state.subTabs.plan) || 'weekly');
    applySubTab('gear', (RG.state.subTabs && RG.state.subTabs.gear === 'sync') ? 'sync' : 'shoes');
    var initTab = RG.state.activeTab || 'home';
    document.querySelectorAll('.rg-view').forEach(function (v) {
      v.classList.toggle('is-active', v.id === 'view-' + initTab);
    });
    document.querySelectorAll('.rg-nav-item').forEach(function (b) {
      var active = b.getAttribute('data-tab') === initTab;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    updateShellChrome();

    // Mark booted & init/render all registered modules
    _booted = true;
    for (var i = 0; i < _moduleOrder.length; i++) {
      var name = _moduleOrder[i];
      safeRun(name, 'init', _modules[name].init);
    }
    for (var j = 0; j < _moduleOrder.length; j++) {
      var name2 = _moduleOrder[j];
      safeRun(name2, 'render', _modules[name2].render);
    }

    // Run Splash Screen
    runSplashAnimation(false);
  }

  RG.load();
  window.RG = RG;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
