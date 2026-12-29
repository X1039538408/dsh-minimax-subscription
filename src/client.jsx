import { useState, useSyncExternalStore } from 'react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import { countdown, createAccountStore, percent, provider, quotaRows, validKey } from './ui.js'
import { version } from '../package.json'

const inject = ['slots', 'locale', 'connection', 'modelDirectories']
const NS = 'settings.moonrailMinimax'
const zh = {
  title: '月轨 · MiniMax 订阅', intro: '在模型选择器中选择 Moonrail for MiniMax，使用当前账号的订阅额度。',
  loading: '正在读取账号…', retry: '重试', failure: '操作未完成。请检查 DSH 连接后重试。',
  addFailed: '添加失败。请核对订阅 Key、账号名称与站点后重试。',
  accounts: '订阅账号', active: '使用中', select: '切换至此账号', remove: '移除', confirm: '确认移除', cancel: '取消',
  disconnect: '移除后将断开当前订阅，其他账号不会自动启用。', forget: '将从 DSH 移除此账号的凭据。',
  add: '添加账号', save: '添加并启用', region: '订阅站点', cn: '中国大陆', global: '国际站',
  label: '账号名称（可选）', key: '订阅 Key', getKey: '获取订阅 Key ↗', keyHint: '仅支持 sk-cp- 开头的订阅 Key。添加后将切换当前账号。',
  invalid: '请填写 sk-cp- 开头的完整订阅 Key。', quota: '剩余额度', refresh: '刷新额度', working: '处理中…',
  unavailable: '暂无额度数据，请刷新或核对订阅站点和密钥。', stale: '未能更新额度，请检查站点和订阅 Key 后刷新。',
  '5h': '5 小时', '7d': '每周', updated: '上次更新', credits: '积分余额', low: '额度偏低', empty: '额度已用完',
  overage: '用完适用额度后，MiniMax 可能自动扣除积分包。可在官方套餐管理中关闭自动扣除。',
  day: '天', hour: '小时', minute: '分钟', elapsed: '已到重置时间，请刷新', resets: '{time}后重置',
  search: '联网搜索', hint: '如需使用订阅搜索，请在 DSH 的搜索设置中选择 MiniMax（moonrail-minimax）。',
  latest: '市场版本', check: '检查更新', update: '可在插件市场更新。', same: '与当前版本一致。',
}
const en = {
  title: 'Moonrail for MiniMax', intro: 'Choose Moonrail for MiniMax in the model picker to use the active subscription.',
  loading: 'Loading accounts…', retry: 'Retry', failure: 'Request failed. Check your DSH connection and retry.',
  addFailed: 'Could not add account. Check the subscription key, label and region.',
  accounts: 'Accounts', active: 'Active', select: 'Use account', remove: 'Remove', confirm: 'Confirm removal', cancel: 'Cancel',
  disconnect: 'This disconnects the subscription without activating another account.', forget: 'Removes this credential from DSH.',
  add: 'Add account', save: 'Add and activate', region: 'Region', cn: 'Mainland China', global: 'Global',
  label: 'Account name (optional)', key: 'Subscription key', getKey: 'Get subscription key ↗', keyHint: 'Use an sk-cp- subscription key. Adding an account activates it.',
  invalid: 'Enter a complete sk-cp- subscription key.', quota: 'Remaining quota', refresh: 'Refresh quota', working: 'Working…',
  unavailable: 'Quota unavailable. Refresh or check the key and region.', stale: 'Quota update failed. Check the region and key, then refresh.',
  '5h': '5 hours', '7d': 'Weekly', updated: 'Updated', credits: 'Credits', low: 'Low quota', empty: 'Quota exhausted',
  overage: 'MiniMax may spend credits when an applicable limit is reached. Disable automatic spending in your plan settings.',
  day: 'd', hour: 'h', minute: 'm', elapsed: 'Reset due. Refresh quota.', resets: 'Resets in {time}',
  search: 'Web search', hint: 'Choose MiniMax (moonrail-minimax) in DSH search settings to use subscription search.',
  latest: 'Market version', check: 'Check for updates', update: 'Updates are available through the plugin market.', same: 'Version matches.',
}
const style = `
.mrMini{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;max-width:720px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.55;overflow-wrap:anywhere}
.mrMini :is(h2,h3,p){margin:0}.mrMini h2{font-size:20px}.mrMini h3{font-size:14px;font-weight:600}
.mrMini :is(.card,form,.field){display:flex;flex-direction:column;gap:12px;min-width:0}
.mrMini .card{padding:16px;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-layer-1)}
.mrMini .row,.mrMini .actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.mrMini .row{justify-content:space-between}
.mrMini .field{gap:5px}.mrMini .name{flex:1 1 120px;min-width:0}.mrMini .line{padding-top:12px;border-top:1px solid var(--dsw-alias-border-l2)}
.mrMini .muted{font-size:12px;color:var(--dsw-alias-label-secondary)}.mrMini .badge{color:var(--dsw-alias-state-success-primary);font-weight:600}
.mrMini input[type=radio]{accent-color:var(--dsw-alias-brand-primary);margin:0}.mrMini a{color:var(--dsw-alias-brand-primary);text-decoration:underline;text-underline-offset:3px}
.mrMini .track{height:7px;overflow:hidden;border-radius:7px;background:var(--dsw-alias-bg-module-platform)}.mrMini .track div{height:100%;border-radius:inherit;background:var(--dsw-alias-brand-primary)}
.mrMini [data-low=true] .track div{background:var(--dsw-alias-state-error-primary)}
.mrMini .warning,.mrMini [data-low=true] strong,.mrMiniQuota[data-low=true]{color:var(--dsw-alias-state-error-primary)}
.mrMini strong,.mrMiniQuota{font-variant-numeric:tabular-nums}.mrMiniQuota{font-size:12px;line-height:28px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
`

function AddAccount({ t, busy, store, close }) {
  const [region, setRegion] = useState('cn')
  const [label, setLabel] = useState('')
  const [key, setKey] = useState('')
  async function submit(event) {
    event.preventDefault()
    if (busy || !validKey(key)) return
    const saved = store.request('add', { label: label.trim(), region, key: key.trim() })
    setKey('')
    if (await saved) close?.()
  }
  return <form className="line" onSubmit={submit}>
    <div role="radiogroup" aria-label={t('region')} className="actions">
      {t('region')}{['cn', 'global'].map(id => <label key={id} className="actions">
        <input type="radio" name="mrMiniRegion" checked={region === id} disabled={busy} onChange={() => setRegion(id)} />{t(id)}
      </label>)}
    </div>
    <label className="field">{t('label')}<Input type="text" value={label} maxLength={32} disabled={busy} autoComplete="off" onChange={e => setLabel(e.target.value)} /></label>
    <div className="field"><div className="row">{t('key')}<a target="_blank" rel="noreferrer" href={region === 'cn' ? 'https://platform.minimax.cn/console/plan' : 'https://platform.minimax.io/console/plan'}>{t('getKey')}</a></div>
      <Input type="password" disabled={busy} value={key} placeholder="sk-cp-…" aria-label={t('key')} autoComplete="off" spellCheck={false} onChange={e => setKey(e.target.value)} />
      {key && !validKey(key) ? <p role="alert" className="warning">{t('invalid')}</p> : <p className="muted">{t('keyHint')}</p>}
    </div>
    <div className="actions"><Button type="submit" variant="primary" disabled={busy || !validKey(key)}>{t('save')}</Button>
      {close && <Button type="button" variant="outline" disabled={busy} onClick={close}>{t('cancel')}</Button>}</div>
  </form>
}

function Quota({ data, active, t, action }) {
  const rows = quotaRows(data.usage)
  const now = Date.now()
  return <div className="card">
    <div className="row"><div><h3>{t('quota')} · {active.label}</h3>
      {data.usage?.updatedAt && <p className="muted">{t('updated')} {new Date(data.usage.updatedAt).toLocaleString()}</p>}</div>{action}</div>
    {data.error || !rows.length ? <p role="status" className="muted">{t(data.error ? 'stale' : 'unavailable')}</p> : null}
    {rows.map(({ id, remaining, resetAt }) => <div className="field" key={id} data-low={remaining <= 15}>
      <div className="row"><span>{t(id)}</span><strong>{remaining <= 15 && `${t(remaining ? 'low' : 'empty')} · `}{percent(remaining)}</strong></div>
      <div className="track" role="meter" aria-label={t(id)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={remaining}><div style={{ width: `${remaining}%` }} /></div>
      {resetAt > 0 && <span className="muted" title={new Date(resetAt).toLocaleString()}>{countdown(resetAt, now, t)}</span>}
    </div>)}
    {Number.isFinite(data.usage?.credits) && <div className="row line"><span>{t('credits')}</span><strong>{data.usage.credits.toLocaleString()}</strong></div>}
    <p className={rows.some(row => !row.remaining) ? 'warning' : 'muted'}>{t('overage')}</p>
  </div>
}

function Settings({ store, t }) {
  const { data, busy, failed, latest } = useSyncExternalStore(store.subscribe, store.snapshot)
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState(null)
  const active = data?.accounts.find(a => a.id === data.activeId)
  const button = (label, click) => <Button type="button" variant="outline" disabled={!!busy} onClick={click}>{t(label)}</Button>
  return <section className="mrMini" aria-busy={!!busy}>
    <div><h2>{t('title')}</h2><p className="muted">{t('intro')}</p></div>
    {failed && <div role="alert" className="row warning">{t(failed === 'add' ? 'addFailed' : 'failure')}{button('retry', () => store.request('status'))}</div>}
    {!data ? !failed && <p role="status">{t('loading')}</p> : <>
      {active && <Quota data={data} active={active} t={t} action={button(busy === 'refresh' ? 'working' : 'refresh', () => store.request('refresh'))} />}
      <div className="card">
        <div className="row"><h3>{t('accounts')}</h3>{!!data.accounts.length && !adding && button('add', () => { setRemoving(null); setAdding(true) })}</div>
        {data.accounts.map(({ id, label, region }) => <div key={id} className="row line">
          <div className="name"><strong>{label}</strong> · <span className="muted">{t(region)}</span>
            {id === data.activeId && <span role="status" className="badge"> · {t('active')}</span>}</div>
          {removing === id ? <><p className="warning">{t(id === data.activeId ? 'disconnect' : 'forget')}</p>
            <div className="actions">{button('cancel', () => setRemoving(null))}{button('confirm', async () => { if (await store.request('remove', { id })) setRemoving(null) })}</div></>
            : <div className="actions">{id !== data.activeId && button('select', () => { setRemoving(null); void store.request('select', { id }) })}
              {button('remove', () => setRemoving(id))}</div>}
        </div>)}
        {(!data.accounts.length || adding) && <AddAccount key={data.accounts.length} t={t} store={store} busy={!!busy} close={data.accounts.length ? () => setAdding(false) : undefined} />}
      </div>
      <div className="card"><div><h3>{t('search')}</h3><p className="muted">{t('hint')}</p></div>
        <div className="row line"><div role="status">Moonrail · v{version}{latest && <p className="muted">{t('latest')} {latest} · {t(latest === version ? 'same' : 'update')}</p>}</div>
        {button(busy === 'checkUpdate' ? 'working' : 'check', () => store.request('checkUpdate'))}</div></div>
    </>}
  </section>
}

function QuotaLabel({ store, t, model }) {
  const { data, failed } = useSyncExternalStore(store.subscribe, store.snapshot)
  if (!data?.activeId || data.error || failed === 'status') return null
  const rows = quotaRows(data.usage, model)
  if (!rows.length) return null
  const display = rows.map(row => `${row.id} ${percent(row.remaining)}`).join('　')
  const low = rows.some(row => row.remaining <= 15)
  const title = [`MiniMax · ${t('quota')} ${display}`, ...rows.filter(r => r.resetAt > 0).map(r => `${t(r.id)} ${countdown(r.resetAt, Date.now(), t)}`), low && t('overage')].filter(Boolean).join('\n')
  return <span className="mrMiniQuota" data-low={low} title={title} role="status" aria-label={title}>{low && '! '}{display}</span>
}

function Composer({ directory, store, t }) {
  const { current } = useSyncExternalStore(fn => directory.subscribe(fn), () => directory.getSnapshot())
  return current?.provider === provider ? <QuotaLabel store={store} model={current.model} t={t} /> : null
}

function apply(ctx) {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'moonrail-minimax: locale')
  ctx.effect(() => {
    const tag = document.createElement('style')
    tag.dataset.plugin = 'dsh-moonrail-minimax'
    tag.textContent = style
    document.head.append(tag)
    return () => tag.remove()
  }, 'moonrail-minimax: style')
  const t = ctx.locale.bind(NS)
  const store = createAccountStore(ctx.get('connection').rpc)
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section', id: provider, order: 18, locale: NS,
    label: () => t('title'), inject: () => ({ t, store }),
  }, Settings))
  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
    name: 'conversation.input.right', id: `${provider}-usage`, order: 18, locale: NS,
    inject: sessionId => ({ t, store, directory: ctx.modelDirectories.directoryFor(sessionId).store }),
  }, Composer))
}

export default { inject, apply }
