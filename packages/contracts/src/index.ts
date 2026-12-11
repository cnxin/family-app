// 小管家 HTTP 契约。
// 每个域一个文件：请求/响应 Zod schema + `defineEndpoint` 注册表。
// 覆盖进度见 docs/api-inventory.md（有契约的端点会被 API 在测试模式下校验响应）。

export * from './common';
export * from './registry';
export * from './tasks';
export * from './polls';
export * from './calendar';
export * from './reminders';
export * from './points';
export * from './dishes';
export * from './recipes';
export * from './shopping';
export * from './inventory';
export * from './menus';
export * from './menu-shares';
export * from './notifications';
export * from './activities';
export * from './auth';
export * from './finance';
export * from './upload';
export * from './guests';
export * from './travel';
export * from './assets';
export * from './knowledge';
export * from './memories';
export * from './system';
export * from './media';
export * from './agent';
export * from './assistant';
export * from './today';
export * from './households';
export * from './events';
export * from './smart-home';
export * from './external-access';
export * from './locations';
export * from './household-map';
export * from './plugins';

import { buildContractIndex } from './registry';
import { activities } from './activities';
import { auth } from './auth';
import { finance } from './finance';
import { upload } from './upload';
import { guests } from './guests';
import { travel } from './travel';
import { assets } from './assets';
import { knowledge } from './knowledge';
import { memories } from './memories';
import { system } from './system';
import { media } from './media';
import { agent } from './agent';
import { assistant } from './assistant';
import { today } from './today';
import { households } from './households';
import { events } from './events';
import { smartHome, smartHomeLinks, smartHomeWebhook } from './smart-home';
import { externalAccess } from './external-access';
import { locations } from './locations';
import { householdMap } from './household-map';
import { calendar } from './calendar';
import { dishes } from './dishes';
import { inventory } from './inventory';
import { menus } from './menus';
import { menuShares } from './menu-shares';
import { notifications } from './notifications';
import { points } from './points';
import { polls } from './polls';
import { recipes } from './recipes';
import { reminders } from './reminders';
import { shopping } from './shopping';
import { tasks } from './tasks';

/** 所有已定义契约，按域分组。 */
export const contracts = {
  tasks,
  polls,
  calendar,
  reminders,
  points,
  dishes,
  recipes,
  shopping,
  inventory,
  menus,
  menuShares,
  notifications,
  activities,
  auth,
  finance,
  upload,
  guests,
  travel,
  assets,
  knowledge,
  memories,
  system,
  media,
  agent,
  assistant,
  today,
  households,
  events,
  smartHome,
  externalAccess,
  locations,
  householdMap,
  smartHomeWebhook,
  smartHomeLinks,
};

/** `METHOD /path` → 契约。API 测试模式下的响应校验用它查表。 */
export const contractIndex = buildContractIndex([contracts]);
