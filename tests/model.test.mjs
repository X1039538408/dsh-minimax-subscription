import assert from 'node:assert/strict'
import test from 'node:test'
import { registerModels } from '../src/model.js'

const provider = 'moonrail-minimax'
const ids = ['MiniMax-M4', 'MiniMax-M3.1-Flash']
const efforts = ['low', 'medium', 'high', 'xhigh', 'max']
const messages = [{ role: 'user', content: [{ type: 'text', text: 'read file' }] }]
const tools = [{ name: 'read_file', description: 'Read a file', parameters: { type: 'object', properties: {} } }]
const cn = { region: 'cn', key: 'sk-cp-offline-cn' }
const global = { region: 'global', key: 'sk-cp-offline-global' }

function host(getAccount) {
  let adapter
  registerModels({ llm: { registerAdapter(keys, value) {
    assert.deepEqual(keys, [provider])
    adapter = value
  } } }, getAccount)
  return adapter
}

test('subscription models follow connection state and expose five mandatory thinking levels', async () => {
  let active = null
  const adapter = host(async () => active)
  assert.deepEqual(adapter.providerInfo(provider), { id: provider, name: 'Moonrail for MiniMax' })
  assert.deepEqual(await adapter.listModels(provider), [])
  active = cn
  assert.deepEqual((await adapter.listModels(provider)).map(m => m.id), ids)
  for (const id of ids) {
    const info = await adapter.resolveModel(provider, id)
    assert.deepEqual(info.inputModalities, ['text', 'image'])
    assert.deepEqual(info.reasoning.efforts.map(e => e.id), efforts)
    const target = adapter.imageRequestTarget(provider, id, { width: 720, height: 1024, mediaType: 'image/png', bytes: 1024 })
    assert.equal(target.width, 720)
    assert.equal(target.height, 1024)
  }
  active = null
  assert.deepEqual(await adapter.listModels(provider), [])
})

const send = async (adapter, model = ids[0], reasoningEffort) => {
  const chunks = []
  for await (const chunk of adapter.stream({ provider, model, messages, tools, reasoningEffort })) chunks.push(chunk)
  return chunks
}

test('invalid or unavailable credentials never dispatch or expose store errors', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 400 }))
  for (const value of [null, { ...cn, key: '' }, { ...cn, region: 'unknown' }, { ...cn, key: 'header\nerror' }]) {
    await assert.rejects(send(host(async () => value)), { code: value ? 'AUTH_FAILED' : 'MISSING_CREDENTIAL' })
  }
  await assert.rejects(send(host(async () => { throw new Error('private value') })),
    error => error.code === 'AUTH_FAILED' && !String(error).includes('private value'))
  await assert.rejects(send(host(async () => cn), ids[0], 'off'), { code: 'UNSUPPORTED_REASONING_EFFORT' })
  assert.equal(fetch.mock.callCount(), 0)
})

test('real pi-ai transport pairs each region with its subscription, tools and effort', async t => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    requests.push({ url: new URL(input.url ?? input), headers: new Headers(init.headers), body: JSON.parse(init.body), redirect: init.redirect })
    const events = [
      { type: 'message_start', message: { id: 'msg_1', role: 'assistant', type: 'message', model: requests.at(-1).body.model, content: [], usage: { input_tokens: 4, output_tokens: 0 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'test-success' } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } },
      { type: 'message_stop' },
    ]
    return new Response(events.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), {
      headers: { 'content-type': 'text/event-stream' },
    })
  })
  let active
  const adapter = host(async () => active)
  for (const [index, effort] of [undefined, ...efforts].entries()) {
    active = index % 2 ? global : cn
    const model = ids[index % 2]
    const chunks = await send(adapter, model, effort)
    assert.match(JSON.stringify(chunks), /test-success/)
    assert.equal(requests.length, index + 1)
    const { url, headers, body, redirect } = requests[index]
    assert.equal(redirect, 'error')
    assert.equal(url.origin, active === cn ? 'https://api.minimax.cn' : 'https://api.minimax.io')
    assert.equal(url.pathname, '/anthropic/v1/messages')
    assert.equal(headers.get('x-api-key'), active.key)
    assert.equal(body.model, model)
    assert.equal(body.thinking.type, 'adaptive')
    assert.equal(body.output_config.effort, effort ?? 'max')
    assert.equal(body.tools[0].name, 'read_file')
    assert.equal(body.stream, true)
  }
})
