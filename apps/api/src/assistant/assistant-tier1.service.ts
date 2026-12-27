import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { listModels, ProviderError } from '@family/agent-core';
import type {
  AssistantTier1CheckBody,
  AssistantTier1CheckResult,
  AssistantTier1IntentBody,
  AssistantTier1IntentResult,
} from '@family/contracts';
import { isDateOnly } from '@family/shared';
import { JwtUser } from '../auth/jwt.guard';
import { AgentSetting } from '../entities';
import {
  buildTier1Messages,
  normalizeLocalModelUrl,
  parseTier1ModelReply,
} from './assistant-tier1.parser';

const CHECK_TIMEOUT_MS = 8_000;
const INTENT_TIMEOUT_MS = 4_500;
const LOCAL_API_KEY = 'ollama';

async function readOllamaTags(originRoot: string, signal: AbortSignal): Promise<string[] | null> {
  try {
    const response = await fetch(`${originRoot}/api/tags`, { signal });
    if (!response.ok) return null;
    const body = (await response.json()) as { models?: { name?: unknown }[] };
    if (!Array.isArray(body?.models)) return null;
    const names = body.models
      .map((item) => (typeof item?.name === 'string' ? item.name.trim() : ''))
      .filter(Boolean);
    return [...new Set(names)].sort().slice(0, 200);
  } catch {
    return null;
  }
}

async function callLocalChatCompletion(options: {
  v1BaseUrl: string;
  model: string;
  messages: { role: 'system' | 'user'; content: string }[];
  maxTokens: number;
  signal: AbortSignal;
}): Promise<{ ok: true; content: string } | { ok: false; status?: number; message: string }> {
  try {
    const response = await fetch(`${options.v1BaseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${LOCAL_API_KEY}`,
      },
      body: JSON.stringify({
        model: options.model,
        messages: options.messages,
        temperature: 0,
        max_tokens: options.maxTokens,
        stream: false,
      }),
      signal: options.signal,
    });
    const text = await response.text();
    if (!response.ok) {
      let detail = text.slice(0, 240);
      try {
        const parsed = JSON.parse(text) as { error?: { message?: unknown } | string };
        if (typeof parsed?.error === 'string') detail = parsed.error;
        else if (typeof parsed?.error?.message === 'string') detail = parsed.error.message;
      } catch {
        // 保留原始文本摘要
      }
      return {
        ok: false,
        status: response.status,
        message: detail ? `HTTP ${response.status}：${detail.slice(0, 200)}` : `HTTP ${response.status}`,
      };
    }
    const json = JSON.parse(text) as {
      choices?: { message?: { content?: unknown } }[];
    };
    const content = json?.choices?.[0]?.message?.content;
    return { ok: true, content: typeof content === 'string' ? content : '' };
  } catch (error) {
    if (options.signal.aborted) {
      return { ok: false, message: '请求超时，本地模型响应过慢或未加载' };
    }
    return {
      ok: false,
      message: error instanceof Error ? error.message.slice(0, 200) : '连接本地模型失败',
    };
  }
}

@Injectable()
export class AssistantTier1Service {
  constructor(
    @InjectRepository(AgentSetting)
    private readonly settings: Repository<AgentSetting>,
  ) {}

  async check(body: AssistantTier1CheckBody, user: JwtUser): Promise<AssistantTier1CheckResult> {
    const current = await this.settings.findOneBy({ householdId: user.householdId });
    const rawBaseUrl = (body.baseUrl !== undefined ? body.baseUrl : current?.tier1BaseUrl)?.trim() ?? '';
    if (!rawBaseUrl) throw new BadRequestException('先填好本地模型地址');
    const normalized = normalizeLocalModelUrl(rawBaseUrl);
    if (!normalized) throw new BadRequestException('本地模型地址格式不正确');

    const model = (body.model !== undefined ? body.model : current?.tier1Model)?.trim() ?? '';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
    try {
      let models: string[] = [];
      let reachable = false;
      try {
        const listed = await listModels({
          baseUrl: normalized.v1BaseUrl,
          apiKey: LOCAL_API_KEY,
          signal: controller.signal,
        });
        if (listed.supported) {
          reachable = true;
          models = [...listed.models].slice(0, 200);
        }
      } catch (error) {
        if (controller.signal.aborted) {
          return { ok: false, models: [], modelVerified: false, message: '8 秒内没有响应，请检查地址和防火墙' };
        }
        if (!(error instanceof ProviderError && error.code === 'http')) {
          const ollamaTags = await readOllamaTags(normalized.originRoot, controller.signal);
          if (!ollamaTags) {
            return {
              ok: false,
              models: [],
              modelVerified: false,
              message: '连不上这个本地模型地址，确认 Ollama 已启动并开放局域网访问',
            };
          }
          reachable = true;
          models = ollamaTags;
        }
      }

      if (!reachable) {
        const ollamaTags = await readOllamaTags(normalized.originRoot, controller.signal);
        if (ollamaTags) {
          reachable = true;
          models = ollamaTags;
        }
      }

      if (!model) {
        if (!reachable) {
          return {
            ok: false,
            models: [],
            modelVerified: false,
            message: '这个地址不支持列模型，请填上模型名再测一下',
          };
        }
        return {
          ok: true,
          models,
          modelVerified: false,
          message: models.length
            ? `已连上，发现 ${models.length} 个本地模型`
            : '服务已连上，但还没有可用模型（先在机器上拉取模型）',
        };
      }

      const probe = await callLocalChatCompletion({
        v1BaseUrl: normalized.v1BaseUrl,
        model,
        messages: [{ role: 'user', content: '你好' }],
        maxTokens: 1,
        signal: controller.signal,
      });
      if (!probe.ok) {
        return {
          ok: false,
          models,
          modelVerified: false,
          message:
            probe.status === 404
              ? `服务已连上，但没找到模型「${model}」`
              : `模型「${model}」调用失败：${probe.message}`,
        };
      }
      return { ok: true, models, modelVerified: true, message: null };
    } finally {
      clearTimeout(timer);
    }
  }

  async resolveIntent(body: AssistantTier1IntentBody, user: JwtUser): Promise<AssistantTier1IntentResult> {
    if (!isDateOnly(body.today)) return { matched: false, match: null };
    const current = await this.settings.findOneBy({ householdId: user.householdId });
    if (!current?.tier1Enabled || !current.tier1BaseUrl || !current.tier1Model) {
      return { matched: false, match: null };
    }
    const normalized = normalizeLocalModelUrl(current.tier1BaseUrl);
    if (!normalized) return { matched: false, match: null };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), INTENT_TIMEOUT_MS);
    try {
      const completion = await callLocalChatCompletion({
        v1BaseUrl: normalized.v1BaseUrl,
        model: current.tier1Model,
        messages: buildTier1Messages(body.text, body.today),
        maxTokens: 180,
        signal: controller.signal,
      });
      if (!completion.ok || !completion.content) return { matched: false, match: null };
      const match = parseTier1ModelReply(completion.content, body.today);
      return match ? { matched: true, match } : { matched: false, match: null };
    } catch {
      return { matched: false, match: null };
    } finally {
      clearTimeout(timer);
    }
  }
}
