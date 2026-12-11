import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AcceptAllMenuShareResponse,
  CreateMenuShareBody,
  CreatedMenuShare,
  MenuShareOverview,
  MenuShareRequestView,
  PublicMenuShareRequest,
  PublicMenuShareView,
  ReviewMenuShareRequestBody,
  SubmitMenuShareRequestsBody,
} from '@family/contracts';
import { api } from '../api';
import { newId } from '../ids';
import { invalidateAttention } from './attention';

const CLIENT_TOKEN_KEY = 'family:menu-share-client-token';
const GUEST_NAME_KEY = 'family:menu-share-guest-name';
let memoryClientToken: string | null = null;

export function getMenuShareClientToken(): string {
  try {
    const saved = window.localStorage.getItem(CLIENT_TOKEN_KEY);
    if (saved && saved.length >= 8) return saved;
    const generated = newId();
    window.localStorage.setItem(CLIENT_TOKEN_KEY, generated);
    return generated;
  } catch {
    if (!memoryClientToken) memoryClientToken = newId();
    return memoryClientToken;
  }
}

export function readSavedShareGuestName(): string {
  try {
    return window.localStorage.getItem(GUEST_NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function writeSavedShareGuestName(name: string) {
  try {
    window.localStorage.setItem(GUEST_NAME_KEY, name);
  } catch {
    // 隐私模式无法落盘时忽略
  }
}

function publicApi<T>(path: string, options: { method?: string; body?: unknown } = {}) {
  return api<T>(path, { ...options, auth: false });
}

function invalidateFamilyMenuQueries(client: ReturnType<typeof useQueryClient>, date: string) {
  void client.invalidateQueries({ queryKey: ['menu-shares', date] });
  void client.invalidateQueries({ queryKey: ['menu', date] });
  void client.invalidateQueries({ queryKey: ['menus-of-date', date] });
  void client.invalidateQueries({ queryKey: ['menu-dates'] });
  void client.invalidateQueries({ queryKey: ['menu-events'] });
  void invalidateAttention(client);
}

export function useMenuShares(date: string) {
  return useQuery({
    queryKey: ['menu-shares', date],
    queryFn: () => api<MenuShareOverview>(`/menus/shares?date=${date}`),
    enabled: Boolean(date),
  });
}

export function useCreateMenuShare(date: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateMenuShareBody) =>
      api<CreatedMenuShare>('/menus/shares', { method: 'POST', body }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['menu-shares', date] }),
  });
}

export function useRevokeMenuShare(date: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<{ id: string; revoked: true }>(`/menus/shares/${id}`, { method: 'DELETE' }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['menu-shares', date] }),
  });
}

export function useReviewMenuShareRequest(date: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; action: ReviewMenuShareRequestBody['action'] }) =>
      api<MenuShareRequestView>(`/menu-share-requests/${input.id}/review`, {
        method: 'POST',
        body: { action: input.action },
      }),
    onSuccess: () => invalidateFamilyMenuQueries(client, date),
  });
}

export function useAcceptAllMenuShareRequests(date: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (shareId: string) =>
      api<AcceptAllMenuShareResponse>(`/menus/shares/${shareId}/accept-all`, { method: 'POST' }),
    onSuccess: () => invalidateFamilyMenuQueries(client, date),
  });
}

export function usePublicMenuShare(token: string | undefined, clientToken: string) {
  return useQuery({
    queryKey: ['public-menu-share', token, clientToken],
    queryFn: () =>
      publicApi<PublicMenuShareView>(
        `/menu-shares/${encodeURIComponent(token!)}?clientToken=${encodeURIComponent(clientToken)}`,
      ),
    enabled: Boolean(token) && Boolean(clientToken),
    retry: false,
  });
}

export function useSubmitPublicMenuShare(token: string | undefined, clientToken: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: Omit<SubmitMenuShareRequestsBody, 'clientToken'>) =>
      publicApi<PublicMenuShareRequest[]>(`/menu-shares/${encodeURIComponent(token!)}/requests`, {
        method: 'POST',
        body: { ...body, clientToken },
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['public-menu-share', token, clientToken] });
    },
  });
}

export function useWithdrawPublicMenuShare(token: string | undefined, clientToken: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (requestId: string) =>
      publicApi<{ id: string; withdrawn: true }>(
        `/menu-shares/${encodeURIComponent(token!)}/requests/${encodeURIComponent(requestId)}?clientToken=${encodeURIComponent(clientToken)}`,
        { method: 'DELETE' },
      ),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['public-menu-share', token, clientToken] });
    },
  });
}
