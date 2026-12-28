import {
  ConflictException,
  Controller,
  Delete,
  Get,
  Injectable,
  OnModuleInit,
  Module,
  NotFoundException,
  Patch,
  Post,
} from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import {
  checkShoppingItemBody,
  generateShoppingListBody,
  manualShoppingItemBody,
  shoppingDateQuery,
  uuid,
  type CheckShoppingItemBody,
  type GenerateShoppingListBody,
  type ManualShoppingItemBody,
  type ShoppingDateQuery,
} from '@family/contracts';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { RequireCapabilities } from '../auth/capabilities';
import { CurrentUser, JwtUser } from '../auth/jwt.guard';
import { recordActivity } from '../activities/activity-log';
import { ZodBody, ZodParam, ZodQuery } from '../common/zod';
import { ShoppingItem } from '../entities';
import { PluginFacadeRegistry, toPluginTransaction } from '../system/plugin-facades.registry';
import { TransactionHookRegistry } from '../system/transaction-hooks.registry';
import { shoppingFacade } from './shopping.facade';

@Injectable()
export class ShoppingService {
  constructor(
    @InjectRepository(ShoppingItem)
    private readonly items: Repository<ShoppingItem>,
    private readonly dataSource: DataSource,
    private readonly facades: PluginFacadeRegistry,
  ) {}

  async list(householdId: string, date: string) {
    const list = await this.items.find({ where: { householdId, date } });
    // 确认入库记录（含撤销时间）从库存门面读（J1b）
    const receipts = list.length
      ? await this.facades.get('inventory').listShoppingReceipts(
          householdId,
          list.map((item) => item.id),
        )
      : [];
    const receiptBySource = new Map(
      receipts.map((row) => [row.shoppingItemId, row]),
    );
    // 按食材分类分组排序，手动项排最后
    return list
      .map((item) => {
        const receipt = receiptBySource.get(item.id);
        return {
          ...item,
          inventoryConfirmation: receipt
            ? {
                transactionId: receipt.transactionId,
                inventoryItemId: receipt.inventoryItemId,
                inventoryItemName: receipt.inventoryItemName,
                quantityBefore: receipt.quantityBefore,
                delta: receipt.delta,
                quantityAfter: receipt.quantityAfter,
                unit: receipt.unit,
                actorName: receipt.actorName,
                createdAt: receipt.createdAt,
                reversedAt: receipt.reversedAt,
              }
            : null,
        };
      })
      .sort((a, b) => {
        const ka = a.ingredient ? a.ingredient.category : '手动添加';
        const kb = b.ingredient ? b.ingredient.category : '手动添加';
        if (ka !== kb) return ka.localeCompare(kb, 'zh');
        const na = a.ingredient?.name ?? a.customName ?? '';
        const nb = b.ingredient?.name ?? b.customName ?? '';
        return na.localeCompare(nb, 'zh');
      });
  }

  async generate(householdId: string, date: string, user?: JwtUser) {
    await this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `shopping-list:${householdId}:${date}`,
      ]);
      const items = manager.getRepository(ShoppingItem);
      // 某天的菜要哪些食材、现有库存、哪些自动项已确认入库：分别从点菜、库存门面读，同一事务（J1b）
      const transaction = toPluginTransaction(manager);
      const needs = await this.facades
        .get('menus')
        .listIngredientNeeds(transaction, householdId, date);

      const merged = new Map<
        string,
        {
          ingredientId: string;
          unit: string;
          requiredQty: number;
          isPantryStaple: boolean;
        }
      >();
      for (const ingredient of needs) {
        const key = `${ingredient.ingredientId}|${ingredient.unit}`;
        const previous = merged.get(key);
        merged.set(key, {
          ingredientId: ingredient.ingredientId,
          unit: ingredient.unit,
          requiredQty:
            (previous?.requiredQty ?? 0) + Number(ingredient.quantity),
          isPantryStaple:
            (previous?.isPantryStaple ?? true) &&
            ingredient.isPantryStaple,
        });
      }

      const inventory = merged.size
        ? await this.facades.get('inventory').listIngredientStock(
            transaction,
            householdId,
            [...new Set([...merged.values()].map((item) => item.ingredientId))],
          )
        : [];
      const inventoryByKey = new Map(
        inventory.map((item) => [
          `${item.ingredientId}|${item.unit}`,
          Number(item.quantity),
        ]),
      );
      const suggested = [...merged.entries()].flatMap(([key, entry]) => {
        const hasLinkedInventory = inventoryByKey.has(key);
        if (entry.isPantryStaple && !hasLinkedInventory) return [];
        const requiredQty = Math.round(entry.requiredQty * 100) / 100;
        const availableQty = inventoryByKey.get(key) ?? 0;
        const totalQty = Math.max(
          0,
          Math.round((requiredQty - availableQty) * 100) / 100,
        );
        return totalQty > 0
          ? [{ ...entry, requiredQty, availableQty, totalQty }]
          : [];
      });

      const oldAuto = await items.find({
        where: { householdId, date, source: 'auto' },
      });
      const receipts = oldAuto.length
        ? await this.facades.get('inventory').listShoppingReceipts(
            householdId,
            oldAuto.map((item) => item.id),
            transaction,
          )
        : [];
      const confirmedSourceIds = new Set(
        receipts.map((row) => row.shoppingItemId),
      );
      const reusableByKey = new Map(
        oldAuto
          .filter((item) => !confirmedSourceIds.has(item.id))
          .map((item) => [`${item.ingredientId}|${item.unit}`, item]),
      );
      const suggestedKeys = new Set(
        suggested.map((entry) => `${entry.ingredientId}|${entry.unit}`),
      );
      const staleIds = oldAuto
        .filter(
          (item) =>
            !suggestedKeys.has(`${item.ingredientId}|${item.unit}`) &&
            !confirmedSourceIds.has(item.id),
        )
        .map((item) => item.id);
      if (staleIds.length) await items.delete({ id: In(staleIds) });
      await items.save(
        suggested.map((entry) => {
          const previous = reusableByKey.get(
            `${entry.ingredientId}|${entry.unit}`,
          );
          return items.create({
            ...(previous ?? {}),
            householdId,
            date,
            ingredientId: entry.ingredientId,
            requiredQty: String(entry.requiredQty),
            availableQty: String(entry.availableQty),
            totalQty: String(entry.totalQty),
            unit: entry.unit,
            checked: previous?.checked ?? false,
            source: 'auto',
          });
        }),
      );
      if (user) {
        await recordActivity(manager, user, {
          module: 'shopping',
          action: 'shopping_list_generated',
          summary: `${user.name} 按菜单重算了 ${date} 的购物清单`,
          targetPath: `/house/shopping?date=${date}`,
          metadata: { date, suggestedCount: suggested.length },
        });
      }
    });
    return this.list(householdId, date);
  }

  async addManual(dto: ManualShoppingItemBody, householdId: string, user?: JwtUser) {
    return this.dataSource.transaction((manager) =>
      this.addManualWithinTransaction(dto, householdId, manager, user),
    );
  }

  async addManualWithinTransaction(
    dto: ManualShoppingItemBody,
    householdId: string,
    manager: EntityManager,
    user?: JwtUser,
  ) {
    const items = manager.getRepository(ShoppingItem);
    const saved = await items.save(
      items.create({
        householdId,
        date: dto.date,
        customName: dto.customName.trim(),
        totalQty: dto.totalQty != null ? String(dto.totalQty) : null,
        unit: dto.unit?.trim() || null,
        source: 'manual',
      }),
    );
    if (user) {
      await recordActivity(manager, user, {
        module: 'shopping',
        action: 'shopping_item_added',
        summary: `${user.name} 把「${saved.customName}」加进了购物清单`,
        detail: saved.date,
        targetPath: `/house/shopping?date=${saved.date}`,
        metadata: { itemId: saved.id, date: saved.date },
      });
    }
    return saved;
  }

  async check(id: string, checked: boolean, householdId: string, user?: JwtUser) {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(ShoppingItem);
      const item = await repo.findOne({ where: { id, householdId }, relations: { ingredient: true } });
      if (!item) throw new NotFoundException('清单项不存在');
      item.checked = checked;
      const saved = await repo.save(item);
      if (user) {
        const name = item.ingredient?.name ?? item.customName ?? '采购项';
        await recordActivity(manager, user, {
          module: 'shopping',
          action: checked ? 'shopping_item_checked' : 'shopping_item_unchecked',
          summary: `${user.name} ${checked ? '买到了' : '取消勾选'}「${name}」`,
          detail: item.date,
          targetPath: `/house/shopping?date=${item.date}`,
          metadata: { itemId: item.id, date: item.date, checked },
        });
      }
      return saved;
    });
  }

  async remove(id: string, householdId: string, user?: JwtUser) {
    if (await this.facades.get('inventory').hasShoppingReceipt(householdId, id)) {
      throw new ConflictException('已经确认入库的购物项不能删除');
    }
    await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(ShoppingItem);
      const item = await repo.findOne({ where: { id, householdId }, relations: { ingredient: true } });
      if (!item) throw new NotFoundException('清单项不存在');
      const name = item.ingredient?.name ?? item.customName ?? '采购项';
      await repo.delete({ id, householdId });
      if (user) {
        await recordActivity(manager, user, {
          module: 'shopping',
          action: 'shopping_item_removed',
          summary: `${user.name} 从购物清单移除了「${name}」`,
          detail: item.date,
          targetPath: `/house/shopping?date=${item.date}`,
          metadata: { itemId: id, date: item.date },
        });
      }
    });
    return { id, removed: true };
  }
}

@Controller()
export class ShoppingController {
  constructor(private readonly service: ShoppingService) {}

  @Get('shopping-list')
  list(
    @ZodQuery(shoppingDateQuery) query: ShoppingDateQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.list(user.householdId, query.date);
  }

  @Post('shopping-list/generate')
  @RequireCapabilities('manage_shopping')
  generate(
    @ZodBody(generateShoppingListBody) dto: GenerateShoppingListBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.generate(user.householdId, dto.date, user);
  }

  @Post('shopping-items')
  @RequireCapabilities('manage_shopping')
  addManual(
    @ZodBody(manualShoppingItemBody) dto: ManualShoppingItemBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.addManual(dto, user.householdId, user);
  }

  @Patch('shopping-items/:id')
  @RequireCapabilities('manage_shopping')
  check(
    @ZodParam('id', uuid) id: string,
    @ZodBody(checkShoppingItemBody) dto: CheckShoppingItemBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.check(id, dto.checked, user.householdId, user);
  }

  @Delete('shopping-items/:id')
  @RequireCapabilities('manage_shopping')
  remove(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.service.remove(id, user.householdId, user);
  }
}

/**
 * 购物对外（J1b）：注册购物门面（智能家居看清单里有没有没买的滤芯），订阅智能家居联动的事务内钩子（加清单项）。
 */
@Injectable()
export class ShoppingPluginProvider implements OnModuleInit {
  constructor(
    private readonly facades: PluginFacadeRegistry,
    private readonly hooks: TransactionHookRegistry,
    private readonly shopping: ShoppingService,
  ) {}

  onModuleInit() {
    this.facades.register('shopping', shoppingFacade(this.shopping));
    this.hooks.on('smart-home.link-fired', 'shopping', async (payload, manager) => {
      if (!payload.shoppingItem) return;
      await this.shopping.addManualWithinTransaction(
        payload.shoppingItem,
        payload.householdId,
        manager,
        payload.actor as JwtUser,
      );
    });
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([ShoppingItem])],
  controllers: [ShoppingController],
  providers: [ShoppingService, ShoppingPluginProvider],
  exports: [ShoppingService],
})
export class ShoppingModule {}
