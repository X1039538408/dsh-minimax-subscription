import assert from 'node:assert/strict'
import test from 'node:test'
import { quotaRows, countdown, percent, validKey, createAccountStore } from '../src/ui.js'

test('model-specific quota, stable ordering and malformed values', () => {
  const usage = {windows:[{id:'7d',remaining:0},{id:'5h',remaining:200},{id:'5h',remaining:89}]}
  assert.deepEqual(quotaRows(usage,'MiniMax-M4'), [usage.windows[0]])
  assert.deepEqual(quotaRows(usage,'MiniMax-M3.1-Flash'), [usage.windows[2], usage.windows[0]])
  assert.deepEqual(quotaRows(null), [])
  assert.deepEqual([0,0.1,100].map(percent), ['0%', '<1%', '100%'])
})
test('quota reset times do not infer an unsupported reset', () => {
  const t = id => ({day:'天',hour:'小时',minute:'分',resets:'{time}后重置',elapsed:'待刷新'}[id])
  assert.equal(countdown(null,10,t),'')
  assert.equal(countdown(10,10,t),'待刷新')
  assert.equal(countdown(1501*60000,10,t),'1天 1小时 1分后重置')
})
test('client rejects non-subscription keys and incomplete keys', () => {
  assert.equal(validKey('sk-123456789'),false)
  assert.equal(validKey('sk-cp-123'),false)
  assert.equal(validKey(' sk-cp-0123456789 '),true)
})
test('switching accounts supersedes a pending initial read', async () => {
  const first = Promise.withResolvers()
  const result = activeId => ({ok:true,value:{activeId,accounts:[{id:activeId}]}})
  const calls = []
  const store = createAccountStore({call(...args){calls.push(args); return calls.length === 1 ? first.promise : result('new')}})
  const read = store.request('status')
  await store.request('select',{id:'new'})
  first.resolve(result('old'))
  await read
  assert.equal(store.snapshot().data.activeId,'new')
  assert.deepEqual(calls,[['/moonrail-minimax','status',{}],['/moonrail-minimax','select',{id:'new'}]])
})
test('shared subscription and failed add keep sensitive values out of snapshots', async () => {
  let calls = 0
  const store = createAccountStore({call:async () => { calls++; return {ok:false,error:{message:'private'}} }})
  const a = store.subscribe(()=>{}), b = store.subscribe(()=>{})
  try {
    assert.equal(calls,1)
    await store.request('add',{key:'private'})
    assert.equal(store.snapshot().failed,'add')
    assert.equal(JSON.stringify(store.snapshot()).includes('private'),false)
  } finally {a(); b()}
})
