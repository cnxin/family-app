import { useState, type ReactNode } from 'react';
import {
  AGENT_PROVIDER_PRESETS,
  type AgentProviderKind,
  type AgentRuntimeKind,
  type AgentSettings,
  type AssistantTier1CheckResult,
} from '@family/contracts';
import { useCheckTier1 } from '../lib/queries';
import {
  CloudProvider,
  checkStatus,
  type ProviderCheckResult,
  type TierChange,
} from './assistant-cloud-provider';
import { Button, Input, Segmented } from './ui';
import { Switch } from './ui/switch';

export type { ProviderCheckResult, TierChange };

const RUNTIME_LABEL: Record<AgentRuntimeKind, string> = { fake: '本地摘要', hermes: 'Hermes', native: '小管家自带' };

function providerLabel(kind: AgentProviderKind | null) {
  if (!kind) return '未选';
  return kind === 'custom' ? '自定义' : AGENT_PROVIDER_PRESETS[kind].label;
}

function TierRow({
  title,
  hint,
  label,
  checked,
  manager,
  pending,
  onToggle,
  children,
}: {
  title: string;
  hint: string;
  label: string;
  checked: boolean;
  manager: boolean;
  pending: boolean;
  onToggle: (next: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border px-3 py-2.5">
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{title}</span>
          <span className="mt-0.5 block text-[12px] text-ink-soft">{hint}</span>
        </span>
        <Switch label={label} checked={checked} pending={pending} disabled={!manager} onChange={onToggle} />
      </div>
      {children ? <div className="mt-2.5 flex flex-col gap-2 border-t border-border pt-2.5">{children}</div> : null}
    </div>
  );
}

/**
 * 助理三档（docs/architecture.md §2）：第 0 档本机规则、第 1 档家里的本地模型、第 2 档云端助理（就是原来的「启用问问小管家」）。
 * 第 2 档的「小管家自带」运行方式与云端模型配置在 J4.3；第 0 / 1 档的引擎在 J3 / J5。管理员可改，成员只读。
 */
export function AssistantTiers({
  settings,
  manager,
  pending,
  checking = false,
  checkResult = null,
  onChange,
  onCheckProvider = () => undefined,
}: {
  settings: AgentSettings;
  manager: boolean;
  pending: boolean;
  checking?: boolean;
  checkResult?: ProviderCheckResult | null;
  onChange: (values: TierChange) => void;
  onCheckProvider?: () => void;
}) {
  // 文本框各自有草稿，保存后跟着服务端版本号重来
  const [draftVersion, setDraftVersion] = useState(settings.version);
  const [baseUrl, setBaseUrl] = useState(settings.tier1BaseUrl ?? '');
  const [model, setModel] = useState(settings.tier1Model ?? '');
  const [limit, setLimit] = useState(String(settings.tier2DailyLimit));
  const [tier1Check, setTier1Check] = useState<AssistantTier1CheckResult | null>(null);
  const probeTier1 = useCheckTier1();
  if (draftVersion !== settings.version) {
    setDraftVersion(settings.version);
    setBaseUrl(settings.tier1BaseUrl ?? '');
    setModel(settings.tier1Model ?? '');
    setLimit(String(settings.tier2DailyLimit));
  }
  const tier1Dirty = baseUrl.trim() !== (settings.tier1BaseUrl ?? '') || model.trim() !== (settings.tier1Model ?? '');
  const limitValue = Number(limit);
  const limitValid = Number.isInteger(limitValue) && limitValue >= 1 && limitValue <= 1000;

  return (
    <div className="flex flex-col gap-2.5">
      <TierRow
        title="第 0 档 · 本机规则"
        hint="不用联网，本机规则：说「记一笔 30 买菜」这类固定说法时直接认出来"
        label="第 0 档本机规则"
        checked={settings.tier0Enabled}
        manager={manager}
        pending={pending}
        onToggle={(tier0Enabled) => onChange({ tier0Enabled })}
      />
      <TierRow
        title="第 1 档 · 本地模型"
        hint="需要家里有一台跑 Ollama 的机器，填地址"
        label="第 1 档本地模型"
        checked={settings.tier1Enabled}
        manager={manager}
        pending={pending}
        onToggle={(tier1Enabled) => onChange({ tier1Enabled })}
      >
        {settings.tier1Enabled ? (
          manager ? (
            <>
              <Input
                value={baseUrl}
                aria-label="本地模型地址"
                inputMode="url"
                placeholder="地址，比如 http://192.168.1.10:11434"
                onChange={(event) => {
                  setBaseUrl(event.target.value);
                  setTier1Check(null);
                }}
              />
              <Input
                value={model}
                aria-label="本地模型名"
                placeholder="模型名，比如 qwen2.5:7b"
                onChange={(event) => {
                  setModel(event.target.value);
                  setTier1Check(null);
                }}
              />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  variant="outline"
                  className="h-8 whitespace-nowrap px-3 text-[13px]"
                  disabled={!baseUrl.trim() || probeTier1.isPending || pending}
                  onClick={() =>
                    probeTier1.mutate(
                      { baseUrl: baseUrl.trim() || null, model: model.trim() || null },
                      {
                        onSuccess: (res) => setTier1Check(res),
                        onError: (err) =>
                          setTier1Check({
                            ok: false,
                            models: [],
                            modelVerified: false,
                            message: err instanceof Error ? err.message : '探测失败',
                          }),
                      },
                    )
                  }
                >
                  {probeTier1.isPending ? '探测中…' : '探测模型'}
                </Button>
                <Button
                  variant="outline"
                  className="h-8 whitespace-nowrap px-3 text-[13px]"
                  disabled={!tier1Dirty || pending}
                  onClick={() => onChange({ tier1BaseUrl: baseUrl.trim() || null, tier1Model: model.trim() || null })}
                >
                  保存地址
                </Button>
              </div>
              {tier1Check ? (
                <div className="flex flex-col gap-1.5">
                  <p
                    data-tier1-check={tier1Check.ok ? 'ok' : 'fail'}
                    className={'text-[12px] ' + (tier1Check.ok ? 'text-accent' : 'text-danger')}
                  >
                    {tier1Check.ok && tier1Check.modelVerified
                      ? `已连通，模型「${model.trim()}」响应正常`
                      : tier1Check.message}
                  </p>
                  {tier1Check.models.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {tier1Check.models.slice(0, 12).map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => {
                            setModel(item);
                            onChange({ tier1BaseUrl: baseUrl.trim() || null, tier1Model: item });
                          }}
                          className={
                            'rounded-full border px-2.5 py-0.5 text-[12px] transition-colors duration-150 ' +
                            (model.trim() === item
                              ? 'border-accent bg-accent-soft text-accent'
                              : 'border-border text-ink-soft hover:bg-muted')
                          }
                        >
                          {item}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : (
            <p className="text-[12px] text-ink-soft">
              地址：{settings.tier1BaseUrl ?? '未填'} · 模型：{settings.tier1Model ?? '未填'}
            </p>
          )
        ) : null}
      </TierRow>
      <TierRow
        title="云端助理（第 2 档）"
        hint="会把脱敏后的内容发给你配置的模型服务商"
        label="云端助理（第 2 档）"
        checked={settings.enabled}
        manager={manager}
        pending={pending}
        onToggle={(enabled) => onChange({ enabled })}
      >
        {manager ? (
          <>
            <div>
              <p className="mb-1.5 text-[12px] text-ink-soft">谁来回答（Hermes 连不上会自动退回本地摘要；「小管家自带」要先把下面的云端模型测通）</p>
              <Segmented
                value={settings.runtimeKind}
                onChange={(runtimeKind: AgentRuntimeKind) => onChange({ runtimeKind })}
                options={[
                  { value: 'fake' as const, label: RUNTIME_LABEL.fake },
                  { value: 'hermes' as const, label: RUNTIME_LABEL.hermes },
                  { value: 'native' as const, label: RUNTIME_LABEL.native },
                ]}
              />
            </div>
            <CloudProvider
              settings={settings}
              pending={pending}
              checking={checking}
              checkResult={checkResult}
              onChange={onChange}
              onCheck={onCheckProvider}
            />
            <p className="text-[12px] text-ink-soft">开启后，对话内容（已脱敏）和记账截图原图会发给所选服务商</p>
            <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1">
                <span className="block text-[13px]">只对管理员开放（试用期建议）</span>
                <span className="mt-0.5 block text-[12px] text-ink-soft">开着时家里其他人看不到云端助理</span>
              </span>
              <Switch
                label="只对管理员开放（试用期建议）"
                checked={settings.tier2Scope === 'admins'}
                pending={pending}
                onChange={(adminsOnly) => onChange({ tier2Scope: adminsOnly ? 'admins' : 'all' })}
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 text-[13px]">每家每天最多问几次</span>
              <div className="w-20 shrink-0">
                <Input
                  value={limit}
                  aria-label="云端每日上限"
                  inputMode="numeric"
                  className="text-right tabular-nums"
                  onChange={(event) => setLimit(event.target.value.replace(/[^\d]/g, ''))}
                />
              </div>
              <Button
                variant="outline"
                className="h-8 shrink-0 whitespace-nowrap px-3 text-[13px]"
                disabled={!limitValid || limitValue === settings.tier2DailyLimit || pending}
                onClick={() => onChange({ tier2DailyLimit: limitValue })}
              >
                保存
              </Button>
            </div>
            {!limitValid ? <p className="text-[12px] text-danger">填 1～1000 之间的整数</p> : null}
            <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1">
                <span className="block text-[13px]">发出前脱敏</span>
                <span className="mt-0.5 block text-[12px] text-ink-soft">家里人的名字换成代号，手机号、车牌、证件号、卡号打码；金额、日期、地址不动</span>
              </span>
              <Switch
                label="发出前脱敏"
                checked={settings.tier2Redact}
                pending={pending}
                onChange={(tier2Redact) => onChange({ tier2Redact })}
              />
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-1 text-[12px] text-ink-soft">
            <p>
              运行方式：{RUNTIME_LABEL[settings.runtimeKind]} · 服务商：{providerLabel(settings.providerKind)}
              {settings.providerModel ? ` · 模型：${settings.providerModel}` : ''}
              {settings.providerVisionModel ? ` · 看图模型：${settings.providerVisionModel}` : ''}
              {settings.providerKeyConfigured ? ` · key：••••${settings.providerKeyLast4 ?? '????'}` : ''}
            </p>
            <p>
              {checkStatus(settings, null).text} · {settings.tier2Scope === 'admins' ? '只对管理员开放' : '全家可用'}
            </p>
            <p>
              每天最多 {settings.tier2DailyLimit} 次 · 发出前脱敏{settings.tier2Redact ? '开着' : '关着'}
            </p>
          </div>
        )}
      </TierRow>
      <TierRow
        title="记录原话"
        hint="⌘K 里输的话记在家里这台服务器上，用来让小管家学会家里人怎么说；不会发出去"
        label="记录原话"
        checked={settings.captureUtterances}
        manager={manager}
        pending={pending}
        onToggle={(captureUtterances) => onChange({ captureUtterances })}
      />
    </div>
  );
}
