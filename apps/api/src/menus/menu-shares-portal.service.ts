import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import type { PublicMenuShareView, SubmitMenuShareRequestsBody } from '@family/contracts';
import { recordAnonymousActivity } from '../activities/activity-log';
import {
  Dish,
  MealType,
  Menu,
  MenuShareLink,
  MenuShareRequest,
  Notification,
} from '../entities';
import { EventBus } from '../events/event-bus';
import {
  hashShareToken,
  normalizeDateOnly,
  presentPublicShareDish,
  presentPublicShareRequest,
} from './menu-shares.helpers';

const MAX_REQUESTS_PER_LINK = 60;
const MEAL_LABELS: Record<MealType, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
};

/** 亲友免登录公开点菜入口：读取菜品目录、提交待确认请求与撤回 */
@Injectable()
export class MenuSharesPortalService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly events: EventBus,
  ) {}

  async publicGet(token: string, clientToken?: string): Promise<PublicMenuShareView> {
    const link = await this.findActiveLink(token);
    const allowedMeals: MealType[] = link.mealType
      ? [link.mealType]
      : ['breakfast', 'lunch', 'dinner'];
    const dateStr = normalizeDateOnly(link.menuDate);

    const [menus, dishes, myRequests] = await Promise.all([
      this.dataSource.getRepository(Menu).find({
        where: { householdId: link.householdId, date: dateStr },
        relations: { items: true },
        order: { items: { createdAt: 'ASC' } },
      }),
      this.dataSource.getRepository(Dish).find({
        where: { householdId: link.householdId, isActive: true },
        order: { name: 'ASC' },
      }),
      clientToken
        ? this.dataSource.getRepository(MenuShareRequest).find({
            where: {
              shareLinkId: link.id,
              clientTokenHash: hashShareToken(clientToken),
            },
            relations: { dish: true },
            order: { createdAt: 'ASC' },
          })
        : Promise.resolve([]),
    ]);

    const menuByMeal = new Map(menus.map((m) => [m.mealType, m]));
    const existingMeals = allowedMeals.map((meal) => {
      const found = menuByMeal.get(meal);
      const activeNames = (found?.items ?? [])
        .filter((item) => item.status !== 'rejected')
        .map((item) => item.dish.name);
      return {
        mealType: meal,
        locked: found?.status === 'done',
        dishNames: [...new Set(activeNames)],
      };
    });

    return {
      householdName: link.household.name,
      hostName: link.createdBy?.name ?? '家人',
      menuDate: dateStr,
      mealType: link.mealType ?? null,
      allowedMeals,
      title: link.title ?? null,
      expiresAt: link.expiresAt.toISOString(),
      existingMeals,
      dishes: dishes.map(presentPublicShareDish),
      myRequests: myRequests.map(presentPublicShareRequest),
    };
  }

  async publicSubmit(token: string, body: SubmitMenuShareRequestsBody) {
    let householdId: string | null = null;
    const saved = await this.dataSource.transaction(async (manager) => {
      const link = await this.findActiveLink(token, manager, true);
      householdId = link.householdId;

      const allowedMeals: MealType[] = link.mealType
        ? [link.mealType]
        : ['breakfast', 'lunch', 'dinner'];
      if (!allowedMeals.includes(body.mealType)) {
        throw new BadRequestException('该分享链接未开放所选餐次');
      }

      const dateStr = normalizeDateOnly(link.menuDate);
      const existingMenu = await manager.getRepository(Menu).findOneBy({
        householdId: link.householdId,
        date: dateStr,
        mealType: body.mealType,
      });
      if (existingMenu?.status === 'done') {
        throw new ConflictException('这一餐已经结束锁定，不能再加菜');
      }

      const reqRepo = manager.getRepository(MenuShareRequest);
      const currentTotal = await reqRepo.countBy({ shareLinkId: link.id });
      if (currentTotal + body.items.length > MAX_REQUESTS_PER_LINK) {
        throw new ConflictException('该分享链接提交的菜品数量已达上限');
      }

      const dishIds = body.items.map((item) => item.dishId);
      const dishes = await manager.getRepository(Dish).find({
        where: { id: In(dishIds), householdId: link.householdId, isActive: true },
      });
      if (dishes.length !== dishIds.length) {
        throw new NotFoundException('所选部分菜品不存在或已下架');
      }
      const dishMap = new Map(dishes.map((d) => [d.id, d]));

      const clientHash = hashShareToken(body.clientToken);
      const existingPending = await reqRepo.find({
        where: {
          shareLinkId: link.id,
          clientTokenHash: clientHash,
          mealType: body.mealType,
          dishId: In(dishIds),
          status: 'pending',
        },
        relations: { dish: true },
      });
      const pendingByDish = new Map(existingPending.map((r) => [r.dishId, r]));

      const results: MenuShareRequest[] = [];
      for (const item of body.items) {
        const dish = dishMap.get(item.dishId)!;
        const cleanNote = item.note?.trim() || null;
        const prev = pendingByDish.get(item.dishId);
        if (prev) {
          prev.guestName = body.guestName;
          prev.note = cleanNote;
          const updated = await reqRepo.save(prev);
          updated.dish = dish;
          results.push(updated);
        } else {
          const created = await reqRepo.save(
            reqRepo.create({
              householdId: link.householdId,
              shareLinkId: link.id,
              menuDate: dateStr,
              mealType: body.mealType,
              dishId: dish.id,
              dish,
              guestName: body.guestName,
              clientTokenHash: clientHash,
              note: cleanNote,
              status: 'pending',
            }),
          );
          created.dish = dish;
          results.push(created);
        }
      }

      const dishNames = results.map((r) => r.dish.name).join('、');
      await manager.getRepository(Notification).save(
        manager.getRepository(Notification).create({
          householdId: link.householdId,
          recipientId: link.createdById,
          module: 'menu',
          type: 'menu_share_submitted',
          sourceId: link.id,
          title: `${body.guestName}发来了点菜`,
          body: `${body.guestName}为 ${dateStr} ${MEAL_LABELS[body.mealType]}点了：${dishNames}`.slice(
            0,
            240,
          ),
          targetPath: `/eat/order?date=${dateStr}&meal=${body.mealType}`,
          readAt: null,
        }),
      );
      await recordAnonymousActivity(
        manager,
        { householdId: link.householdId, actorName: body.guestName },
        {
          module: 'menu',
          action: 'menu_share_submitted',
          summary: `${body.guestName}为 ${dateStr} ${MEAL_LABELS[body.mealType]}发来点菜：${dishNames}`,
          targetPath: `/eat/order?date=${dateStr}&meal=${body.mealType}`,
          metadata: { shareLinkId: link.id, menuDate: dateStr, mealType: body.mealType, count: results.length },
        },
      );

      return results.map(presentPublicShareRequest);
    });

    if (householdId) {
      this.events.publish({ householdId, domains: ['menus', 'notifications'] });
    }
    return saved;
  }

  async publicWithdraw(token: string, requestId: string, clientToken: string) {
    let householdId: string | null = null;
    await this.dataSource.transaction(async (manager) => {
      const link = await this.findActiveLink(token, manager);
      householdId = link.householdId;
      const reqRepo = manager.getRepository(MenuShareRequest);
      const req = await reqRepo.findOneBy({
        id: requestId,
        shareLinkId: link.id,
        clientTokenHash: hashShareToken(clientToken),
      });
      if (!req) throw new NotFoundException('点菜请求不存在');
      if (req.status !== 'pending') {
        throw new ConflictException('家里人已经处理过这道菜，无法撤回');
      }
      await reqRepo.remove(req);
    });
    if (householdId) {
      this.events.publish({ householdId, domains: ['menus'] });
    }
    return { id: requestId, withdrawn: true as const };
  }

  private async findActiveLink(
    token: string,
    manager = this.dataSource.manager,
    lock = false,
  ): Promise<MenuShareLink> {
    const tokenHash = hashShareToken(token);
    if (lock) {
      await manager
        .getRepository(MenuShareLink)
        .createQueryBuilder('link')
        .where('link.tokenHash = :tokenHash', { tokenHash })
        .setLock('pessimistic_write')
        .getOne();
    }
    const link = await manager.getRepository(MenuShareLink).findOne({
      where: { tokenHash },
      relations: { household: true, createdBy: true },
    });
    if (!link || link.revokedAt || link.expiresAt.getTime() <= Date.now()) {
      throw new NotFoundException('这个点菜分享链接已过期或已关闭');
    }
    return link;
  }
}
