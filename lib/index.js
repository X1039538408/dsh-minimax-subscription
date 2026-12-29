import { randomUUID } from "node:crypto";
import { credentialKey } from "@deepseek-ai/dsh-credentials";
import { LlmError, resolveRetryPolicy } from "@deepseek-ai/dsh-llm";
import { PiAiAdapter } from "@deepseek-ai/dsh-llm-pi-ai";
import { minimaxProvider } from "@earendil-works/pi-ai/providers/minimax";
//#region src/accounts.js
const ref = credentialKey("moonrail-minimax", "subscriptions");
const keyPattern = /^sk-cp-[!-~]{8,2048}$/;
const valid = (a) => a && ["cn", "global"].includes(a.region) && typeof a.key === "string" && keyPattern.test(a.key);
const active = (s) => s.accounts.find((a) => a.id === s.activeId) ?? null;
var Notice = class extends Error {};
function unpack(record) {
	if (!record) return {
		accounts: [],
		activeId: null
	};
	const s = record.payload;
	if (record.kind !== "grant" || !Array.isArray(s?.accounts) || !s.accounts.every((a) => valid(a) && typeof a.label === "string" && typeof a.id === "string") || s.activeId !== null && !active(s)) throw new Error("Invalid credential record");
	return s;
}
const messages$1 = new Map(Object.entries({
	AUTH: "订阅 Key 无效或站点不匹配，请检查后重试。",
	RATE_LIMIT: "额度查询过于频繁，请稍后重试。",
	TIMEOUT: "查询超时，请检查网络后重试。",
	INVALID_RESPONSE: "无法确认订阅额度，请核对站点和套餐。",
	NETWORK: "无法连接 MiniMax，请检查网络。",
	SERVER: "MiniMax 服务暂时不可用。"
}));
const message = (e) => e instanceof Notice ? e.message : messages$1.get(e?.code) ?? "操作失败，请检查凭据存储及网络后重试。";
async function latestVersion(request = fetch) {
	const res = await request("https://raw.githubusercontent.com/X1039538408/dsh-plugins/main/market.json", {
		redirect: "error",
		signal: AbortSignal.timeout(8e3)
	});
	if (!res.ok) throw new Notice("暂时无法读取插件市场。");
	const latest = (await res.json()).plugins?.find((p) => p.name === "dsh-moonrail-minimax")?.versions?.[0]?.version;
	if (typeof latest !== "string" || !/^\d+\.\d+\.\d+$/.test(latest)) throw new Notice("市场暂未收录此插件的正式版本。");
	return latest;
}
function accounts(credentials, readUsage, check = latestVersion) {
	const load = async () => unpack(await credentials.readRecord(ref));
	let cache, queue = Promise.resolve();
	const change = async (signal, mutate) => {
		await credentials.modifyRecord(ref, async (record) => {
			signal?.throwIfAborted();
			return {
				kind: "grant",
				payload: mutate(unpack(record))
			};
		});
	};
	async function execute(method, input, signal) {
		signal?.throwIfAborted();
		let latest;
		if (method === "add") {
			const label = typeof input.label === "string" ? input.label.trim() : "";
			const a = {
				id: randomUUID(),
				region: input.region,
				key: typeof input.key === "string" ? input.key.trim() : "",
				label: label || (input.region === "cn" ? "国内站" : "国际站")
			};
			if (!valid(a)) throw new Notice("请选择站点并填写 sk-cp- 开头的 MiniMax 订阅 Key。");
			if (label.length > 32 || /sk-|[\x00-\x1f]/i.test(label)) throw new Notice("备注限 32 个字符，请勿包含密钥。");
			const usage = await readUsage(a);
			await change(signal, (s) => {
				if (s.accounts.some((x) => x.key === a.key)) throw new Notice("该订阅已保存，请在列表中切换。");
				return {
					accounts: [...s.accounts, a],
					activeId: a.id
				};
			});
			cache = {
				id: a.id,
				usage
			};
		} else if (method === "select" || method === "remove") await change(signal, (s) => {
			if (!s.accounts.some((a) => a.id === input.id)) throw new Notice("账号不存在，请刷新列表。");
			if (method === "select") return {
				...s,
				activeId: input.id
			};
			return {
				accounts: s.accounts.filter((a) => a.id !== input.id),
				activeId: s.activeId === input.id ? null : s.activeId
			};
		});
		else if (method === "checkUpdate") latest = await check();
		else if (method !== "status" && method !== "refresh") throw new Notice("未知操作。");
		const s = await load(), a = active(s);
		if (cache?.id !== a?.id) cache = void 0;
		if (a && (method === "refresh" || !cache || Date.now() - cache.attempt >= 6e4)) try {
			cache = {
				id: a.id,
				usage: await readUsage(a)
			};
		} catch (e) {
			cache = {
				id: a.id,
				usage: null,
				error: message(e)
			};
		}
		if (cache) cache.attempt ??= Date.now();
		return {
			accounts: s.accounts.map(({ id, label, region }) => ({
				id,
				label,
				region
			})),
			activeId: s.activeId,
			usage: cache?.usage ?? null,
			error: cache?.error,
			latest
		};
	}
	return {
		getAccount: async () => active(await load()),
		handler(method, input, signal) {
			queue = queue.then(() => execute(method, input ?? {}, signal)).then((value) => ({
				ok: true,
				value
			}), (e) => ({
				ok: false,
				error: {
					code: "bad-request",
					message: message(e),
					details: { issues: [] }
				}
			}));
			return queue;
		}
	};
}
//#endregion
//#region src/api.js
const usagePath = "/backend/account/token_plan/remains_percent";
const searchPath = "/v1/coding_plan/search";
const messages = {
	AUTH: "请检查 MiniMax 订阅 Key、服务区域和套餐权限。",
	RATE_LIMIT: "MiniMax 请求过于频繁，请稍后重试。",
	TIMEOUT: "MiniMax 请求超时，请稍后重试。",
	NETWORK: "无法连接 MiniMax，请检查网络。",
	SERVER: "MiniMax 暂时无法处理请求，请稍后重试。",
	INVALID_RESPONSE: "无法识别 MiniMax 返回的数据。",
	INVALID_QUERY: "请输入有效的搜索内容。",
	WEB_ABORTED: "MiniMax 搜索已取消。"
};
function failure(code) {
	return Object.assign(new Error(messages[code]), { code });
}
async function request(account, fetchImpl, query, signal) {
	const { region, key } = account ?? {};
	if (region !== "cn" && region !== "global" || typeof key !== "string" || !/^[\x21-\x7e]+$/.test(key) || key.startsWith("sk-api-")) throw failure("AUTH");
	const origin = region === "cn" ? "https://api.minimax.cn" : "https://api.minimax.io";
	const search = query !== void 0;
	const timeout = AbortSignal.timeout(search ? 15e3 : 1e4);
	const combined = signal ? AbortSignal.any([timeout, signal]) : timeout;
	const headers = {
		Authorization: `Bearer ${key}`,
		Accept: "application/json"
	};
	if (search) headers["Content-Type"] = "application/json";
	let response, data;
	try {
		combined.throwIfAborted();
		response = await fetchImpl(origin + (search ? searchPath : usagePath), {
			method: search ? "POST" : "GET",
			headers,
			redirect: "error",
			signal: combined,
			...search ? { body: JSON.stringify({ q: query }) } : {}
		});
		if (response.ok) data = await response.json();
		combined.throwIfAborted();
	} catch (error) {
		if (signal?.aborted) throw failure("WEB_ABORTED");
		if (timeout.aborted || error?.name === "TimeoutError") throw failure("TIMEOUT");
		throw failure(response ? "INVALID_RESPONSE" : "NETWORK");
	}
	const status = data?.base_resp?.status_code;
	if ([401, 403].includes(response.status) || [
		1003,
		1004,
		1016
	].includes(status)) throw failure("AUTH");
	if (response.status === 429 || [1002, 1039].includes(status)) throw failure("RATE_LIMIT");
	if (!response.ok) throw failure("SERVER");
	if (!search || data?.base_resp !== void 0) {
		if (!Number.isInteger(status)) throw failure("INVALID_RESPONSE");
		if (status !== 0) throw failure("SERVER");
	}
	return data;
}
function quotaWindow(pool, id, prefix, end) {
	const status = pool[`${prefix}_status`];
	if (status === 3) return null;
	if (status !== 1 && status !== 2) throw failure("INVALID_RESPONSE");
	let remaining = 0;
	if (status === 1) {
		const used = pool[`${prefix}_used_percent`];
		if (typeof used !== "string" || !/^\d{1,3}(?:\.\d+)?%$/.test(used)) throw failure("INVALID_RESPONSE");
		remaining = Math.max(0, 100 - Number(used.slice(0, -1)));
	}
	return {
		id,
		remaining,
		resetAt: Number.isSafeInteger(end) && end > 0 && end <= 864e13 ? end : null
	};
}
async function readUsage(account, fetchImpl = fetch) {
	const data = await request(account, fetchImpl);
	const pool = Array.isArray(data.model_remains) && data.model_remains.find((row) => row?.model_name === "general");
	if (!pool) throw failure("INVALID_RESPONSE");
	return {
		windows: [quotaWindow(pool, "5h", "current_interval", pool.end_time), quotaWindow(pool, "7d", "current_weekly", pool.weekly_end_time)].filter(Boolean),
		updatedAt: Date.now()
	};
}
const text = (value, limit) => typeof value === "string" ? value.replace(/\s+/gu, " ").trim().slice(0, limit) : "";
function searchSources(data, key) {
	if (!Array.isArray(data?.organic)) throw failure("INVALID_RESPONSE");
	const seen = /* @__PURE__ */ new Set();
	const sources = [];
	for (const row of data.organic) {
		if (typeof row?.link !== "string" || row.link.length > 8192) continue;
		let url;
		try {
			url = new URL(row.link);
		} catch {
			continue;
		}
		if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || seen.has(url.href)) continue;
		const title = text(row.title, 512) || url.hostname;
		const snippet = text(row.snippet, 4096);
		const publishedAt = text(row.date, 64);
		if ([
			url.href,
			title,
			snippet,
			publishedAt
		].some((value) => value.includes(key))) continue;
		seen.add(url.href);
		sources.push({
			url: row.link.trim(),
			title,
			...snippet && { snippet },
			...publishedAt && { publishedAt }
		});
	}
	return {
		sources,
		truncated: false
	};
}
function createSearchProvider(getAccount, fetchImpl = fetch) {
	return Object.freeze({
		id: "moonrail-minimax",
		available: () => true,
		async search(input, signal) {
			if (signal?.aborted) throw failure("WEB_ABORTED");
			const query = typeof input?.query === "string" && input.query.trim();
			if (!query) throw failure("INVALID_QUERY");
			let account;
			try {
				account = await getAccount();
			} catch {
				throw failure("AUTH");
			}
			return searchSources(await request(account, fetchImpl, query, signal), account.key);
		}
	});
}
//#endregion
//#region src/model.js
const id = "moonrail-minimax";
const name$1 = "Moonrail for MiniMax";
const endpoints = /* @__PURE__ */ new Map([["cn", "https://api.minimax.cn/anthropic"], ["global", "https://api.minimax.io/anthropic"]]);
const subscriptionFetch = (input, init) => fetch(input, {
	...init,
	redirect: "error"
});
const models = ["MiniMax-M4", "MiniMax-M3.1-Flash"].map((model) => ({
	id: model,
	name: model,
	type: "chat",
	provider: id,
	api: "anthropic-messages",
	baseUrl: endpoints.get("cn"),
	input: ["text", "image"],
	contextWindow: 524288,
	maxTokens: 131072,
	cost: {
		input: 0,
		output: 0,
		cacheRead: 0,
		cacheWrite: 0
	},
	reasoning: true,
	thinkingLevelMap: {
		off: null,
		minimal: null,
		low: "low",
		medium: "medium",
		high: "high",
		xhigh: "xhigh",
		max: "max"
	},
	compat: {
		forceAdaptiveThinking: true,
		allowEmptySignature: true
	}
}));
function registerModels(ctx, getAccount) {
	async function account() {
		let value;
		try {
			value = await getAccount();
		} catch {
			throw new LlmError("MiniMax subscription credentials are unavailable", "AUTH_FAILED");
		}
		if (!value) throw new LlmError("MiniMax subscription is not connected", "MISSING_CREDENTIAL");
		if (!endpoints.has(value.region) || typeof value.key !== "string" || !/^[!-~]+$/.test(value.key)) throw new LlmError("Invalid MiniMax subscription credentials or region", "AUTH_FAILED");
		return {
			type: "api_key",
			key: value.key,
			region: value.region
		};
	}
	const transport = minimaxProvider();
	const piProvider = {
		id,
		name: name$1,
		baseUrl: endpoints.get("cn"),
		getModels: () => models,
		auth: { apiKey: {
			name: "MiniMax subscription key",
			async resolve({ credential }) {
				const baseUrl = endpoints.get(credential?.region);
				if (!baseUrl || !credential.key) return void 0;
				return {
					auth: {
						apiKey: credential.key,
						baseUrl
					},
					source: "stored credential"
				};
			}
		} },
		stream: (model, context, options) => transport.stream(model, context, {
			...options,
			fetch: subscriptionFetch
		}),
		streamSimple: (model, context, options) => transport.streamSimple(model, context, {
			...options,
			fetch: subscriptionFetch
		})
	};
	const profiles = /* @__PURE__ */ new Map([[id, {
		provider: id,
		displayName: name$1,
		piProvider,
		configuredMaxTokens: /* @__PURE__ */ new Map(),
		modelErrors: /* @__PURE__ */ new Map(),
		streamIdleTimeoutMs: 6e5,
		cacheRetention: "short",
		reasoning: "max",
		maxRequestImageBytes: 20 * 1024 * 1024,
		maxRequestImages: 50,
		imageOffloadCountQuantum: 10,
		requestImageBudgetCount: 20,
		requestImagePixelBudget: 2048 * 2048,
		requestImageMaxBytes: 1024 * 1024,
		maxImageBytes: 1024 * 1024,
		retryPolicy: resolveRetryPolicy({
			mode: "normal",
			maxRetries: 3,
			retryableCodes: [
				"RATE_LIMIT",
				"SERVER",
				"TIMEOUT",
				"TRANSPORT"
			]
		}, `${id}.retryPolicy`)
	}]]);
	const adapter = new PiAiAdapter({
		profiles: () => profiles,
		resolveApiKey: async () => {
			await account();
		},
		auth: {
			credentials: { read: async (provider) => provider === id ? account() : void 0 },
			authContext: {
				env: async () => void 0,
				fileExists: async () => false
			}
		},
		resolveAttachments: () => ctx.get?.("attachments") ?? ctx.attachments
	});
	ctx.llm.registerAdapter([id], adapter);
}
//#endregion
//#region src/account-channel.js
/**
* Open the account channel as a Connection route owned by this plugin.
*
* `connection.rpc.handle(channel, handler)` is `register(owner, channel,
* handler)` with the reading context as `owner`, and `register` reads
* `owner.webServer`. Cordis resolves that read on Connection's own fiber, and
* the official connection row has not injected webServer since DSH 0.1.5.
* Versions 1.3.6 to 1.5.0 wrote the running server onto that fiber through
* private Cordis fields. Cordis 4.1.0 (DSH 0.2.2) no longer reads them, so the
* channel never opened there, and on earlier hosts the write made Connection
* restart whenever the web server restarted.
*
* Pass this plugin's web context as the owner instead. It injects webServer,
* so the read resolves on this plugin's fiber and the route is disposed with
* that context. The request handler is still Connection's own, behind its
* Host/Origin check and authentication. No Connection or Cordis state is
* modified. Every Connection release from 0.1.2-alpha.2 to 0.2.2-rc.1
* implements `rpc.handle` this way; the 0.1.1 releases also read the authority
* option, which later releases ignore. DSH 0.2.3-alpha.2 uses owner.get()
* and requires authentication at the WebServer boundary. Keeping the same
* owner still ties the route to the lifetime of this plugin's web context.
*
* @param webCtx - this plugin's context while the DSH web server runs.
* @param channel - the channel path.
* @param handler - the endpoint handler Connection calls for each request.
* @returns the disposer of the route registration.
*/
function openAccountChannel(webCtx, channel, handler) {
	const connection = webCtx.connection;
	const options = { authority: "loopback" };
	if (typeof connection.register !== "function") return connection.rpc.handle(channel, handler, options);
	return connection.register(webCtx, channel, handler, options);
}
//#endregion
//#region src/index.js
const name = "moonrail-minimax";
const inject = [
	"llm",
	"credentials",
	"connection",
	"attachments",
	"web"
];
function apply(ctx) {
	const { getAccount, handler } = accounts(ctx.credentials, readUsage);
	registerModels(ctx, getAccount);
	ctx.web.registerSearchProvider(createSearchProvider(getAccount));
	ctx.inject(["webServer"], (webCtx) => {
		webCtx.effect(() => openAccountChannel(webCtx, "/moonrail-minimax", handler), "moonrail-minimax: account RPC");
	});
}
//#endregion
export { apply, inject, name };
