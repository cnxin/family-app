/* 状态管理与事件代理（无 ES module，双击 file:// 与 http.server 均可直接运行） */
(function () {
  const FG = window.FG;
  const state = FG.initialState();
  const qs = new URLSearchParams(location.search);
  if (['compare', 'single', 'desktop'].includes(qs.get('mode'))) state.mode = qs.get('mode');
  if (['before', 'a', 'b'].includes(qs.get('variant'))) state.variant = qs.get('variant');
  if (['today', 'order', 'smart', 'home', 'assistant', 'finance'].includes(qs.get('page'))) state.page = qs.get('page');
  if (qs.get('theme') === 'dark') state.theme = 'dark';
  if (qs.get('expanded') === '1') state.expanded = true;
  if (qs.get('pop') === 'eat' || qs.get('pop') === 'schedule') state.popMenu = { scopeId: 'phone-a', key: qs.get('pop') };
  if (qs.get('sheet') === 'a' || qs.get('sheet') === 'b') state.aiSheet = qs.get('sheet');
  if (qs.get('capture') === '1') document.documentElement.dataset.capture = '1';
  let toastTimer = null;

  const $stage = document.getElementById('stage');
  const $modeSeg = document.getElementById('mode-seg');
  const $variantSeg = document.getElementById('variant-seg');
  const $expandBtn = document.getElementById('expand-btn');
  const $themeBtn = document.getElementById('theme-btn');
  const $themeIcon = document.getElementById('theme-icon');
  const $themeLabel = document.getElementById('theme-label');
  const $pageTabs = document.getElementById('page-tabs');
  const $toast = document.getElementById('studio-toast');

  const COLS = [
    { v: 'before', name: 'Before · 现状基线', tag: '当前', cls: 'before', desc: '13.6px 圆角 · 1px 全框线 · 三栏指标 · 贴底 4-Tab' },
    { v: 'a', name: '方案 A · 晨光管家', tag: '推荐', cls: 'rec', desc: '暖杏微光 · 23px 无框分层 · 灵光简报 · 悬浮 AI 胶囊' },
    { v: 'b', name: '方案 B · 清风画册', tag: '对照', cls: 'alt', desc: '鼠尾草空气感 · 24px Bento 拼贴 · tada 双岛 Dock' },
  ];

  function showToast(msg) {
    if (!msg) return;
    $toast.textContent = msg;
    $toast.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $toast.classList.remove('is-show'), 1900);
  }

  function syncTheme() {
    document.documentElement.dataset.theme = state.theme === 'dark' ? 'dark' : '';
    $themeIcon.innerHTML = FG.icon(state.theme === 'dark' ? 'sun' : 'moon', 14, 2);
    $themeLabel.textContent = state.theme === 'dark' ? '浅色' : '深色';
  }

  function syncControls() {
    $modeSeg.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('is-active', b.dataset.mode === state.mode));
    $variantSeg.classList.toggle('is-hidden', state.mode === 'compare');
    $variantSeg.querySelectorAll('[data-variant]').forEach((b) => b.classList.toggle('is-active', b.dataset.variant === state.variant));
    $expandBtn.classList.toggle('is-hidden', state.mode === 'desktop');
    $expandBtn.classList.toggle('is-active', state.expanded);
    $expandBtn.textContent = state.expanded ? '恢复 844px 首屏' : '展开长图';
    $pageTabs.querySelectorAll('[data-page]').forEach((b) => b.classList.toggle('is-active', b.dataset.page === state.page));
    syncTheme();
  }

  function renderPhoneCol(col) {
    return `
      <div class="phone-col">
        <div class="col-meta">
          <div>
            <div class="col-name">${col.name} <span class="col-tag ${col.cls}">${col.tag}</span></div>
            <div class="col-desc">${col.desc}</div>
          </div>
        </div>
        ${FG.renderPhone(state, col.v, 'phone-' + col.v)}
      </div>`;
  }

  function render() {
    syncControls();
    // 保留手机内部滚动位置，避免勾选待办/开关设备时跳回顶部
    const scrollMap = {};
    $stage.querySelectorAll('.phone[data-scope] .phone-scroll').forEach((el) => {
      scrollMap[el.closest('.phone').dataset.scope] = el.scrollTop;
    });

    if (state.mode === 'compare') {
      $stage.innerHTML = `<div class="compare-grid">${COLS.map(renderPhoneCol).join('')}</div>`;
    } else if (state.mode === 'single') {
      const col = COLS.find((c) => c.v === state.variant) || COLS[1];
      $stage.innerHTML = `<div class="single-wrap">${renderPhoneCol(col)}</div>`;
    } else {
      $stage.innerHTML = `
        <div class="desk-wrap">
          <div class="desk-frame-outer">${FG.renderDesktop(state, state.variant)}</div>
        </div>`;
    }

    $stage.querySelectorAll('.phone[data-scope] .phone-scroll').forEach((el) => {
      const top = scrollMap[el.closest('.phone').dataset.scope];
      if (top) el.scrollTop = top;
    });
  }

  $modeSeg.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-mode]');
    if (!btn) return;
    state.mode = btn.dataset.mode;
    state.popMenu = null;
    render();
  });

  $variantSeg.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-variant]');
    if (!btn) return;
    state.variant = btn.dataset.variant;
    state.popMenu = null;
    render();
  });

  $expandBtn.addEventListener('click', () => {
    state.expanded = !state.expanded;
    render();
  });

  $themeBtn.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    syncTheme();
  });

  $pageTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-page]');
    if (!btn) return;
    state.page = btn.dataset.page;
    state.popMenu = null;
    state.aiSheet = null;
    render();
  });

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || !$stage.contains(el)) return;
    const act = el.dataset.action;

    if (act === 'toggleTheme') { state.theme = state.theme === 'dark' ? 'light' : 'dark'; render(); }
    else if (act === 'toast') { showToast(el.dataset.msg); }
    else if (act === 'goPage') {
      if (el.dataset.page && ['today','order','smart','home','assistant','finance'].includes(el.dataset.page)) {
        state.page = el.dataset.page;
        state.popMenu = null;
        state.aiSheet = null;
        render();
      }
    }
    else if (act === 'toggleTask') {
      const t = state.tasks.find((x) => x.id === el.dataset.id);
      if (t) { t.done = !t.done; showToast(t.done ? `已完成「${t.title}」` : `已恢复「${t.title}」`); render(); }
    }
    else if (act === 'claimTask') {
      const t = state.tasks.find((x) => x.id === el.dataset.id);
      if (t) { t.assignee = '爸爸'; t.avatar = 'dad.jpg'; showToast(`爸爸认领了「${t.title}」`); render(); }
    }
    else if (act === 'toggleDevice') {
      const d = state.devices.find((x) => x.id === el.dataset.id);
      if (d) { d.on = !d.on; showToast(`${d.name}：${d.on ? d.statusOn : d.statusOff}`); render(); }
    }
    else if (act === 'setMeal') { state.activeMeal = el.dataset.meal; render(); }
    else if (act === 'setBFilter') { state.bFilter = el.dataset.val; render(); }
    else if (act === 'snooze') {
      if (!state.snoozed.includes(el.dataset.id)) state.snoozed.push(el.dataset.id);
      showToast('已推迟到明天再提醒');
      render();
    }
    else if (act === 'toggleAttentionExpand') { state.attentionExpanded = !state.attentionExpanded; render(); }
    else if (act === 'togglePop') {
      const same = state.popMenu && state.popMenu.scopeId === el.dataset.scope && state.popMenu.key === el.dataset.key;
      state.popMenu = same ? null : { scopeId: el.dataset.scope, key: el.dataset.key };
      render();
    }
    else if (act === 'closePop') { state.popMenu = null; render(); }
    else if (act === 'openAiSheet') { state.aiSheet = el.dataset.variant; state.popMenu = null; render(); }
    else if (act === 'closeAiSheet') { if (el.tagName === 'BUTTON' || e.target === el) { state.aiSheet = null; render(); } }
    else if (act === 'jumpAssistant') { state.aiSheet = null; state.page = 'assistant'; render(); }
    else if (act === 'setOrderMeal') { state.orderMeal = el.dataset.meal; render(); }
    else if (act === 'setOrderCat') { state.orderCat = el.dataset.cat; render(); }
    else if (act === 'toggleCart') {
      const id = el.dataset.id;
      const idx = state.cart.indexOf(id);
      if (idx >= 0) state.cart.splice(idx, 1); else state.cart.push(id);
      render();
    }
    else if (act === 'submitCart') { showToast(`已将 ${state.cart.length} 道菜加入今日晚餐`); state.cart = []; render(); }
    else if (act === 'setRoom') { state.smartRoom = el.dataset.room; render(); }
    else if (act === 'setScene') { state.activeScene = el.dataset.id; showToast('已执行场景指令'); render(); }
    else if (act === 'setProposal') {
      state.proposalStatus = el.dataset.val;
      showToast(el.dataset.val === 'executed' ? '已确认记账并同步清单 ✓' : el.dataset.val === 'rejected' ? '已放弃该提案' : '已重置演示提案');
      render();
    }
    else if (act === 'sendQuickAi') { state.aiReplyAdded = true; render(); }
  });

  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input,textarea')) return;
    if (e.key === '1') { if (state.mode === 'compare') state.mode = 'single'; state.variant = 'before'; render(); }
    if (e.key === '2') { if (state.mode === 'compare') state.mode = 'single'; state.variant = 'a'; render(); }
    if (e.key === '3') { if (state.mode === 'compare') state.mode = 'single'; state.variant = 'b'; render(); }
    if (e.key === '0') { state.mode = 'compare'; render(); }
    if (e.key === 'd' || e.key === 'D') { state.theme = state.theme === 'dark' ? 'light' : 'dark'; render(); }
    if (e.key === 'Escape') { state.popMenu = null; state.aiSheet = null; render(); }
  });

  render();
})();
