import { useState } from 'react';
import type { FinanceAccount } from '@family/contracts';
import { newId } from '../lib/ids';
import { accountBalanceText, isMoneyInput, useReconcileFinanceAccount, yuan } from '../lib/queries';
import { pushToast } from '../lib/toast';
import { Button, Dialog, Input } from './ui';

const label = 'mb-1 block text-[12px] text-ink-soft';

function parseSignedMoney(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const negative = trimmed.startsWith('-');
  const body = negative ? trimmed.slice(1) : trimmed;
  if (!isMoneyInput(body)) return null;
  const value = Number(body);
  return negative ? -value : value;
}

/**
 * 核对账户余额（一键平账）：填写真实余额（信用卡填真实欠款），自动按差额落一笔 adjustment 平账流水，
 * 只修正账户余额，不计入当月日常收支和预算。
 */
export function ReconcileAccountDialog({
  account,
  onClose,
}: {
  account: FinanceAccount;
  onClose: () => void;
}) {
  const reconcile = useReconcileFinanceAccount();
  const credit = account.type === 'credit';
  const initialText = credit
    ? String(account.balance < 0 ? -account.balance : 0)
    : String(account.balance);
  const [actualRaw, setActualRaw] = useState(initialText);
  const [note, setNote] = useState('');
  const [idempotencyKey] = useState(() => newId());
  const [message, setMessage] = useState<string | null>(null);

  const parsed = credit
    ? isMoneyInput(actualRaw)
      ? -Number(actualRaw.trim())
      : null
    : parseSignedMoney(actualRaw);

  const delta =
    parsed !== null ? Math.round((parsed - account.balance) * 100) / 100 : null;

  function submit() {
    if (parsed === null) {
      return setMessage(
        credit ? '当前实际欠款请填 0 或正数，最多两位小数' : '请填写有效的实际余额，最多两位小数',
      );
    }
    if (delta === 0) {
      return setMessage('当前账面已经与实际一致，无需平账');
    }
    setMessage(null);
    navigator.vibrate?.(10);
    reconcile.mutate(
      {
        id: account.id,
        body: {
          actualBalance: parsed === 0 ? 0 : parsed,
          note: note.trim() || null,
          idempotencyKey,
        },
      },
      {
        onSuccess: (result) => {
          pushToast(
            `「${account.name}」已核对平账（${yuan(result.transaction.postings[0]?.delta ?? 0, true)}）`,
            undefined,
            'success',
          );
          onClose();
        },
        onError: (error) =>
          setMessage(error instanceof Error ? error.message : '没能完成余额核对'),
      },
    );
  }

  return (
    <Dialog
      title={`核对「${account.name}」`}
      maxWidth={460}
      onClose={onClose}
      footer={
        <div className="flex flex-col gap-2">
          {message ? <p className="text-[13px] text-danger">{message}</p> : null}
          <Button
            className="w-full"
            disabled={reconcile.isPending || delta === 0}
            onClick={submit}
          >
            {reconcile.isPending ? '平账中…' : '确认核对并平账'}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-[12px] leading-relaxed text-ink-soft">
          当前账面：{accountBalanceText(account)}。填入现在的真实数字，差额会单独记一笔「余额平账」流水，不会算进本月收入、支出或分类预算。
        </p>
        <label className="block">
          <span className={label}>
            {credit ? '当前实际欠多少（已还清填 0）' : '当前实际余额'}
          </span>
          <div className="flex items-center gap-2">
            <span className="text-xl text-ink-soft">¥</span>
            <Input
              autoFocus
              inputMode="decimal"
              value={actualRaw}
              maxLength={15}
              aria-label={credit ? '实际欠款' : '实际余额'}
              className="h-11 text-lg font-semibold tabular-nums"
              onChange={(event) => setActualRaw(event.target.value)}
            />
          </div>
        </label>
        {delta !== null ? (
          <div className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-[12px]">
            {delta === 0 ? (
              <span className="text-ink-soft">与当前账面一致，无需调整。</span>
            ) : (
              <span>
                将记一笔{' '}
                <strong className={'tabular-nums ' + (delta > 0 ? 'text-accent' : 'text-danger')}>
                  {yuan(delta, true)}
                </strong>{' '}
                的余额平账流水
              </span>
            )}
          </div>
        ) : null}
        <label className="block">
          <span className={label}>备注（选填）</span>
          <Input
            value={note}
            maxLength={200}
            aria-label="平账备注"
            placeholder="比如：补齐上月漏记零花钱"
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
      </div>
    </Dialog>
  );
}
