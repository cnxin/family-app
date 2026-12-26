import { useState } from 'react';
import type {
  PointsLedger,
  Reward,
  RewardRedemption,
  TaskPointsApproval,
} from '@family/contracts';
import { Button, Dialog, Input } from './ui';

export type PointsAsk =
  | { kind: 'redeem'; reward: Reward }
  | { kind: 'approve' | 'reject' | 'cancel' | 'reverse-redemption'; redemption: RewardRedemption }
  | { kind: 'approve-task'; approval: TaskPointsApproval }
  | { kind: 'reject-task'; approval: TaskPointsApproval }
  | { kind: 'reverse-ledger'; entry: PointsLedger };

function askCopy(
  ask: PointsAsk,
  accounts: { memberId: string; balance: number }[],
  myBalance: number,
) {
  if (ask.kind === 'redeem') {
    return {
      title: `兑换「${ask.reward.name}」？`,
      message: `预计积分变化：${myBalance} - ${ask.reward.cost} = ${myBalance - ask.reward.cost}。提交后先扣分，没通过会自动退回。`,
      confirmLabel: '确认兑换',
      destructive: false,
      noteLabel: '兑换备注（选填）',
      notePlaceholder: '比如：想周末晚上兑现',
    };
  }
  if (ask.kind === 'approve') {
    return {
      title: '确认这笔兑换？',
      message: `「${ask.redemption.rewardName}」在申请时已经扣了 ${ask.redemption.cost} 分，确认后进入已完成，不会再扣。`,
      confirmLabel: '确认通过',
      destructive: false,
      noteLabel: '处理备注（选填）',
      notePlaceholder: '比如：周末带你去',
    };
  }
  if (ask.kind === 'approve-task') {
    const before = accounts.find((one) => one.memberId === ask.approval.memberId)?.balance ?? 0;
    return {
      title: '确认发放任务积分？',
      message: `确认 ${ask.approval.member.name} 已完成「${ask.approval.taskTitle}」？预计积分变化：${before} + ${ask.approval.rewardPoints} = ${before + ask.approval.rewardPoints}。`,
      confirmLabel: '确认发放',
      destructive: false,
      noteLabel: '鼓励或备注（选填）',
      notePlaceholder: '比如：收拾得很干净！',
    };
  }
  if (ask.kind === 'reject-task') {
    return {
      title: '退回这笔任务积分？',
      message: `「${ask.approval.taskTitle}」会退回待办状态且暂不发分，${ask.approval.member.name} 完成后可以再次打卡提交。`,
      confirmLabel: '退回重做',
      destructive: true,
      noteLabel: '退回原因（选填）',
      notePlaceholder: '比如：垃圾袋还没换新、台面再擦一下',
    };
  }
  if (ask.kind === 'reverse-ledger') {
    const before = accounts.find((one) => one.memberId === ask.entry.memberId)?.balance ?? 0;
    const delta = -ask.entry.delta;
    return {
      title: '撤销这笔积分流水？',
      message: `会写一条反向流水。预计积分变化：${before} ${delta >= 0 ? '+' : '-'} ${Math.abs(delta)} = ${before + delta}，原流水永久保留。`,
      confirmLabel: '确认撤销',
      destructive: true,
      noteLabel: '撤销原因（选填）',
      notePlaceholder: '补充说明（可留空）',
    };
  }
  const before = accounts.find((one) => one.memberId === ask.redemption.memberId)?.balance ?? 0;
  return {
    title:
      ask.kind === 'reject'
        ? '拒绝这笔兑换？'
        : ask.kind === 'cancel'
          ? '取消这笔兑换？'
          : '撤销已确认的兑换？',
    message: `会写反向流水并退回积分。预计变化：${before} + ${ask.redemption.cost} = ${before + ask.redemption.cost}，历史记录不删。`,
    confirmLabel: ask.kind === 'reject' ? '拒绝并退回' : '撤销并退回',
    destructive: true,
    noteLabel: ask.kind === 'reject' ? '拒绝原因（选填）' : '备注（选填）',
    notePlaceholder: '补充说明（可留空）',
  };
}

export function PointsAskDialog({
  ask,
  accounts,
  myBalance,
  busy,
  onClose,
  onConfirm,
}: {
  ask: PointsAsk;
  accounts: { memberId: string; balance: number }[];
  myBalance: number;
  busy: boolean;
  onClose: () => void;
  onConfirm: (note: string | null) => void;
}) {
  const [note, setNote] = useState('');
  const copy = askCopy(ask, accounts, myBalance);
  const proofUrl =
    ask.kind === 'approve-task' || ask.kind === 'reject-task'
      ? ask.approval.proofImageUrl
      : null;

  return (
    <Dialog
      title={copy.title}
      onClose={onClose}
      maxWidth={420}
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            再想想
          </Button>
          <Button
            className={
              'flex-1 ' + (copy.destructive ? 'bg-danger text-on-danger hover:brightness-110' : '')
            }
            disabled={busy}
            onClick={() => onConfirm(note.trim() || null)}
          >
            {busy ? '处理中…' : copy.confirmLabel}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-sm leading-relaxed text-ink-soft">{copy.message}</p>
        {proofUrl ? (
          <div className="overflow-hidden rounded-xl border border-border bg-muted">
            <img
              src={proofUrl}
              alt="任务打卡凭证"
              className="max-h-52 w-full object-contain"
            />
          </div>
        ) : null}
        <label className="block">
          <span className="mb-1 block text-[12px] text-ink-soft">{copy.noteLabel}</span>
          <Input
            value={note}
            maxLength={500}
            placeholder={copy.notePlaceholder}
            onChange={(event) => setNote(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && !busy && onConfirm(note.trim() || null)}
          />
        </label>
      </div>
    </Dialog>
  );
}
