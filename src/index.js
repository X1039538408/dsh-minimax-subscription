import { accounts } from './accounts.js'
import { readUsage, createSearchProvider } from './api.js'
import { registerModels } from './model.js'
import { openAccountChannel } from './account-channel.js'

export const name = 'moonrail-minimax'
export const inject = ['llm','credentials','connection','attachments','web']
export function apply(ctx) {
  const {getAccount,handler} = accounts(ctx.credentials,readUsage)
  registerModels(ctx,getAccount)
  ctx.web.registerSearchProvider(createSearchProvider(getAccount))
  ctx.inject(['webServer'], webCtx => {
    webCtx.effect(() => openAccountChannel(webCtx,'/moonrail-minimax',handler),'moonrail-minimax: account RPC')
  })
}
