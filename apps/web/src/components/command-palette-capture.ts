import { useCallback, useEffect, useRef } from 'react';
import type { AssistantUtteranceChosenKind } from '@family/contracts';
import { newId } from '../lib/ids';
import { recordUtterance } from '../lib/queries';

/**
 * 一次打开 = 一次会话（J2 原话落表，docs/architecture.md §2.3）：只在这次输入结束时记一条，不记每次按键。
 * clientId 打开时生成，同一次会话再交也落同一条；J3/J5 起一并带上命中的档位、意图、置信度与纠偏动作。
 */
interface CaptureSession {
  clientId: string;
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

  const startCapture = useCallback(() => {
    latest.current.query = '';
    capture.current = { clientId: newId(), lastText: '', done: false };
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
          source: 'command_palette',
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
        source: 'command_palette',
        outcome: latest.current.candidates > 0 ? 'candidates' : 'no_match',
        ...tierMeta,
      });
    } else if (session.lastText.length >= 2) {
      recordUtterance({ clientId: session.clientId, text: session.lastText, source: 'command_palette', outcome: 'dismissed' });
    }
  }, []);

  return { startCapture, finishCapture, hasOpenCapture, trackInput, setCandidates };
}
