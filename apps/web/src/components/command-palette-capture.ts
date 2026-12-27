import { useCallback, useEffect, useRef } from 'react';
import type { AssistantUtteranceChosenKind } from '@family/contracts';
import { newId } from '../lib/ids';
import { recordUtterance } from '../lib/queries';

export type PaletteOpenSource = 'command_palette' | 'today_search';

/**
 * 一次打开 = 一次会话（J2 原话落表，docs/architecture.md §2.3 & §8.8）：只在这次输入结束时记一条，不记每次按键。
 * clientId 打开时生成，同一次会话再交也落同一条；source 区分 ⌘K / 家里页（command_palette）与今天页搜索条（today_search）。
 */
interface CaptureSession {
  clientId: string;
  source: PaletteOpenSource;
  lastText: string;
  done: boolean;
}

export interface PaletteMatchedIntent {
  tier: 0 | 1;
  intentId: string;
  confidence: number;
}

export function usePaletteCapture(options: {
  allowed: boolean;
  matched: PaletteMatchedIntent | null;
}) {
  const capture = useRef<CaptureSession | null>(null);
  const latest = useRef<{
    query: string;
    candidates: number;
    allowed: boolean;
    matched: PaletteMatchedIntent | null;
  }>({ query: '', candidates: 0, allowed: false, matched: null });

  useEffect(() => {
    latest.current.allowed = options.allowed;
  }, [options.allowed]);

  useEffect(() => {
    latest.current.matched = options.matched;
  }, [options.matched]);

  const setCandidates = useCallback((count: number) => {
    latest.current.candidates = count;
  }, []);

  const trackInput = useCallback((value: string) => {
    latest.current.query = value;
    if (capture.current && value.trim()) capture.current.lastText = value.trim();
  }, []);

  const startCapture = useCallback((source: PaletteOpenSource = 'command_palette') => {
    latest.current.query = '';
    capture.current = { clientId: newId(), source, lastText: '', done: false };
  }, []);

  const hasOpenCapture = useCallback(() => Boolean(capture.current && !capture.current.done), []);

  const finishCapture = useCallback((chosen?: { kind: AssistantUtteranceChosenKind; id: string }) => {
    const session = capture.current;
    if (!session || session.done) return;
    session.done = true;
    if (!latest.current.allowed) return;
    const text = latest.current.query.trim();
    const hit = latest.current.matched;
    const tierMeta = hit
      ? {
          tier: hit.tier,
          intentId: hit.intentId,
          confidence: hit.confidence,
          ...(chosen && chosen.kind === 'action' && chosen.id !== hit.intentId ? { correctedIntentId: chosen.id } : {}),
        }
      : {};
    if (chosen) {
      if (text) {
        recordUtterance({
          clientId: session.clientId,
          text,
          source: session.source,
          outcome: 'navigated',
          chosenKind: chosen.kind,
          chosenId: chosen.id,
          ...tierMeta,
        });
      }
      return;
    }
    if (text) {
      recordUtterance({
        clientId: session.clientId,
        text,
        source: session.source,
        outcome: latest.current.candidates > 0 ? 'candidates' : 'no_match',
        ...tierMeta,
      });
    } else if (session.lastText.length >= 2) {
      recordUtterance({ clientId: session.clientId, text: session.lastText, source: session.source, outcome: 'dismissed' });
    }
  }, []);

  return { startCapture, finishCapture, hasOpenCapture, trackInput, setCandidates };
}
