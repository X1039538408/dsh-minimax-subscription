import test from 'node:test'
import assert from 'node:assert/strict'
import { readUsage, createSearchProvider } from '../src/api.js'

const account = { region: 'cn', key: 'sk-cp-offline-fixture' }
const pool = {
  model_name: 'general', current_interval_used_percent: '8%', current_interval_status: 1,
  end_time: 1796731215319, current_weekly_used_percent: '19%', current_weekly_status: 1,
  weekly_end_time: 1797274352477,
}
const usage = overrides => ({ base_resp: { status_code: 0 }, model_remains: [{ ...pool, ...overrides }] })
const reply = data => async () => Response.json(data)
const safe = code => error => {
  assert.equal(error.code, code)
  assert.equal(error.cause, undefined)
  assert.ok(!error.stack.includes(account.key))
  return true
}

for (const [region, host] of [['cn', 'api.minimax.cn'], ['global', 'api.minimax.io']]) {
  test(`${region} quota returns remaining percentages and millisecond timestamps`, async () => {
    let call
    const start = Date.now()
    const result = await readUsage({ ...account, region }, async (url, options) => {
      call = { url, ...options }
      return Response.json(usage())
    })
    assert.equal(call.url, `https://${host}/backend/account/token_plan/remains_percent`)
    assert.equal(call.headers.Authorization, `Bearer ${account.key}`)
    assert.equal(call.redirect, 'error')
    assert.equal(call.method, 'GET')
    assert.ok(call.signal instanceof AbortSignal)
    assert.ok(result.updatedAt >= start && result.updatedAt <= Date.now())
    assert.deepEqual(result, { updatedAt: result.updatedAt, windows: [
      { id: '5h', remaining: 92, resetAt: pool.end_time },
      { id: '7d', remaining: 81, resetAt: pool.weekly_end_time },
    ] })
  })

  test(`${region} search sends CLI request and normalizes DSH citations`, async () => {
    let call
    const provider = createSearchProvider(async () => ({ ...account, region }), async (url, options) => {
      call = { url, ...options }
      return Response.json({ organic: [
        { link: 'https://example.org/', title: 'A   B', snippet: ' short ', date: '2026-12-02' },
        { link: 'https://example.org' }, { link: 'file:///private' }, { link: 'https://user@host/' },
        { link: 'https://example.net/', title: account.key }, { link: 'invalid' }, null,
      ] })
    })
    assert.equal(provider.id, 'moonrail-minimax')
    assert.equal(provider.available(), true)
    const result = await provider.search({ query: ' 测试 ' })
    assert.equal(call.url, `https://${host}/v1/coding_plan/search`)
    assert.equal(call.method, 'POST')
    assert.equal(call.headers.Authorization, `Bearer ${account.key}`)
    assert.equal(call.redirect, 'error')
    assert.deepEqual(JSON.parse(call.body), { q: '测试' })
    assert.deepEqual(result, { sources: [{ url: 'https://example.org/', title: 'A B', snippet: 'short', publishedAt: '2026-12-02' }], truncated: false })
  })
}

test('unlimited and exhausted windows, fractional values, absent reset', async () => {
  const result = await readUsage(account, reply(usage({ current_interval_status: 3, current_weekly_status: 2, weekly_end_time: 0 })))
  assert.deepEqual(result.windows, [{ id: '7d', remaining: 0, resetAt: null }])
  const other = await readUsage(account, reply(usage({ current_interval_used_percent: '12.5%', current_weekly_used_percent: '101%' })))
  assert.deepEqual(other.windows.map(w => w.remaining), [87.5, 0])
})

test('invalid accounts, disconnected search and empty query make no requests', async () => {
  let count = 0
  const fake = async () => { count++; return Response.json({}) }
  for (const bad of [null, { ...account, region: 'custom' }, { ...account, key: 'sk-api-test' }, { ...account, key: 'x\n' }]) {
    await assert.rejects(readUsage(bad, fake), safe('AUTH'))
  }
  const provider = createSearchProvider(async () => null, fake)
  await assert.rejects(provider.search({ query: 'x' }), safe('AUTH'))
  await assert.rejects(provider.search({ query: ' ' }), safe('INVALID_QUERY'))
  await assert.rejects(provider.search({ query: 'x' }, AbortSignal.abort()), safe('WEB_ABORTED'))
  assert.equal(count, 0)
})

test('reject non-success codes, malformed payloads and credential echoes', async () => {
  for (const status_code of [1003, 1016]) {
    await assert.rejects(readUsage(account, reply({ ...usage(), base_resp: { status_code, status_msg: account.key } })), safe('AUTH'))
  }
  for (const malformed of [{}, null, { model_remains: [pool] }, usage({ model_name: 'unknown' }), usage({ current_weekly_used_percent: '?' })]) {
    await assert.rejects(readUsage(account, reply(malformed)), safe('INVALID_RESPONSE'))
  }
  for (const [status, code] of [[403, 'AUTH'], [429, 'RATE_LIMIT'], [503, 'SERVER']]) {
    await assert.rejects(readUsage(account, async () => new Response(account.key, { status })), safe(code))
  }
  await assert.rejects(readUsage(account, async () => { throw Error(account.key) }), safe('NETWORK'))
  await assert.rejects(readUsage(account, async () => new Response(account.key)), safe('INVALID_RESPONSE'))
  const broken = createSearchProvider(async () => account, reply({ organic: null }))
  await assert.rejects(broken.search({ query: 'x' }), safe('INVALID_RESPONSE'))
})

test('timeouts cover JSON reads and search honors caller cancellation', async t => {
  const timeout = new AbortController()
  t.mock.method(AbortSignal, 'timeout', () => timeout.signal)
  await assert.rejects(readUsage(account, async () => ({ ok: true, json: async () => { timeout.abort(); throw Error(account.key) } })), safe('TIMEOUT'))
  t.mock.restoreAll()
  const cancel = new AbortController()
  const provider = createSearchProvider(async () => account, async (_, options) => {
    cancel.abort(account.key)
    options.signal.throwIfAborted()
  })
  await assert.rejects(provider.search({ query: 'x' }, cancel.signal), safe('WEB_ABORTED'))
})
