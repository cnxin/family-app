import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Household, Member } from './household';
import { PointsLedger } from './points';

export type TaskPointsApprovalStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'reversed';

@Entity('task_points_approvals')
@Check('CHK_task_points_approvals_points', `"rewardPoints" >= 1 AND "rewardPoints" <= 10000`)
@Check(
  'CHK_task_points_approvals_status',
  `"status" IN ('pending', 'approved', 'rejected', 'cancelled', 'reversed')`,
)
@Index(
  'UQ_task_points_approvals_submission_key',
  ['householdId', 'submissionIdempotencyKey'],
  { unique: true },
)
@Index(
  'UQ_task_points_approvals_resolution_key',
  ['householdId', 'resolutionIdempotencyKey'],
  { unique: true, where: '"resolutionIdempotencyKey" IS NOT NULL' },
)
@Index('UQ_task_points_approvals_credit_ledger', ['creditLedgerId'], {
  unique: true,
  where: '"creditLedgerId" IS NOT NULL',
})
@Index('UQ_task_points_approvals_restore_ledger', ['restoreLedgerId'], {
  unique: true,
  where: '"restoreLedgerId" IS NOT NULL',
})
@Index('IDX_task_points_approvals_household_status', [
  'householdId',
  'status',
  'createdAt',
])
@Index('IDX_task_points_approvals_instance', ['instanceId', 'status'])
export class TaskPointsApproval {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Household, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'householdId',
    foreignKeyConstraintName: 'FK_task_points_approvals_household',
  })
  household: Household;

  @Column('uuid')
  householdId: string;

  @Column('uuid')
  taskId: string;

  @Column('uuid')
  instanceId: string;

  @Column({ type: 'date' })
  dueDate: string;

  @Column({ type: 'varchar', length: 120 })
  taskTitle: string;

  @Column({ type: 'int' })
  rewardPoints: number;

  @ManyToOne(() => Member, { eager: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'memberId',
    foreignKeyConstraintName: 'FK_task_points_approvals_member',
  })
  member: Member;

  @Column('uuid')
  memberId: string;

  @ManyToOne(() => Member, { eager: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'completedById',
    foreignKeyConstraintName: 'FK_task_points_approvals_completed_by',
  })
  completedBy: Member;

  @Column('uuid')
  completedById: string;

  @Column({ type: 'varchar', length: 24, default: 'pending' })
  status: TaskPointsApprovalStatus;

  @Column({ type: 'varchar', length: 180 })
  submissionIdempotencyKey: string;

  @Column({ type: 'varchar', length: 2000, nullable: true })
  proofImageUrl: string | null;

  @ManyToOne(() => PointsLedger, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'creditLedgerId',
    foreignKeyConstraintName: 'FK_task_points_approvals_credit_ledger',
  })
  creditLedger: PointsLedger | null;

  @Column({ type: 'uuid', nullable: true })
  creditLedgerId: string | null;

  @ManyToOne(() => Member, { eager: true, nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'handledById',
    foreignKeyConstraintName: 'FK_task_points_approvals_handled_by',
  })
  handledBy: Member | null;

  @Column({ type: 'uuid', nullable: true })
  handledById: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  handledAt: Date | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  decisionNote: string | null;

  @Column({ type: 'varchar', length: 180, nullable: true })
  resolutionIdempotencyKey: string | null;

  @ManyToOne(() => PointsLedger, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'restoreLedgerId',
    foreignKeyConstraintName: 'FK_task_points_approvals_restore_ledger',
  })
  restoreLedger: PointsLedger | null;

  @Column({ type: 'uuid', nullable: true })
  restoreLedgerId: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
