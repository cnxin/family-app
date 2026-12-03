// OpenAI 兼容 chat/completions 的 ModelProvider：POST {baseUrl}/chat/completions，stream=true，
// 自己解析 SSE、按 index 拼 tool_calls 分片、归一 finish_reason。
// 各家「兼容」实现的已知差异集中在 providerQuirks，不在解析代码里散落 if。
import { ProviderError, isAbortError } from './errors';
import type {
  FinishReason,
  ModelEvent,
  ModelImage,
  ModelMessage,
  ModelProvider,
  ModelRequest,
  ModelToolCall,
  ModelToolChoice,
} from './types';

export interface ProviderQuirks {
  readonly label: string;
  /** 预填的 baseUrl 与推荐模型（J4.3 设置页的下拉用）。 */
  readonly defaultBaseUrl?: string;
  readonly recommendedModel?: string;
  /** 服务商旗下是否有支持 user 消息 image_url 块的模型；具体模型能否看图由 supportsVisionModel 进一步判定。 */
  readonly images: boolean;
  /** 是否支持 tool_choice: 'required'；不支持时降级成 'auto'。 */
  readonly toolChoiceRequired: boolean;
  /** 是否发 stream_options.include_usage（流式时要 token 用量）。 */
  readonly streamUsage: boolean;
  /** max_tokens 的上限；请求超过时按上限发。 */
  readonly maxTokensCap?: number;
  /** 原样并进请求体的额外字段。 */
  readonly extraBody?: Readonly<Record<string, unknown>>;
  /** 已知差异的文字说明（给人看，解析代码已经兼容）。 */
  readonly notes: readonly string[];
}

/**
 * 已知差异表。DeepSeek、通义千问、智谱、Kimi 据各家公开文档整理，
 * J4.0 的回放用例目前是手写的模拟录制，拿到 King 的测试 key 后用真实录制核对并更新。
 */
export const providerQuirks = {
  generic: {
    label: 'OpenAI 兼容（自定义）',
    images: true,
    toolChoiceRequired: true,
    streamUsage: true,
    notes: ['按 OpenAI chat/completions 的流式格式处理；服务商不认 stream_options 时会返回 400，届时在这里加一条。'],
  },
  deepseek: {
    label: 'DeepSeek',
    defaultBaseUrl: 'https://api.deepseek.com',
    recommendedModel: 'deepseek-chat',
    images: true,
    toolChoiceRequired: true,
    streamUsage: true,
    maxTokensCap: 8_192,
    notes: [
      'deepseek-flash 支持多模态 image_url 与工具调用；传统 deepseek-chat / deepseek-reasoner 仅支持纯文本（由 supportsVisionModel 判定，纯文本模型带图直接报 images_unsupported）。',
      '流式 tool_calls 每片都带 index；首片带 id、name，后续片只有 arguments 增量。',
      'finish_reason 多一个 insufficient_system_resource（服务端资源不足中断），归为 other。',
      'deepseek-reasoner 的思考过程在 delta.reasoning_content，不当正文输出，也不回传。',
      'deepseek-chat 单次输出上限 8K token，max_tokens 超过按 8192 发。',
    ],
  },
  qwen: {
    label: '通义千问（百炼）',
    defaultBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    recommendedModel: 'qwen-plus',
    images: true,
    toolChoiceRequired: false,
    streamUsage: true,
    notes: [
      '流式 tool_calls 的后续分片 id 是空字符串、function.name 可能为 null：只在非空时采用，不覆盖首片的值。',
      '开 include_usage 时 usage 在最后单独一片，choices 是空数组。',
      'tool_choice 只认 auto / none / 指定函数，不认 required，降级成 auto。',
      '图片只有 qwen-vl 系列认，纯文本模型带图会返回 400（原文随 ProviderError 带出）。',
      'Qwen3 开源模型默认开思考，思考内容在 delta.reasoning_content，不当正文输出。',
    ],
  },
  zhipu: {
    label: '智谱',
    defaultBaseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    recommendedModel: 'glm-4-plus',
    images: true,
    toolChoiceRequired: false,
    streamUsage: false,
    notes: [
      'tool_choice 只认 auto，required 降级成 auto。',
      '流式最后一片自带 usage，不发 stream_options。',
      'finish_reason 多一个 sensitive（内容审核拦下），归为 content_filter。',
      '图片只有 glm-4v 系列认。以上据公开文档整理，未经真实录制核对。',
    ],
  },
  kimi: {
    label: 'Kimi（月之暗面）',
    defaultBaseUrl: 'https://api.moonshot.cn/v1',
    recommendedModel: 'moonshot-v1-8k',
    images: true,
    toolChoiceRequired: false,
    streamUsage: false,
    notes: [
      'tool_choice 不认 required，降级成 auto。',
      '流式的 usage 放在最后一片的 choices[0].usage 里（不在顶层），解析时两处都认。',
      '图片只有 *-vision-preview 模型认。以上据公开文档整理，未经真实录制核对。',
    ],
  },
} as const satisfies Record<string, ProviderQuirks>;

export type ProviderQuirksKey = keyof typeof providerQuirks;

export function quirksFor(key: string | undefined): ProviderQuirks {
  return key && key in providerQuirks
    ? providerQuirks[key as ProviderQuirksKey]
    : providerQuirks.generic;
}

const VISION_MODEL_EXAMPLES: Readonly<Record<Exclude<ProviderQuirksKey, 'generic'>, string>> = {
  deepseek: 'deepseek-flash',
  qwen: 'qwen-vl-max',
  zhipu: 'glm-4v-plus',
  kimi: 'kimi-k2.5',
};

/**
 * 按「服务商 + 模型名」精准判断模型是否接受 user 消息里的 image_url 多模态输入：
 * - deepseek：deepseek-flash 或含 vl / vision / flash 返回 true；deepseek-chat / deepseek-reasoner / deepseek-coder 等纯文本返回 false。
 * - qwen：含 vl / omni / vision / qvq（如 qwen-vl-max、qwen3-vl-plus）返回 true；qwen-plus / qwen-turbo / qwen-max / qwen-long 等纯文本返回 false。
 * - zhipu：含 4v / 4.5v 等视觉系列或 vl / vision（如 glm-4v-plus、glm-4.5v）返回 true；glm-4-plus / glm-4-air / glm-4-flash 等纯文本返回 false。
 * - kimi：含 vision / vl / k2.5 返回 true；传统 moonshot-v1-8k/32k/128k 纯文本返回 false。
 * - generic（custom 或未知服务商）：默认返回 true（兼容自建或第三方多模态模型）。
 */
export function supportsVisionModel(quirksKey: string | undefined, model: string): boolean {
  const normalized = model.trim().toLowerCase();
  if (!normalized) return false;
  switch (quirksKey) {
    case 'deepseek':
      return normalized.includes('flash') || normalized.includes('vl') || normalized.includes('vision');
    case 'qwen':
      return (
        normalized.includes('vl') ||
        normalized.includes('omni') ||
        normalized.includes('vision') ||
        normalized.includes('qvq')
      );
    case 'zhipu':
      return (
        /\d+(?:\.\d+)?v(?:$|[-_/.])/.test(normalized) ||
        normalized.includes('vl') ||
        normalized.includes('vision')
      );
    case 'kimi':
      return normalized.includes('vision') || normalized.includes('vl') || normalized.includes('k2.5');
    default:
      return quirksFor(quirksKey).images;
  }
}

export interface OpenAICompatibleOptions {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly model: string;
  readonly extraHeaders?: Readonly<Record<string, string>>;
  /** providerQuirks 的 key 或一张自定义差异表；缺省按 generic。 */
  readonly quirks?: ProviderQuirksKey | ProviderQuirks;
  /** 替换全局 fetch（回放、录制用）。 */
  readonly fetch?: typeof fetch;
}

export class OpenAICompatibleProvider implements ModelProvider {
  private readonly quirks: ProviderQuirks;

  constructor(private readonly options: OpenAICompatibleOptions) {
    this.quirks =
      typeof options.quirks === 'object' ? options.quirks : quirksFor(options.quirks);
  }

  /** 实际发出的请求体（不含 key）；回放与录制也靠它比对。 */
  buildBody(request: ModelRequest): Record<string, unknown> {
    const quirks = this.quirks;
    const quirksKey = typeof this.options.quirks === 'string' ? this.options.quirks : undefined;
    if (
      request.messages.some((m) => m.role === 'user' && m.images?.length) &&
      (!quirks.images || !supportsVisionModel(quirksKey, this.options.model))
    ) {
      const example =
        quirksKey && quirksKey in VISION_MODEL_EXAMPLES
          ? VISION_MODEL_EXAMPLES[quirksKey as keyof typeof VISION_MODEL_EXAMPLES]
          : undefined;
      const suffix = example ? `（如 ${example}）` : '';
      throw new ProviderError(
        'images_unsupported',
        this.options.model.trim()
          ? `当前模型 ${this.options.model} 不支持图片输入，请换用支持看图的模型${suffix}`
          : `${quirks.label} 不支持图片输入`,
      );
    }
    const body: Record<string, unknown> = {
      model: this.options.model,
      messages: request.messages.map(encodeMessage),
      stream: true,
    };
    if (quirks.streamUsage) body.stream_options = { include_usage: true };
    if (request.tools?.length) {
      body.tools = request.tools.map((tool) => ({
        type: 'function',
        function: { name: tool.name, description: tool.description, parameters: tool.parameters },
      }));
      if (request.toolChoice) body.tool_choice = encodeToolChoice(request.toolChoice, quirks);
    }
    if (request.maxTokens !== undefined) {
      body.max_tokens =
        quirks.maxTokensCap !== undefined
          ? Math.min(request.maxTokens, quirks.maxTokensCap)
          : request.maxTokens;
    }
    return quirks.extraBody ? { ...body, ...quirks.extraBody } : body;
  }

  async *chat(request: ModelRequest): AsyncGenerator<ModelEvent> {
    const { signal } = request;
    const body = this.buildBody(request);
    if (signal?.aborted) throw aborted(signal);
    const url = `${this.options.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const doFetch = this.options.fetch ?? fetch;
    let response: Response;
    try {
      response = await doFetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          Authorization: `Bearer ${this.options.apiKey}`,
          ...this.options.extraHeaders,
        },
        body: JSON.stringify(body),
        signal,
      });
    } catch (error) {
      if (signal?.aborted || isAbortError(error)) throw aborted(signal, error);
      throw new ProviderError('network', `连不上模型服务：${messageOf(error)}`, { cause: error });
    }
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new ProviderError('http', `模型服务返回 ${response.status}`, {
        status: response.status,
        body: this.hideKey(text),
      });
    }
    if (!response.body) throw new ProviderError('bad_stream', '模型服务没有返回响应体');

    const assembler = new ChunkAssembler();
    try {
      for await (const data of readSse(response.body)) {
        if (signal?.aborted) throw aborted(signal);
        if (data === '[DONE]') break;
        for (const chunk of parseChunks(data)) yield* assembler.push(chunk, this.hideKey.bind(this));
      }
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      if (signal?.aborted || isAbortError(error)) throw aborted(signal, error);
      throw new ProviderError('bad_stream', `读取模型流失败：${messageOf(error)}`, { cause: error });
    }
    yield* assembler.finish();
  }

  private hideKey(text: string): string {
    const key = this.options.apiKey;
    return key ? text.split(key).join('***') : text;
  }

  /** 列模型：见 listModels（不用模型名）。 */
  listModels(signal?: AbortSignal): Promise<ModelList> {
    const { baseUrl, apiKey, extraHeaders, fetch: doFetch } = this.options;
    return listModels({ baseUrl, apiKey, extraHeaders, fetch: doFetch, signal });
  }
}

export interface ListModelsOptions {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly extraHeaders?: Readonly<Record<string, string>>;
  readonly fetch?: typeof fetch;
  readonly signal?: AbortSignal;
}

/** 列模型的结果：服务商没实现 /models 时 supported = false（不是错，设置页让人手填）。 */
export type ModelList =
  | { readonly supported: true; readonly models: readonly string[] }
  | { readonly supported: false; readonly status?: number };

/** 最多返回这么多个模型 id。 */
export const MODEL_LIST_LIMIT = 500;

/** 这些状态码说明服务商没有 /models 这个接口。 */
const MODELS_UNSUPPORTED_STATUS = new Set([404, 405, 501]);

/**
 * GET {baseUrl}/models（OpenAI 兼容的列模型，J4.7 设置页「获取列表」用）。不需要模型名。
 * - 服务商没实现（404 / 405 / 501、不是 JSON、没有 data 数组）→ { supported: false }；
 * - 鉴权失败等其余非 2xx 抛 ProviderError('http')（服务商原文里的 key 打码）；网络错、取消同 chat；
 * - models 取 data[].id（字符串），去重、按字母排序，最多 MODEL_LIST_LIMIT 个。
 */
export async function listModels(options: ListModelsOptions): Promise<ModelList> {
  const { signal } = options;
  if (signal?.aborted) throw aborted(signal);
  const url = `${options.baseUrl.replace(/\/+$/, '')}/models`;
  const hide = (text: string) => (options.apiKey ? text.split(options.apiKey).join('***') : text);
  let response: Response;
  try {
    response = await (options.fetch ?? fetch)(url, {
      method: 'GET',
      headers: { Accept: 'application/json', Authorization: `Bearer ${options.apiKey}`, ...options.extraHeaders },
      signal,
    });
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) throw aborted(signal, error);
    throw new ProviderError('network', `连不上模型服务：${messageOf(error)}`, { cause: error });
  }
  if (MODELS_UNSUPPORTED_STATUS.has(response.status)) return { supported: false, status: response.status };
  const text = await response.text().catch(() => '');
  if (!response.ok) {
    throw new ProviderError('http', `模型服务返回 ${response.status}`, { status: response.status, body: hide(text) });
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { supported: false, status: response.status };
  }
  const data = isRecord(parsed) ? parsed.data : undefined;
  if (!Array.isArray(data)) return { supported: false, status: response.status };
  const ids = new Set<string>();
  for (const entry of data) {
    const id = isRecord(entry) ? entry.id : undefined;
    if (typeof id === 'string' && id.trim()) ids.add(id.trim());
  }
  return { supported: true, models: [...ids].sort((a, b) => a.localeCompare(b, 'en')).slice(0, MODEL_LIST_LIMIT) };
}

function encodeMessage(message: ModelMessage): Record<string, unknown> {
  switch (message.role) {
    case 'system':
      return { role: 'system', content: message.content };
    case 'user':
      if (!message.images?.length) return { role: 'user', content: message.content };
      return {
        role: 'user',
        content: [
          ...(message.content ? [{ type: 'text', text: message.content }] : []),
          ...message.images.map((image) => ({ type: 'image_url', image_url: { url: imageUrl(image) } })),
        ],
      };
    case 'assistant':
      return {
        role: 'assistant',
        content: message.content ?? '',
        ...(message.toolCalls?.length
          ? {
              tool_calls: message.toolCalls.map((call) => ({
                id: call.id,
                type: 'function',
                function: { name: call.name, arguments: call.arguments },
              })),
            }
          : {}),
      };
    case 'tool':
      return { role: 'tool', tool_call_id: message.toolCallId, content: message.content };
  }
}

function imageUrl(image: ModelImage): string {
  return 'base64' in image ? `data:${image.mime};base64,${image.base64}` : image.url;
}

function encodeToolChoice(choice: ModelToolChoice, quirks: ProviderQuirks): unknown {
  if (typeof choice === 'object') return { type: 'function', function: { name: choice.name } };
  if (choice === 'required' && !quirks.toolChoiceRequired) return 'auto';
  return choice;
}

/** 按 SSE 规范切事件，返回每个事件的 data（多行 data 用 \n 连接）；注释行与其它字段忽略。 */
async function* readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let data: string[] = [];
  const takeLine = function* (line: string): Generator<string> {
    if (line.endsWith('\r')) line = line.slice(0, -1);
    if (line === '') {
      if (data.length) yield data.join('\n');
      data = [];
      return;
    }
    if (line.startsWith(':')) return;
    const colon = line.indexOf(':');
    const field = colon < 0 ? line : line.slice(0, colon);
    let value = colon < 0 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'data') data.push(value);
  };
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline: number;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        yield* takeLine(line);
      }
    }
    buffer += decoder.decode();
    if (buffer) yield* takeLine(buffer);
    if (data.length) yield data.join('\n');
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

/** 一个 data 通常是一个 JSON；个别实现不空行分隔、多行 data 连在一起时逐行再试一次。 */
function parseChunks(data: string): unknown[] {
  try {
    return [JSON.parse(data)];
  } catch (error) {
    const lines = data.split('\n').filter(Boolean);
    if (lines.length > 1) {
      try {
        return lines.map((line) => JSON.parse(line) as unknown);
      } catch {
        // 落到下面统一报错
      }
    }
    throw new ProviderError('bad_stream', `模型流里有一段不是 JSON：${data.slice(0, 200)}`, {
      cause: error,
    });
  }
}

interface PendingToolCall {
  id: string;
  name: string;
  arguments: string;
}

/** 把一片片 chunk 拼成 ModelEvent：正文增量直接发；tool_calls 按 index 拼完整后在流结束时一次发出。 */
class ChunkAssembler {
  private readonly calls = new Map<number, PendingToolCall>();
  private lastIndex: number | undefined;
  private rawFinish: string | undefined;
  private usage: { inputTokens: number; outputTokens: number } | undefined;

  *push(chunk: unknown, hideKey: (text: string) => string): Generator<ModelEvent> {
    if (!isRecord(chunk)) return;
    if (isRecord(chunk.error)) {
      const message = typeof chunk.error.message === 'string' ? chunk.error.message : '未知错误';
      throw new ProviderError('bad_stream', `模型服务在流里报错：${message}`, {
        body: hideKey(JSON.stringify(chunk.error)),
      });
    }
    if (isRecord(chunk.usage)) {
      this.usage = {
        inputTokens: numberOr0(chunk.usage.prompt_tokens),
        outputTokens: numberOr0(chunk.usage.completion_tokens),
      };
    }
    const choice = Array.isArray(chunk.choices) ? chunk.choices[0] : undefined;
    if (!isRecord(choice)) return;
    // 个别实现（Kimi）把 usage 放在 choice 里
    if (isRecord(choice.usage)) {
      this.usage = {
        inputTokens: numberOr0(choice.usage.prompt_tokens),
        outputTokens: numberOr0(choice.usage.completion_tokens),
      };
    }
    const delta = isRecord(choice.delta) ? choice.delta : {};
    if (typeof delta.content === 'string' && delta.content) {
      yield { type: 'text_delta', text: delta.content };
    }
    if (Array.isArray(delta.tool_calls)) {
      for (const part of delta.tool_calls) if (isRecord(part)) this.mergeToolCall(part);
    }
    if (isRecord(delta.function_call)) this.mergeToolCall({ index: 0, function: delta.function_call });
    if (typeof choice.finish_reason === 'string' && choice.finish_reason) {
      this.rawFinish = choice.finish_reason;
    }
  }

  *finish(): Generator<ModelEvent> {
    if (this.rawFinish === undefined) {
      throw new ProviderError('bad_stream', '模型流在给出 finish_reason 之前就断了');
    }
    const indexes = [...this.calls.keys()].sort((a, b) => a - b);
    for (const index of indexes) {
      const pending = this.calls.get(index)!;
      if (!pending.name) throw new ProviderError('bad_stream', `第 ${index} 个工具调用没有名字`);
      const call: ModelToolCall = {
        id: pending.id || `call_${index}`,
        name: pending.name,
        arguments: pending.arguments,
      };
      yield { type: 'tool_call', call };
    }
    if (this.usage) yield { type: 'usage', ...this.usage };
    yield {
      type: 'done',
      finishReason: mapFinishReason(this.rawFinish, indexes.length > 0),
      rawFinishReason: this.rawFinish,
    };
  }

  private mergeToolCall(part: Record<string, unknown>): void {
    const id = typeof part.id === 'string' ? part.id : '';
    let index: number;
    if (typeof part.index === 'number') index = part.index;
    else if (id && ![...this.calls.values()].some((call) => call.id === id)) index = this.calls.size;
    else index = this.lastIndex ?? 0;
    this.lastIndex = index;
    let pending = this.calls.get(index);
    if (!pending) {
      pending = { id: '', name: '', arguments: '' };
      this.calls.set(index, pending);
    }
    if (id && !pending.id) pending.id = id;
    const fn = isRecord(part.function) ? part.function : {};
    if (typeof fn.name === 'string' && fn.name && !pending.name) pending.name = fn.name;
    if (typeof fn.arguments === 'string') pending.arguments += fn.arguments;
  }
}

function mapFinishReason(raw: string, hasToolCalls: boolean): FinishReason {
  switch (raw) {
    case 'tool_calls':
    case 'function_call':
      return 'tool_calls';
    case 'stop':
      // 个别实现带了工具调用却报 stop
      return hasToolCalls ? 'tool_calls' : 'stop';
    case 'length':
      return 'length';
    case 'content_filter':
    case 'sensitive':
      return 'content_filter';
    default:
      return 'other';
  }
}

function aborted(signal: AbortSignal | undefined, cause?: unknown): ProviderError {
  return new ProviderError('aborted', '请求已取消', { cause: cause ?? signal?.reason });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numberOr0(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function messageOf(error: unknown): string {
  if (error instanceof Error) {
    const cause = (error as { cause?: unknown }).cause;
    return cause instanceof Error ? `${error.message}（${cause.message}）` : error.message;
  }
  return String(error);
}
