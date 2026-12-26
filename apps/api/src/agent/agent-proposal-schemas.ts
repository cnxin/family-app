import {
  smartHomeAction,
  smartHomeCommandValue,
  smartHomeEntityId,
} from '@family/contracts';
import { z } from 'zod';

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optionalText = (max: number) => z.string().trim().max(max).optional();

export const taskSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    note: optionalText(1000).nullable(),
    startsOn: dateOnly,
    recurrence: z.enum(['once', 'daily', 'weekly', 'monthly']).optional(),
    repeatInterval: z.number().int().min(1).max(365).optional(),
    endsOn: dateOnly.optional().nullable(),
    defaultAssigneeId: z.string().uuid().optional().nullable(),
    rewardPoints: z.number().int().min(0).max(10_000).optional(),
  })
  .strict();

export const reminderSchema = z
  .object({
    sourceModule: z.enum([
      'menu',
      'task',
      'calendar',
      'poll',
      'maintenance',
      'travel',
    ]),
    sourceId: z.string().uuid(),
    occurrenceDate: dateOnly.optional().nullable(),
    remindAt: z.string().datetime({ offset: true }),
    recipientIds: z.array(z.string().uuid()).min(1).max(20),
  })
  .strict();

export const pollSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    description: optionalText(1000).nullable(),
    category: z
      .enum(['general', 'meal', 'activity', 'movie', 'shopping'])
      .optional(),
    voteMode: z.enum(['single', 'multiple']).optional(),
    maxChoices: z.number().int().min(1).max(12).optional(),
    closesAt: z.string().datetime({ offset: true }).optional().nullable(),
    options: z
      .array(
        z
          .object({
            label: z.string().trim().min(1).max(120),
            description: optionalText(500).nullable(),
          })
          .strict(),
      )
      .min(2)
      .max(12),
  })
  .strict();

export const menuSchema = z
  .object({
    date: dateOnly,
    mealType: z.enum(['breakfast', 'lunch', 'dinner']),
    items: z
      .array(
        z
          .object({
            dishId: z.string().uuid(),
            recipeVariantId: z.string().uuid().optional(),
            note: optionalText(200),
          })
          .strict(),
      )
      .min(1)
      .max(12),
  })
  .strict();

export const shoppingSchema = z
  .object({
    date: dateOnly,
    items: z
      .array(
        z
          .object({
            customName: z.string().trim().min(1).max(120),
            totalQty: z.number().positive().max(99_999).optional(),
            unit: optionalText(32),
          })
          .strict(),
      )
      .min(1)
      .max(20),
  })
  .strict();

export const financeSchema = z
  .object({
    type: z.enum(['expense', 'income', 'transfer']),
    amount: z.number().positive().max(999_999_999_999.99),
    accountId: z.string().uuid(),
    toAccountId: z.string().uuid().optional().nullable(),
    categoryId: z.string().uuid().optional().nullable(),
    title: z.string().trim().min(1).max(120),
    note: optionalText(1000).nullable(),
    occurredOn: dateOnly,
  })
  .strict();

export const smartHomeCommandProposalSchema = z
  .object({
    deviceId: z.string().uuid(),
    action: smartHomeAction,
    entityId: smartHomeEntityId.optional(),
    value: smartHomeCommandValue.optional(),
  })
  .strict();

export type TaskPayload = z.infer<typeof taskSchema>;
export type ReminderPayload = z.infer<typeof reminderSchema>;
export type PollPayload = z.infer<typeof pollSchema>;
export type MenuPayload = z.infer<typeof menuSchema>;
export type ShoppingPayload = z.infer<typeof shoppingSchema>;
export type FinancePayload = z.infer<typeof financeSchema>;
export type SmartHomeCommandPayload = z.infer<typeof smartHomeCommandProposalSchema>;
export type ProposalPayload =
  | TaskPayload
  | ReminderPayload
  | PollPayload
  | MenuPayload
  | ShoppingPayload
  | FinancePayload
  | SmartHomeCommandPayload;
