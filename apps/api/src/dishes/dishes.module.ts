import {
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Patch,
  Post,
} from '@nestjs/common';
import {
  createDishBody,
  updateDishBody,
  uuid,
  type CreateDishBody,
  type UpdateDishBody,
  type UpsertDishBody,
} from '@family/contracts';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { RequireCapabilities } from '../auth/capabilities';
import { recordActivity } from '../activities/activity-log';
import { CurrentUser, JwtUser } from '../auth/jwt.guard';
import { ZodBody, ZodParam } from '../common/zod';
import {
  Dish,
  DishRecipeVariant,
  Ingredient,
} from '../entities';

@Injectable()
export class DishesService {
  constructor(
    @InjectRepository(Dish) private readonly dishes: Repository<Dish>,
    @InjectRepository(Ingredient) private readonly ingredients: Repository<Ingredient>,
    private readonly dataSource: DataSource,
  ) {}

  list(householdId: string) {
    return this.dishes.find({
      where: { householdId, isActive: true },
      order: { createdAt: 'DESC' },
    });
  }

  listIngredients(householdId: string) {
    return this.ingredients.find({
      where: { householdId },
      order: { category: 'ASC', name: 'ASC' },
    });
  }

  private async syncDefaultRecipe(
    dish: Dish,
    dto: UpsertDishBody,
    householdId: string,
    manager: EntityManager,
  ) {
    const variants = manager.getRepository(DishRecipeVariant);
    let variant = await variants.findOneBy({
      householdId,
      dishId: dish.id,
      isDefault: true,
      isArchived: false,
    });
    const isNew = !variant;
    if (!variant) {
      variant = variants.create({
        householdId,
        dishId: dish.id,
        authorMemberId: null,
        name: '家庭默认',
        isDefault: true,
        isArchived: false,
        note: dish.note,
        estMinutes: dish.estMinutes,
      });
    }
    if (dto.note !== undefined || isNew) variant.note = dish.note;
    if (dto.estMinutes !== undefined || isNew) {
      variant.estMinutes = dish.estMinutes;
    }
    await variants.save(variant);
  }

  async create(dto: CreateDishBody, householdId: string, userId: string, user?: JwtUser) {
    return this.dataSource.transaction(async (manager) => {
      const dishes = manager.getRepository(Dish);
      const dish = await dishes.save(
        dishes.create({
          ...dto,
          householdId,
          name: dto.name.trim(),
          createdBy: userId,
        }),
      );
      await this.syncDefaultRecipe(dish, dto, householdId, manager);
      if (user) {
        await recordActivity(manager, user, {
          module: 'recipe',
          action: 'dish_created',
          summary: `${user.name} 新增了菜品「${dish.name}」`,
          targetPath: `/eat/recipes?dish=${dish.id}`,
          metadata: { dishId: dish.id },
        });
      }
      const saved = await dishes.findOneBy({ id: dish.id, householdId });
      if (!saved) throw new NotFoundException('菜品不存在');
      return saved;
    });
  }

  async get(id: string, householdId: string) {
    const dish = await this.dishes.findOneBy({ id, householdId });
    if (!dish) throw new NotFoundException('菜品不存在');
    return dish;
  }

  async update(id: string, dto: UpdateDishBody, householdId: string, user?: JwtUser) {
    return this.dataSource.transaction(async (manager) => {
      const dishes = manager.getRepository(Dish);
      const dish = await dishes
        .createQueryBuilder('dish')
        .where('dish.id = :id', { id })
        .andWhere('dish.householdId = :householdId', { householdId })
        .setLock('pessimistic_write')
        .getOne();
      if (!dish) throw new NotFoundException('菜品不存在');
      Object.assign(dish, dto.name !== undefined ? { ...dto, name: dto.name.trim() } : dto);
      await dishes.save(dish);
      await this.syncDefaultRecipe(dish, dto, householdId, manager);
      if (user) {
        await recordActivity(manager, user, {
          module: 'recipe',
          action: 'dish_updated',
          summary: `${user.name} 更新了菜品「${dish.name}」`,
          targetPath: `/eat/recipes?dish=${dish.id}`,
          metadata: { dishId: dish.id },
        });
      }
      const saved = await dishes.findOneBy({ id, householdId });
      if (!saved) throw new NotFoundException('菜品不存在');
      return saved;
    });
  }

  async remove(id: string, householdId: string, user?: JwtUser) {
    await this.dataSource.transaction(async (manager) => {
      const dishes = manager.getRepository(Dish);
      const dish = await dishes.findOneBy({ id, householdId });
      if (!dish) throw new NotFoundException('菜品不存在');
      dish.isActive = false;
      await dishes.save(dish);
      if (user) {
        await recordActivity(manager, user, {
          module: 'recipe',
          action: 'dish_removed',
          summary: `${user.name} 下架了菜品「${dish.name}」`,
          targetPath: '/eat/recipes',
          metadata: { dishId: dish.id },
        });
      }
    });
    return { id, removed: true };
  }
}

@Controller()
export class DishesController {
  constructor(private readonly service: DishesService) {}

  @Get('dishes')
  list(@CurrentUser() user: JwtUser) {
    return this.service.list(user.householdId);
  }

  @Get('ingredients')
  listIngredients(@CurrentUser() user: JwtUser) {
    return this.service.listIngredients(user.householdId);
  }

  @Post('dishes')
  @RequireCapabilities('manage_recipes')
  create(@ZodBody(createDishBody) dto: CreateDishBody, @CurrentUser() user: JwtUser) {
    return this.service.create(dto, user.householdId, user.sub, user);
  }

  @Patch('dishes/:id')
  @RequireCapabilities('manage_recipes')
  update(
    @ZodParam('id', uuid) id: string,
    @ZodBody(updateDishBody) dto: UpdateDishBody,
    @CurrentUser() user: JwtUser,
  ) {
    const changesDefaultRecipe = dto.note !== undefined || dto.estMinutes !== undefined;
    if (
      changesDefaultRecipe &&
      user.role !== 'owner' &&
      user.role !== 'admin'
    ) {
      throw new ForbiddenException('只有家庭管理员可以维护默认做法');
    }
    return this.service.update(id, dto, user.householdId, user);
  }

  @Delete('dishes/:id')
  @RequireCapabilities('manage_recipes')
  remove(@ZodParam('id', uuid) id: string, @CurrentUser() user: JwtUser) {
    return this.service.remove(id, user.householdId, user);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([Dish, Ingredient])],
  controllers: [DishesController],
  providers: [DishesService],
})
export class DishesModule {}
