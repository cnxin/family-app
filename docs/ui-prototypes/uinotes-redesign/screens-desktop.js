/* 桌面端 1240×760 宽屏壳层与核心视图（Before / 方案 A / 方案 B） */
(function () {
  window.FG = window.FG || {};
  const { icon, DATA, yuan } = window.FG;

  function renderSidebar(s, v) {
    const sh = window.FG.shared;
    const pinned = v === 'a'
      ? [
          { key: 'smart', label: '智能家居', icon: 'cpu', tint: 'pine', page: 'smart' },
          { key: 'finance', label: '家庭财务', icon: 'wallet', tint: 'warm', page: 'finance' },
        ]
      : [
          { key: 'smart', label: '智能家居', icon: 'cpu', tint: 'pine', page: 'smart' },
          { key: 'finance', label: '家庭财务', icon: 'wallet', tint: 'warm', page: 'finance' },
          { key: 'assistant', label: '问问小管家', icon: 'spark', tint: 'jade', page: 'assistant' },
        ];
    return `
      <aside class="desk-aside">
        <button type="button" style="display:flex;align-items:center;gap:9px;padding:6px 10px 14px;text-align:left" data-action="goPage" data-page="today">
          <img src="./assets/mascot.jpg" alt="" class="art" style="width:28px;height:28px;border-radius:9px;box-shadow:0 2px 6px rgba(0,0,0,0.08)"/>
          <span style="font-size:15px;font-weight:700;letter-spacing:-0.015em">小管家</span>
          ${v !== 'before' ? `<span style="margin-left:auto;font-size:10.5px;color:var(--soft)">温暖小窝</span>` : ''}
        </button>

        <button type="button" class="pressable" style="display:flex;align-items:center;gap:8px;height:38px;padding:0 11px;margin:0 2px 10px;border-radius:${v === 'before' ? '10px' : '999px'};background:${v === 'before' ? 'var(--bg)' : 'var(--surface)'};border:1px solid var(--border);font-size:12.5px;color:var(--soft);box-shadow:${v === 'before' ? 'none' : '0 2px 8px rgba(0,0,0,0.03)'}" data-action="toast" data-msg="⌘K 全局搜索">
          ${icon('search', 14, 1.9)}
          <span style="flex:1;text-align:left">${v === 'b' ? '搜索或问小管家…' : '搜索功能或内容'}</span>
          <code style="font-size:10px">⌘K</code>
        </button>

        ${v === 'a' ? `
          <button type="button" class="pressable" style="display:flex;align-items:center;gap:8px;height:38px;padding:0 11px;margin:0 2px 12px;border-radius:999px;background:var(--accent-soft);color:var(--accent);font-size:12.5px;font-weight:650" data-action="goPage" data-page="assistant">
            ${icon('spark', 14, 2)}
            <span>问问小管家</span>
            <span style="margin-left:auto;opacity:0.75">${icon('arrowUR', 13, 2)}</span>
          </button>` : ''}

        <nav style="flex:1;overflow-y:auto" aria-label="功能导航">
          ${DATA.coreNav.map((n) => {
            const active = (n.key === 'today' && s.page === 'today') || (n.key === 'order' && s.page === 'order');
            return `
              <button type="button" class="dnav-item pressable ${active ? 'is-active' : ''}" data-action="goPage" data-page="${n.page}">
                <span class="dnav-ic">${icon(n.icon, 15, active ? 2.1 : 1.75)}</span>
                <span class="truncate" style="flex:1">${n.label}</span>
                ${n.badge ? `<span class="pop-badge tnum">${n.badge}</span>` : ''}
              </button>`;
          }).join('')}
          <div style="margin-top:14px;padding-top:10px;border-top:1px solid var(--border)">
            <div style="font-size:11px;font-weight:600;color:var(--soft);padding:0 10px 6px">我钉住的</div>
            ${pinned.map((p) => {
              const active = s.page === p.page;
              return `
                <button type="button" class="dnav-item pressable ${active ? 'is-active' : ''}" data-action="goPage" data-page="${p.page}">
                  <span class="dnav-ic tint-${p.tint}">${icon(p.icon, 14, 1.9)}</span>
                  <span class="truncate" style="flex:1">${p.label}</span>
                </button>`;
            }).join('')}
          </div>
        </nav>

        <div style="padding-top:8px">
          <button type="button" class="dnav-item pressable ${s.page === 'home' ? 'is-active' : ''}" data-action="goPage" data-page="home">
            <span class="dnav-ic">${icon('home', 15, 1.85)}</span>
            <span>家里（全部功能）</span>
          </button>
          <button type="button" class="dnav-item pressable" data-action="toast" data-msg="打开家庭设置">
            <span class="dnav-ic">${icon('settings', 15, 1.85)}</span>
            <span>家庭设置</span>
          </button>
        </div>

        <div style="display:flex;align-items:center;gap:8px;padding:10px 8px 2px;margin-top:6px;border-top:1px solid var(--border)">
          <img src="./assets/dad.jpg" alt="" class="art" style="width:30px;height:30px;border-radius:999px;border:1px solid var(--border)"/>
          <div style="flex:1;min-width:0">
            <div style="font-size:13px;font-weight:600" class="truncate">爸爸</div>
            ${v !== 'before' ? `<div style="font-size:10.5px;color:var(--soft)">${sh.visibleAttentions(s).length} 条待留意</div>` : ''}
          </div>
          <button type="button" class="b-icbtn pressable" style="width:32px;height:32px" data-action="toggleTheme">${icon(s.theme === 'dark' ? 'sun' : 'moon', 15, 1.9)}</button>
        </div>
      </aside>`;
  }

  function renderDesktopToday(s, v) {
    const sh = window.FG.shared;
    const openCount = s.tasks.filter((t) => !t.done).length;
    const attCount = sh.visibleAttentions(s).length;
    const meal = DATA.meals[s.activeMeal];

    if (v === 'before') {
      return `
        <div style="margin-bottom:16px">
          <h1 class="b-h1" style="font-size:26px">早上好，爸爸</h1>
          <p class="b-sub">12月17日 周四 · 还有 ${openCount} 件，1 件没人认领</p>
        </div>
        <div class="b-stats" style="margin-bottom:20px">
          <div class="b-stat" style="padding:12px 16px"><div class="b-stat-v tnum" style="color:var(--accent);font-size:28px">${openCount}<span class="b-stat-u">件</span></div><div class="b-stat-l">今天要做</div></div>
          <div class="b-stat" style="padding:12px 16px"><div class="b-stat-v tnum" style="color:var(--warm);font-size:28px">3<span class="b-stat-u">样</span></div><div class="b-stat-l">要买的</div></div>
          <div class="b-stat" style="padding:12px 16px"><div class="b-stat-v tnum" style="color:var(--soft);font-size:28px">0<span class="b-stat-u">条</span></div><div class="b-stat-l">待提醒</div></div>
        </div>
        <div class="desk-grid-today">
          <div style="display:flex;flex-direction:column;gap:20px;min-width:0">
            <section>
              <div class="sec-hd"><span class="sec-title">今天吃什么</span><button type="button" class="sec-link" data-action="goPage" data-page="order">去厨房 ›</button></div>
              <div class="desk-meal-3">
                ${['breakfast','lunch','dinner'].map((k) => {
                  const m = DATA.meals[k];
                  return `
                    <div class="card" style="padding:13px">
                      <div style="display:flex;align-items:center;gap:6px"><span class="pdot" style="background:${m.dot === 'warm' ? 'var(--warm)' : m.dot === 'accent' ? 'var(--accent)' : 'var(--soft)'}"></span><strong style="font-size:13.5px">${m.label}</strong>${m.items.length ? `<span class="pill-soft">${m.items.length} 道</span>` : ''}</div>
                      ${m.items.length ? `<div class="b-dish-row">${m.items.slice(0,3).map((d)=>`<span class="b-dish-tile"><img src="./assets/${d.img}" class="art"/></span>`).join('')}<span class="b-dish-tile">+2</span></div><div class="line2" style="font-size:12px;color:var(--soft);margin-top:8px">${m.items.map((x)=>x.name).join('、')}</div>` : `<div class="b-meal-empty" style="min-height:92px;justify-content:center">还没点 · 去点一个 →</div>`}
                    </div>`;
                }).join('')}
              </div>
            </section>
            <section>
              <div class="sec-hd"><span class="sec-title">家里的设备</span><button type="button" class="sec-link" data-action="goPage" data-page="smart">全部 6 台 ›</button></div>
              <div class="desk-dev-4">${s.devices.slice(0, 4).map((d) => sh.renderDeviceCard(d, 'before')).join('')}</div>
            </section>
            ${sh.renderTaskCard(s, 'before', false)}
          </div>
          <div>${sh.renderAttentionBlock(s, 'before')}</div>
        </div>`;
    }

    if (v === 'a') {
      const onCount = s.devices.filter((d) => d.on).length;
      return `
        <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:20px;margin-bottom:22px">
          <div>
            <div class="a-date-row">
              <span class="a-date-m tnum" style="font-size:38px">12</span><span class="a-date-d tnum">/17</span>
              <span class="a-date-w">周四 · 冬月廿八 · ${onCount} 台设备开启</span>
            </div>
            <h1 class="a-greet" style="font-size:24px;margin-top:6px">早上好，爸爸 <span style="font-weight:400;font-size:16px;color:var(--soft);margin-left:6px">晚餐已定 5 道，有 <strong style="color:var(--warm);font-weight:650">${attCount} 件事</strong> 小管家在盯着</span></h1>
          </div>
          <div style="display:flex;gap:8px;flex-shrink:0">
            <span class="a-pulse"><span class="pdot" style="background:var(--accent)"></span>${openCount} 件待办</span>
            <span class="a-pulse"><span class="pdot" style="background:var(--warm)"></span>3 样待买</span>
          </div>
        </div>

        <div class="desk-grid-today">
          <div style="display:flex;flex-direction:column;gap:20px;min-width:0">
            <section>
              <div class="sec-hd"><span class="sec-title">今天吃什么</span><button type="button" class="sec-link" data-action="goPage" data-page="order">去点菜 ${icon('chevR', 13, 2)}</button></div>
              <div style="display:grid;grid-template-columns:1.75fr 1fr;gap:12px">
                <div class="card" style="padding:16px">
                  <div class="a-meal-top">
                    <span class="a-meal-name" style="font-size:16px">${meal.label}</span>
                    <span class="pill-soft warm tnum">${meal.items.length ? meal.items.length + ' 道' : '未点'}</span>
                    ${meal.chef ? `<span class="chef-chip"><img src="./assets/${meal.chef.avatar}" class="art"/><span>${meal.chef.name}掌勺</span></span>` : ''}
                  </div>
                  ${meal.items.length ? `
                    <div class="a-dish-grid" style="grid-template-columns:repeat(3,1fr);margin-top:12px">
                      ${meal.items.slice(0,3).map((d,i) => `
                        <div class="a-dish-fig" style="aspect-ratio:4/2.9">
                          <img src="./assets/${d.img}" class="art"/>
                          ${i === 2 ? `<span class="a-dish-more"><span>+${meal.items.length - 3} 道</span></span>` : `<span class="a-dish-cap truncate">${d.name}</span>`}
                        </div>`).join('')}
                    </div>
                    <div class="a-meal-list truncate">${meal.items.map((x) => x.name).join(' · ')}</div>
                  ` : `
                    <div class="a-meal-empty-row" style="margin-top:14px"><span class="empty-spot" style="width:52px;height:52px"><img src="./assets/kitchen.jpg"/></span><div style="flex:1"><strong>${meal.label}还没点</strong><div style="font-size:12px;color:var(--soft)">去选几道家常菜或让小管家搭配</div></div><button type="button" class="btn-soft" data-action="goPage" data-page="order">去点菜</button></div>`}
                </div>
                <div style="display:flex;flex-direction:column;gap:10px">
                  ${['breakfast','lunch','dinner'].filter((k) => k !== s.activeMeal).map((k) => {
                    const m = DATA.meals[k];
                    return `
                      <button type="button" class="card pressable" style="flex:1;padding:13px 15px;display:flex;align-items:center;gap:11px;text-align:left" data-action="setMeal" data-meal="${k}">
                        ${m.items.length
                          ? `<img src="./assets/meat.jpg" class="art" style="width:38px;height:38px;border-radius:11px"/>`
                          : `<span class="empty-spot" style="width:38px;height:38px"><img src="./assets/kitchen.jpg"/></span>`}
                        <div style="flex:1;min-width:0">
                          <div style="font-size:13.5px;font-weight:650">${m.label}</div>
                          <div style="font-size:12px;color:var(--soft)">${m.items.length ? m.items.length + ' 道 · 妈妈掌勺' : '还没点 · 点击切换'}</div>
                        </div>
                        <span style="color:var(--soft)">${icon(m.items.length ? 'chevR' : 'plus', 15, 2)}</span>
                      </button>`;
                  }).join('')}
                </div>
              </div>
            </section>

            <section>
              <div class="sec-hd"><span class="sec-title">家里的设备</span><button type="button" class="sec-link" data-action="goPage" data-page="smart">全部 6 台 ${icon('chevR', 13, 2)}</button></div>
              <div class="desk-dev-4">${s.devices.slice(0, 4).map((d) => sh.renderDeviceCard(d, 'a')).join('')}</div>
            </section>

            <section>
              <div class="sec-hd"><span class="sec-title">今日待办</span><span class="sec-link">全部 ›</span></div>
              ${sh.renderTaskCard(s, 'a', false)}
            </section>
          </div>
          <div style="display:flex;flex-direction:column;gap:16px">
            ${sh.renderAttentionBlock(s, 'a')}
            <div class="card" style="padding:14px 15px">
              <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px">
                <strong style="font-size:13px;opacity:0.8">12月花销</strong>
                <button type="button" class="sec-link" style="font-size:12px" data-action="goPage" data-page="finance">账本 ›</button>
              </div>
              <div class="tnum" style="font-size:22px;font-weight:700;letter-spacing:-0.03em">¥4,280.50 <span style="font-size:12px;color:var(--soft);font-weight:500">/ ¥8,000</span></div>
              <div class="budget-track" style="margin-top:9px"><div class="budget-fill" style="width:54%"></div></div>
            </div>
          </div>
        </div>`;
    }

    // Scheme B desktop
    const doneCount = s.tasks.filter((t) => t.done).length;
    const pct = Math.round((doneCount / s.tasks.length) * 100);
    return `
      <div style="display:flex;align-items:flex-end;justify-content:space-between;margin-bottom:18px">
        <div>
          <h1 class="b2-h1" style="font-size:32px">今天</h1>
          <p class="b2-sub">12月17日 周四 · 早上好，爸爸</p>
        </div>
        <button type="button" class="btn-dark pressable" style="padding:9px 16px" data-action="goPage" data-page="assistant">${icon('spark', 14, 2)} 问问小管家</button>
      </div>
      <div style="display:grid;grid-template-columns:1.45fr 1fr 0.95fr;gap:16px;margin-bottom:16px">
        <div class="card">
          <div class="b2-poster-imgs" style="height:170px">
            <img src="./assets/meat.jpg" class="art"/>
            <div class="b2-poster-side"><img src="./assets/veg.jpg" class="art"/><img src="./assets/soup.jpg" class="art"/></div>
            <div class="b2-poster-overlay">
              <span class="pill-soft" style="background:rgba(255,255,255,0.88);color:#1a1e24">晚餐 · 5 道</span>
              <span class="chef-chip" style="background:rgba(255,255,255,0.88);color:#1a1e24"><img src="./assets/mom.jpg" class="art"/><span>妈妈</span></span>
            </div>
          </div>
          <div class="b2-poster-body">
            <div><strong style="font-size:15.5px">红烧肉、蒜蓉西兰花等 5 道</strong><div style="font-size:12px;color:var(--soft);margin-top:2px">早午两餐尚未点菜</div></div>
            <button type="button" class="b2-go pressable" data-action="goPage" data-page="order">${icon('arrowR', 16, 2.1)}</button>
          </div>
        </div>
        <div class="card" style="padding:16px;display:flex;flex-direction:column;justify-content:space-between">
          <div class="b2-ring-wrap">
            <div><div style="font-size:12.5px;font-weight:600;color:var(--soft)">今日待办</div><div class="b2-big tnum" style="margin-top:4px">${doneCount}<span style="font-size:15px;color:var(--soft)">/${s.tasks.length}</span></div></div>
            <svg width="42" height="42" viewBox="0 0 36 36"><circle cx="18" cy="18" r="14" fill="none" stroke="var(--muted)" stroke-width="3.2"/><circle cx="18" cy="18" r="14" fill="none" stroke="var(--accent)" stroke-width="3.2" stroke-linecap="round" stroke-dasharray="${Math.round(pct*0.88)} 100" transform="rotate(-90 18 18)"/></svg>
          </div>
          <div style="display:flex;flex-direction:column;gap:9px">
            ${s.tasks.map((t) => `
              <button type="button" style="display:flex;align-items:center;gap:8px;font-size:13px;text-align:left" data-action="toggleTask" data-id="${t.id}">
                <span class="chk ${t.done ? 'is-done' : ''}" style="width:19px;height:19px">${t.done ? icon('check', 11, 2.8) : ''}</span>
                <span class="truncate" style="flex:1;color:${t.done ? 'var(--soft)' : 'var(--ink)'};text-decoration:${t.done ? 'line-through' : 'none'}">${t.title}</span>
              </button>`).join('')}
          </div>
        </div>
        <div class="card" style="padding:16px;display:flex;flex-direction:column;justify-content:space-between;background:linear-gradient(155deg,color-mix(in oklch,oklch(0.92 0.032 240) 50%,var(--surface)),var(--surface) 70%)">
          <div>
            <div style="font-size:12.5px;font-weight:600;color:var(--soft)">12月花销</div>
            <div class="tnum" style="font-size:30px;font-weight:750;letter-spacing:-0.04em;margin-top:6px">¥4,280</div>
            <div style="font-size:12px;color:var(--soft);margin-top:3px">预算 ¥8,000 · 剩余 46%</div>
          </div>
          <div>
            <div class="stack-bar" style="height:8px;margin-bottom:10px">${DATA.finance.categories.map((c) => `<i style="width:${c.pct}%;background:${c.color}"></i>`).join('')}</div>
            <button type="button" class="fpill pressable" style="width:100%" data-action="goPage" data-page="finance">打开账本 ›</button>
          </div>
        </div>
      </div>
      <div class="desk-grid-today">
        <section>
          <div class="sec-hd"><span class="sec-title">家里的设备</span><button type="button" class="sec-link" data-action="goPage" data-page="smart">全部 6 台 ›</button></div>
          <div class="desk-dev-4" style="grid-template-columns:repeat(2,1fr)">${s.devices.slice(0, 4).map((d) => sh.renderDeviceCard(d, 'b')).join('')}</div>
        </section>
        ${sh.renderAttentionBlock(s, 'a')}
      </div>`;
  }

  window.FG.renderDesktop = function (s, v) {
    const sh = window.FG.shared;
    const labels = { before: 'Before · 现状基线', a: '方案 A · 晨光管家（推荐）', b: '方案 B · 清风画册（对照）' };
    const urls = { today: '/', order: '/eat/order', smart: '/house/smart-home', home: '/home', assistant: '/me/assistant', finance: '/house/finance' };
    let content = '';
    if (s.page === 'today') {
      content = renderDesktopToday(s, v);
    } else if (s.page === 'order') {
      const cartBar = s.cart.length ? `<div class="cart-bar" style="max-width:420px"><span class="tnum">已选 ${s.cart.length} 道 · 加入晚餐</span><button type="button" class="pressable" data-action="submitCart">选好了</button></div>` : '';
      content = `<div class="desk-sub" style="max-width:820px;display:flex;flex-direction:column;gap:16px">${sh.pageOrder(s, v).replace('<div class="dish-grid">', '<div class="dish-grid" style="grid-template-columns:repeat(3,1fr)">')}${cartBar}</div>`;
    } else if (s.page === 'smart') {
      content = `<div class="desk-sub" style="display:flex;flex-direction:column;gap:16px">${sh.pageSmart(s, v).replace('<div class="dev-grid-2">', '<div class="desk-dev-4">')}</div>`;
    } else if (s.page === 'assistant') {
      const deskComposer = v === 'before' ? '' : `
        <div class="ai-pill" style="height:48px;margin-top:6px;box-shadow:var(--shadow);background:var(--surface)">
          <span class="ai-pill-ic">${icon('plus', 17, 2)}</span>
          <span class="ai-pill-ph">${v === 'b' ? '我在听你说…' : '问一问小管家，比如今晚加道汤或帮我记一笔…'}</span>
          <span class="ai-pill-ic">${icon('mic', 16, 1.9)}</span>
          <button type="button" class="ai-pill-go pressable" data-action="sendQuickAi">${icon('send', 15, 2.2)}</button>
        </div>`;
      content = `<div class="desk-sub" style="max-width:740px;display:flex;flex-direction:column;gap:16px">${v !== 'before' ? '<div><h1 class="b-h1" style="font-size:26px">问问小管家</h1><p class="b2-sub">小管家自带 · 在线 · 所有写入先出提案确认</p></div>' : ''}${sh.pageAssistant(s, v)}${deskComposer}</div>`;
    } else {
      const fn = { home: sh.pageHome, finance: sh.pageFinance }[s.page];
      content = `<div class="desk-sub" style="max-width:760px;display:flex;flex-direction:column;gap:16px">${fn(s, v)}</div>`;
    }
    return `
      <div class="desk-window theme-${v}">
        <div class="mac-bar">
          <span class="mac-dot" style="background:#ff5f57"></span>
          <span class="mac-dot" style="background:#febc2e"></span>
          <span class="mac-dot" style="background:#28c840"></span>
          <span class="mac-url tnum">family.local${urls[s.page] || '/'}</span>
          <span style="font-size:11px;font-weight:600">${labels[v]}</span>
        </div>
        <div class="desk-shell">
          ${renderSidebar(s, v)}
          <div class="desk-main">${content}</div>
        </div>
      </div>`;
  };
})();
