/* 与 family-app 真实业务域完全一致的中文演示数据 */
(function () {
  window.FG = window.FG || {};

  window.FG.initialState = function () {
    return {
      // Studio 状态
      mode: 'compare', // 'compare' | 'single' | 'desktop'
      variant: 'a',    // 'before' | 'a' | 'b'
      page: 'today',   // 'today' | 'order' | 'smart' | 'home' | 'assistant' | 'finance'
      theme: 'light',  // 'light' | 'dark'
      expanded: false, // 手机是否展开为长图
      desktopCompare: false,

      // 交互状态（跨方案/跨端同步，便于真实手感对比）
      activeMeal: 'dinner',
      bFilter: 'all', // 'all' | 'meals' | 'devices' | 'tasks' | 'attention'
      attentionExpanded: false,
      snoozed: [],
      orderMeal: 'dinner',
      orderDay: 'today',
      orderCat: '全部',
      cart: ['d2'],
      smartRoom: '全部',
      activeScene: 'home',
      popMenu: null, // { scopeId, key: 'eat' | 'schedule' }
      aiSheet: null, // null | 'a' | 'b'
      proposalStatus: 'pending', // 'pending' | 'executed' | 'rejected'
      aiReplyAdded: false,
      toast: null,
      tasks: [
        { id: 't1', group: '全家', title: '倒垃圾', done: false, assignee: null, time: '晚饭后' },
        { id: 't2', group: '全家', title: '整理书架', done: true, assignee: '爸爸', avatar: 'dad.jpg', time: '已完成' },
        { id: 't3', group: '我的', title: '取楼下快递（猫粮）', done: false, assignee: '爸爸', avatar: 'dad.jpg', time: '18:30' },
      ],
      devices: [
        { id: 'dev1', name: '客厅窗帘', room: '客厅', icon: 'curtain', on: true, statusOn: '开了 80%', statusOff: '已全关', btnOn: '关上', btnOff: '打开', level: 80, tone: 'on' },
        { id: 'dev2', name: '扫地机', room: '客厅', icon: 'vacuum', on: false, statusOn: '正在清扫 · 24㎡', statusOff: '充电座 · 100%', btnOn: '回充', btnOff: '开始', level: 100, tone: 'off' },
        { id: 'dev3', name: '客厅空调', room: '客厅', icon: 'ac', on: false, statusOn: '制热 24° · 自动', statusOff: '已关 ≈', btnOn: '关机', btnOff: '打开', level: 60, tone: 'off' },
        { id: 'dev4', name: '厨下净水', room: '厨房', icon: 'drop', on: false, statusOn: '滤芯剩 12%', statusOff: '滤芯剩 12%', btnOn: null, btnOff: null, level: 12, tone: 'warn' },
        { id: 'dev5', name: '卧室主灯', room: '卧室', icon: 'lamp', on: true, statusOn: '暖白 45%', statusOff: '已关闭', btnOn: '关灯', btnOff: '开灯', level: 45, tone: 'on' },
        { id: 'dev6', name: '卧室空调', room: '卧室', icon: 'ac', on: false, statusOn: '睡眠 22°', statusOff: '已关', btnOn: '关机', btnOff: '打开', level: 40, tone: 'off' },
      ],
    };
  };

  window.FG.DATA = {
    meals: {
      breakfast: { key: 'breakfast', label: '早餐', items: [], chef: null, dot: 'warm' },
      lunch: { key: 'lunch', label: '午餐', items: [], chef: null, dot: 'accent' },
      dinner: {
        key: 'dinner',
        label: '晚餐',
        chef: { name: '妈妈', avatar: 'mom.jpg' },
        dot: 'ink',
        items: [
          { name: '红烧肉', img: 'meat.jpg', done: false },
          { name: '蒜蓉西兰花', img: 'veg.jpg', done: false },
          { name: '冬瓜排骨汤', img: 'soup.jpg', done: true },
          { name: '番茄炒蛋', img: 'staple.jpg', done: true },
          { name: '酸辣土豆丝', img: 'veg.jpg', done: false },
        ],
      },
    },
    laterTasks: [
      { title: '倒垃圾', date: '12-18' },
      { title: '给阳台的花浇水', date: '12-18' },
      { title: '换客厅香薰', date: '12-19' },
    ],
    shopping: [
      { name: '五花肉', qty: '500 g', cat: '肉蛋' },
      { name: '西兰花', qty: '1 颗', cat: '蔬菜' },
      { name: '鲜牛奶', qty: '2 盒', cat: '乳品' },
    ],
    attentions: [
      { id: 'a1', domain: '资产', icon: 'fridge', tint: 'amber', title: '厨房冰箱保养已逾期', detail: '建议清理冷凝器与门封条', tag: '逾期 170 天', overdue: true, cta: '看这件资产', shortCta: '去查看' },
      { id: 'a2', domain: '库存', icon: 'box', tint: 'warm', title: '2 样食材快过期', detail: '鲜牛奶、嫩豆腐明日到期', tag: '逾期 1 天', overdue: true, cta: '看库存', shortCta: '去处理' },
      { id: 'a3', domain: '访客', icon: 'users', tint: 'plum', title: '6 条访客点菜等你处理', detail: '周六晚朋友聚餐想吃菜单', tag: '待处理', overdue: false, cta: '去处理', shortCta: '看看' },
      { id: 'a4', domain: '投票', icon: 'poll', tint: 'pine', title: '「周末去哪儿玩」还没投', detail: '妈妈和小雨已投票', tag: '待处理', overdue: false, cta: '去投票', shortCta: '投票' },
      { id: 'a5', domain: '备份', icon: 'cloud', tint: 'sky', title: '家庭数据备份需要看一下', detail: '上次自动快照 3 天前', tag: '待处理', overdue: false, cta: '去看看', shortCta: '检查' },
    ],
    dishes: [
      { id: 'd1', name: '红烧肉', cat: '荤菜', mins: 45, diff: '中等', img: 'meat.jpg', orderedBy: '爸爸', chef: '妈妈拿手' },
      { id: 'd2', name: '蒜蓉西兰花', cat: '素菜', mins: 12, diff: '快手', img: 'veg.jpg', orderedBy: null, chef: '全家爱吃' },
      { id: 'd3', name: '冬瓜排骨汤', cat: '汤羹', mins: 50, diff: '简单', img: 'soup.jpg', orderedBy: '妈妈', chef: '暖胃推荐' },
      { id: 'd4', name: '扬州蛋炒饭', cat: '主食', mins: 15, diff: '快手', img: 'staple.jpg', orderedBy: null, chef: '20分钟内' },
      { id: 'd5', name: '焦糖布丁', cat: '甜点', mins: 25, diff: '简单', img: 'dessert.jpg', orderedBy: null, chef: '小雨最爱' },
      { id: 'd6', name: '清炒时蔬', cat: '素菜', mins: 10, diff: '快手', img: 'veg.jpg', orderedBy: null, chef: '冰箱有菜' },
    ],
    scenes: [
      { id: 'home', label: '回家模式', icon: 'home', sub: '开灯·开窗帘' },
      { id: 'movie', label: '观影模式', icon: 'film', sub: '关帘·调暗' },
      { id: 'sleep', label: '晚安', icon: 'moon', sub: '全屋关闭' },
      { id: 'away', label: '离家', icon: 'power', sub: '扫地机启动' },
    ],
    shelfGroups: [
      {
        title: '日常饮食',
        items: [
          { key: 'recipes', label: '菜谱', icon: 'book', tint: 'warm', sub: '48 道', badge: 0, page: 'order' },
          { key: 'inventory', label: '库存', icon: 'box', tint: 'amber', sub: '2 样临期', badge: 2, page: 'home' },
          { key: 'reminders', label: '提醒', icon: 'reminders', tint: 'pine', sub: '今日无', badge: 0, page: 'home' },
        ],
      },
      {
        title: '居家与运维',
        items: [
          { key: 'smart', label: '智能家居', icon: 'cpu', tint: 'pine', sub: '2 台开启', badge: 0, page: 'smart' },
          { key: 'map', label: '家庭地图', icon: 'map', tint: 'sky', sub: '6 个房间', badge: 0, page: 'home' },
          { key: 'assets', label: '资产', icon: 'fridge', tint: 'amber', sub: '1 项逾期', badge: 1, page: 'home' },
          { key: 'finance', label: '家庭财务', icon: 'wallet', tint: 'pine', sub: '剩 ¥3,720', badge: 0, page: 'finance' },
          { key: 'guests', label: '访客', icon: 'users', tint: 'plum', sub: '6 条点菜', badge: 6, page: 'home' },
          { key: 'external', label: '外网访问', icon: 'globe', tint: 'sky', sub: '已连通', badge: 0, page: 'home' },
        ],
      },
      {
        title: '生活记录',
        items: [
          { key: 'assistant', label: '问问小管家', icon: 'spark', tint: 'jade', sub: '原生在线', badge: 0, page: 'assistant' },
          { key: 'polls', label: '投票', icon: 'poll', tint: 'jade', sub: '1 个待投', badge: 1, page: 'home' },
          { key: 'media', label: '观影', icon: 'film', tint: 'plum', sub: '3 部待看', badge: 0, page: 'home' },
          { key: 'travel', label: '出行', icon: 'plane', tint: 'sky', sub: '元旦计划', badge: 0, page: 'home' },
          { key: 'memories', label: '回忆', icon: 'heart', tint: 'warm', sub: '126 条', badge: 0, page: 'home' },
          { key: 'knowledge', label: '知识库', icon: 'book', tint: 'amber', sub: 'Wi-Fi·手册', badge: 0, page: 'home' },
          { key: 'points', label: '积分', icon: 'star', tint: 'warm', sub: '爸爸 320', badge: 0, page: 'home' },
        ],
      },
    ],
    finance: {
      month: '12月',
      expense: 4280.5,
      income: 28600.0,
      budget: 8000,
      netWorth: 186420,
      categories: [
        { name: '买菜餐饮', amount: 1860, pct: 43.5, color: 'oklch(0.62 0.14 48)' },
        { name: '居家日用', amount: 1020, pct: 23.8, color: 'oklch(0.54 0.10 158)' },
        { name: '水电燃气', amount: 640.5, pct: 15.0, color: 'oklch(0.58 0.11 242)' },
        { name: '交通出行', amount: 460, pct: 10.7, color: 'oklch(0.66 0.11 82)' },
        { name: '影音休闲', amount: 300, pct: 7.0, color: 'oklch(0.58 0.11 325)' },
      ],
      recent: [
        { title: '盒马鲜生 · 晚饭食材', cat: '买菜餐饮', who: '爸爸', time: '今天 10:24', amount: -146.5, tint: 'warm', icon: 'shopping' },
        { title: '国家电网 · 12月电费', cat: '水电燃气', who: '自动', time: '昨天 09:00', amount: -284.0, tint: 'sky', icon: 'cpu' },
        { title: '猫粮与猫砂补货', cat: '居家日用', who: '妈妈', time: '12-15', amount: -238.0, tint: 'pine', icon: 'box' },
      ],
    },
    coreNav: [
      { key: 'today', label: '今天', icon: 'today', page: 'today' },
      { key: 'order', label: '点菜', icon: 'order', page: 'order' },
      { key: 'kitchen', label: '厨房', icon: 'kitchen', page: 'order' },
      { key: 'shopping', label: '购物', icon: 'shopping', page: 'order' },
      { key: 'calendar', label: '日历', icon: 'schedule', page: 'today' },
      { key: 'tasks', label: '任务', icon: 'tasks', page: 'today' },
      { key: 'notifications', label: '消息', icon: 'notifications', page: 'today', badge: 6 },
    ],
    eatMenu: [
      { key: 'order', label: '点菜', icon: 'order', page: 'order' },
      { key: 'kitchen', label: '厨房', icon: 'kitchen', page: 'order' },
      { key: 'shopping', label: '购物', icon: 'shopping', page: 'order' },
    ],
    scheduleMenu: [
      { key: 'calendar', label: '日历', icon: 'schedule', page: 'today' },
      { key: 'tasks', label: '任务', icon: 'tasks', page: 'today' },
      { key: 'notifications', label: '消息', icon: 'notifications', page: 'today', badge: 6 },
    ],
  };

  window.FG.yuan = function (n) {
    const abs = Math.abs(n).toLocaleString('zh-CN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
    return (n < 0 ? '-¥' : '¥') + abs;
  };
})();
