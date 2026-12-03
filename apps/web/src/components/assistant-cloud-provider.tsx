import { useState } from 'react';
import {
  AGENT_PROVIDER_PRESETS,
  supportsProviderVisionModel,
  type AgentProviderKind,
  type AgentSettings,
  type UpdateAgentSettingsBody,
} from '@family/contracts';
import { ModelPicker } from './agent-model-picker';
import { Button, Input, selectClass } from './ui';

/** 设置改动：只传要改的字段，版本号由调用方补上。 */
export type TierChange = Omit<UpdateAgentSettingsBody, 'expectedVersion'>;

/** 「测一下」的结果（本次打开对话框里点过才有）。 */
export interface ProviderCheckResult {
  ok: boolean;
  message: string | null;
}

function checkedTime(value: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(value));
}

/** 「测一下」的状态：本次点过的结果优先，其次是上次记下的。 */
export function checkStatus(settings: AgentSettings, result: ProviderCheckResult | null): { text: string; tone: string } {
  if (result) {
    return result.ok
      ? { text: '测通了', tone: 'text-accent' }
      : { text: `没测通：${result.message ?? '请检查地址、模型和 key'}`, tone: 'text-danger' };
  }
  if (settings.providerCheckOk && settings.providerCheckedAt) {
    return { text: `${checkedTime(settings.providerCheckedAt)} 测通过`, tone: 'text-ink-soft' };
  }
  return { text: settings.providerCheckedAt ? '上次没测通' : '还没测过', tone: 'text-ink-soft' };
}

/** 截图记账可用状态提示：按有效看图模型（providerVisionModel ?? providerModel）与测通情况给出直观说明。 */
function visionStatus(settings: AgentSettings, result: ProviderCheckResult | null): { text: string; tone: string } {
  const effectiveModel = settings.providerVisionModel ?? settings.providerModel;
  if (!settings.providerKind || !effectiveModel) {
    return { text: '截图记账：先保存模型并测通', tone: 'text-ink-soft' };
  }
  if (!supportsProviderVisionModel(settings.providerKind, effectiveModel)) {
    return {
      text: '截图记账：当前模型不支持看图，可换选或单独指定看图模型',
      tone: 'text-warm',
    };
  }
  const checkedOk = result ? result.ok : settings.providerCheckOk;
  if (!checkedOk) {
    return { text: `截图记账：支持看图（使用 ${effectiveModel}，测通后可用）`, tone: 'text-ink-soft' };
  }
  if (!settings.enabled) {
    return { text: `截图记账：已测通（使用 ${effectiveModel}，开启云端助理后生效）`, tone: 'text-ink-soft' };
  }
  return { text: `截图记账：已就绪（使用 ${effectiveModel}）`, tone: 'text-accent' };
}

/**
 * 云端模型（J4.3）：服务商、地址、模型、可选看图模型、key 和「测一下」。
 * 选了预设服务商，服务端按预设填地址和推荐模型（可改）；key 只显示末 4 位，要换点「更换」。
 */
export function CloudProvider({
  settings,
  pending,
  checking,
  checkResult,
  onChange,
  onCheck,
}: {
  settings: AgentSettings;
  pending: boolean;
  checking: boolean;
  checkResult: ProviderCheckResult | null;
  onChange: (values: TierChange) => void;
  onCheck: () => void;
}) {
  const [draftVersion, setDraftVersion] = useState(settings.version);
  const [baseUrl, setBaseUrl] = useState(settings.providerBaseUrl ?? '');
  const [model, setModel] = useState(settings.providerModel ?? '');
  const [visionModel, setVisionModel] = useState(settings.providerVisionModel ?? '');
  const [visionExpanded, setVisionExpanded] = useState(Boolean(settings.providerVisionModel));
  const [key, setKey] = useState('');
  const [replacingKey, setReplacingKey] = useState(false);
  if (draftVersion !== settings.version) {
    setDraftVersion(settings.version);
    setBaseUrl(settings.providerBaseUrl ?? '');
    setModel(settings.providerModel ?? '');
    setVisionModel(settings.providerVisionModel ?? '');
    if (settings.providerVisionModel) setVisionExpanded(true);
    setKey('');
    setReplacingKey(false);
  }
  const dirty = baseUrl.trim() !== (settings.providerBaseUrl ?? '') || model.trim() !== (settings.providerModel ?? '');
  const visionDirty = visionModel.trim() !== (settings.providerVisionModel ?? '');
  const ready = Boolean(settings.providerBaseUrl && settings.providerModel && settings.providerKeyConfigured);
  const status = checkStatus(settings, checkResult);
  const vision = visionStatus(settings, checkResult);
  const editingKey = !settings.providerKeyConfigured || replacingKey;
  const visionExample =
    settings.providerKind && settings.providerKind !== 'custom'
      ? AGENT_PROVIDER_PRESETS[settings.providerKind].visionModel
      : null;

  return (
    <div className="flex flex-col gap-2 rounded-lg bg-muted p-2.5">
      <p className="text-[12px] text-ink-soft">云端模型（「小管家自带」用它回答）</p>
      <select
        aria-label="云端服务商"
        className={selectClass}
        value={settings.providerKind ?? ''}
        disabled={pending}
        onChange={(event) => onChange({ providerKind: (event.target.value || null) as AgentProviderKind | null })}
      >
        <option value="">选一个服务商</option>
        {(Object.keys(AGENT_PROVIDER_PRESETS) as Exclude<AgentProviderKind, 'custom'>[]).map((kind) => (
          <option key={kind} value={kind}>{AGENT_PROVIDER_PRESETS[kind].label}</option>
        ))}
        <option value="custom">自定义（OpenAI 兼容）</option>
      </select>
      {settings.providerKind ? (
        <>
          <Input
            value={baseUrl}
            aria-label="云端模型地址"
            inputMode="url"
            placeholder="地址，比如 https://api.deepseek.com"
            onChange={(event) => setBaseUrl(event.target.value)}
          />
          <ModelPicker
            key={settings.providerKind}
            value={model}
            canFetch={Boolean(settings.providerBaseUrl && settings.providerKeyConfigured)}
            disabled={pending}
            onInput={setModel}
            onPick={(picked) => {
              setModel(picked);
              if (picked !== settings.providerModel) onChange({ providerModel: picked });
            }}
            trailing={
              <Button
                variant="outline"
                className="h-10 shrink-0 whitespace-nowrap px-3 text-[13px]"
                disabled={!dirty || !baseUrl.trim() || pending}
                onClick={() =>
                  onChange({
                    providerBaseUrl: baseUrl.trim(),
                    ...(model.trim() ? { providerModel: model.trim() } : {}),
                    ...(visionDirty ? { providerVisionModel: visionModel.trim() || null } : {}),
                  })
                }
              >
                保存模型
              </Button>
            }
          />
          <div className="flex flex-col gap-1.5 rounded-md border border-border/70 bg-surface/60 px-2.5 py-2">
            <button
              type="button"
              aria-expanded={visionExpanded}
              className="flex items-center justify-between gap-2 text-left text-[12px] text-ink-soft hover:text-ink"
              onClick={() => setVisionExpanded((open) => !open)}
            >
              <span className="min-w-0 flex-1">
                看图模型（可选，截图记账用；留空则共用上方模型）
                {!visionExpanded && settings.providerVisionModel ? `：${settings.providerVisionModel}` : ''}
              </span>
              <span className="shrink-0 text-[12px] text-accent">{visionExpanded ? '收起' : '展开'}</span>
            </button>
            {visionExpanded ? (
              <ModelPicker
                key={`${settings.providerKind}-vision`}
                value={visionModel}
                inputLabel="看图模型名"
                listLabel="服务商的看图模型"
                placeholder={visionExample ? `留空共用上方模型，如 ${visionExample}` : '留空共用上方模型'}
                canFetch={Boolean(settings.providerBaseUrl && settings.providerKeyConfigured)}
                disabled={pending}
                showHint={false}
                onInput={setVisionModel}
                onPick={(picked) => {
                  setVisionModel(picked);
                  if (picked !== (settings.providerVisionModel ?? '')) {
                    onChange({ providerVisionModel: picked });
                  }
                }}
                trailing={
                  <Button
                    variant="outline"
                    className="h-10 shrink-0 whitespace-nowrap px-3 text-[13px]"
                    disabled={!visionDirty || pending}
                    onClick={() => onChange({ providerVisionModel: visionModel.trim() || null })}
                  >
                    {visionModel.trim() ? '保存看图' : '恢复共用'}
                  </Button>
                }
              />
            ) : null}
          </div>
          {editingKey ? (
            <div className="flex items-center gap-2">
              <Input
                value={key}
                type="password"
                autoComplete="off"
                aria-label="云端模型 key"
                placeholder="服务商给的 API key"
                onChange={(event) => setKey(event.target.value)}
              />
              <Button
                variant="outline"
                className="h-10 shrink-0 whitespace-nowrap px-3 text-[13px]"
                disabled={key.trim().length < 8 || pending}
                onClick={() => onChange({ providerKey: key.trim() })}
              >
                保存 key
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 text-[13px] tabular-nums">key：••••{settings.providerKeyLast4 ?? '????'}</span>
              <Button variant="outline" className="h-8 shrink-0 px-3 text-[13px]" onClick={() => setReplacingKey(true)}>
                更换
              </Button>
            </div>
          )}
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <span className={`block text-[12px] ${status.tone}`} role="status">
                {checking ? '正在测…' : status.text}
              </span>
              <span className={`mt-0.5 block text-[12px] ${vision.tone}`}>
                {vision.text}
              </span>
            </div>
            <Button
              variant="outline"
              className="h-8 shrink-0 whitespace-nowrap px-3 text-[13px]"
              disabled={!ready || checking || pending || dirty}
              onClick={onCheck}
            >
              测一下
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}
