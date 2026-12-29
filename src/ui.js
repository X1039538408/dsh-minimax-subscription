export const provider = 'moonrail-minimax'
export const validKey = value => /^sk-cp-[!-~]{8,2048}$/.test(value.trim())

export function quotaRows(usage, model = '') {
  if (!Array.isArray(usage?.windows)) return []
  const weekly = /^(?:minimax-m4|deepseek[- ]v4\.1[- ]flash)$/i.test(model)
  return (weekly ? ['7d'] : ['5h', '7d']).map(id => usage.windows.find(row =>
    row?.id === id && Number.isFinite(row.remaining) && row.remaining >= 0 && row.remaining <= 100,
  )).filter(Boolean)
}

export function percent(value) {
  return value > 0 && value < 1 ? '<1%' : `${Math.floor(value)}%`
}

export function countdown(resetAt, now, t) {
  if (!Number.isFinite(resetAt) || resetAt <= 0) return ''
  const minutes = Math.ceil((resetAt - now) / 60000)
  if (minutes <= 0) return t('elapsed')
  const hours = Math.floor(minutes / 60)
  const parts = [hours >= 24 && `${Math.floor(hours / 24)}${t('day')}`,
    hours % 24 && `${hours % 24}${t('hour')}`, minutes % 60 && `${minutes % 60}${t('minute')}`]
  return t('resets').replace('{time}', parts.filter(Boolean).join(' '))
}

// Share a single poll between settings and composers. An older read may not undo a switch.
export function createAccountStore(rpc) {
  const listeners = new Set()
  let state = {}, generation = 0, timer
  function publish(patch) {
    state = { ...state, ...patch }
    for (const notify of listeners) notify()
  }
  async function request(method, args = {}) {
    if (state.busy || (method === 'status' && state.loading)) return false
    const token = ++generation
    publish(method === 'status' ? { loading: true } : { busy: method, failed: null })
    try {
      const result = await rpc.call(`/${provider}`, method, args)
      if (token !== generation) return false
      if (!result?.ok || !Array.isArray(result.value?.accounts)) throw new Error('RPC failed')
      const data = result.value
      publish({ data, latest: data.latest ?? state.latest, busy: null, loading: false,
        failed: null })
      return true
    } catch {
      // Transport errors can contain request data. Do not save or render them.
      if (token === generation) publish({ busy: null, loading: false, failed: method })
      return false
    }
  }
  return {
    request, snapshot: () => state,
    subscribe(notify) {
      listeners.add(notify)
      if (listeners.size === 1) {
        void request('status')
        timer = setInterval(() => { if (!document.hidden) void request('status') }, 60000)
      }
      return () => {
        listeners.delete(notify)
        if (!listeners.size) clearInterval(timer)
      }
    },
  }
}
