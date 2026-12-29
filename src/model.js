import { LlmError, resolveRetryPolicy } from '@deepseek-ai/dsh-llm'
import { PiAiAdapter } from '@deepseek-ai/dsh-llm-pi-ai'
import { minimaxProvider } from '@earendil-works/pi-ai/providers/minimax'

const id = 'moonrail-minimax'
const name = 'Moonrail for MiniMax'
const endpoints = new Map([
  ['cn', 'https://api.minimax.cn/anthropic'],
  ['global', 'https://api.minimax.io/anthropic'],
])

// Anthropic uses x-api-key, which fetch may forward across redirects.
const subscriptionFetch = (input, init) => fetch(input, { ...init, redirect: 'error' })

// The rc.1/rc.2 catalogs predate both models. Keep the host Anthropic transport
// and supply the M Plan catalog without inheriting metered pricing or env auth.
const models = ['MiniMax-M4', 'MiniMax-M3.1-Flash'].map(model => ({
  id: model, name: model, type: 'chat', provider: id, api: 'anthropic-messages',
  baseUrl: endpoints.get('cn'), input: ['text', 'image'],
  contextWindow: 524288, maxTokens: 131072,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  reasoning: true,
  thinkingLevelMap: { off: null, minimal: null, low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' },
  compat: { forceAdaptiveThinking: true, allowEmptySignature: true },
}))

export function registerModels(ctx, getAccount) {
  async function account() {
    let value
    try {
      value = await getAccount()
    } catch {
      throw new LlmError('MiniMax subscription credentials are unavailable', 'AUTH_FAILED')
    }
    if (!value) throw new LlmError('MiniMax subscription is not connected', 'MISSING_CREDENTIAL')
    if (!endpoints.has(value.region) || typeof value.key !== 'string' || !/^[!-~]+$/.test(value.key)) {
      throw new LlmError('Invalid MiniMax subscription credentials or region', 'AUTH_FAILED')
    }
    return { type: 'api_key', key: value.key, region: value.region }
  }

  const transport = minimaxProvider()
  const piProvider = {
    id, name, baseUrl: endpoints.get('cn'), getModels: () => models,
    auth: { apiKey: {
      name: 'MiniMax subscription key',
      async resolve({ credential }) {
        // The key and endpoint must always come from the same account read.
        const baseUrl = endpoints.get(credential?.region)
        if (!baseUrl || !credential.key) return undefined
        return { auth: { apiKey: credential.key, baseUrl }, source: 'stored credential' }
      },
    } },
    stream: (model, context, options) => transport.stream(model, context, { ...options, fetch: subscriptionFetch }),
    streamSimple: (model, context, options) => transport.streamSimple(model, context, { ...options, fetch: subscriptionFetch }),
  }
  const profiles = new Map([[id, {
    provider: id, displayName: name, piProvider,
    configuredMaxTokens: new Map(), modelErrors: new Map(),
    streamIdleTimeoutMs: 600000, cacheRetention: 'short', reasoning: 'max',
    maxRequestImageBytes: 20 * 1024 * 1024, maxRequestImages: 50,
    imageOffloadCountQuantum: 10, requestImageBudgetCount: 20,
    requestImagePixelBudget: 2048 * 2048, requestImageMaxBytes: 1024 * 1024,
    maxImageBytes: 1024 * 1024,
    retryPolicy: resolveRetryPolicy({
      mode: 'normal', maxRetries: 3,
      retryableCodes: ['RATE_LIMIT', 'SERVER', 'TIMEOUT', 'TRANSPORT'],
    }, `${id}.retryPolicy`),
  }]])
  const adapter = new PiAiAdapter({
    profiles: () => profiles,
    // listModels needs MISSING_CREDENTIAL to hide disconnected accounts. Leave
    // the request override unset so pi-ai resolves the region at dispatch time.
    resolveApiKey: async () => { await account() },
    auth: {
      credentials: { read: async provider => provider === id ? account() : undefined },
      authContext: { env: async () => undefined, fileExists: async () => false },
    },
    resolveAttachments: () => ctx.get?.('attachments') ?? ctx.attachments,
  })
  ctx.llm.registerAdapter([id], adapter)
}
