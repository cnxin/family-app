import { useEffect, useState } from 'react';
import { useCreateIntent } from '../lib/create-intent';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { TravelPlan } from '@family/contracts';
import { travelDateRange, travelStatusLabel, useTravelPlans } from '../lib/queries';
import { PlanForm } from '../components/travel-forms';
import { TemplatesPanel } from '../components/travel-templates';
import { NavIcon } from '../components/nav-icon';
import { SoftLink } from '../components/soft-link';
import { QueryFrame } from '../components/query-state';
import { ListSkeleton } from '../components/skeleton';
import { Button, EmptyState, Page, Panel, Segmented } from '../components/ui';

type Status = 'active' | 'completed' | 'cancelled' | 'archived';
type View = 'plans' | 'templates';

const NO_PLANS: TravelPlan[] = [];

export function TravelPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const viewParam = params.get('view') === 'templates' ? 'templates' : null;
  const [view, setView] = useState<View>(() => viewParam ?? 'plans');
  const [consumedView, setConsumedView] = useState<string | null>(viewParam);
  if (viewParam && consumedView !== viewParam) {
    setConsumedView(viewParam);
    setView('templates');
  }
  const [status, setStatus] = useState<Status>('active');
  const [composing, setComposing] = useState(false);
  const [composingTemplate, setComposingTemplate] = useState(false);
  useCreateIntent(() => setComposing(true));

  const list = useTravelPlans(status);
  const rows = list.data ?? NO_PLANS;

  // 日历和活动流给的是 /travel?planId=…，搬过来直接转到详情页；?view=templates 打开打包模板分段后清参
  const wanted = params.get('planId');
  useEffect(() => {
    if (wanted) {
      navigate(`/life/travel/${wanted}`, { replace: true });
      return;
    }
    if (!params.has('view')) return;
    const next = new URLSearchParams(params);
    next.delete('view');
    setParams(next, { replace: true });
  }, [navigate, params, setParams, wanted]);

  return (
    <Page
      title="家庭出行"
      subtitle="行程、打包清单和家里的分工"
      actions={
        view === 'plans' ? (
          <Button className="h-9 rounded-full px-3.5 text-[13px]" onClick={() => setComposing(true)}>
            + 新建行程
          </Button>
        ) : (
          <Button className="h-9 rounded-full px-3.5 text-[13px]" onClick={() => setComposingTemplate(true)}>
            + 新建模板
          </Button>
        )
      }
      toolbar={
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            value={view}
            onChange={setView}
            options={[
              { value: 'plans' as const, label: '行程' },
              { value: 'templates' as const, label: '打包模板' },
            ]}
          />
          {view === 'plans' ? (
            <Segmented
              value={status}
              onChange={setStatus}
              options={[
                { value: 'active' as const, label: '计划中' },
                { value: 'completed' as const, label: '已完成' },
                { value: 'cancelled' as const, label: '已取消' },
                { value: 'archived' as const, label: '已归档' },
              ]}
            />
          ) : null}
        </div>
      }
    >
      {view === 'templates' ? (
        <TemplatesPanel
          creating={composingTemplate}
          onCloseCreate={() => setComposingTemplate(false)}
        />
      ) : (
      <Panel className="bg-muted/20 p-3.5">
        <QueryFrame query={list} skeleton={<ListSkeleton rows={3} />}>
          {rows.length === 0 ? (
          <EmptyState
            emoji="✈️"
            title={status === 'active' ? '还没有要出门的安排' : '这一类里没有行程'}
            hint="新建一个行程，出发前要带什么、谁负责，都记在一起"
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((plan) => {
              const done = plan.counts.total
                ? Math.round((plan.counts.completed / plan.counts.total) * 100)
                : 0;
              return (
                <SoftLink
                  key={plan.id}
                  to={`/life/travel/${plan.id}`}
                  className="surface-card group flex flex-col rounded-card border border-border bg-surface p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/35"
                >
                  <div className="flex items-start gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl tint-sky">
                      <NavIcon name="travel" size={19} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-2">
                        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold tracking-[-0.01em] group-hover:text-accent">
                          {plan.title}
                        </span>
                        <span
                          className={
                            'shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ' +
                            (plan.archivedAt || plan.status === 'cancelled'
                              ? 'bg-muted text-ink-soft'
                              : plan.status === 'completed'
                                ? 'bg-accent-soft text-accent'
                                : 'bg-warm-soft text-warm')
                          }
                        >
                          {travelStatusLabel(plan)}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[12px] text-ink-soft">
                        {travelDateRange(plan.startDate, plan.endDate)}
                        {plan.destination ? ` · ${plan.destination}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3.5 flex items-center gap-2.5 border-t border-border/70 pt-3">
                    <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-accent transition-[width] duration-500"
                        style={{ width: `${done}%` }}
                      />
                    </div>
                    <span className="shrink-0 text-[12px] font-medium tabular-nums text-ink-soft">
                      {plan.counts.completed}/{plan.counts.total}
                    </span>
                  </div>
                </SoftLink>
              );
            })}
          </div>
        )}
        </QueryFrame>
      </Panel>
      )}

      {composing ? (
        <PlanForm
          editing={null}
          onSaved={(plan) => {
            setComposing(false);
            navigate(`/life/travel/${plan.id}`);
          }}
          onClose={() => setComposing(false)}
        />
      ) : null}
    </Page>
  );
}
