const usagePath = '/backend/account/token_plan/remains_percent'
const searchPath = '/v1/coding_plan/search'
const messages = {
  AUTH: '请检查 MiniMax 订阅 Key、服务区域和套餐权限。',
  RATE_LIMIT: 'MiniMax 请求过于频繁，请稍后重试。',
  TIMEOUT: 'MiniMax 请求超时，请稍后重试。',
  NETWORK: '无法连接 MiniMax，请检查网络。',
  SERVER: 'MiniMax 暂时无法处理请求，请稍后重试。',
  INVALID_RESPONSE: '无法识别 MiniMax 返回的数据。',
  INVALID_QUERY: '请输入有效的搜索内容。',
  WEB_ABORTED: 'MiniMax 搜索已取消。',
}

// Neither the upstream error body nor the original exception is safe for RPC.
function failure(code) {
  return Object.assign(new Error(messages[code]), { code })
}

async function request(account, fetchImpl, query, signal) {
  const { region, key } = account ?? {}
  if ((region !== 'cn' && region !== 'global') || typeof key !== 'string' ||
      !/^[\x21-\x7e]+$/.test(key) || key.startsWith('sk-api-')) throw failure('AUTH')
  const origin = region === 'cn' ? 'https://api.minimax.cn' : 'https://api.minimax.io'
  const search = query !== undefined
  const timeout = AbortSignal.timeout(search ? 15_000 : 10_000)
  const combined = signal ? AbortSignal.any([timeout, signal]) : timeout
  const headers = { Authorization: `Bearer ${key}`, Accept: 'application/json' }
  if (search) headers['Content-Type'] = 'application/json'
  let response, data
  try {
    combined.throwIfAborted()
    response = await fetchImpl(origin + (search ? searchPath : usagePath), {
      method: search ? 'POST' : 'GET', headers, redirect: 'error', signal: combined,
      ...(search ? { body: JSON.stringify({ q: query }) } : {}),
    })
    if (response.ok) data = await response.json()
    combined.throwIfAborted()
  } catch (error) {
    if (signal?.aborted) throw failure('WEB_ABORTED')
    if (timeout.aborted || error?.name === 'TimeoutError') throw failure('TIMEOUT')
    throw failure(response ? 'INVALID_RESPONSE' : 'NETWORK')
  }
  const status = data?.base_resp?.status_code
  if ([401, 403].includes(response.status) || [1003, 1004, 1016].includes(status)) throw failure('AUTH')
  if (response.status === 429 || [1002, 1039].includes(status)) throw failure('RATE_LIMIT')
  if (!response.ok) throw failure('SERVER')
  // The search SDK also accepts plain { organic: [...] } without a base_resp.
  if (!search || data?.base_resp !== undefined) {
    if (!Number.isInteger(status)) throw failure('INVALID_RESPONSE')
    if (status !== 0) throw failure('SERVER')
  }
  return data
}

function quotaWindow(pool, id, prefix, end) {
  const status = pool[`${prefix}_status`]
  if (status === 3) return null // unlimited, e.g. Scale's five-hour window
  if (status !== 1 && status !== 2) throw failure('INVALID_RESPONSE')
  let remaining = 0
  if (status === 1) {
    const used = pool[`${prefix}_used_percent`]
    if (typeof used !== 'string' || !/^\d{1,3}(?:\.\d+)?%$/.test(used)) throw failure('INVALID_RESPONSE')
    remaining = Math.max(0, 100 - Number(used.slice(0, -1)))
  }
  const resetAt = Number.isSafeInteger(end) && end > 0 && end <= 8.64e15 ? end : null
  return { id, remaining, resetAt }
}

// https://platform.minimax.cn/docs/m-plan/usage-rules#api-query
export async function readUsage(account, fetchImpl = fetch) {
  const data = await request(account, fetchImpl)
  const pool = Array.isArray(data.model_remains) && data.model_remains.find(row => row?.model_name === 'general')
  if (!pool) throw failure('INVALID_RESPONSE')
  const windows = [
    quotaWindow(pool, '5h', 'current_interval', pool.end_time),
    quotaWindow(pool, '7d', 'current_weekly', pool.weekly_end_time),
  ].filter(Boolean)
  return { windows, updatedAt: Date.now() }
}

const text = (value, limit) => typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim().slice(0, limit) : ''

function searchSources(data, key) {
  if (!Array.isArray(data?.organic)) throw failure('INVALID_RESPONSE')
  const seen = new Set()
  const sources = []
  for (const row of data.organic) {
    if (typeof row?.link !== 'string' || row.link.length > 8192) continue
    let url
    try { url = new URL(row.link) } catch { continue }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || seen.has(url.href)) continue
    const title = text(row.title, 512) || url.hostname
    const snippet = text(row.snippet, 4096)
    const publishedAt = text(row.date, 64)
    if ([url.href, title, snippet, publishedAt].some(value => value.includes(key))) continue
    seen.add(url.href)
    sources.push({ url: row.link.trim(), title, ...(snippet && { snippet }), ...(publishedAt && { publishedAt }) })
  }
  return { sources, truncated: false }
}

export function createSearchProvider(getAccount, fetchImpl = fetch) {
  return Object.freeze({
    id: 'moonrail-minimax',
    available: () => true,
    async search(input, signal) {
      if (signal?.aborted) throw failure('WEB_ABORTED')
      const query = typeof input?.query === 'string' && input.query.trim()
      if (!query) throw failure('INVALID_QUERY')
      let account
      try { account = await getAccount() } catch { throw failure('AUTH') }
      const data = await request(account, fetchImpl, query, signal)
      return searchSources(data, account.key)
    },
  })
}
