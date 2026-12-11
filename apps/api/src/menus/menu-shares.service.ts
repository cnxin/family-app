import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { DataSource, EntityManager, Not } from 'typeorm';
import type { CreateMenuShareBody, ReviewMenuShareRequestBody } from '@family/contracts';
import { buildRecipeSnapshot } from '@family/shared';
import type { JwtUser } from '../auth/jwt.guard';
import {
  DishRecipeVariant,
  Member,
  Menu,
  MenuEvent,
  MenuItem,
  MenuShareLink,
  MenuShareRequest,
} from '../entities';
import {
  hashShareToken,
  mergeMenuItemNote,
  normalizeDateOnly,
  presentMenuShareLink,
  presentMenuShareRequest,
} from './menu-shares.helpers';
import { MenusService, assertMenuOpen } from './menus.service';

/** 家庭成员侧的点菜分享管理：签发、关闭、逐条确认采纳与一键全部采纳 */
@Injectable()
export class MenuSharesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly menusService: MenusService,
  ) {}

  async createShare(body: CreateMenuShareBody, user: JwtUser) {
    const shareToken = randomBytes(24).toString('base64url');
    const now = new Date();
    const hours = body.expiresInHours ?? 48;
    const expiresAt = new Date(now.getTime() + hours * 3_600_000);

    const saved = await this.dataSource.transaction(async (manager) => {
      const links = manager.getRepository(MenuShareLink);
      const member = await manager.getRepository(Member).findOneByOrFail({
        id: user.memberId,
        householdId: user.householdId,
      });
      const created = await links.save(
        links.create({
          householdId: user.householdId,
          menuDate: body.menuDate,
          mealType: body.mealType ?? null,
          title: body.title?.trim() || null,
          tokenHash: hashShareToken(shareToken),
          createdById: user.memberId,
          createdBy: member,
          expiresAt,
          revokedAt: null,
        }),
      );
      created.createdBy = member;
      return created;
    });

    return {
      share: presentMenuShareLink(saved, 0, now),
      shareToken,
    };
  }

  async listByDate(date: string, householdId: string) {
    const [links, requests] = await Promise.all([
      this.dataSource.getRepository(MenuShareLink).find({
        where: { householdId, menuDate: date },
        relations: { createdBy: true },
        order: { createdAt: 'DESC' },
      }),
      this.dataSource.getRepository(MenuShareRequest).find({
        where: { householdId, menuDate: date },
        relations: { dish: true, reviewedBy: true },
        order: { createdAt: 'ASC' },
      }),
    ]);

    const pendingByLink = new Map<string, number>();
    for (const req of requests) {
      if (req.status === 'pending') {
        pendingByLink.set(req.shareLinkId, (pendingByLink.get(req.shareLinkId) ?? 0) + 1);
      }
    }
    const now = new Date();
    return {
      shares: links.map((link) =>
        presentMenuShareLink(link, pendingByLink.get(link.id) ?? 0, now),
      ),
      requests: requests.map(presentMenuShareRequest),
    };
  }

  async revokeShare(id: string, user: JwtUser) {
    const repo = this.dataSource.getRepository(MenuShareLink);
    const link = await repo.findOneBy({ id, householdId: user.householdId });
    if (!link) throw new NotFoundException('分享链接不存在');
    if (!link.revokedAt) {
      link.revokedAt = new Date();
      await repo.save(link);
    }
    return { id, revoked: true as const };
  }

  async reviewRequest(id: string, body: ReviewMenuShareRequestBody, user: JwtUser) {
    return this.dataSource.transaction(async (manager) => {
      const req = await manager
        .getRepository(MenuShareRequest)
        .createQueryBuilder('req')
        .innerJoinAndSelect('req.dish', 'dish')
        .where('req.id = :id', { id })
        .andWhere('req.householdId = :householdId', { householdId: user.householdId })
        .setLock('pessimistic_write', undefined, ['req'])
        .getOne();
      if (!req) throw new NotFoundException('点菜请求不存在');
      if (req.status !== 'pending') {
        throw new ConflictException('这条点菜请求已经处理过了');
      }

      const reviewer = await manager.getRepository(Member).findOneByOrFail({
        id: user.memberId,
        householdId: user.householdId,
      });

      if (body.action === 'reject') {
        req.status = 'rejected';
        req.reviewedById = user.memberId;
        req.reviewedBy = reviewer;
        req.reviewedAt = new Date();
        await manager.getRepository(MenuShareRequest).save(req);
        return presentMenuShareRequest(req);
      }

      await this.adoptRequestInTransaction(req, reviewer, user, manager);
      return presentMenuShareRequest(req);
    });
  }

  async acceptAll(shareId: string, user: JwtUser) {
    return this.dataSource.transaction(async (manager) => {
      const link = await manager
        .getRepository(MenuShareLink)
        .findOneBy({ id: shareId, householdId: user.householdId });
      if (!link) throw new NotFoundException('分享链接不存在');

      const pending = await manager
        .getRepository(MenuShareRequest)
        .createQueryBuilder('req')
        .innerJoinAndSelect('req.dish', 'dish')
        .where('req.shareLinkId = :shareId', { shareId })
        .andWhere('req.householdId = :householdId', { householdId: user.householdId })
        .andWhere('req.status = :status', { status: 'pending' })
        .orderBy('req.createdAt', 'ASC')
        .setLock('pessimistic_write', undefined, ['req'])
        .getMany();

      if (pending.length === 0) {
        return { shareId, acceptedCount: 0 };
      }

      const reviewer = await manager.getRepository(Member).findOneByOrFail({
        id: user.memberId,
        householdId: user.householdId,
      });

      for (const req of pending) {
        await this.adoptRequestInTransaction(req, reviewer, user, manager);
      }
      return { shareId, acceptedCount: pending.length };
    });
  }

  private async adoptRequestInTransaction(
    req: MenuShareRequest,
    reviewer: Member,
    user: JwtUser,
    manager: EntityManager,
  ) {
    const dateStr = normalizeDateOnly(req.menuDate);
    const createdMenu = await this.menusService.findOrCreateWithinTransaction(
      user.householdId,
      dateStr,
      req.mealType,
      manager,
    );
    const menu = await manager
      .getRepository(Menu)
      .createQueryBuilder('menu')
      .where('menu.id = :id', { id: createdMenu.id })
      .setLock('pessimistic_write')
      .getOneOrFail();
    assertMenuOpen(menu);

    const itemsRepo = manager.getRepository(MenuItem);
    const guestTag = req.note ? `${req.guestName}：${req.note}` : `${req.guestName}想吃`;

    const existingItem = await itemsRepo.findOne({
      where: {
        menuId: menu.id,
        dishId: req.dishId,
        status: Not('rejected'),
      },
    });

    if (existingItem) {
      existingItem.note = mergeMenuItemNote(existingItem.note, guestTag);
      await itemsRepo.save(existingItem);
      req.adoptedMenuItemId = existingItem.id;
    } else {
      const variants = await manager.getRepository(DishRecipeVariant).find({
        where: { householdId: user.householdId, dishId: req.dishId, isArchived: false },
      });
      const chosen = variants.find((v) => v.isDefault) ?? variants[0] ?? null;
      const savedItem = await itemsRepo.save(
        itemsRepo.create({
          menuId: menu.id,
          dishId: req.dishId,
          requestedById: user.memberId,
          note: guestTag.slice(0, 200),
          recipeVariantId: chosen?.id ?? null,
          recipeSnapshot: chosen ? buildRecipeSnapshot(chosen) : null,
        }),
      );
      await manager.getRepository(MenuEvent).save(
        manager.getRepository(MenuEvent).create({
          householdId: user.householdId,
          menuId: menu.id,
          menuItemId: savedItem.id,
          actorId: user.memberId,
          type: 'item_ordered',
          toValue: 'pending',
          reason: `采纳${req.guestName}点菜`,
        }),
      );
      req.adoptedMenuItemId = savedItem.id;
    }

    req.status = 'accepted';
    req.reviewedById = user.memberId;
    req.reviewedBy = reviewer;
    req.reviewedAt = new Date();
    await manager.getRepository(MenuShareRequest).save(req);
  }
}
