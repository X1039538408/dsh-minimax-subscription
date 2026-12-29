import test from 'node:test'
import assert from 'node:assert/strict'
import { accounts, latestVersion } from '../src/accounts.js'
import { apply } from '../src/index.js'

function store() {
  let data
  return {readRecord:async () => data, modifyRecord:async (_,fn) => { data = await fn(data) }}
}
const a = {region:'cn',label:'工作',key:'sk-cp-fixture-cn'}
const b = {region:'global',label:'个人',key:'sk-cp-fixture-global'}
const quota = async account => ({windows:[{id:'7d',remaining:account.region==='cn'?80:12}],updatedAt:Date.now()})

test('serialized writes, restart, switch, revoke without fallback or leaking keys',async () => {
  const db = store(), {handler,getAccount} = accounts(db,quota)
  const results = await Promise.all([handler('add',a),handler('add',b)])
  assert.doesNotMatch(JSON.stringify(results),/sk-cp-/)
  const s = results[1].value
  assert.equal(s.accounts.length,2)
  assert.equal(s.usage.windows[0].remaining,12)
  assert.equal((await accounts(db,quota).getAccount()).key,b.key)
  const id = s.accounts[0].id
  assert.equal((await handler('select',{id})).value.usage.windows[0].remaining,80)
  assert.equal((await getAccount()).key,a.key)
  assert.equal((await handler('remove',{id})).value.usage,null)
  assert.equal(await getAccount(),null)
  assert.equal((await handler('select',{id})).ok,false)
})
test('malformed, metered, duplicate, aborted and failed inputs never replace a subscription',async () => {
  const {handler,getAccount} = accounts(store(),async x => {if (x.region==='global') throw Error(x.key); return quota(x)})
  await handler('add',a)
  for(const input of [a,b,{...a,key:'sk-api-12345678'},{...a,region:'us'},{...a,label:a.key}]) {
    const result = await handler('add',input)
    assert.equal(result.ok,false)
    assert.doesNotMatch(JSON.stringify(result),/sk-cp-fixture/)
  }
  assert.equal((await handler('remove',{id:(await getAccount()).id},AbortSignal.abort())).ok,false)
  assert.equal((await getAccount()).key,a.key)
})
test('status cache, manual refresh and safe errors',async () => {
  let count=0
  const {handler} = accounts(store(),async x => {if (++count>1) throw Error(x.key); return quota(x)})
  await handler('add',a)
  await handler('status')
  assert.equal(count,1)
  const response = await handler('refresh')
  assert.equal(response.value.usage,null)
  assert.doesNotMatch(response.value.error,/sk-cp/)
})
test('update checks only the selected market entry without credentials', async () => {
  const v = await latestVersion(async (url,options) => {
    assert.equal(options.headers,undefined)
    assert.equal(options.redirect,'error')
    return Response.json({plugins:[{name:'dsh-moonrail-minimax',versions:[{version:'1.2.0'}]}]})
  })
  assert.equal(v,'1.2.0')
})
test('register independent model, web and loopback services',async () => {
  let rpc,search,providers
  apply({credentials:store(),llm:{registerAdapter:ids=>providers=ids},web:{registerSearchProvider:p=>search=p},inject:(_,fn)=>fn({effect:fn=>fn(),connection:{register(_,channel,handler,options){
    assert.equal(channel,'/moonrail-minimax');assert.equal(options.authority,'loopback');rpc=handler
  }}})})
  assert.deepEqual(providers,['moonrail-minimax'])
  assert.equal(search.id,providers[0])
  assert.equal((await rpc('status')).value.activeId,null)
})
