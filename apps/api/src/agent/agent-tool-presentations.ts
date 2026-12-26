import { SEARCH_RECIPES_LIMIT_ERROR } from './tools/recipes';

export function resultPresentation(toolName: string, output: unknown) {
  const record =
    output && typeof output === 'object' && !Array.isArray(output)
      ? (output as Record<string, unknown>)
      : null;
  const rowsFor = (key: string) =>
    Array.isArray(output)
      ? output
      : record && Array.isArray(record[key])
        ? record[key]
        : [];

  if (toolName === 'get_tasks' || toolName === 'get_member_tasks') {
    const rows = rowsFor('tasks');
    return {
      kind: 'tasks',
      title: toolName === 'get_member_tasks' ? '成员任务' : '家庭任务',
      emptyText: '这段时间没有待办任务',
      targetPath: '/tasks',
      items: rows.slice(0, 8).map((entry) => {
        const item = entry as Record<string, unknown>;
        return {
          id: String(item.id ?? ''),
          title: String(item.title ?? '未命名任务'),
          detail: [item.dueDate, item.assigneeName ?? item.assignedMemberName]
            .filter(Boolean)
            .join(' · '),
          status:
            item.status === 'completed' || item.status === 'done'
              ? '已完成'
              : item.status === 'skipped'
                ? '已跳过'
                : '待完成',
          targetPath:
            typeof item.targetPath === 'string' ? item.targetPath : '/tasks',
        };
      }),
    };
  }
  if (toolName === 'get_shopping_list') {
    const rows = rowsFor('items');
    return {
      kind: 'shopping',
      title: '购物清单',
      emptyText: '购物清单已经处理完了',
      targetPath: '/shopping',
      items: rows.slice(0, 8).map((entry) => {
        const item = entry as Record<string, unknown>;
        return {
          id: String(item.id ?? ''),
          title: String(item.name ?? '未命名采购项'),
          detail:
            item.quantity == null
              ? String(item.unit ?? '')
              : `${String(item.quantity)} ${String(item.unit ?? '')}`.trim(),
          status: item.checked ? '已购买' : '待购买',
          targetPath:
            typeof item.targetPath === 'string' ? item.targetPath : '/shopping',
        };
      }),
    };
  }
  if (toolName === 'get_meal_plan') {
    const rows = rowsFor('items');
    const mealLabels: Record<string, string> = {
      breakfast: '早餐',
      lunch: '午餐',
      dinner: '晚餐',
    };
    return {
      kind: 'meals',
      title: '今日菜单',
      emptyText: '这一天还没有安排菜单',
      targetPath: '/kitchen',
      items: rows.slice(0, 3).map((entry) => {
        const item = entry as Record<string, unknown>;
        const dishes = Array.isArray(item.items)
          ? item.items
              .slice(0, 5)
              .map((dish) => String((dish as Record<string, unknown>).dishName ?? ''))
              .filter(Boolean)
          : [];
        return {
          id: String(item.id ?? ''),
          title: mealLabels[String(item.mealType)] ?? '用餐安排',
          detail: dishes.join('、') || '还没有菜品',
          status: item.chefName ? `${String(item.chefName)} 掌勺` : '待安排掌勺人',
          targetPath:
            typeof item.targetPath === 'string' ? item.targetPath : '/kitchen',
        };
      }),
    };
  }
  if (toolName === 'get_family_schedule') {
    const rows = rowsFor('events');
    return {
      kind: 'schedule',
      title: '家庭日程',
      emptyText: '这段时间没有家庭安排',
      targetPath: '/calendar',
      items: rows.slice(0, 8).map((entry) => {
        const item = entry as Record<string, unknown>;
        return {
          id: String(item.id ?? ''),
          title: String(item.title ?? '未命名日程'),
          detail: [
            item.date,
            ...(Array.isArray(item.participants) ? item.participants : []),
          ]
            .filter(Boolean)
            .join(' · '),
          status: String(item.status ?? '已安排'),
          targetPath:
            typeof item.targetPath === 'string' ? item.targetPath : '/calendar',
        };
      }),
    };
  }
  if (toolName === 'get_inventory_summary') {
    const rows = rowsFor('items');
    return {
      kind: 'inventory',
      title: '库存摘要',
      emptyText: '当前没有需要关注的库存',
      targetPath: '/shopping',
      items: rows.slice(0, 8).map((entry) => {
        const item = entry as Record<string, unknown>;
        return {
          id: String(item.id ?? ''),
          title: String(item.name ?? '未命名库存'),
          detail:
            `${String(item.quantity ?? 0)} ${String(item.unit ?? '')}`.trim(),
          status:
            item.alert === 'low_stock_and_expiring'
              ? '缺货且临期'
              : item.alert === 'expiring_soon'
                ? '临期'
                : item.alert === 'low_stock'
                  ? '库存偏低'
                  : '正常',
          targetPath: '/shopping',
        };
      }),
    };
  }
  if (toolName === 'search_recipes') {
    if (record?.error === SEARCH_RECIPES_LIMIT_ERROR) return null;
    const rows = rowsFor('recipes');
    return {
      kind: 'recipes',
      title: '菜谱搜索',
      emptyText: '没有找到匹配的家庭菜谱',
      targetPath: '/kitchen',
      items: rows.slice(0, 8).map((entry) => {
        const item = entry as Record<string, unknown>;
        return {
          id: String(item.id ?? ''),
          title: String(item.name ?? '未命名菜谱'),
          detail: [
            item.category,
            item.cookingTime ? `${String(item.cookingTime)} 分钟` : null,
          ]
            .filter(Boolean)
            .join(' · '),
          status: `难度 ${String(item.difficulty ?? '-')}`,
          targetPath:
            typeof item.targetPath === 'string' ? item.targetPath : '/kitchen',
        };
      }),
    };
  }
  if (toolName === 'get_dish_plan') {
    const rows = rowsFor('plans');
    const mealLabels: Record<string, string> = {
      breakfast: '早餐',
      lunch: '午餐',
      dinner: '晚餐',
    };
    return {
      kind: 'dish-plan',
      title: '点菜计划',
      emptyText: '这段时间还没有点菜安排',
      targetPath: '/kitchen',
      items: rows.slice(0, 8).map((entry) => {
        const item = entry as Record<string, unknown>;
        return {
          id: String(item.id ?? ''),
          title: String(item.recipeName ?? '未命名菜品'),
          detail: [item.date, mealLabels[String(item.mealType)] ?? item.mealType]
            .filter(Boolean)
            .join(' · '),
          status: String(item.status ?? '待处理'),
          targetPath:
            typeof item.targetPath === 'string' ? item.targetPath : '/kitchen',
        };
      }),
    };
  }
  if (toolName === 'get_weather') {
    const rows = rowsFor('forecasts');
    return {
      kind: 'weather',
      title: record?.city ? `${String(record.city)}天气` : '天气预报',
      emptyText:
        record?.error === 'weather_api_not_configured'
          ? '天气服务尚未配置'
          : '暂时无法取得天气预报',
      targetPath: '/assistant',
      items: rows.slice(0, 5).map((entry) => {
        const item = entry as Record<string, unknown>;
        return {
          id: String(item.date ?? ''),
          title: String(item.date ?? '天气'),
          detail: [item.weather, item.description].filter(Boolean).join(' · '),
          status: `${String(item.temp ?? '-')}°C`,
          targetPath: '/assistant',
        };
      }),
    };
  }
  if (toolName === 'get_member_profile' && record) {
    return {
      kind: 'member-profile',
      title: '成员档案',
      emptyText: '没有找到成员档案',
      targetPath: '/profile',
      items: [
        {
          id: String(record.id ?? ''),
          title:
            `${String(record.avatar ?? '')} ${String(record.name ?? '家庭成员')}`.trim(),
          detail: [record.role, record.responseStyle].filter(Boolean).join(' · '),
          status: record.memoryEnabled ? '记忆已开启' : '记忆未开启',
          targetPath: '/profile',
        },
      ],
    };
  }
  if (toolName === 'get_asset_detail' && record) {
    if (record.error) return null;
    const categoryLabels: Record<string, string> = {
      appliance: '家电',
      furniture: '家具',
      electronics: '数码',
      tool: '工具',
      other: '其他',
    };
    const warrantyStatus =
      record.warrantyStatus === 'active'
        ? Number(record.warrantyDaysRemaining) === 0
          ? '在保 · 今日到期'
          : `在保 · 剩余 ${String(record.warrantyDaysRemaining)} 天`
        : record.warrantyStatus === 'expired'
          ? `已过保 ${String(record.warrantyDaysExpired)} 天`
          : '未记录保修信息';
    const targetPath = `/asset/${String(record.id ?? '')}`;
    return {
      kind: 'asset-detail',
      title: '资产详情',
      emptyText: '没有找到资产详情',
      targetPath,
      items: [
        {
          id: String(record.id ?? ''),
          title: String(record.name ?? '未命名资产'),
          detail: [
            categoryLabels[String(record.category)] ?? record.category,
            record.location,
            record.brandModel,
          ]
            .filter(Boolean)
            .join(' · '),
          status: warrantyStatus,
          targetPath,
        },
      ],
      footer:
        [
          record.expiresAt ? `保修到期 ${String(record.expiresAt)}` : null,
          record.nextMaintenanceAt
            ? `下次维保 ${String(record.nextMaintenanceAt)}`
            : null,
        ]
          .filter(Boolean)
          .join(' · ') || '暂无保修和维保日期',
    };
  }
  if (toolName === 'get_finance_summary' && record) {
    const rows = rowsFor('accounts');
    return {
      kind: 'finance',
      title: `${String(record.month ?? '本月')}家庭财务`,
      emptyText: '还没有建立家庭财务账户',
      targetPath: '/finance',
      items: rows.slice(0, 8).map((entry) => {
        const item = entry as Record<string, unknown>;
        return {
          id: String(item.id ?? ''),
          title: String(item.name ?? '未命名账户'),
          detail: `余额 ¥${Number(item.balance ?? 0).toFixed(2)}`,
          status: item.isActive === false ? '已停用' : '使用中',
          targetPath: '/finance',
        };
      }),
    };
  }
  if (toolName === 'get_device_status' && record) {
    const rows = rowsFor('devices');
    return {
      kind: 'smart-home',
      title: '智能家居状态',
      emptyText: String(record.connection ?? '还没有添加智能家居设备'),
      targetPath: '/house/smart-home',
      items: rows.slice(0, 8).map((entry) => {
        const item = entry as Record<string, unknown>;
        const kindLabel = item.kind === 'scene' ? '场景' : null;
        return {
          id: String(item.id ?? ''),
          title: String(item.name ?? '未命名设备'),
          detail: [item.room, kindLabel].filter(Boolean).join(' · '),
          status: String(item.status ?? (item.online === false ? '离线' : '在线')),
          targetPath:
            item.kind === 'scene'
              ? '/house/smart-home'
              : `/house/smart-home?device=${String(item.id ?? '')}`,
        };
      }),
      ...(record.connection ? { footer: `Home Assistant：${String(record.connection)}` } : {}),
    };
  }
  return null;
}

export function outputItemCount(output: unknown) {
  if (Array.isArray(output)) return output.length;
  if (!output || typeof output !== 'object') return output == null ? 0 : 1;
  const record = output as Record<string, unknown>;
  for (const key of [
    'tasks',
    'events',
    'items',
    'recipes',
    'plans',
    'forecasts',
    'devices',
  ]) {
    if (Array.isArray(record[key])) return record[key].length;
  }
  return 1;
}
