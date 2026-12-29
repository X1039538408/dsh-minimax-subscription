import { randomUUID } from 'node:crypto'
import { credentialKey } from '@deepseek-ai/dsh-credentials'

const ref = credentialKey('moonrail-minimax', 'subscriptions')
const keyPattern = /^sk-cp-[!-~]{8,2048}$/
const valid = a => a && ['cn','global'].includes(a.region) && typeof a.key === 'string' && keyPattern.test(a.key)
const active = s => s.accounts.find(a => a.id === s.activeId) ?? null
class Notice extends Error {}
function unpack(record) {
  if (!record) return {accounts: [], activeId: null}
  const s = record.payload
  if (record.kind !== 'grant' || !Array.isArray(s?.accounts) || !s.accounts.every(a => valid(a) && typeof a.label === 'string' && typeof a.id === 'string') || (s.activeId !== null && !active(s))) throw new Error('Invalid credential record')
  return s
}
const messages = new Map(Object.entries({
  AUTH: '订阅 Key 无效或站点不匹配，请检查后重试。', RATE_LIMIT: '额度查询过于频繁，请稍后重试。',
  TIMEOUT: '查询超时，请检查网络后重试。', INVALID_RESPONSE: '无法确认订阅额度，请核对站点和套餐。',
  NETWORK: '无法连接 MiniMax，请检查网络。', SERVER: 'MiniMax 服务暂时不可用。'
}))
const message = e => e instanceof Notice ? e.message : messages.get(e?.code) ?? '操作失败，请检查凭据存储及网络后重试。'

export async function latestVersion(request = fetch) {
  const res = await request('https://raw.githubusercontent.com/X1039538408/dsh-plugins/main/market.json', {redirect:'error', signal:AbortSignal.timeout(8000)})
  if (!res.ok) throw new Notice('暂时无法读取插件市场。')
  const latest = (await res.json()).plugins?.find(p => p.name === 'dsh-moonrail-minimax')?.versions?.[0]?.version
  if (typeof latest !== 'string' || !/^\d+\.\d+\.\d+$/.test(latest)) throw new Notice('市场暂未收录此插件的正式版本。')
  return latest
}

export function accounts(credentials, readUsage, check = latestVersion) {
  const load = async () => unpack(await credentials.readRecord(ref))
  let cache, queue = Promise.resolve()
  const change = async (signal, mutate) => {
    await credentials.modifyRecord(ref, async record => {
      signal?.throwIfAborted()
      return {kind:'grant',payload:mutate(unpack(record))}
    })
  }
  async function execute(method, input, signal) {
    signal?.throwIfAborted()
    let latest
    if (method === 'add') {
      const label = typeof input.label === 'string' ? input.label.trim() : ''
      const a = {id:randomUUID(), region:input.region, key:typeof input.key === 'string' ? input.key.trim() : '', label:label || (input.region === 'cn' ? '国内站' : '国际站')}
      if (!valid(a)) throw new Notice('请选择站点并填写 sk-cp- 开头的 MiniMax 订阅 Key。')
      if (label.length > 32 || /sk-|[\x00-\x1f]/i.test(label)) throw new Notice('备注限 32 个字符，请勿包含密钥。')
      const usage = await readUsage(a)
      await change(signal, s => {
        if (s.accounts.some(x => x.key === a.key)) throw new Notice('该订阅已保存，请在列表中切换。')
        return {accounts:[...s.accounts,a],activeId:a.id}
      })
      cache = {id:a.id,usage}
    } else if (method === 'select' || method === 'remove') {
      await change(signal, s => {
        if (!s.accounts.some(a => a.id === input.id)) throw new Notice('账号不存在，请刷新列表。')
        if (method === 'select') return {...s,activeId:input.id}
        return {accounts:s.accounts.filter(a => a.id !== input.id), activeId:s.activeId === input.id ? null : s.activeId}
      })
    } else if (method === 'checkUpdate') latest = await check()
    else if (method !== 'status' && method !== 'refresh') throw new Notice('未知操作。')
    const s = await load(), a = active(s)
    if (cache?.id !== a?.id) cache = undefined
    if (a && (method === 'refresh' || !cache || Date.now() - cache.attempt >= 60000)) {
      try { cache = {id:a.id,usage:await readUsage(a)} }
      catch (e) { cache = {id:a.id,usage:null,error:message(e)} }
    }
    if (cache) cache.attempt ??= Date.now()
    return {accounts:s.accounts.map(({id,label,region}) => ({id,label,region})),activeId:s.activeId,usage:cache?.usage ?? null,error:cache?.error,latest}
  }
  return {
    getAccount: async () => active(await load()),
    handler(method, input, signal) {
      // Serialize mutations and quota reads so a late response cannot replace a new account's quota.
      queue = queue.then(() => execute(method, input ?? {}, signal)).then(value => ({ok:true,value}), e => ({ok:false,error:{code:'bad-request',message:message(e),details:{issues:[]}}}))
      return queue
    }
  }
}
