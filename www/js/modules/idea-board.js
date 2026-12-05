/**
 * RUNNERGIZER — 트렌드 영감 메모 카드 보드 모듈
 * 마운트 슬롯: #slot-gear-ideas
 * 상태 저장: window.RG.state.ideas / window.RG.save()
 */
(function () {
  'use strict';

  var MODULE_NAME = 'idea-board';
  var SLOT_ID = 'slot-gear-ideas';
  var STYLE_ID = 'rg-idea-board-style';

  var TAGS = ['전체', '트렌드', '디자인', '훈련', 'SNS', '장비'];
  var INPUT_TAGS = ['트렌드', '디자인', '훈련', 'SNS', '장비'];

  var TAG_META = {
    '트렌드': { icon: '🔥', color: '#FC4C02', bg: 'rgba(252, 76, 2, 0.12)' },
    '디자인': { icon: '🎨', color: '#7C3AED', bg: 'rgba(124, 58, 237, 0.12)' },
    '훈련':   { icon: '⚡', color: '#059669', bg: 'rgba(5, 150, 105, 0.12)' },
    'SNS':    { icon: '📸', color: '#E11D48', bg: 'rgba(225, 29, 72, 0.12)' },
    '장비':   { icon: '👟', color: '#D97706', bg: 'rgba(217, 119, 6, 0.12)' }
  };

  var DEFAULT_IDEAS = [
    {
      id: 'idea-seed-1',
      tag: '트렌드',
      title: '위성 코스 릴스',
      body: '실제 위성 지도 위로 내가 뛴 경로가 오렌지 네온 선으로 그려지는 15초 리플레이.',
      source: 'Strava',
      pinned: true,
      createdAt: '2026-04-01'
    },
    {
      id: 'idea-seed-2',
      tag: '디자인',
      title: '빅 넘버 매거진 뷰',
      body: '긴 설명은 덜어내고 거리·페이스·D-Day 숫자만 포스터처럼 시원하게 배치.',
      source: 'NRC',
      pinned: true,
      createdAt: '2026-04-01'
    },
    {
      id: 'idea-seed-3',
      tag: '트렌드',
      title: '러닝 에너지 배터리',
      body: '최근 7일 훈련량과 휴식을 0~100% 배터리로 보여줘 오늘 강도를 1초 판단.',
      source: 'Garmin',
      pinned: false,
      createdAt: '2026-04-01'
    },
    {
      id: 'idea-seed-4',
      tag: '디자인',
      title: '마스코트 감정 피드백',
      body: '완주·신발 교체·응원 순간마다 번개 마스코트가 짧고 유쾌하게 말을 걸어요.',
      source: '러너자이져',
      pinned: false,
      createdAt: '2026-04-01'
    },
    {
      id: 'idea-seed-5',
      tag: '훈련',
      title: 'D-Day 역산 주기화',
      body: '목표 대회만 고르면 기초→강화→절정→컨디션 조절 주간 일정이 자동 완성.',
      source: 'Runna',
      pinned: false,
      createdAt: '2026-04-01'
    },
    {
      id: 'idea-seed-6',
      tag: '훈련',
      title: '80/20 존2 밸런스',
      body: '주간 거리의 80%는 편한 대화 페이스로 채워 부상 없이 지구력 끌어올리기.',
      source: 'Coros',
      pinned: false,
      createdAt: '2026-04-01'
    },
    {
      id: 'idea-seed-7',
      tag: 'SNS',
      title: '내 사진 투명 스티커',
      body: '러닝 인증샷 위에 주황 투명 기록·코스 스티커를 얹어 인스타 스토리로 바로 저장.',
      source: 'Strava',
      pinned: false,
      createdAt: '2026-04-01'
    },
    {
      id: 'idea-seed-8',
      tag: 'SNS',
      title: '안심 크루 번개 응원',
      body: '체중·집 주변 위치는 자동 숨김, 크루 완주엔 🔥·⚡ 한 번으로 가볍게 응원.',
      source: '러너자이져',
      pinned: false,
      createdAt: '2026-04-01'
    },
    {
      id: 'idea-seed-9',
      tag: '장비',
      title: '완주 직후 신발 매칭',
      body: '기록 동기화 직후 "오늘 신은 신발은?" 원탭 선택으로 마일리지 자동 누적.',
      source: '러너자이져',
      pinned: false,
      createdAt: '2026-04-01'
    },
    {
      id: 'idea-seed-10',
      tag: '장비',
      title: '500km 쿠션 수명 알람',
      body: '데일리화·카본화 누적 거리를 따로 챙기고 교체 시기를 놓치지 않게 안내.',
      source: 'Garmin',
      pinned: false,
      createdAt: '2026-04-01'
    }
  ];

  // 모듈 내부 UI 상태
  var uiState = {
    activeTag: '전체',
    composerOpen: false,
    draftTag: '트렌드',
    draftPinned: false,
    isInternalSave: false,
    eventsBound: false
  };

  function getRG() {
    return window.RG || null;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function todayString() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function cloneDefaults() {
    return DEFAULT_IDEAS.map(function (item) {
      return {
        id: item.id,
        tag: item.tag,
        title: item.title,
        body: item.body,
        source: item.source,
        pinned: !!item.pinned,
        createdAt: item.createdAt
      };
    });
  }

  function normalizeIdea(item, idx) {
    if (!item || typeof item !== 'object') return null;
    var tag = item.tag || item.category || '트렌드';
    if (INPUT_TAGS.indexOf(tag) === -1) tag = '트렌드';
    var title = String(item.title || '').trim();
    var body = String(item.body || item.text || item.memo || '').trim();
    if (!title && !body) return null;
    if (!title) {
      title = body.slice(0, 18);
    }
    return {
      id: String(item.id || ('idea-' + Date.now() + '-' + idx)),
      tag: tag,
      title: title,
      body: body,
      source: String(item.source || '내 메모').trim() || '내 메모',
      pinned: !!item.pinned,
      createdAt: String(item.createdAt || todayString())
    };
  }

  function persistState() {
    var RG = getRG();
    if (!RG || typeof RG.save !== 'function') return;
    uiState.isInternalSave = true;
    try {
      RG.save();
    } finally {
      uiState.isInternalSave = false;
    }
  }

  function notifyToast(msg) {
    var RG = getRG();
    if (RG && typeof RG.toast === 'function') {
      RG.toast(msg);
    }
  }

  function ensureIdeas() {
    var RG = getRG();
    if (!RG) return cloneDefaults();
    if (!RG.state) RG.state = {};

    if (!Array.isArray(RG.state.ideas)) {
      RG.state.ideas = cloneDefaults();
      RG.state.ideasCleared = false;
      persistState();
      return RG.state.ideas;
    }

    if (RG.state.ideas.length === 0 && !RG.state.ideasCleared) {
      RG.state.ideas = cloneDefaults();
      persistState();
      return RG.state.ideas;
    }

    // 데이터 형식 안전 정규화
    var cleaned = [];
    for (var i = 0; i < RG.state.ideas.length; i++) {
      var norm = normalizeIdea(RG.state.ideas[i], i);
      if (norm) cleaned.push(norm);
    }
    RG.state.ideas = cleaned;
    return RG.state.ideas;
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.rg-ib { display: flex; flex-direction: column; gap: 14px; padding-bottom: 12px; }',
      '.rg-ib-hero {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 12px;',
      '  padding: 16px; border-radius: 20px;',
      '  background: linear-gradient(135deg, #111827 0%, #1F2937 60%, #2C1810 100%);',
      '  color: #FFFFFF; position: relative; overflow: hidden;',
      '  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.14);',
      '}',
      '.rg-ib-hero::after {',
      '  content: ""; position: absolute; right: -24px; top: -24px; width: 110px; height: 110px;',
      '  border-radius: 50%; background: radial-gradient(circle, rgba(252,76,2,0.38) 0%, rgba(252,76,2,0) 70%);',
      '  pointer-events: none;',
      '}',
      '.rg-ib-hero-left { display: flex; align-items: center; gap: 12px; min-width: 0; z-index: 1; }',
      '.rg-ib-mascot {',
      '  width: 48px; height: 48px; border-radius: 14px; flex-shrink: 0;',
      '  background: rgba(252, 76, 2, 0.18); border: 1px solid rgba(252, 76, 2, 0.35);',
      '  display: flex; align-items: center; justify-content: center; overflow: hidden;',
      '  font-size: 22px;',
      '}',
      '.rg-ib-mascot img { width: 100%; height: 100%; object-fit: contain; display: block; }',
      '.rg-ib-hero-title { margin: 0; font-size: 17px; font-weight: 800; letter-spacing: -0.02em; color: #FFFFFF; line-height: 1.25; }',
      '.rg-ib-hero-sub { margin: 3px 0 0; font-size: 12px; color: rgba(255,255,255,0.74); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }',
      '.rg-ib-stat-pill {',
      '  display: inline-flex; align-items: center; gap: 3px; padding: 2px 7px; border-radius: 999px;',
      '  background: rgba(252, 76, 2, 0.22); color: #FF9A6C; font-size: 11px; font-weight: 700;',
      '}',
      '.rg-ib-add-btn {',
      '  z-index: 1; flex-shrink: 0; border: none; cursor: pointer;',
      '  background: linear-gradient(135deg, #FC4C02 0%, #FF7A1A 100%);',
      '  color: #FFFFFF; font-size: 13px; font-weight: 800;',
      '  padding: 10px 14px; border-radius: 14px;',
      '  box-shadow: 0 6px 16px rgba(252, 76, 2, 0.35);',
      '  transition: transform 0.15s ease, filter 0.15s ease;',
      '  white-space: nowrap;',
      '}',
      '.rg-ib-add-btn:active { transform: scale(0.96); }',
      '.rg-ib-add-btn.is-open { background: rgba(255,255,255,0.14); box-shadow: none; }',

      /* 새 메모 작성 카드 */
      '.rg-ib-composer {',
      '  background: var(--rg-card, var(--card-bg, var(--surface, #FFFFFF)));',
      '  border: 1.5px solid rgba(252, 76, 2, 0.32);',
      '  border-radius: 20px; padding: 16px;',
      '  box-shadow: 0 10px 26px rgba(252, 76, 2, 0.08);',
      '  display: flex; flex-direction: column; gap: 11px;',
      '  animation: rgIbSlideDown 0.18s ease-out;',
      '}',
      '@keyframes rgIbSlideDown {',
      '  from { opacity: 0; transform: translateY(-6px); }',
      '  to { opacity: 1; transform: translateY(0); }',
      '}',
      '.rg-ib-tag-pick { display: flex; gap: 6px; flex-wrap: wrap; }',
      '.rg-ib-pick-btn {',
      '  border: 1px solid var(--rg-border, var(--border, rgba(15,23,42,0.1)));',
      '  background: var(--rg-bg-soft, var(--bg-soft, #F8F9FB));',
      '  color: var(--rg-text-sub, var(--text-sub, #475569));',
      '  font-size: 12px; font-weight: 700; padding: 6px 11px; border-radius: 999px;',
      '  cursor: pointer; transition: all 0.15s ease;',
      '}',
      '.rg-ib-pick-btn.is-active {',
      '  background: #FC4C02; border-color: #FC4C02; color: #FFFFFF;',
      '  box-shadow: 0 4px 10px rgba(252, 76, 2, 0.25);',
      '}',
      '.rg-ib-input, .rg-ib-textarea {',
      '  width: 100%; box-sizing: border-box;',
      '  border: 1.5px solid var(--rg-border, var(--border, rgba(15,23,42,0.1)));',
      '  background: var(--rg-bg-soft, var(--bg-soft, #F8F9FB));',
      '  color: var(--rg-text, var(--text, #0F172A));',
      '  border-radius: 12px; padding: 10px 12px; font-size: 14px; font-family: inherit;',
      '  outline: none; transition: border-color 0.15s ease, background 0.15s ease;',
      '}',
      '.rg-ib-input:focus, .rg-ib-textarea:focus {',
      '  border-color: #FC4C02; background: var(--rg-card, var(--card-bg, #FFFFFF));',
      '}',
      '.rg-ib-textarea { resize: none; min-height: 68px; line-height: 1.45; }',
      '.rg-ib-form-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }',
      '.rg-ib-source-input { flex: 1; min-width: 130px; padding: 8px 11px; font-size: 12.5px; }',
      '.rg-ib-pin-check {',
      '  border: 1.5px solid var(--rg-border, rgba(15,23,42,0.12));',
      '  background: transparent; color: var(--rg-text-sub, #475569);',
      '  border-radius: 10px; padding: 7px 11px; font-size: 12px; font-weight: 700;',
      '  cursor: pointer; white-space: nowrap; transition: all 0.15s ease;',
      '}',
      '.rg-ib-pin-check.is-active {',
      '  border-color: #FC4C02; background: rgba(252,76,2,0.1); color: #FC4C02;',
      '}',
      '.rg-ib-submit-row { display: flex; justify-content: flex-end; gap: 8px; margin-top: 2px; }',
      '.rg-ib-btn-ghost {',
      '  border: none; background: transparent; color: var(--rg-text-sub, #64748B);',
      '  font-size: 13px; font-weight: 700; padding: 9px 14px; border-radius: 12px; cursor: pointer;',
      '}',
      '.rg-ib-btn-primary {',
      '  border: none; background: linear-gradient(135deg, #FC4C02 0%, #FF7A1A 100%);',
      '  color: #FFFFFF; font-size: 13px; font-weight: 800; padding: 9px 18px; border-radius: 12px;',
      '  cursor: pointer; box-shadow: 0 4px 12px rgba(252,76,2,0.28);',
      '}',

      /* 태그 필터 바 */
      '.rg-ib-filters {',
      '  display: flex; gap: 7px; overflow-x: auto; padding: 2px 2px 4px;',
      '  scrollbar-width: none; -ms-overflow-style: none;',
      '}',
      '.rg-ib-filters::-webkit-scrollbar { display: none; }',
      '.rg-ib-filter-pill {',
      '  flex-shrink: 0; border: 1px solid var(--rg-border, rgba(15,23,42,0.1));',
      '  background: var(--rg-card, var(--surface, #FFFFFF));',
      '  color: var(--rg-text-sub, #475569);',
      '  border-radius: 999px; padding: 7px 13px; font-size: 12.5px; font-weight: 700;',
      '  display: inline-flex; align-items: center; gap: 5px; cursor: pointer;',
      '  transition: all 0.15s ease;',
      '}',
      '.rg-ib-filter-pill.is-active {',
      '  background: #FC4C02; border-color: #FC4C02; color: #FFFFFF;',
      '  box-shadow: 0 4px 12px rgba(252, 76, 2, 0.25);',
      '}',
      '.rg-ib-filter-cnt {',
      '  font-size: 11px; font-weight: 800; opacity: 0.78;',
      '  font-family: Montserrat, Pretendard, sans-serif;',
      '}',

      /* 핀터레스트 매소너리 보드 */
      '.rg-ib-board {',
      '  column-count: 2; column-gap: 11px;',
      '}',
      '@media (max-width: 340px) { .rg-ib-board { column-count: 1; } }',
      '@media (min-width: 680px) { .rg-ib-board { column-count: 3; } }',

      '.rg-ib-card {',
      '  break-inside: avoid; -webkit-column-break-inside: avoid;',
      '  margin-bottom: 11px; padding: 14px 13px 12px; border-radius: 18px;',
      '  background: var(--rg-card, var(--surface, #FFFFFF));',
      '  border: 1px solid var(--rg-border, rgba(15,23,42,0.08));',
      '  box-shadow: 0 4px 14px rgba(15, 23, 42, 0.045);',
      '  display: flex; flex-direction: column; gap: 8px;',
      '  position: relative; transition: transform 0.16s ease, box-shadow 0.16s ease;',
      '}',
      '.rg-ib-card:active { transform: scale(0.985); }',
      '.rg-ib-card.is-pinned {',
      '  border: 1.5px solid rgba(252, 76, 2, 0.55);',
      '  background: linear-gradient(180deg, rgba(252, 76, 2, 0.055) 0%, var(--rg-card, var(--surface, #FFFFFF)) 46%);',
      '  box-shadow: 0 8px 20px rgba(252, 76, 2, 0.11);',
      '}',
      '.rg-ib-card-top {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 6px;',
      '}',
      '.rg-ib-tag-badge {',
      '  display: inline-flex; align-items: center; gap: 3px;',
      '  padding: 3px 8px; border-radius: 999px; font-size: 11px; font-weight: 800;',
      '  letter-spacing: -0.01em;',
      '}',
      '.rg-ib-actions { display: inline-flex; align-items: center; gap: 2px; }',
      '.rg-ib-icon-btn {',
      '  width: 28px; height: 28px; border-radius: 9px; border: none;',
      '  background: transparent; color: var(--rg-text-muted, #94A3B8);',
      '  display: inline-flex; align-items: center; justify-content: center;',
      '  cursor: pointer; font-size: 13px; transition: all 0.14s ease;',
      '}',
      '.rg-ib-icon-btn:hover { background: rgba(15, 23, 42, 0.06); }',
      '.rg-ib-icon-btn.is-pinned-btn {',
      '  color: #FC4C02; background: rgba(252, 76, 2, 0.12);',
      '}',
      '.rg-ib-icon-btn.is-del-btn:hover { color: #E11D48; background: rgba(225, 29, 72, 0.1); }',

      '.rg-ib-card-title {',
      '  margin: 0; font-size: 14.5px; font-weight: 800; line-height: 1.32;',
      '  letter-spacing: -0.02em; color: var(--rg-text, #0F172A); word-break: keep-all;',
      '}',
      '.rg-ib-card-body {',
      '  margin: 0; font-size: 12.5px; line-height: 1.5;',
      '  color: var(--rg-text-sub, #475569); word-break: keep-all;',
      '}',
      '.rg-ib-card-foot {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 6px;',
      '  margin-top: 2px; padding-top: 8px;',
      '  border-top: 1px dashed var(--rg-border, rgba(15,23,42,0.08));',
      '  font-size: 11px; color: var(--rg-text-muted, #94A3B8);',
      '}',
      '.rg-ib-source {',
      '  font-weight: 700; color: var(--rg-text-sub, #64748B);',
      '  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;',
      '}',
      '.rg-ib-pin-label {',
      '  color: #FC4C02; font-weight: 800; font-size: 10.5px; flex-shrink: 0;',
      '}',

      /* 빈 상태 */
      '.rg-ib-empty {',
      '  text-align: center; padding: 34px 18px; border-radius: 20px;',
      '  background: var(--rg-card, var(--surface, #FFFFFF));',
      '  border: 1.5px dashed var(--rg-border, rgba(15,23,42,0.14));',
      '  display: flex; flex-direction: column; align-items: center; gap: 10px;',
      '}',
      '.rg-ib-empty-icon { font-size: 32px; }',
      '.rg-ib-empty-title { margin: 0; font-size: 15px; font-weight: 800; color: var(--rg-text, #0F172A); }',
      '.rg-ib-empty-sub { margin: 0; font-size: 12.5px; color: var(--rg-text-sub, #64748B); }',
      '.rg-ib-empty-btns { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; margin-top: 4px; }',

      /* 하단 복원 바 */
      '.rg-ib-footer-bar {',
      '  display: flex; align-items: center; justify-content: space-between;',
      '  padding: 2px 4px; font-size: 11.5px; color: var(--rg-text-muted, #94A3B8);',
      '}',
      '.rg-ib-reset-btn {',
      '  border: none; background: transparent; color: var(--rg-text-sub, #64748B);',
      '  font-size: 11.5px; font-weight: 700; text-decoration: underline; cursor: pointer; padding: 4px;',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function getMascotHtml() {
    var RG = getRG();
    if (RG && typeof RG.mascot === 'function') {
      var src = RG.mascot('profile');
      if (src) {
        return '<img src="' + escapeHtml(src) + '" alt="러너자이져" onerror="this.parentNode.textContent=\'⚡\'">';
      }
    }
    return '⚡';
  }

  function getSortedFilteredIdeas(ideas) {
    var filtered = uiState.activeTag === '전체'
      ? ideas.slice()
      : ideas.filter(function (item) { return item.tag === uiState.activeTag; });

    // 핀 고정 카드 우선, 같은 그룹 내에서는 현재 배열 순서 유지
    return filtered.sort(function (a, b) {
      if (!!a.pinned === !!b.pinned) return 0;
      return a.pinned ? -1 : 1;
    });
  }

  function renderComposer() {
    if (!uiState.composerOpen) return '';
    var tagButtons = INPUT_TAGS.map(function (t) {
      var meta = TAG_META[t];
      var active = uiState.draftTag === t ? ' is-active' : '';
      return '<button type="button" class="rg-ib-pick-btn' + active + '" data-ib-pick-tag="' + escapeHtml(t) + '">' +
        meta.icon + ' ' + escapeHtml(t) +
      '</button>';
    }).join('');

    return [
      '<form class="rg-ib-composer" data-ib-form="1">',
      '  <div class="rg-ib-tag-pick">' + tagButtons + '</div>',
      '  <input class="rg-ib-input" type="text" name="title" maxlength="40" placeholder="한 줄 제목 (예: 한강 야간런 페이스 감각)" required>',
      '  <textarea class="rg-ib-textarea" name="body" maxlength="180" placeholder="떠오른 영감이나 러닝 메모를 짧게 적어보세요" required></textarea>',
      '  <div class="rg-ib-form-row">',
      '    <input class="rg-ib-input rg-ib-source-input" type="text" name="source" maxlength="20" placeholder="출처·태그 (선택, 예: 내 메모)">',
      '    <button type="button" class="rg-ib-pin-check' + (uiState.draftPinned ? ' is-active' : '') + '" data-ib-toggle-draft-pin="1">📌 상단 고정</button>',
      '  </div>',
      '  <div class="rg-ib-submit-row">',
      '    <button type="button" class="rg-ib-btn-ghost" data-ib-close-composer="1">닫기</button>',
      '    <button type="submit" class="rg-ib-btn-primary">카드 꽂기</button>',
      '  </div>',
      '</form>'
    ].join('\n');
  }

  function renderFilters(ideas) {
    var counts = { '전체': ideas.length };
    for (var i = 0; i < ideas.length; i++) {
      var t = ideas[i].tag;
      counts[t] = (counts[t] || 0) + 1;
    }

    return '<div class="rg-ib-filters" role="tablist" aria-label="영감 태그 필터">' +
      TAGS.map(function (tag) {
        var isActive = uiState.activeTag === tag;
        var count = counts[tag] || 0;
        var prefix = tag === '전체' ? '' : (TAG_META[tag].icon + ' ');
        return '<button type="button" role="tab" aria-selected="' + (isActive ? 'true' : 'false') + '" ' +
          'class="rg-ib-filter-pill' + (isActive ? ' is-active' : '') + '" data-ib-filter="' + escapeHtml(tag) + '">' +
          prefix + escapeHtml(tag) + ' <span class="rg-ib-filter-cnt">' + count + '</span>' +
        '</button>';
      }).join('') +
    '</div>';
  }

  function renderCard(item) {
    var meta = TAG_META[item.tag] || TAG_META['트렌드'];
    var pinBtnClass = item.pinned ? 'rg-ib-icon-btn is-pinned-btn' : 'rg-ib-icon-btn';
    var pinTitle = item.pinned ? '고정 해제' : '상단 고정';

    return [
      '<article class="rg-ib-card' + (item.pinned ? ' is-pinned' : '') + '" data-ib-id="' + escapeHtml(item.id) + '">',
      '  <div class="rg-ib-card-top">',
      '    <span class="rg-ib-tag-badge" style="color:' + meta.color + ';background:' + meta.bg + ';">' +
             meta.icon + ' ' + escapeHtml(item.tag) +
           '</span>',
      '    <div class="rg-ib-actions">',
      '      <button type="button" class="' + pinBtnClass + '" data-ib-pin="' + escapeHtml(item.id) + '" aria-label="' + pinTitle + '" title="' + pinTitle + '">📌</button>',
      '      <button type="button" class="rg-ib-icon-btn is-del-btn" data-ib-del="' + escapeHtml(item.id) + '" aria-label="삭제" title="삭제">✕</button>',
      '    </div>',
      '  </div>',
      '  <h4 class="rg-ib-card-title">' + escapeHtml(item.title) + '</h4>',
      item.body ? '  <p class="rg-ib-card-body">' + escapeHtml(item.body) + '</p>' : '',
      '  <div class="rg-ib-card-foot">',
      '    <span class="rg-ib-source">' + escapeHtml(item.source || '내 메모') + '</span>',
      item.pinned
        ? '    <span class="rg-ib-pin-label">고정됨</span>'
        : '    <span>' + escapeHtml((item.createdAt || '').slice(5)) + '</span>',
      '  </div>',
      '</article>'
    ].join('\n');
  }

  function renderBoard(ideas, list) {
    if (list.length === 0) {
      var isTotalEmpty = ideas.length === 0;
      return [
        '<div class="rg-ib-empty">',
        '  <div class="rg-ib-empty-icon">⚡</div>',
        '  <p class="rg-ib-empty-title">' + (isTotalEmpty ? '첫 영감을 꽂아보세요' : '"' + escapeHtml(uiState.activeTag) + '" 메모가 아직 없어요') + '</p>',
        '  <p class="rg-ib-empty-sub">떠오른 러닝 아이디어를 한 줄로 남겨두세요</p>',
        '  <div class="rg-ib-empty-btns">',
        '    <button type="button" class="rg-ib-btn-primary" data-ib-open-composer="1">+ 메모 추가</button>',
        isTotalEmpty ? '    <button type="button" class="rg-ib-btn-ghost" data-ib-restore="1">기본 영감 10개 채우기</button>' : '',
        '  </div>',
        '</div>'
      ].join('\n');
    }

    return '<div class="rg-ib-board">' + list.map(renderCard).join('\n') + '</div>';
  }

  function bindSlotEvents(root) {
    if (!root || root.dataset.ibBound === '1') return;
    root.dataset.ibBound = '1';

    root.addEventListener('click', function (e) {
      var target = e.target;
      if (!target || !target.closest) return;

      // 1. 새 메모 열기/닫기
      var toggleBtn = target.closest('[data-ib-toggle-composer]');
      if (toggleBtn) {
        uiState.composerOpen = !uiState.composerOpen;
        if (uiState.composerOpen && uiState.activeTag !== '전체') {
          uiState.draftTag = uiState.activeTag;
        }
        render();
        if (uiState.composerOpen) {
          var firstInput = root.querySelector('input[name="title"]');
          if (firstInput) firstInput.focus();
        }
        return;
      }

      var openBtn = target.closest('[data-ib-open-composer]');
      if (openBtn) {
        uiState.composerOpen = true;
        if (uiState.activeTag !== '전체') uiState.draftTag = uiState.activeTag;
        render();
        var titleInput = root.querySelector('input[name="title"]');
        if (titleInput) titleInput.focus();
        return;
      }

      var closeBtn = target.closest('[data-ib-close-composer]');
      if (closeBtn) {
        uiState.composerOpen = false;
        uiState.draftPinned = false;
        render();
        return;
      }

      // 2. 작성 폼 태그 선택
      var pickBtn = target.closest('[data-ib-pick-tag]');
      if (pickBtn) {
        uiState.draftTag = pickBtn.getAttribute('data-ib-pick-tag') || '트렌드';
        var allPicks = root.querySelectorAll('[data-ib-pick-tag]');
        for (var i = 0; i < allPicks.length; i++) {
          allPicks[i].classList.toggle('is-active', allPicks[i] === pickBtn);
        }
        return;
      }

      // 3. 작성 폼 상단 고정 토글
      var draftPinBtn = target.closest('[data-ib-toggle-draft-pin]');
      if (draftPinBtn) {
        uiState.draftPinned = !uiState.draftPinned;
        draftPinBtn.classList.toggle('is-active', uiState.draftPinned);
        return;
      }

      // 4. 태그 필터 전환
      var filterBtn = target.closest('[data-ib-filter]');
      if (filterBtn) {
        uiState.activeTag = filterBtn.getAttribute('data-ib-filter') || '전체';
        render();
        return;
      }

      // 5. 카드 핀 고정 / 해제
      var pinBtn = target.closest('[data-ib-pin]');
      if (pinBtn) {
        var pinId = pinBtn.getAttribute('data-ib-pin');
        togglePin(pinId);
        return;
      }

      // 6. 카드 삭제
      var delBtn = target.closest('[data-ib-del]');
      if (delBtn) {
        var delId = delBtn.getAttribute('data-ib-del');
        deleteIdea(delId);
        return;
      }

      // 7. 기본 영감 복원
      var restoreBtn = target.closest('[data-ib-restore]');
      if (restoreBtn) {
        restoreDefaults();
      }
    });

    root.addEventListener('submit', function (e) {
      var form = e.target && e.target.closest ? e.target.closest('[data-ib-form]') : null;
      if (!form) return;
      e.preventDefault();

      var titleEl = form.querySelector('input[name="title"]');
      var bodyEl = form.querySelector('textarea[name="body"]');
      var sourceEl = form.querySelector('input[name="source"]');

      var title = titleEl ? titleEl.value.trim() : '';
      var body = bodyEl ? bodyEl.value.trim() : '';
      var source = sourceEl ? sourceEl.value.trim() : '';

      if (!title || !body) {
        notifyToast('제목과 메모를 입력해 주세요');
        return;
      }

      addIdea({
        tag: uiState.draftTag,
        title: title,
        body: body,
        source: source || '내 메모',
        pinned: uiState.draftPinned
      });
    });
  }

  function addIdea(payload) {
    var RG = getRG();
    var ideas = ensureIdeas();
    var newCard = {
      id: 'idea-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      tag: INPUT_TAGS.indexOf(payload.tag) !== -1 ? payload.tag : '트렌드',
      title: payload.title,
      body: payload.body,
      source: payload.source || '내 메모',
      pinned: !!payload.pinned,
      createdAt: todayString()
    };

    ideas.unshift(newCard);
    if (RG && RG.state) {
      RG.state.ideas = ideas;
      RG.state.ideasCleared = false;
    }
    persistState();

    uiState.composerOpen = false;
    uiState.draftPinned = false;
    if (uiState.activeTag !== '전체' && uiState.activeTag !== newCard.tag) {
      uiState.activeTag = '전체';
    }
    render();
    notifyToast('새 영감 카드를 꽂았어요 ⚡');
  }

  function togglePin(id) {
    var RG = getRG();
    var ideas = ensureIdeas();
    var target = null;
    for (var i = 0; i < ideas.length; i++) {
      if (ideas[i].id === id) {
        ideas[i].pinned = !ideas[i].pinned;
        target = ideas[i];
        break;
      }
    }
    if (!target) return;
    if (RG && RG.state) RG.state.ideas = ideas;
    persistState();
    render();
    notifyToast(target.pinned ? '상단에 고정했어요 📌' : '고정을 해제했어요');
  }

  function deleteIdea(id) {
    var RG = getRG();
    var ideas = ensureIdeas();
    var next = ideas.filter(function (item) { return item.id !== id; });
    if (next.length === ideas.length) return;

    if (RG && RG.state) {
      RG.state.ideas = next;
      RG.state.ideasCleared = next.length === 0;
    }
    persistState();
    render();
    notifyToast('메모 카드를 삭제했어요');
  }

  function restoreDefaults() {
    var RG = getRG();
    var existing = ensureIdeas();
    var existingIds = {};
    for (var i = 0; i < existing.length; i++) {
      existingIds[existing[i].id] = true;
    }
    var defaults = cloneDefaults();
    var merged = existing.slice();
    var added = 0;
    for (var j = 0; j < defaults.length; j++) {
      if (!existingIds[defaults[j].id]) {
        merged.push(defaults[j]);
        added++;
      }
    }
    if (RG && RG.state) {
      RG.state.ideas = merged;
      RG.state.ideasCleared = false;
    }
    persistState();
    uiState.activeTag = '전체';
    render();
    notifyToast(added > 0 ? '기본 트렌드 영감을 채웠어요 ⚡' : '이미 모든 기본 영감이 있어요');
  }

  function render() {
    var root = document.getElementById(SLOT_ID);
    if (!root) return;

    injectStyles();
    bindSlotEvents(root);

    var ideas = ensureIdeas();
    var pinnedCount = ideas.filter(function (item) { return !!item.pinned; }).length;
    var visibleList = getSortedFilteredIdeas(ideas);

    var hasAllDefaults = DEFAULT_IDEAS.every(function (def) {
      return ideas.some(function (item) { return item.id === def.id; });
    });

    root.innerHTML = [
      '<section class="rg-ib" aria-label="영감 메모 보드">',
      '  <div class="rg-ib-hero">',
      '    <div class="rg-ib-hero-left">',
      '      <div class="rg-ib-mascot">' + getMascotHtml() + '</div>',
      '      <div>',
      '        <h3 class="rg-ib-hero-title">영감 보드</h3>',
      '        <p class="rg-ib-hero-sub">',
      '          <span>지치지 않는 러닝 메모</span>',
      '          <span class="rg-ib-stat-pill">' + ideas.length + '개 · 핀 ' + pinnedCount + '</span>',
      '        </p>',
      '      </div>',
      '    </div>',
      '    <button type="button" class="rg-ib-add-btn' + (uiState.composerOpen ? ' is-open' : '') + '" data-ib-toggle-composer="1">',
             uiState.composerOpen ? '닫기' : '+ 새 메모',
           '</button>',
      '  </div>',
      renderComposer(),
      renderFilters(ideas),
      renderBoard(ideas, visibleList),
      ideas.length > 0 ? [
        '  <div class="rg-ib-footer-bar">',
        '    <span>📌 핀 카드는 항상 맨 위에 고정</span>',
        !hasAllDefaults ? '    <button type="button" class="rg-ib-reset-btn" data-ib-restore="1">기본 영감 복원</button>' : '<span>RUNNERS NEVER TIRE</span>',
        '  </div>'
      ].join('\n') : '',
      '</section>'
    ].join('\n');
  }

  function init() {
    injectStyles();
    ensureIdeas();

    if (!uiState.eventsBound) {
      uiState.eventsBound = true;

      window.addEventListener('rg:tab-changed', function (e) {
        var detail = (e && e.detail) || {};
        if (detail.tab === 'gear' || detail.subTab === 'ideas') {
          render();
        }
      });

      window.addEventListener('rg:state-changed', function () {
        if (uiState.isInternalSave || uiState.composerOpen) return;
        render();
      });
    }
  }

  var moduleApi = {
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
        // window.RG가 없는 단독 테스트 환경에서도 안전하게 초기화
        init();
        render();
      }
    });
  }
})();
