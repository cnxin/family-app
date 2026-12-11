import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Household, Member } from './household';
import { MealType, MenuItem } from './menus';
import { Dish } from './recipes';

export type MenuShareRequestStatus = 'pending' | 'accepted' | 'rejected';

@Entity('menu_share_links')
@Check(
  'CHK_menu_share_links_meal',
  `"mealType" IS NULL OR "mealType" IN ('breakfast', 'lunch', 'dinner')`,
)
@Index('UQ_menu_share_links_token_hash', ['tokenHash'], { unique: true })
@Index('IDX_menu_share_links_household_date', ['householdId', 'menuDate'])
export class MenuShareLink {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Household, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'householdId',
    foreignKeyConstraintName: 'FK_menu_share_links_household',
  })
  household: Household;

  @Column('uuid')
  householdId: string;

  @Column({ type: 'date' })
  menuDate: string;

  @Column({ type: 'varchar', length: 16, nullable: true })
  mealType: MealType | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  title: string | null;

  @Column({ type: 'varchar', length: 64 })
  tokenHash: string;

  @ManyToOne(() => Member, { eager: true, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'createdById',
    foreignKeyConstraintName: 'FK_menu_share_links_created_by',
  })
  createdBy: Member;

  @Column('uuid')
  createdById: string;

  @Column({ type: 'timestamptz' })
  expiresAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  revokedAt: Date | null;

  @OneToMany(() => MenuShareRequest, (req) => req.shareLink)
  requests: MenuShareRequest[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}

@Entity('menu_share_requests')
@Check(
  'CHK_menu_share_requests_status',
  `"status" IN ('pending', 'accepted', 'rejected')`,
)
@Check(
  'CHK_menu_share_requests_meal',
  `"mealType" IN ('breakfast', 'lunch', 'dinner')`,
)
@Index('IDX_menu_share_requests_household_date', ['householdId', 'menuDate'])
@Index('IDX_menu_share_requests_link_created', ['shareLinkId', 'createdAt'])
export class MenuShareRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Household, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'householdId',
    foreignKeyConstraintName: 'FK_menu_share_requests_household',
  })
  household: Household;

  @Column('uuid')
  householdId: string;

  @ManyToOne(() => MenuShareLink, (link) => link.requests, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'shareLinkId',
    foreignKeyConstraintName: 'FK_menu_share_requests_link',
  })
  shareLink: MenuShareLink;

  @Column('uuid')
  shareLinkId: string;

  @Column({ type: 'date' })
  menuDate: string;

  @Column({ type: 'varchar', length: 16 })
  mealType: MealType;

  @ManyToOne(() => Dish, { eager: true, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'dishId',
    foreignKeyConstraintName: 'FK_menu_share_requests_dish',
  })
  dish: Dish;

  @Column('uuid')
  dishId: string;

  @Column({ type: 'varchar', length: 40 })
  guestName: string;

  @Column({ type: 'varchar', length: 64 })
  clientTokenHash: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  note: string | null;

  @Column({ type: 'varchar', length: 16, default: 'pending' })
  status: MenuShareRequestStatus;

  @ManyToOne(() => Member, { eager: true, nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'reviewedById',
    foreignKeyConstraintName: 'FK_menu_share_requests_reviewed_by',
  })
  reviewedBy: Member | null;

  @Column({ type: 'uuid', nullable: true })
  reviewedById: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  reviewedAt: Date | null;

  @ManyToOne(() => MenuItem, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'adoptedMenuItemId',
    foreignKeyConstraintName: 'FK_menu_share_requests_adopted_item',
  })
  adoptedMenuItem: MenuItem | null;

  @Column({ type: 'uuid', nullable: true })
  adoptedMenuItemId: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
