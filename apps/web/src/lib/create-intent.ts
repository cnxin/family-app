import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

const NO_KEYS: readonly string[] = [];

/** 读 ?create=1、可选 kind 与第 0 档预填槽位参数，进入新建状态后一并从 URL 抹掉。 */
export function useCreateIntent(
  onOpen: (kind: string | null, params: URLSearchParams) => void,
  extraKeys: readonly string[] = NO_KEYS,
) {
  const [params, setParams] = useSearchParams();
  const signature = params.get('create') === '1' ? params.toString() : null;
  const [consumed, setConsumed] = useState<string | null>(null);
  if (signature && consumed !== signature) {
    setConsumed(signature);
    onOpen(params.get('kind'), params);
  }
  useEffect(() => {
    if (params.get('create') !== '1' && !params.has('kind') && !extraKeys.some((key) => params.has(key))) {
      return;
    }
    const next = new URLSearchParams(params);
    next.delete('create');
    next.delete('kind');
    for (const key of extraKeys) next.delete(key);
    setParams(next, { replace: true });
  }, [extraKeys, params, setParams]);
}
