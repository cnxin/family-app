// 点菜插件发出的进程内事件（事务提交后异步，供智能家居「整餐做完」联动等订阅）。
import type { PluginActor } from './kernel';

export interface MenuCompletedEvent {
  householdId: string;
  menuId: string;
  date: string;
  mealType: 'breakfast' | 'lunch' | 'dinner';
  dishNames: string[];
  actor: PluginActor;
}
