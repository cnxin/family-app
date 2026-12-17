import { Fragment, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AGENT_PROVIDER_PRESETS, type AgentConversation, type AgentStatus } from '@family/contracts';
import {
  useAgentConversation,
  useAgentConversations,
  useAgentProposalGroups,
  useAgentRunStream,
  useAgentStatus,
  useArchiveAgentConversation,
  useCancelAgentRun,
  useCreateAgentConversation,
  useRetryAgentRun,
  useSendAgentMessage,
} from '../lib/queries';
import { useAuth } from '../lib/auth';
import { pushToast } from '../lib/toast';
import {
  MessageBubble,
  ProposalCard,
  StreamingBubble,
  ToolProgress,
  ToolResultGroup,
} from '../components/agent-chat';
import { ProposalGroupCard } from '../components/agent-memory-ui';
import { AssistantSettings } from '../components/agent-settings-ui';
import { SoftLink } from '../components/soft-link';
import { QueryFailure, QueryFrame, StaleNotice } from '../components/query-state';
import { ListSkeleton } from '../components/skeleton';
import { Button, EmptyState, Page, Panel } from '../components/ui';
import { BrandMark } from '../components/visuals';

const SUGGESTIONS = [
  '今天三餐吃什么？',
  '这周还有哪些家庭任务？',
  '今天的购物清单还有什么？',
  '最近有哪些东西快没了？',
  '这个月家里花了多少钱？',
];

/** 标题下那行：现在是谁在回答（J4.4）。 */
function runtimeLabel(status: AgentStatus | undefined) {
  if (!status) return '';
  if (status.runtimeKind === 'hermes') return '旧版云端';
  if (status.runtimeKind === 'native') {
    const kind = status.providerKind;
    const provider = !kind ? '还没配服务商' : kind === 'custom' ? '自定义服务' : AGENT_PROVIDER_PRESETS[kind].label;
    return `小管家自带 · ${provider}`;
  }
  return '本地家庭摘要';
}

function when(value: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(value));
}

export function AssistantPage() {
  const { session } = useAuth();
  const status = useAgentStatus();
  const conversations = useAgentConversations();
  const [conversationId, setConversationId] = useState<string | null>(null);
  const conversation = useAgentConversation(conversationId);
  const create = useCreateAgentConversation();
  const send = useSendAgentMessage();
  const cancel = useCancelAgentRun();
  const retry = useRetryAgentRun();
  const archive = useArchiveAgentConversation();
  const proposalGroups = useAgentProposalGroups(Boolean(conversationId));
  const streams = useAgentRunStream(conversationId);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [params, setParams] = useSearchParams();
  const [draft, setDraft] = useState('');
  const [draftTaken, setDraftTaken] = useState(false);
  const openSettings = params.get('settings') === '1';
  const [settingsTaken, setSettingsTaken] = useState(false);
  if (openSettings && !settingsTaken) {
    setSettingsTaken(true);
    setSettingsOpen(true);
    const next = new URLSearchParams(params);
    next.delete('settings');
    setParams(next, { replace: true });
  }
  const incoming = params.get('draft');
  if (incoming && !draftTaken) {
    setDraftTaken(true);
    setDraft(incoming);
    const next = new URLSearchParams(params);
    next.delete('draft');
    setParams(next, { replace: true });
  }
  const [error, setError] = useState<string | null>(null);
  const streamRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // 桌面端（精密指针）通过 ⌘J 或侧栏一键进入时自动聚焦输入框，直接开打；手机端避免突兀弹起键盘。
  useEffect(() => {
    if (!status.data?.enabled || typeof window === 'undefined') return;
    if (window.matchMedia('(pointer: fine)').matches) inputRef.current?.focus();
  }, [status.data?.enabled]);

  const rows = conversations.data ?? [];
  // 会话列表回来之后落到第一个；当前这个被归档了也要跟着换
  const [seen, setSeen] = useState<AgentConversation[] | null>(null);
  if (conversations.data && seen !== conversations.data) {
    setSeen(conversations.data);
    if (!conversationId || !rows.some((one) => one.id === conversationId)) {
      setConversationId(rows[0]?.id ?? null);
    }
  }

  const detail = conversation.data;
  const messages = detail?.messages ?? [];
  const activeRun = detail?.runs.find((run) => run.status === 'queued' || run.status === 'running');
  const latestRun = detail?.runs[0] ?? null;
  const busy = send.isPending || create.isPending || Boolean(activeRun);
  // 流式拼出来的回答；run 落库结束、详情重取回来之后由正式的消息气泡接替
  const streamingText = activeRun ? (streams[activeRun.id]?.text ?? '') : '';

  // 新消息进来、流式字往下长都滚到底
  useEffect(() => {
    const node = streamRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages.length, activeRun?.status, streamingText.length]);

  async function submit() {
    const text = draft.trim();
    if (!text || busy) return;
    setError(null);
    try {
      let id = conversationId;
      if (!id) id = (await create.mutateAsync(undefined)).id;
      setConversationId(id);
      await send.mutateAsync({ conversationId: id, message: text });
      setDraft('');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '没发出去，再试一次');
    }
  }

  const runtimeHint = status.data && !status.data.selected.available
    ? `${runtimeLabel(status.data)} · 暂时连不上`
    : runtimeLabel(status.data);

  return (
    <Page
      title="问问小管家"
      subtitle={runtimeHint}
      actions={
        <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          className="h-9 px-3 text-[13px]"
          onClick={() => setSettingsOpen(true)}
        >
          设置
        </Button>
        <SoftLink
          to="/me/assistant/memories"
          className="inline-flex h-9 items-center rounded-full border border-border/75 bg-surface px-3.5 text-[13px] font-medium text-ink transition-colors duration-150 hover:bg-muted/65"
        >
          它记住了什么
        </SoftLink>
        <Button
          className="h-9 px-3 text-[13px]"
          disabled={create.isPending}
          onClick={async () => {
            // 这里不清空草稿：草稿属于输入框，不属于某一次会话
            setError(null);
            const created = await create.mutateAsync(undefined);
            setConversationId(created.id);
          }}
        >
          + 新对话
        </Button>
        </div>
      }
    >
      {/* 方案 B 无框对话流：回答直接落在通透画布上，底部采用悬浮毛玻璃输入胶囊。 */}
      <section className="flex min-h-0 flex-1 flex-col">
        <div ref={streamRef} className="min-h-0 flex-1 overflow-y-auto px-1 pb-4 pt-1 lg:min-h-[320px] lg:pr-3">
          {conversationId && conversation.isError && conversation.data ? (
            <StaleNotice onRetry={() => void conversation.refetch()} />
          ) : null}
          {conversation.isPending && conversationId ? (
            <ListSkeleton rows={3} />
          ) : conversationId && conversation.isError && conversation.data === undefined ? (
            <QueryFailure onRetry={() => void conversation.refetch()} />
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 py-10 text-center">
              <BrandMark size="lg" />
              <p className="text-[17.5px] font-semibold tracking-[-0.015em] text-ink">想了解家里的什么？</p>
              <p className="max-w-[420px] text-[13px] leading-relaxed text-ink-soft">
                可以问安排、库存、片单，也可以让它先拟一条待确认的事项——写库之前一定会先问你。
              </p>
              <div className="mt-1.5 flex max-w-[520px] flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((one) => (
                  <button
                    key={one}
                    type="button"
                    onClick={() => setDraft(one)}
                    className="surface-card rounded-full border border-border/55 bg-surface px-4 py-2 text-[13px] font-medium text-ink transition-[background-color,transform] duration-150 hover:bg-muted/65 active:scale-[.97]"
                  >
                    {one}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {messages.map((message) => (
                <Fragment key={message.id}>
                  <MessageBubble message={message} />
                  {message.role === 'assistant' && message.runId ? (
                    <ToolResultGroup
                      events={(detail?.toolEvents ?? []).filter(
                        (event) => event.runId === message.runId,
                      )}
                    />
                  ) : null}
                </Fragment>
              ))}

              {conversationId
                ? (proposalGroups.data ?? [])
                    .filter((group) => group.conversationId === conversationId)
                    .map((group) => <ProposalGroupCard key={group.id} group={group} />)
                : null}

              {conversationId
                ? detail?.proposals.map((proposal) => (
                    <ProposalCard
                      key={proposal.id}
                      proposal={proposal}
                      conversationId={conversationId}
                    />
                  ))
                : null}

              {activeRun && streamingText ? <StreamingBubble text={streamingText} /> : null}

              {activeRun ? (
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <ToolProgress
                      events={(detail?.toolEvents ?? []).filter(
                        (event) => event.runId === activeRun.id,
                      )}
                      queued={activeRun.status === 'queued'}
                    />
                  </div>
                  <Button
                    variant="outline"
                    className="h-9 shrink-0 px-3 text-[13px] text-danger"
                    disabled={cancel.isPending}
                    onClick={() =>
                      cancel.mutate({ runId: activeRun.id, conversationId: activeRun.conversationId })
                    }
                  >
                    停止
                  </Button>
                </div>
              ) : latestRun && (latestRun.status === 'failed' || latestRun.status === 'cancelled') ? (
                <div aria-live="polite" className="flex items-center gap-2 rounded-card bg-muted/50 px-3.5 py-2.5">
                  <p className="min-w-0 flex-1 text-[13px] text-danger">
                    {latestRun.status === 'cancelled'
                      ? '这次回答已停止。'
                      : (latestRun.errorMessage ?? '回答失败了，你输入的内容还在，可以再发一次。')}
                  </p>
                  {latestRun.retryable && conversationId ? (
                    <Button
                      variant="outline"
                      className="h-8 shrink-0 px-2.5 text-[13px]"
                      disabled={retry.isPending}
                      onClick={() =>
                        retry.mutate({ runId: latestRun.id, conversationId })
                      }
                    >
                      重试
                    </Button>
                  ) : null}
                </div>
              ) : latestRun?.errorCode === 'HERMES_UNAVAILABLE_FALLBACK' ? (
                <p aria-live="polite" className="rounded-card bg-muted/50 px-3.5 py-2.5 text-[13px] text-warm">
                  这次是本地家庭摘要回答的（Hermes 没连上）。
                </p>
              ) : null}
            </div>
          )}
        </div>

        <div className="sticky bottom-[calc(84px+env(safe-area-inset-bottom))] z-10 shrink-0 pt-2 lg:static lg:pt-3">
          {error ? <p className="mb-2 px-2 text-[13px] text-danger">{error}</p> : null}
          <div className="glass-dock flex items-center gap-2 rounded-full p-1.5 pl-4 transition-shadow duration-150 focus-within:ring-2 focus-within:ring-accent/35">
            <input
              ref={inputRef}
              value={draft}
              aria-label="问小管家"
              placeholder="问点什么，比如「今天晚饭吃什么」"
              disabled={!status.data?.enabled}
              className="h-10 min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-ink-soft/65 focus:outline-none disabled:opacity-50"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  void submit();
                }
              }}
            />
            <Button
              className="h-10 shrink-0 px-4 text-[13px] font-semibold"
              disabled={!draft.trim() || busy || !status.data?.enabled}
              aria-label="发送问题"
              onClick={() => void submit()}
            >
              发送
            </Button>
          </div>
          {status.data && !status.data.enabled ? (
            <p className="mt-2 px-2 text-[12px] text-ink-soft">小管家当前没启用，找家庭管理员在设置里打开。</p>
          ) : null}
        </div>
      </section>

      <aside className="flex shrink-0 flex-col lg:w-[280px]">
        <Panel title="最近的对话">
          <QueryFrame query={conversations} skeleton={<ListSkeleton rows={3} />}>
            {rows.length === 0 ? (
            <EmptyState emoji="💬" title="还没有对话" hint="直接在左边问一句就开始了" />
          ) : (
            rows.map((one, index) => (
              <div
                key={one.id}
                className={
                  'flex items-center gap-2 px-4 py-3 transition-colors duration-150 ' +
                  (index ? 'border-t border-border/45 ' : '') +
                  (one.id === conversationId ? 'bg-ink/[0.05]' : 'hover:bg-muted/40')
                }
              >
                <button
                  type="button"
                  onClick={() => setConversationId(one.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="block truncate text-[13px] font-medium">{one.title}</span>
                  <span className="mt-0.5 block text-[12px] text-ink-soft">
                    {when(one.updatedAt)}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`归档对话${one.title}`}
                  disabled={archive.isPending}
                  onClick={() =>
                    archive.mutate(one.id, { onSuccess: () => pushToast('对话已归档', undefined, 'success') })
                  }
                  className="grid size-7 shrink-0 place-items-center rounded-lg text-[13px] text-ink-soft transition-colors duration-150 hover:bg-muted hover:text-danger"
                >
                  ✕
                </button>
              </div>
            ))
          )}
          </QueryFrame>
        </Panel>
      </aside>

      {settingsOpen ? (
        <AssistantSettings
          manager={session?.member.role !== 'member'}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}
    </Page>
  );
}
