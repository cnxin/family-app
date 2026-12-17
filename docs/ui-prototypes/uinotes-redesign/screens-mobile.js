/* 移动端 390×844 壳层与 6 个核心页面（Before / 方案 A 晨光管家 / 方案 B 清风画册） */
(function () {
  window.FG = window.FG || {};
  const { icon, DATA, yuan } = window.FG;

  function visibleAttentions(s) {
    return DATA.attentions.filter((a) => !s.snoozed.includes(a.id));
  }

  function statusBar() {
    return `
      <div class="island" aria-hidden="true"></div>
      <div class="status-bar" aria-hidden="true">
        <span class="tnum">9:41</span>
        <span class="status-icons">
          <svg width="16" height="11" viewBox="0 0 16 11" fill="currentColor"><rect x="0" y="6.5" width="2.6" height="4.5" rx="0.8"/><rect x="4" y="4.5" width="2.6" height="6.5" rx="0.8"/><rect x="8" y="2.2" width="2.6" height="8.8" rx="0.8"/><rect x="12" y="0" width="2.6" height="11" rx="0.8"/></svg>
          <svg width="14" height="11" viewBox="0 0 16 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M1.5 4.2a9.5 9.5 0 0 1 13 0"/><path d="M4.2 7a5.8 5.8 0 0 1 7.6 0"/><circle cx="8" cy="10" r="1.1" fill="currentColor" stroke="none"/></svg>
          <span class="battery"><i></i></span>
        </span>
      </div>`;
  }

  function floatHeader(v, s) {
    const themeIc = s.theme === 'dark' ? 'sun' : 'moon';
    if (v === 'a') {
      return `
        <header class="float-hd">
          <button type="button" class="a-home-pill pressable" data-action="toast" data-msg="当前家庭：温暖小窝（3 位成员）">
            <img src="./assets/mascot.jpg" alt="" class="art" />
            <span>温暖小窝</span>
            ${icon('chevD', 13, 2)}
          </button>
          <div class="hd-actions">
            <button type="button" class="glass-circle pressable" aria-label="搜索" data-action="toast" data-msg="⌘K 全局搜索已就绪">${icon('search', 16, 1.9)}</button>
            <button type="button" class="glass-circle pressable" aria-label="切换明暗" data-action="toggleTheme">${icon(themeIc, 16, 1.9)}</button>
            <button type="button" class="glass-avatar pressable" aria-label="个人设置" data-action="toast" data-msg="爸爸 · 家庭管理员"><img src="./assets/dad.jpg" alt="" class="art" /></button>
          </div>
        </header>`;
    }
    return `
      <header class="float-hd">
        <div style="display:flex;align-items:center;gap:8px">
          <img src="./assets/mascot.jpg" alt="" class="art" style="width:28px;height:28px;border-radius:9px;box-shadow:0 2px 6px rgba(0,0,0,0.08)" />
          <span style="font-size:13.5px;font-weight:600;color:var(--soft)">小管家</span>
        </div>
        <div class="hd-actions">
          <button type="button" class="glass-circle pressable" aria-label="搜索" data-action="toast" data-msg="⌘K 全局搜索">${icon('search', 16, 1.9)}</button>
          <button type="button" class="glass-circle pressable" aria-label="切换明暗" data-action="toggleTheme">${icon(themeIc, 16, 1.9)}</button>
          <button type="button" class="glass-avatar pressable" aria-label="个人设置" data-action="toast" data-msg="爸爸 · 个人设置"><img src="./assets/dad.jpg" alt="" class="art" /></button>
        </div>
      </header>`;
  }

  function renderDeviceCard(d, v) {
    const isOn = d.on;
    const isWarn = d.tone === 'warn';
    const cls = isOn ? 'is-on' : isWarn ? 'is-warn' : '';
    const status = isOn ? d.statusOn : d.statusOff;
    const btnLabel = isOn ? d.btnOn : d.btnOff;
    const showBar = v !== 'before' && ((isOn && d.level) || isWarn);
    const pct = isWarn ? d.level : d.id === 'dev1' ? 80 : d.id === 'dev5' ? 45 : 65;
    return `
      <div class="dev-card ${cls} pressable" data-action="toast" data-msg="打开「${d.name}」详细控制面板">
        <div class="dev-top">
          <span class="dev-ic">${icon(d.icon, 20, 1.9)}</span>
          ${btnLabel ? `<button type="button" class="dev-btn pressable" data-stop="1" data-action="toggleDevice" data-id="${d.id}">${btnLabel}</button>` : ''}
        </div>
        <div class="dev-name truncate">${d.name}</div>
        <div class="dev-st truncate">${status}</div>
        ${showBar ? `<div class="dev-bar"><div class="dev-bar-track"><div class="dev-bar-fill" style="width:${pct}%"></div></div></div>` : ''}
      </div>`;
  }

  function renderTaskCard(s, v, compact) {
    const rows = compact ? s.tasks.slice(0, 2) : s.tasks;
    return `
      <div class="card">
        ${v === 'before' ? `
          <div class="b-panel-hd">
            <span>今日待办</span>
            <button type="button" class="sec-link" data-action="toast" data-msg="前往全部任务">全部任务 ›</button>
          </div>` : ''}
        ${rows.map((t) => `
          <div class="task-row">
            <button type="button" class="chk ${t.done ? 'is-done' : ''}" aria-label="${t.title}" data-action="toggleTask" data-id="${t.id}">
              ${t.done ? icon('check', 13, 2.8) : ''}
            </button>
            <span class="task-txt truncate ${t.done ? 'is-done' : ''}">${t.title}</span>
            ${t.assignee
              ? (v === 'before'
                ? `<span style="font-size:11.5px;color:var(--soft)">${t.assignee}</span>`
                : `<span class="chef-chip" style="margin-left:0"><img src="./assets/${t.avatar}" alt="" class="art"/><span>${t.done ? '已完成' : t.time}</span></span>`)
              : `<button type="button" class="pill-soft warm pressable" data-action="claimTask" data-id="${t.id}">认领</button>`}
          </div>`).join('')}
        ${!compact ? `
          <div style="border-top:1px solid var(--border);background:color-mix(in oklch,var(--muted) 34%,transparent);padding:10px 15px">
            <div style="font-size:11px;font-weight:600;color:var(--soft);margin-bottom:6px">接下来两天</div>
            ${DATA.laterTasks.slice(0, 2).map((l) => `
              <div style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--soft);padding:2.5px 0">
                <span style="width:5px;height:5px;border-radius:999px;background:color-mix(in oklch,var(--soft) 40%,transparent)"></span>
                <span class="truncate" style="flex:1">${l.title}</span>
                <span class="tnum" style="font-size:11px;padding:1px 6px;border-radius:6px;background:var(--surface)">${l.date}</span>
              </div>`).join('')}
          </div>` : ''}
      </div>`;
  }

  function renderAttentionBlock(s, v) {
    const items = visibleAttentions(s);
    if (!items.length) {
      return `<div class="card" style="padding:16px;text-align:center;font-size:13px;color:var(--soft)">小管家检查完毕，今天没有需要留意的事项 ✓</div>`;
    }
    if (v === 'before') {
      return `
        <section>
          <div class="sec-hd"><span class="sec-title">需要留意</span><span style="font-size:11.5px;color:var(--soft)" class="tnum">${items.length} 项</span></div>
          <div style="display:flex;flex-direction:column;gap:10px">
            ${items.slice(0, 3).map((a) => `
              <div class="card" style="padding:14px;min-height:118px;display:flex;flex-direction:column;justify-content:space-between">
                <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px">
                  <div>
                    <div style="display:flex;align-items:center;gap:6px">
                      <span class="tint-${a.tint}" style="width:20px;height:20px;border-radius:6px;display:grid;place-items:center">${icon(a.icon, 12, 2)}</span>
                      <span style="font-size:11.5px;font-weight:600;color:var(--soft)">${a.domain}</span>
                    </div>
                    <div style="font-size:14.5px;font-weight:600;margin-top:6px">${a.title}</div>
                  </div>
                  <span class="pill-soft ${a.overdue ? 'danger' : ''}">${a.tag}</span>
                </div>
                <div style="display:flex;align-items:center;gap:6px;margin-top:10px">
                  <button type="button" class="${a.overdue ? 'btn-accent' : 'btn-soft'} pressable" data-action="toast" data-msg="${a.cta}：${a.title}">${a.cta}</button>
                  <button type="button" class="btn-ghost" data-action="snooze" data-id="${a.id}">稍后</button>
                </div>
              </div>`).join('')}
          </div>
        </section>`;
    }
    if (v === 'a') {
      const first = items[0];
      const rest = s.attentionExpanded ? items.slice(1) : items.slice(1, 3);
      const hidden = items.length - 1 - rest.length;
      return `
        <section>
          <div class="sec-hd">
            <span class="sec-title">小管家在盯着</span>
            <span class="pill-soft ${first.overdue ? 'warm' : ''} tnum">${items.length} 项</span>
          </div>
          <div class="card">
            <div class="att-spot">
              <div style="display:flex;align-items:flex-start;gap:10px">
                <span class="att-ic tint-${first.tint}">${icon(first.icon, 16, 1.9)}</span>
                <div style="flex:1;min-width:0">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
                    <span style="font-size:11.5px;font-weight:600;color:var(--soft)">${first.domain}</span>
                    <span class="pill-soft ${first.overdue ? 'danger' : ''}">${first.tag}</span>
                  </div>
                  <div style="font-size:14.5px;font-weight:650;margin-top:3px">${first.title}</div>
                  <div style="font-size:12px;color:var(--soft);margin-top:2px">${first.detail}</div>
                </div>
              </div>
              <div class="att-spot-act" style="padding-left:42px">
                <button type="button" class="btn-dark pressable" style="padding:6px 13px;font-size:12px" data-action="toast" data-msg="${first.cta}">${first.shortCta}</button>
                <button type="button" class="btn-ghost" style="padding:6px 10px;font-size:12px" data-action="snooze" data-id="${first.id}">明天再说</button>
              </div>
            </div>
            ${rest.map((a) => `
              <div class="att-row pressable" data-action="toast" data-msg="${a.title} · ${a.detail}">
                <span class="att-ic tint-${a.tint}" style="width:28px;height:28px;border-radius:9px">${icon(a.icon, 14, 1.9)}</span>
                <div style="flex:1;min-width:0">
                  <div class="truncate" style="font-size:13.5px;font-weight:550">${a.title}</div>
                </div>
                <span style="font-size:11px;color:${a.overdue ? 'var(--danger)' : 'var(--soft)'};font-weight:550;white-space:nowrap">${a.tag}</span>
                <span style="color:var(--soft);opacity:0.65">${icon('chevR', 14, 2)}</span>
              </div>`).join('')}
            ${items.length > 3 ? `
              <button type="button" style="width:100%;padding:10px;border-top:1px solid var(--border);font-size:12px;font-weight:600;color:var(--soft);background:color-mix(in oklch,var(--muted) 25%,transparent)" data-action="toggleAttentionExpand">
                ${s.attentionExpanded ? '收起' : `还有 ${hidden} 项 · 展开全部`}
              </button>` : ''}
          </div>
        </section>`;
    }
    // Scheme B: horizontal snap strip
    return `
      <section>
        <div class="sec-hd">
          <span class="sec-title">需要留意</span>
          <span style="font-size:12px;color:var(--soft)" class="tnum">${items.length} 项 · 左右滑</span>
        </div>
        <div class="snap-row">
          ${items.map((a) => `
            <div class="card snap-card">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
                <span style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:600;color:var(--soft)">
                  <span class="tint-${a.tint}" style="width:22px;height:22px;border-radius:7px;display:grid;place-items:center">${icon(a.icon, 12, 2)}</span>
                  ${a.domain}
                </span>
                <span class="pill-soft ${a.overdue ? 'danger' : ''}">${a.tag}</span>
              </div>
              <div class="truncate" style="font-size:14.5px;font-weight:650;margin-top:9px">${a.title}</div>
              <div class="truncate" style="font-size:12px;color:var(--soft);margin-top:2px">${a.detail}</div>
              <div style="display:flex;align-items:center;gap:6px;margin-top:11px">
                <button type="button" class="btn-dark pressable" style="padding:5.5px 12px;font-size:11.5px" data-action="toast" data-msg="${a.cta}">${a.shortCta}</button>
                <button type="button" class="btn-ghost" style="padding:5.5px 8px;font-size:11.5px" data-action="snooze" data-id="${a.id}">稍后</button>
              </div>
            </div>`).join('')}
        </div>
      </section>`;
  }

  /* ---------------- 6 Mobile Pages ---------------- */
  function pageToday(s, v) {
    const openCount = s.tasks.filter((t) => !t.done).length;
    const attCount = visibleAttentions(s).length;
    const meal = DATA.meals[s.activeMeal];

    if (v === 'before') {
      const mealList = ['breakfast', 'lunch', 'dinner'].map((k) => {
        const m = DATA.meals[k];
        return `
          <div class="card" style="padding:13px">
            <div style="display:flex;align-items:center;gap:7px">
              <span class="pdot" style="background:${m.dot === 'warm' ? 'var(--warm)' : m.dot === 'accent' ? 'var(--accent)' : 'var(--soft)'}"></span>
              <span style="font-size:13.5px;font-weight:600">${m.label}</span>
              ${m.items.length ? `<span class="pill-soft">${m.items.length} 道</span>` : ''}
              ${m.chef ? `<span class="chef-chip"><img src="./assets/${m.chef.avatar}" alt="" class="art"/><span>${m.chef.name}</span></span>` : ''}
            </div>
            ${m.items.length ? `
              <div class="b-dish-row">
                ${m.items.slice(0, 3).map((d) => `<span class="b-dish-tile"><img src="./assets/${d.img}" alt="" class="art"/></span>`).join('')}
                <span class="b-dish-tile">+${m.items.length - 3}</span>
              </div>
              <div class="truncate" style="font-size:12px;color:var(--soft);margin-top:8px">${m.items.map((x) => x.name).join('、')}</div>
            ` : `
              <div class="b-meal-empty">
                <span class="empty-spot" style="width:40px;height:40px"><img src="./assets/kitchen.jpg" alt=""/></span>
                <span>还没点 · 去点一个 →</span>
              </div>`}
          </div>`;
      }).join('');
      return `
        <div class="b-page-hd">
          <div>
            <h1 class="b-h1">早上好，爸爸</h1>
            <p class="b-sub">12月17日 周四 · 还有 ${openCount} 件，1 件没人认领</p>
          </div>
          <span class="avatar-ring" style="width:44px;height:44px"><img src="./assets/dad.jpg" alt="" class="art"/></span>
        </div>
        <div class="b-stats">
          <div class="b-stat"><div class="b-stat-v tnum" style="color:var(--accent)">${openCount}<span class="b-stat-u">件</span></div><div class="b-stat-l">今天要做</div></div>
          <div class="b-stat"><div class="b-stat-v tnum" style="color:var(--warm)">3<span class="b-stat-u">样</span></div><div class="b-stat-l">要买的</div></div>
          <div class="b-stat"><div class="b-stat-v tnum" style="color:var(--soft)">0<span class="b-stat-u">条</span></div><div class="b-stat-l">待提醒</div></div>
        </div>
        <section>
          <div class="sec-hd"><span class="sec-title">今天吃什么</span><button type="button" class="sec-link" data-action="goPage" data-page="order">去厨房 ›</button></div>
          <div style="display:flex;flex-direction:column;gap:10px">${mealList}</div>
        </section>
        <section>
          <div class="sec-hd"><span class="sec-title">家里的设备</span><button type="button" class="sec-link" data-action="goPage" data-page="smart">全部 6 台 ›</button></div>
          <div class="dev-grid-2">${s.devices.slice(0, 4).map((d) => renderDeviceCard(d, v)).join('')}</div>
        </section>
        ${renderTaskCard(s, v, false)}
        ${renderAttentionBlock(s, v)}`;
    }

    if (v === 'a') {
      const onCount = s.devices.filter((d) => d.on).length;
      return `
        ${floatHeader('a', s)}
        <section class="a-hero">
          <div class="a-date-row">
            <span class="a-date-m tnum">12</span><span class="a-date-d tnum">/17</span>
            <span class="a-date-w">周四 · 冬月廿八</span>
          </div>
          <h1 class="a-greet">早上好，爸爸</h1>
          <p class="a-brief">晚餐已定好 5 道菜，有 <strong>${attCount} 件事</strong> 小管家在帮你盯着</p>
          <div class="a-pulse-row">
            ${openCount ? `<button type="button" class="a-pulse pressable" data-action="toast" data-msg="今日待办 ${openCount} 件"><span class="pdot" style="background:var(--accent)"></span><span class="tnum">${openCount}</span> 件待办</button>` : ''}
            <button type="button" class="a-pulse pressable" data-action="goPage" data-page="order"><span class="pdot" style="background:var(--warm)"></span><span class="tnum">3</span> 样待买</button>
            <button type="button" class="a-pulse pressable" data-action="goPage" data-page="smart"><span class="pdot" style="background:oklch(0.56 0.11 195)"></span><span class="tnum">${onCount}</span> 台已开</button>
          </div>
        </section>

        <section>
          <div class="sec-hd">
            <span class="sec-title">今天吃什么</span>
            <button type="button" class="sec-link" data-action="goPage" data-page="order">去点菜 ${icon('chevR', 13, 2)}</button>
          </div>
          <div class="card a-meal-card">
            <div class="a-meal-top">
              <span class="a-meal-name">${meal.label}</span>
              ${meal.items.length
                ? `<span class="pill-soft warm tnum">${meal.items.length} 道</span>`
                : `<span class="pill-soft">未点菜</span>`}
              ${meal.chef ? `<span class="chef-chip"><img src="./assets/${meal.chef.avatar}" alt="" class="art"/><span>${meal.chef.name}掌勺</span></span>` : ''}
            </div>
            ${meal.items.length ? `
              <div class="a-dish-grid">
                ${meal.items.slice(0, 3).map((d, idx) => `
                  <div class="a-dish-fig">
                    <img src="./assets/${d.img}" alt="${d.name}" class="art"/>
                    ${idx === 2 && meal.items.length > 3
                      ? `<span class="a-dish-more"><span>+${meal.items.length - 3} 道</span></span>`
                      : `<span class="a-dish-cap truncate">${d.name}</span>`}
                  </div>`).join('')}
              </div>
              <p class="a-meal-list truncate">${meal.items.map((x) => x.name).join(' · ')}</p>
            ` : `
              <div class="a-meal-empty-row">
                <span class="empty-spot" style="width:48px;height:48px"><img src="./assets/kitchen.jpg" alt=""/></span>
                <div style="flex:1;min-width:0">
                  <div style="font-size:13.5px;font-weight:600">${meal.label}还没定</div>
                  <div style="font-size:12px;color:var(--soft);margin-top:1px">去选几道家常菜，或让小管家推荐</div>
                </div>
                <button type="button" class="btn-soft pressable" style="padding:6px 11px;font-size:12px" data-action="goPage" data-page="order">去点菜</button>
              </div>`}
            <div class="a-meal-tabs">
              ${['breakfast', 'lunch', 'dinner'].map((k) => {
                const m = DATA.meals[k];
                return `<button type="button" class="a-mtab ${s.activeMeal === k ? 'is-active' : ''}" data-action="setMeal" data-meal="${k}">${m.label} ${m.items.length ? '· ' + m.items.length + '道' : '+'}</button>`;
              }).join('')}
            </div>
          </div>
        </section>

        <section>
          <div class="sec-hd">
            <span class="sec-title">家里的设备</span>
            <button type="button" class="sec-link" data-action="goPage" data-page="smart">全部 6 台 ${icon('chevR', 13, 2)}</button>
          </div>
          <div class="dev-grid-2">${s.devices.slice(0, 4).map((d) => renderDeviceCard(d, 'a')).join('')}</div>
        </section>

        ${renderAttentionBlock(s, 'a')}

        <section>
          <div class="sec-hd">
            <span class="sec-title">今日待办</span>
            <button type="button" class="sec-link" data-action="toast" data-msg="查看全部任务">全部 ${icon('chevR', 13, 2)}</button>
          </div>
          ${renderTaskCard(s, 'a', false)}
        </section>`;
    }

    // Scheme B: 清风画册
    const f = s.bFilter;
    const doneCount = s.tasks.filter((t) => t.done).length;
    const pct = Math.round((doneCount / s.tasks.length) * 100);
    const curtain = s.devices[0];
    const filterTabs = [
      { id: 'all', label: '总览' },
      { id: 'meals', label: '三餐' },
      { id: 'devices', label: '设备' },
      { id: 'tasks', label: '待办' },
      { id: 'attention', label: `留意 ${attCount}` },
    ];
    return `
      ${floatHeader('b', s)}
      <section style="padding:2px 4px 0">
        <h1 class="b2-h1">今天</h1>
        <p class="b2-sub">12月17日 周四 · 早上好，爸爸</p>
      </section>
      <nav class="b2-filters" aria-label="首页筛选">
        ${filterTabs.map((t) => `<button type="button" class="b2-f ${f === t.id ? 'is-active' : ''}" data-action="setBFilter" data-val="${t.id}">${t.label}</button>`).join('')}
      </nav>

      ${(f === 'all' || f === 'meals') ? `
        <div class="card">
          <div class="b2-poster-imgs">
            <img src="./assets/meat.jpg" alt="红烧肉" class="art"/>
            <div class="b2-poster-side">
              <img src="./assets/veg.jpg" alt="蒜蓉西兰花" class="art"/>
              <img src="./assets/soup.jpg" alt="冬瓜排骨汤" class="art"/>
            </div>
            <div class="b2-poster-overlay">
              <div class="b2-meal-pills">
                ${[{k:'breakfast',l:'早'},{k:'lunch',l:'午'},{k:'dinner',l:'晚'}].map((x) => `
                  <button type="button" class="b2-mp ${s.activeMeal === x.k ? 'is-active' : ''}" data-action="setMeal" data-meal="${x.k}">${x.l}</button>`).join('')}
              </div>
              <span class="chef-chip" style="background:rgba(255,255,255,0.86);color:#1f2328"><img src="./assets/mom.jpg" alt="" class="art"/><span>妈妈掌勺</span></span>
            </div>
          </div>
          <div class="b2-poster-body">
            <div style="min-width:0">
              <div style="font-size:16px;font-weight:700;letter-spacing:-0.02em">${meal.items.length ? `今晚 ${meal.items.length} 道菜` : `${meal.label}还没点`}</div>
              <div class="truncate" style="font-size:12.5px;color:var(--soft);margin-top:2px">${meal.items.length ? meal.items.map((x) => x.name).join(' · ') : '点右侧去挑选或让小管家搭配'}</div>
            </div>
            <button type="button" class="b2-go pressable" aria-label="去点菜" data-action="goPage" data-page="order">${icon('arrowR', 16, 2.1)}</button>
          </div>
        </div>` : ''}

      ${f === 'all' ? `
        <div class="bento-2">
          <div class="card" style="padding:14px;display:flex;flex-direction:column;justify-content:space-between">
            <div class="b2-ring-wrap">
              <div>
                <div style="font-size:12px;font-weight:600;color:var(--soft)">今日待办</div>
                <div class="b2-big tnum" style="margin-top:4px">${doneCount}<span style="font-size:15px;color:var(--soft);font-weight:500">/${s.tasks.length}</span></div>
              </div>
              <svg width="38" height="38" viewBox="0 0 36 36">
                <circle cx="18" cy="18" r="14" fill="none" stroke="var(--muted)" stroke-width="3.4"/>
                <circle cx="18" cy="18" r="14" fill="none" stroke="var(--accent)" stroke-width="3.4" stroke-linecap="round" stroke-dasharray="${Math.round(pct * 0.88)} 100" transform="rotate(-90 18 18)"/>
              </svg>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px">
              ${s.tasks.slice(0, 3).map((t) => `
                <button type="button" style="display:flex;align-items:center;gap:7px;font-size:12.5px;text-align:left" data-action="toggleTask" data-id="${t.id}">
                  <span class="chk ${t.done ? 'is-done' : ''}" style="width:18px;height:18px">${t.done ? icon('check', 10, 3) : ''}</span>
                  <span class="truncate ${t.done ? 'is-done' : ''}" style="flex:1;color:${t.done ? 'var(--soft)' : 'var(--ink)'};text-decoration:${t.done ? 'line-through' : 'none'}">${t.title}</span>
                </button>`).join('')}
            </div>
          </div>
          <div class="bento-stack">
            <div class="dev-card ${curtain.on ? 'is-on' : ''} pressable" style="min-height:94px;padding:13px" data-action="toggleDevice" data-id="${curtain.id}">
              <div style="display:flex;align-items:center;justify-content:space-between">
                <span class="dev-ic" style="width:32px;height:32px;border-radius:10px">${icon('curtain', 16, 2)}</span>
                <span class="tnum" style="font-size:20px;font-weight:700;letter-spacing:-0.03em">${curtain.on ? '80%' : '关'}</span>
              </div>
              <div style="font-size:13.5px;font-weight:650;margin-top:10px">${curtain.name}</div>
              <div class="dev-st" style="font-size:11.5px">${curtain.on ? '点一下关上' : '点一下打开'}</div>
            </div>
            <button type="button" class="card pressable" style="padding:11px 13px;display:flex;align-items:center;gap:9px;text-align:left" data-action="goPage" data-page="smart">
              <span class="tint-warm" style="width:30px;height:30px;border-radius:10px;display:grid;place-items:center;flex-shrink:0">${icon('drop', 15, 2)}</span>
              <div style="min-width:0;flex:1">
                <div style="font-size:12.5px;font-weight:650">厨下净水</div>
                <div style="font-size:11px;color:var(--warm)">滤芯剩 12%</div>
              </div>
            </button>
          </div>
        </div>` : ''}

      ${(f === 'all' || f === 'attention') ? renderAttentionBlock(s, 'b') : ''}

      ${f === 'devices' ? `<div class="dev-grid-2">${s.devices.map((d) => renderDeviceCard(d, 'b')).join('')}</div>` : ''}
      ${f === 'tasks' ? renderTaskCard(s, 'b', false) : ''}

      ${f === 'all' ? `
        <button type="button" class="card pressable" style="padding:14px 15px;text-align:left" data-action="goPage" data-page="finance">
          <div style="display:flex;align-items:baseline;justify-content:space-between">
            <span style="font-size:12.5px;font-weight:600;color:var(--soft)">12月家庭花销</span>
            <span style="font-size:11.5px;color:var(--soft)" class="tnum">预算 ¥8,000 ›</span>
          </div>
          <div style="display:flex;align-items:baseline;justify-content:space-between;margin-top:6px">
            <span class="tnum" style="font-size:24px;font-weight:700;letter-spacing:-0.03em">¥4,280.50</span>
            <span class="pill-soft accent tnum">余 46%</span>
          </div>
          <div class="stack-bar" style="margin-top:10px;height:7px">
            ${DATA.finance.categories.map((c) => `<i style="width:${c.pct}%;background:${c.color}"></i>`).join('')}
          </div>
        </button>` : ''}`;
  }

  function pageOrder(s, v) {
    const cats = ['全部', '荤菜', '素菜', '汤羹', '主食', '甜点'];
    const list = DATA.dishes.filter((d) => s.orderCat === '全部' || d.cat === s.orderCat);
    const hd = v === 'before'
      ? `<div><h1 class="b-h1">点菜</h1><p class="b-sub">爸爸，这顿想吃点什么？共 6 道家常菜</p></div>`
      : `${floatHeader(v, s)}<div style="padding:0 4px"><h1 class="${v === 'b' ? 'b2-h1' : 'b-h1'}" style="font-size:26px">点菜</h1><p class="b2-sub">今天 · 晚餐 · 妈妈掌勺 · 已点 2 道</p></div>`;
    return `
      ${hd}
      <div style="display:flex;gap:8px;align-items:center">
        <div class="a-meal-tabs" style="margin-top:0;flex:1;${v === 'before' ? 'border-radius:10px' : 'border-radius:999px;padding:3px'}">
          ${[{k:'breakfast',l:'早餐'},{k:'lunch',l:'午餐'},{k:'dinner',l:'晚餐 · 2'}].map((m) => `
            <button type="button" class="a-mtab ${s.orderMeal === m.k ? 'is-active' : ''}" style="${v !== 'before' ? 'border-radius:999px' : ''}" data-action="setOrderMeal" data-meal="${m.k}">${m.l}</button>`).join('')}
        </div>
        <button type="button" class="glass-circle pressable" style="width:36px;height:36px" data-action="toast" data-msg="已生成点菜邀请海报">${icon('share', 15, 1.9)}</button>
      </div>
      <div class="pill-strip">
        ${cats.map((c) => `<button type="button" class="fpill pressable ${s.orderCat === c ? 'is-active' : ''}" data-action="setOrderCat" data-cat="${c}">${c}</button>`).join('')}
      </div>
      <div class="dish-grid">
        ${list.map((d) => {
          const inCart = s.cart.includes(d.id);
          return `
            <div class="card dish-card">
              <div class="dish-thumb">
                <img src="./assets/${d.img}" alt="${d.name}" class="art"/>
                ${d.orderedBy ? `<span class="dish-tag">已点 · ${d.orderedBy}</span>` : (v !== 'before' ? `<span class="dish-tag" style="color:var(--soft)">${d.chef}</span>` : '')}
              </div>
              <div style="padding:10px 42px 11px 11px">
                <div class="truncate" style="font-size:14px;font-weight:650">${d.name}</div>
                <div style="font-size:11.5px;color:var(--soft);margin-top:2px" class="tnum">${d.mins} 分钟 · ${d.diff}</div>
              </div>
              <button type="button" class="dish-add pressable ${inCart ? 'is-in' : ''}" aria-label="${inCart ? '移出' : '加入'}${d.name}" data-action="toggleCart" data-id="${d.id}">
                ${icon(inCart ? 'check' : 'plus', 15, 2.4)}
              </button>
            </div>`;
        }).join('')}
      </div>`;
  }

  function pageSmart(s, v) {
    const rooms = ['全部', '客厅', '厨房', '卧室'];
    const devs = s.devices.filter((d) => s.smartRoom === '全部' || d.room === s.smartRoom);
    const onCount = s.devices.filter((d) => d.on).length;
    return `
      ${v === 'before'
        ? `<div><h1 class="b-h1">智能家居</h1><p class="b-sub">● 6 台设备 · 09:40 同步</p></div>`
        : `${floatHeader(v, s)}
          <div style="padding:0 4px">
            <h1 class="${v === 'b' ? 'b2-h1' : 'b-h1'}" style="font-size:26px">智能家居</h1>
            <p class="b2-sub" style="display:flex;align-items:center;gap:6px">
              <span class="pdot" style="background:var(--accent)"></span>
              <span class="tnum">${onCount}</span> 台开启 · 6 台在线 · 09:40 同步
            </p>
          </div>`}
      ${v === 'b' ? `
        <div class="card" style="position:relative;height:122px;overflow:hidden">
          <img src="./assets/login-home.jpg" alt="" class="art" style="width:100%;height:100%;object-fit:cover"/>
          <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(18,22,26,0.12),rgba(18,22,26,0.68));padding:14px;display:flex;flex-direction:column;justify-content:flex-end;color:#fff">
            <div style="font-size:11.5px;opacity:0.86">温暖小窝 · Home Assistant</div>
            <div style="font-size:18px;font-weight:700;letter-spacing:-0.02em;margin-top:2px">一切正常 · ${onCount} 台设备运行中</div>
          </div>
        </div>` : ''}
      <div class="pill-strip">
        ${DATA.scenes.map((sc) => `
          <button type="button" class="fpill pressable ${s.activeScene === sc.id ? 'is-active' : ''}" style="display:inline-flex;align-items:center;gap:6px;padding:8px 13px" data-action="setScene" data-id="${sc.id}">
            ${icon(sc.icon, 14, 2)}
            <span>${sc.label}</span>
          </button>`).join('')}
      </div>
      <div class="${v === 'b' ? 'b2-filters' : 'pill-strip'}">
        ${rooms.map((r) => v === 'b'
          ? `<button type="button" class="b2-f ${s.smartRoom === r ? 'is-active' : ''}" data-action="setRoom" data-room="${r}">${r}</button>`
          : `<button type="button" class="fpill pressable ${s.smartRoom === r ? 'is-active' : ''}" data-action="setRoom" data-room="${r}">${r}</button>`).join('')}
      </div>
      <div class="dev-grid-2">${devs.map((d) => renderDeviceCard(d, v)).join('')}</div>`;
  }

  function pageHome(s, v) {
    const all = DATA.shelfGroups.flatMap((g) => g.items);
    if (v === 'before') {
      return `
        <div class="b-page-hd">
          <div><h1 class="b-h1">家里</h1><p class="b-sub">家里的功能，都在这里</p></div>
          <span class="fpill" style="border-radius:999px;padding:8px 13px">编辑置顶</span>
        </div>
        <div class="card" style="padding:11px 14px;display:flex;align-items:center;gap:8px;font-size:13px;color:var(--soft)">
          ${icon('search', 15, 1.9)}<span style="flex:1">搜索功能</span><code>⌘K</code>
        </div>
        <div class="card">
          <div class="b-panel-hd"><span>家里在用的</span></div>
          <div class="tile-grid-3" style="padding:11px;background:color-mix(in oklch,var(--muted) 25%,transparent)">
            ${all.map((it) => `
              <button type="button" class="card pressable" style="padding:14px 6px;display:flex;flex-direction:column;align-items:center;gap:8px" data-action="goPage" data-page="${it.page}">
                <span class="sq tint-${it.tint}">${icon(it.icon, 20, 1.85)}${it.badge ? `<span class="sq-badge tnum">${it.badge}</span>` : ''}</span>
                <span class="truncate" style="font-size:12.5px;font-weight:600;max-width:100%">${it.label}</span>
              </button>`).join('')}
          </div>
        </div>`;
    }
    if (v === 'a') {
      return `
        ${floatHeader('a', s)}
        <div style="display:flex;align-items:flex-end;justify-content:space-between;padding:0 4px">
          <div><h1 class="b-h1" style="font-size:26px">家里</h1><p class="b2-sub">16 个已开启模块 · 仅展示缓存轻状态</p></div>
          <button type="button" class="pill-soft pressable" style="padding:7px 12px" data-action="toast" data-msg="进入编辑置顶模式">编辑置顶</button>
        </div>
        <button type="button" class="card pressable" style="padding:13px 15px;display:flex;align-items:center;gap:12px;text-align:left;background:linear-gradient(135deg,var(--accent-soft),var(--surface) 70%)" data-action="goPage" data-page="assistant">
          <img src="./assets/mascot.jpg" alt="" class="art" style="width:42px;height:42px;border-radius:13px;box-shadow:0 4px 12px rgba(0,0,0,0.08)"/>
          <div style="flex:1;min-width:0">
            <div style="font-size:14.5px;font-weight:700">问问小管家</div>
            <div style="font-size:12px;color:var(--soft);margin-top:1px">查菜谱、找东西、自动记一笔或总结账单</div>
          </div>
          <span class="b2-go" style="width:30px;height:30px;background:var(--accent);color:var(--on-accent)">${icon('chevR', 15, 2.2)}</span>
        </button>
        ${DATA.shelfGroups.map((g) => `
          <section>
            <div class="sec-hd"><span class="sec-title">${g.title}</span></div>
            <div class="card" style="padding:14px 10px">
              <div class="tile-grid-3" style="gap:14px 6px">
                ${g.items.filter((x) => x.key !== 'assistant').map((it) => `
                  <button type="button" class="pressable" style="display:flex;flex-direction:column;align-items:center;gap:6px;padding:4px 2px" data-action="goPage" data-page="${it.page}">
                    <span class="sq tint-${it.tint}" style="width:48px;height:48px;border-radius:16px">${icon(it.icon, 21, 1.85)}${it.badge ? `<span class="sq-badge tnum">${it.badge}</span>` : ''}</span>
                    <span class="truncate" style="font-size:12.5px;font-weight:600;max-width:100%">${it.label}</span>
                    <span class="truncate" style="font-size:10.5px;color:${it.badge ? 'var(--warm)' : 'var(--soft)'};max-width:100%">${it.sub}</span>
                  </button>`).join('')}
              </div>
            </div>
          </section>`).join('')}
        <button type="button" class="card pressable" style="padding:13px 15px;display:flex;align-items:center;gap:10px;text-align:left" data-action="toast" data-msg="进入家庭设置">
          <span class="att-ic" style="background:var(--muted);color:var(--soft)">${icon('settings', 16, 1.9)}</span>
          <span style="flex:1;font-size:14px;font-weight:600">家庭设置与成员</span>
          <span style="color:var(--soft)">${icon('chevR', 16, 2)}</span>
        </button>`;
    }
    // Scheme B: App Library 4-col
    return `
      ${floatHeader('b', s)}
      <div style="display:flex;align-items:flex-end;justify-content:space-between;padding:0 4px">
        <h1 class="b2-h1">家里</h1>
        <button type="button" class="pill-soft pressable" style="padding:6px 12px" data-action="toast" data-msg="编辑置顶">编辑</button>
      </div>
      <div class="card" style="padding:11px 14px;border-radius:999px;display:flex;align-items:center;gap:8px;font-size:13px;color:var(--soft)">
        ${icon('search', 15, 2)}<span style="flex:1">搜索功能、物品或成员</span>
      </div>
      <section>
        <div class="sec-hd"><span class="sec-title">我钉住的</span></div>
        <div class="card" style="padding:14px 8px">
          <div class="tile-grid-4">
            ${all.filter((x) => ['smart','finance','inventory','assistant'].includes(x.key)).map((it) => `
              <button type="button" class="pressable" style="display:flex;flex-direction:column;align-items:center;gap:6px" data-action="goPage" data-page="${it.page}">
                <span class="sq tint-${it.tint}" style="width:50px;height:50px;border-radius:16px">${icon(it.icon, 21, 1.85)}${it.badge ? `<span class="sq-badge tnum">${it.badge}</span>` : ''}</span>
                <span class="truncate" style="font-size:11.5px;font-weight:600;max-width:74px">${it.label.replace('问问','')}</span>
              </button>`).join('')}
          </div>
        </div>
      </section>
      <section>
        <div class="sec-hd"><span class="sec-title">全部功能</span><span style="font-size:11.5px;color:var(--soft)">16</span></div>
        <div class="card" style="padding:16px 8px">
          <div class="tile-grid-4" style="gap:16px 6px">
            ${all.map((it) => `
              <button type="button" class="pressable" style="display:flex;flex-direction:column;align-items:center;gap:6px" data-action="goPage" data-page="${it.page}">
                <span class="sq tint-${it.tint}" style="width:46px;height:46px;border-radius:15px">${icon(it.icon, 19, 1.85)}${it.badge ? `<span class="sq-badge tnum">${it.badge}</span>` : ''}</span>
                <span class="truncate" style="font-size:11px;font-weight:550;max-width:74px">${it.label.replace('问问','')}</span>
              </button>`).join('')}
          </div>
        </div>
      </section>`;
  }

  function pageAssistant(s, v) {
    const pStatus = s.proposalStatus;
    const propLabel = pStatus === 'pending' ? '需要确认' : pStatus === 'executed' ? '已确认并执行' : '已放弃';
    const propTone = pStatus === 'pending' ? 'var(--warm)' : pStatus === 'executed' ? 'var(--accent)' : 'var(--soft)';
    const proposal = `
      <div class="prop-card">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <span style="font-size:11.5px;font-weight:650;color:${propTone}">操作提案 · ${propLabel}</span>
          <span class="pill-soft">安全确认</span>
        </div>
        <div style="font-size:15px;font-weight:700;margin-top:5px">记一笔 · 盒马买菜 ¥146.50</div>
        <div style="font-size:12.5px;color:var(--soft);margin-top:2px">从「日常账本」计入「买菜餐饮」，并同步划掉购物清单里的五花肉。</div>
        <dl class="prop-dl">
          <div><dt>金额</dt><dd class="tnum">-¥146.50</dd></div>
          <div><dt>分类</dt><dd>买菜餐饮 · 爸爸</dd></div>
          <div><dt>联动</dt><dd>五花肉 500g → 已购</dd></div>
        </dl>
        ${pStatus === 'pending' ? `
          <div style="display:flex;gap:8px;margin-top:12px">
            <button type="button" class="${v === 'before' ? 'btn-accent' : 'btn-dark'} pressable" style="flex:1;padding:9px" data-action="setProposal" data-val="executed">确认并执行</button>
            <button type="button" class="fpill pressable" style="flex:0.7;border-radius:999px" data-action="setProposal" data-val="rejected">放弃</button>
          </div>` : `
          <button type="button" class="fpill pressable" style="margin-top:11px;border-radius:999px;font-size:12px" data-action="setProposal" data-val="pending">撤销演示状态</button>`}
      </div>`;

    if (v === 'before') {
      return `
        <div><h1 class="b-h1">问问小管家</h1><p class="b-sub">小管家自带 · 在线</p></div>
        <div class="card" style="padding:12px;display:flex;flex-direction:column;gap:12px;flex:1">
          <div class="chat-user">刚在盒马买了晚饭食材，花了 146.5，帮我记一下账，顺便看看今晚还缺啥。</div>
          <div style="display:flex;gap:8px;align-items:flex-start">
            <img src="./assets/mascot.jpg" alt="" class="art" style="width:28px;height:28px;border-radius:8px;border:1px solid var(--border);flex-shrink:0"/>
            <div style="display:flex;flex-direction:column;gap:8px;min-width:0;flex:1">
              <div class="chat-bot-box">好的，已帮你查了今天的购物清单，除了五花肉外还差 <strong>西兰花</strong> 和 <strong>鲜牛奶</strong>。记账提案已生成，请确认：</div>
              ${proposal}
            </div>
          </div>
          <div style="margin-top:auto;display:flex;gap:6px;padding-top:10px;border-top:1px solid var(--border)">
            <div style="flex:1;height:38px;border-radius:10px;border:1px solid var(--border);padding:0 11px;display:flex;align-items:center;font-size:13px;color:var(--soft)">输入消息…</div>
            <button type="button" class="btn-accent" style="border-radius:10px;padding:0 14px" data-action="toast" data-msg="已发送">发送</button>
          </div>
        </div>`;
    }
    return `
      <header class="float-hd">
        <button type="button" class="glass-circle pressable" data-action="goPage" data-page="today">${icon('chevL', 18, 2)}</button>
        ${v === 'a'
          ? `<div style="display:flex;align-items:center;gap:6px;font-size:14.5px;font-weight:650">小管家 <span class="pdot" style="background:var(--accent)"></span></div>`
          : `<span class="pill-soft" style="background:var(--glass);padding:6px 12px;font-size:12.5px;color:var(--ink)">盒马买菜与今晚清单</span>`}
        <button type="button" class="glass-circle pressable" data-action="toast" data-msg="查看小管家记住的家庭偏好">${icon('book', 15, 1.9)}</button>
      </header>
      ${v === 'b' ? `<div style="position:relative;padding:6px 4px 0"><div style="font-size:26px;font-weight:800;opacity:0.055;position:absolute;top:-12px;left:4px;letter-spacing:-0.03em">assistant</div><div style="font-size:19px;font-weight:700;position:relative">日常事务</div></div>` : ''}
      <div style="display:flex;flex-direction:column;gap:14px">
        <div class="chat-user">刚在盒马买了晚饭食材，花了 146.5，帮我记一下账，顺便看看今晚还缺啥。</div>
        <div class="chat-bot-flow">
          <div style="display:inline-flex;align-items:center;gap:5px;font-size:11.5px;color:var(--soft);margin-bottom:6px">
            ${icon('check', 12, 2.6)} 已查看今日菜单与购物清单
          </div>
          <div>好嘞！晚餐 5 道菜里五花肉已买齐，还差 <mark>西兰花 1 颗</mark> 和 <mark>鲜牛奶 2 盒</mark>（另外冰箱里的嫩豆腐明天到期，顺手提醒一下）。</div>
        </div>
        <button type="button" class="card pressable" style="padding:11px 13px;display:flex;align-items:center;gap:10px;text-align:left;width:fit-content;max-width:100%" data-action="goPage" data-page="order">
          <img src="./assets/meat.jpg" alt="" class="art" style="width:32px;height:32px;border-radius:10px"/>
          <div style="min-width:0"><div style="font-size:13px;font-weight:650">今晚晚餐 · 5 道菜</div><div style="font-size:11px;color:var(--soft)">剩余 2 样待买</div></div>
          <span style="color:var(--soft)">${icon('arrowUR', 14, 2)}</span>
        </button>
        ${proposal}
        ${s.aiReplyAdded ? `
          <div class="chat-user">明天早上吃什么好？</div>
          <div class="chat-bot-flow">冰箱里还有 <strong>嫩豆腐</strong> 和 <strong>鲜牛奶</strong>，明天推荐 <mark>热牛奶 + 鸡蛋吐司</mark> 或 <mark>小葱煎豆腐配白粥</mark>，15 分钟能做好。要直接加进明天早餐吗？</div>` : `
          <div class="pill-strip">
            <button type="button" class="sug-chip pressable" data-action="sendQuickAi">明天早上吃什么好？ ${icon('arrowUR', 12, 2)}</button>
            <button type="button" class="sug-chip pressable" data-action="sendQuickAi">本月花销还剩多少？</button>
          </div>`}
      </div>`;
  }

  function pageFinance(s, v) {
    const f = DATA.finance;
    const usedPct = Math.round((f.expense / f.budget) * 100);
    if (v === 'before') {
      return `
        <div><h1 class="b-h1">家庭财务</h1><p class="b-sub">2026年12月 · 日常账本</p></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="card" style="padding:13px"><div style="font-size:12px;color:var(--soft)">本月支出</div><div class="tnum" style="font-size:20px;font-weight:650;margin-top:5px">¥4,280.50</div></div>
          <div class="card" style="padding:13px"><div style="font-size:12px;color:var(--soft)">本月收入</div><div class="tnum" style="font-size:20px;font-weight:650;margin-top:5px;color:var(--accent)">¥28,600</div></div>
        </div>
        <div class="card" style="padding:14px">
          <div style="font-size:12.5px;font-weight:600;color:var(--soft);margin-bottom:10px">本月花销构成 · 5 个分类</div>
          <div class="stack-bar">${f.categories.map((c) => `<i style="width:${c.pct}%;background:${c.color}"></i>`).join('')}</div>
          <div style="margin-top:10px;display:flex;flex-direction:column;gap:8px">
            ${f.categories.slice(0, 4).map((c) => `
              <div style="display:flex;align-items:center;gap:8px;font-size:13px">
                <span class="pdot" style="background:${c.color}"></span>
                <span style="flex:1">${c.name}</span>
                <span class="tnum" style="color:var(--soft);font-size:11.5px">${c.pct}%</span>
                <span class="tnum" style="font-weight:600;min-width:62px;text-align:right">¥${c.amount}</span>
              </div>`).join('')}
          </div>
        </div>`;
    }
    return `
      ${floatHeader(v, s)}
      <div style="display:flex;align-items:center;justify-content:space-between;padding:0 4px">
        <button type="button" style="display:inline-flex;align-items:center;gap:4px;font-size:22px;font-weight:700;letter-spacing:-0.025em" data-action="toast" data-msg="切换账本：日常账本 / 装修专户">日常账本 ${icon('chevD', 17, 2.2)}</button>
        <button type="button" class="btn-dark pressable" style="padding:6px 12px;font-size:12px" data-action="goPage" data-page="assistant">${icon('plus', 13, 2.3)} 记一笔</button>
      </div>
      <div class="card" style="padding:18px;background:${v === 'a' ? 'linear-gradient(148deg,var(--accent-soft),var(--surface) 62%,color-mix(in oklch,var(--warm-soft) 50%,var(--surface)))' : 'linear-gradient(155deg,color-mix(in oklch,oklch(0.92 0.032 240) 55%,var(--surface)),var(--surface) 70%)'}">
        <div style="font-size:12.5px;font-weight:550;color:var(--soft)">12月总支出</div>
        <div class="tnum" style="font-size:34px;font-weight:750;letter-spacing:-0.04em;margin-top:4px;line-height:1.05">¥4,280<span style="font-size:20px;font-weight:600">.50</span></div>
        <div style="display:flex;gap:18px;margin-top:12px;font-size:12.5px;color:var(--soft)">
          <span>收入 <strong style="color:var(--ink)" class="tnum">¥28,600</strong></span>
          <span>结余 <strong style="color:var(--accent)" class="tnum">¥24,319.5</strong></span>
        </div>
        <div style="margin-top:14px">
          <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--soft);margin-bottom:5px">
            <span>本月预算进度</span>
            <span class="tnum">剩余 ¥3,719.5（${usedPct}%）</span>
          </div>
          <div class="budget-track"><div class="budget-fill" style="width:${usedPct}%"></div></div>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px">
        ${[{i:'mic',l:'语音记账'},{i:'camera',l:'拍小票'},{i:'image',l:'选截图'},{i:'upload',l:'导入账单'}].map((x) => `
          <button type="button" class="card pressable" style="padding:10px 4px;border-radius:16px;display:flex;flex-direction:column;align-items:center;gap:5px;font-size:11px;font-weight:550" data-action="goPage" data-page="assistant">
            ${icon(x.i, 16, 1.85)}<span>${x.l}</span>
          </button>`).join('')}
      </div>
      <section>
        <div class="sec-hd"><span class="sec-title">花销构成</span><span style="font-size:12px;color:var(--soft)">5 个分类</span></div>
        <div class="card" style="padding:15px">
          <div class="stack-bar">${f.categories.map((c) => `<i style="width:${c.pct}%;background:${c.color}"></i>`).join('')}</div>
          <div style="display:flex;flex-direction:column;gap:10px;margin-top:13px">
            ${f.categories.map((c) => `
              <div style="display:flex;align-items:center;gap:9px;font-size:13px">
                <span class="pdot" style="width:8px;height:8px;background:${c.color}"></span>
                <span style="flex:1;font-weight:550">${c.name}</span>
                <span class="pill-soft tnum">${c.pct}%</span>
                <span class="tnum" style="font-weight:650;min-width:64px;text-align:right">¥${c.amount}</span>
              </div>`).join('')}
          </div>
        </div>
      </section>
      <section>
        <div class="sec-hd"><span class="sec-title">最近流水</span></div>
        <div class="card">
          ${f.recent.map((r) => `
            <div class="att-row">
              <span class="att-ic tint-${r.tint}">${icon(r.icon, 15, 1.9)}</span>
              <div style="flex:1;min-width:0">
                <div class="truncate" style="font-size:13.5px;font-weight:600">${r.title}</div>
                <div style="font-size:11.5px;color:var(--soft)">${r.who} · ${r.time}</div>
              </div>
              <span class="tnum" style="font-size:14px;font-weight:650">${yuan(r.amount)}</span>
            </div>`).join('')}
        </div>
      </section>`;
  }

  function renderTabs(s, v, scopeId) {
    const activeTab = s.page === 'today' ? 'today' : s.page === 'order' ? 'eat' : 'home';
    const tabs = [
      { key: 'today', label: '今天', icon: 'today', menu: false },
      { key: 'eat', label: '吃饭', icon: 'eat', menu: true },
      { key: 'schedule', label: '日程', icon: 'schedule', menu: true, dot: true },
      { key: 'home', label: '家里', icon: 'home', menu: false },
    ];
    if (v === 'before') {
      return `
        <nav class="b-tabbar" aria-label="主导航">
          ${tabs.map((t) => `
            <button type="button" class="b-tab pressable-sm ${activeTab === t.key ? 'is-active' : ''}" data-action="${t.menu ? 'togglePop' : 'goPage'}" data-scope="${scopeId}" data-key="${t.key}" data-page="${t.key}">
              <span class="b-tab-pill">${icon(t.icon, 19, activeTab === t.key ? 2.1 : 1.75)}${t.dot ? '<span class="unread-dot"></span>' : ''}</span>
              <span>${t.label}${t.menu ? '<span class="caret-up">▲</span>' : ''}</span>
            </button>`).join('')}
        </nav>`;
    }
    const pillTabs = `
      <nav class="glass-tabs" aria-label="主导航">
        ${tabs.map((t) => `
          <button type="button" class="gtab pressable-sm ${activeTab === t.key ? 'is-active' : ''}" data-action="${t.menu ? 'togglePop' : 'goPage'}" data-scope="${scopeId}" data-key="${t.key}" data-page="${t.key}">
            <span class="gtab-ic">${icon(t.icon, 19, activeTab === t.key ? 2.15 : 1.75)}${t.dot ? '<span class="unread-dot"></span>' : ''}</span>
            <span>${t.label}${t.menu ? '<span class="caret-up">▲</span>' : ''}</span>
          </button>`).join('')}
      </nav>`;

    if (s.page === 'assistant') {
      return `
        <div class="m-dock" style="padding-bottom:14px">
          <div class="ai-pill" style="height:48px;padding:0 6px 0 8px">
            ${v === 'b' ? `<img src="./assets/mascot.jpg" alt="" class="art" style="width:32px;height:32px;margin-top:-12px;box-shadow:0 4px 10px rgba(0,0,0,0.16);border:2px solid var(--surface)"/>` : `<button type="button" class="ai-pill-ic" data-action="toast" data-msg="添加图片或附件">${icon('plus', 17, 2)}</button>`}
            <span class="ai-pill-ph">${v === 'b' ? '我在听你说…' : '问一问或按住说话…'}</span>
            <button type="button" class="ai-pill-ic" data-action="toast" data-msg="按住说话">${icon('mic', 16, 1.9)}</button>
            <button type="button" class="ai-pill-go pressable" data-action="sendQuickAi">${icon('send', 15, 2.2)}</button>
          </div>
          ${pillTabs}
        </div>`;
    }

    if (v === 'a') {
      const topPill = (s.page === 'order' && s.cart.length)
        ? `<div class="cart-bar"><span class="tnum">已选 ${s.cart.length} 道 · 加入晚餐</span><button type="button" class="pressable" data-action="submitCart">选好了</button></div>`
        : `<button type="button" class="ai-pill pressable" data-action="openAiSheet" data-variant="a">
            <img src="./assets/mascot.jpg" alt="" class="art"/>
            <span class="ai-pill-ph truncate">问问小管家，比如今晚加道汤…</span>
            <span class="ai-pill-ic">${icon('mic', 15, 1.9)}</span>
            <span class="ai-pill-go">${icon('spark', 14, 2)}</span>
          </button>`;
      return `
        <div class="m-dock">
          ${topPill}
          ${pillTabs}
        </div>`;
    }
    return `
      <div class="m-dock-b">
        ${pillTabs}
        <button type="button" class="ai-orb pressable" aria-label="问问小管家" data-action="openAiSheet" data-variant="b">
          <img src="./assets/mascot.jpg" alt="" class="art"/>
          <span class="ai-orb-dot">${icon('spark', 11, 2.2)}</span>
        </button>
      </div>`;
  }

  function renderPop(s, v, scopeId) {
    if (!s.popMenu || s.popMenu.scopeId !== scopeId) return '';
    const isEat = s.popMenu.key === 'eat';
    const items = isEat ? DATA.eatMenu : DATA.scheduleMenu;
    const left = isEat ? (v === 'b' ? '68px' : '90px') : (v === 'b' ? '144px' : '188px');
    const bottom = v === 'before' ? '82px' : v === 'a' ? '132px' : '82px';
    return `
      <div class="pop-scrim" data-action="closePop"></div>
      <div class="pop-menu" style="left:${left};bottom:${bottom};transform-origin:center bottom">
        ${items.map((it) => `
          <button type="button" class="pop-item pressable" data-action="goPage" data-page="${it.page}">
            <span style="color:var(--soft)">${icon(it.icon, 15, 1.9)}</span>
            <span>${it.label}</span>
            ${it.badge ? `<span class="pop-badge tnum">${it.badge}</span>` : ''}
          </button>`).join('')}
      </div>`;
  }

  function renderAiSheet(s, v) {
    if (s.aiSheet !== v) return '';
    return `
      <div class="sheet-scrim" data-action="closeAiSheet">
        <div class="sheet" data-stop="1">
          <div class="sheet-handle"></div>
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px">
            <img src="./assets/mascot.jpg" alt="" class="art" style="width:36px;height:36px;border-radius:12px"/>
            <div style="flex:1"><div style="font-size:15px;font-weight:700">问问小管家</div><div style="font-size:11.5px;color:var(--soft)">查家庭信息或生成待确认操作提案</div></div>
            <button type="button" class="b-icbtn" data-action="closeAiSheet">${icon('close', 16, 2)}</button>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:7px;margin-bottom:14px">
            ${['今晚三餐还缺啥？', '帮我记一笔买菜 146.5', '明天早餐推荐', '扫地机什么时候清扫过？'].map((q) => `
              <button type="button" class="sug-chip pressable" data-action="jumpAssistant">${q} ${icon('arrowUR', 12, 2)}</button>`).join('')}
          </div>
          <div class="ai-pill" style="box-shadow:none;background:var(--surface-2,var(--muted))">
            <span class="ai-pill-ph" style="padding-left:6px">说说想让我做什么…</span>
            <button type="button" class="ai-pill-go pressable" data-action="jumpAssistant">${icon('send', 14, 2.2)}</button>
          </div>
        </div>
      </div>`;
  }

  window.FG.renderPhone = function (s, v, scopeId) {
    const pages = { today: pageToday, order: pageOrder, smart: pageSmart, home: pageHome, assistant: pageAssistant, finance: pageFinance };
    const bodyHtml = (pages[s.page] || pageToday)(s, v);
    const beforeTop = v === 'before' ? `
      <header class="b-topbar">
        <button type="button" class="b-brand" data-action="goPage" data-page="today">
          <img src="./assets/mascot.jpg" alt="" class="art"/>
          <span>小管家</span>
        </button>
        <button type="button" class="b-icbtn" data-action="toast" data-msg="⌘K 快速跳转">${icon('search', 17, 1.9)}</button>
        <button type="button" class="b-icbtn" data-action="toggleTheme">${icon(s.theme === 'dark' ? 'sun' : 'moon', 17, 1.9)}</button>
      </header>` : '';

    const floatingCart = (s.page === 'order' && s.cart.length && v !== 'a') ? `
      <div class="cart-bar cart-bar-float">
        <span class="tnum">已选 ${s.cart.length} 道 · 加入晚餐</span>
        <button type="button" class="pressable" data-action="submitCart">选好了</button>
      </div>` : '';

    return `
      <div class="phone theme-${v} ${s.expanded ? 'is-expanded' : ''}" data-scope="${scopeId}">
        ${statusBar()}
        ${beforeTop}
        <div class="phone-scroll">
          <div class="m-body ${s.page === 'assistant' ? 'is-chat' : ''}" style="${s.page === 'order' && s.cart.length ? 'padding-bottom:188px' : ''}">
            ${bodyHtml}
          </div>
        </div>
        ${floatingCart}
        ${renderTabs(s, v, scopeId)}
        ${renderPop(s, v, scopeId)}
        ${renderAiSheet(s, v)}
      </div>`;
  };

  window.FG.shared = { visibleAttentions, renderDeviceCard, renderTaskCard, renderAttentionBlock, pageOrder, pageSmart, pageHome, pageAssistant, pageFinance };
})();
