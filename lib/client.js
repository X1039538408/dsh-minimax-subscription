window.__ModuleLoader__.load({
	id: "dsh-moonrail-minimax",
	factory: (require) => {
		var module = { exports: {} };
		module.exports;
		let react = require("react");
		let _deepseek_ai_dsh_client_ui_primitives = require("@deepseek-ai/dsh-client-ui-primitives");
		let react_jsx_runtime = require("react/jsx-runtime");
		//#region src/ui.js
		const provider = "moonrail-minimax";
		const validKey = (value) => /^sk-cp-[!-~]{8,2048}$/.test(value.trim());
		function quotaRows(usage, model = "") {
			if (!Array.isArray(usage?.windows)) return [];
			return (/^(?:minimax-m4|deepseek[- ]v4\.1[- ]flash)$/i.test(model) ? ["7d"] : ["5h", "7d"]).map((id) => usage.windows.find((row) => row?.id === id && Number.isFinite(row.remaining) && row.remaining >= 0 && row.remaining <= 100)).filter(Boolean);
		}
		function percent(value) {
			return value > 0 && value < 1 ? "<1%" : `${Math.floor(value)}%`;
		}
		function countdown(resetAt, now, t) {
			if (!Number.isFinite(resetAt) || resetAt <= 0) return "";
			const minutes = Math.ceil((resetAt - now) / 6e4);
			if (minutes <= 0) return t("elapsed");
			const hours = Math.floor(minutes / 60);
			const parts = [
				hours >= 24 && `${Math.floor(hours / 24)}${t("day")}`,
				hours % 24 && `${hours % 24}${t("hour")}`,
				minutes % 60 && `${minutes % 60}${t("minute")}`
			];
			return t("resets").replace("{time}", parts.filter(Boolean).join(" "));
		}
		function createAccountStore(rpc) {
			const listeners = /* @__PURE__ */ new Set();
			let state = {}, generation = 0, timer;
			function publish(patch) {
				state = {
					...state,
					...patch
				};
				for (const notify of listeners) notify();
			}
			async function request(method, args = {}) {
				if (state.busy || method === "status" && state.loading) return false;
				const token = ++generation;
				publish(method === "status" ? { loading: true } : {
					busy: method,
					failed: null
				});
				try {
					const result = await rpc.call(`/${provider}`, method, args);
					if (token !== generation) return false;
					if (!result?.ok || !Array.isArray(result.value?.accounts)) throw new Error("RPC failed");
					const data = result.value;
					publish({
						data,
						latest: data.latest ?? state.latest,
						busy: null,
						loading: false,
						failed: null
					});
					return true;
				} catch {
					if (token === generation) publish({
						busy: null,
						loading: false,
						failed: method
					});
					return false;
				}
			}
			return {
				request,
				snapshot: () => state,
				subscribe(notify) {
					listeners.add(notify);
					if (listeners.size === 1) {
						request("status");
						timer = setInterval(() => {
							if (!document.hidden) request("status");
						}, 6e4);
					}
					return () => {
						listeners.delete(notify);
						if (!listeners.size) clearInterval(timer);
					};
				}
			};
		}
		//#endregion
		//#region package.json
		var version = "1.1.4";
		//#endregion
		//#region src/client.jsx
		const inject = [
			"slots",
			"locale",
			"connection",
			"modelDirectories"
		];
		const NS = "settings.moonrailMinimax";
		const zh = {
			title: "月轨 · MiniMax 订阅",
			intro: "在模型选择器中选择 Moonrail for MiniMax，使用当前账号的订阅额度。",
			loading: "正在读取账号…",
			retry: "重试",
			failure: "操作未完成。请检查 DSH 连接后重试。",
			addFailed: "添加失败。请核对订阅 Key、账号名称与站点后重试。",
			accounts: "订阅账号",
			active: "使用中",
			select: "切换至此账号",
			remove: "移除",
			confirm: "确认移除",
			cancel: "取消",
			disconnect: "移除后将断开当前订阅，其他账号不会自动启用。",
			forget: "将从 DSH 移除此账号的凭据。",
			add: "添加账号",
			save: "添加并启用",
			region: "订阅站点",
			cn: "中国大陆",
			global: "国际站",
			label: "账号名称（可选）",
			key: "订阅 Key",
			getKey: "获取订阅 Key ↗",
			keyHint: "仅支持 sk-cp- 开头的订阅 Key。添加后将切换当前账号。",
			invalid: "请填写 sk-cp- 开头的完整订阅 Key。",
			quota: "剩余额度",
			refresh: "刷新额度",
			working: "处理中…",
			unavailable: "暂无额度数据，请刷新或核对订阅站点和密钥。",
			stale: "未能更新额度，请检查站点和订阅 Key 后刷新。",
			"5h": "5 小时",
			"7d": "每周",
			updated: "上次更新",
			credits: "积分余额",
			low: "额度偏低",
			empty: "额度已用完",
			overage: "用完适用额度后，MiniMax 可能自动扣除积分包。可在官方套餐管理中关闭自动扣除。",
			day: "天",
			hour: "小时",
			minute: "分钟",
			elapsed: "已到重置时间，请刷新",
			resets: "{time}后重置",
			search: "联网搜索",
			hint: "如需使用订阅搜索，请在 DSH 的搜索设置中选择 MiniMax（moonrail-minimax）。",
			latest: "市场版本",
			check: "检查更新",
			update: "可在插件市场更新。",
			same: "与当前版本一致。"
		};
		const en = {
			title: "Moonrail for MiniMax",
			intro: "Choose Moonrail for MiniMax in the model picker to use the active subscription.",
			loading: "Loading accounts…",
			retry: "Retry",
			failure: "Request failed. Check your DSH connection and retry.",
			addFailed: "Could not add account. Check the subscription key, label and region.",
			accounts: "Accounts",
			active: "Active",
			select: "Use account",
			remove: "Remove",
			confirm: "Confirm removal",
			cancel: "Cancel",
			disconnect: "This disconnects the subscription without activating another account.",
			forget: "Removes this credential from DSH.",
			add: "Add account",
			save: "Add and activate",
			region: "Region",
			cn: "Mainland China",
			global: "Global",
			label: "Account name (optional)",
			key: "Subscription key",
			getKey: "Get subscription key ↗",
			keyHint: "Use an sk-cp- subscription key. Adding an account activates it.",
			invalid: "Enter a complete sk-cp- subscription key.",
			quota: "Remaining quota",
			refresh: "Refresh quota",
			working: "Working…",
			unavailable: "Quota unavailable. Refresh or check the key and region.",
			stale: "Quota update failed. Check the region and key, then refresh.",
			"5h": "5 hours",
			"7d": "Weekly",
			updated: "Updated",
			credits: "Credits",
			low: "Low quota",
			empty: "Quota exhausted",
			overage: "MiniMax may spend credits when an applicable limit is reached. Disable automatic spending in your plan settings.",
			day: "d",
			hour: "h",
			minute: "m",
			elapsed: "Reset due. Refresh quota.",
			resets: "Resets in {time}",
			search: "Web search",
			hint: "Choose MiniMax (moonrail-minimax) in DSH search settings to use subscription search.",
			latest: "Market version",
			check: "Check for updates",
			update: "Updates are available through the plugin market.",
			same: "Version matches."
		};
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
`;
		function AddAccount({ t, busy, store, close }) {
			const [region, setRegion] = (0, react.useState)("cn");
			const [label, setLabel] = (0, react.useState)("");
			const [key, setKey] = (0, react.useState)("");
			async function submit(event) {
				event.preventDefault();
				if (busy || !validKey(key)) return;
				const saved = store.request("add", {
					label: label.trim(),
					region,
					key: key.trim()
				});
				setKey("");
				if (await saved) close?.();
			}
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("form", {
				className: "line",
				onSubmit: submit,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						role: "radiogroup",
						"aria-label": t("region"),
						className: "actions",
						children: [t("region"), ["cn", "global"].map((id) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							className: "actions",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "radio",
								name: "mrMiniRegion",
								checked: region === id,
								disabled: busy,
								onChange: () => setRegion(id)
							}), t(id)]
						}, id))]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						className: "field",
						children: [t("label"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Input, {
							type: "text",
							value: label,
							maxLength: 32,
							disabled: busy,
							autoComplete: "off",
							onChange: (e) => setLabel(e.target.value)
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "field",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "row",
								children: [t("key"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("a", {
									target: "_blank",
									rel: "noreferrer",
									href: region === "cn" ? "https://platform.minimax.cn/console/plan" : "https://platform.minimax.io/console/plan",
									children: t("getKey")
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Input, {
								type: "password",
								disabled: busy,
								value: key,
								placeholder: "sk-cp-…",
								"aria-label": t("key"),
								autoComplete: "off",
								spellCheck: false,
								onChange: (e) => setKey(e.target.value)
							}),
							key && !validKey(key) ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								role: "alert",
								className: "warning",
								children: t("invalid")
							}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: "muted",
								children: t("keyHint")
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "actions",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Button, {
							type: "submit",
							variant: "primary",
							disabled: busy || !validKey(key),
							children: t("save")
						}), close && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Button, {
							type: "button",
							variant: "outline",
							disabled: busy,
							onClick: close,
							children: t("cancel")
						})]
					})
				]
			});
		}
		function Quota({ data, active, t, action }) {
			const rows = quotaRows(data.usage);
			const now = Date.now();
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "card",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "row",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("h3", { children: [
							t("quota"),
							" · ",
							active.label
						] }), data.usage?.updatedAt && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
							className: "muted",
							children: [
								t("updated"),
								" ",
								new Date(data.usage.updatedAt).toLocaleString()
							]
						})] }), action]
					}),
					data.error || !rows.length ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						role: "status",
						className: "muted",
						children: t(data.error ? "stale" : "unavailable")
					}) : null,
					rows.map(({ id, remaining, resetAt }) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "field",
						"data-low": remaining <= 15,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "row",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t(id) }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [remaining <= 15 && `${t(remaining ? "low" : "empty")} · `, percent(remaining)] })]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "track",
								role: "meter",
								"aria-label": t(id),
								"aria-valuemin": 0,
								"aria-valuemax": 100,
								"aria-valuenow": remaining,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { style: { width: `${remaining}%` } })
							}),
							resetAt > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "muted",
								title: new Date(resetAt).toLocaleString(),
								children: countdown(resetAt, now, t)
							})
						]
					}, id)),
					Number.isFinite(data.usage?.credits) && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "row line",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("credits") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: data.usage.credits.toLocaleString() })]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: rows.some((row) => !row.remaining) ? "warning" : "muted",
						children: t("overage")
					})
				]
			});
		}
		function Settings({ store, t }) {
			const { data, busy, failed, latest } = (0, react.useSyncExternalStore)(store.subscribe, store.snapshot);
			const [adding, setAdding] = (0, react.useState)(false);
			const [removing, setRemoving] = (0, react.useState)(null);
			const active = data?.accounts.find((a) => a.id === data.activeId);
			const button = (label, click) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Button, {
				type: "button",
				variant: "outline",
				disabled: !!busy,
				onClick: click,
				children: t(label)
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: "mrMini",
				"aria-busy": !!busy,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", { children: t("title") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: "muted",
						children: t("intro")
					})] }),
					failed && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						role: "alert",
						className: "row warning",
						children: [t(failed === "add" ? "addFailed" : "failure"), button("retry", () => store.request("status"))]
					}),
					!data ? !failed && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						role: "status",
						children: t("loading")
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						active && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Quota, {
							data,
							active,
							t,
							action: button(busy === "refresh" ? "working" : "refresh", () => store.request("refresh"))
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "card",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "row",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: t("accounts") }), !!data.accounts.length && !adding && button("add", () => {
										setRemoving(null);
										setAdding(true);
									})]
								}),
								data.accounts.map(({ id, label, region }) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "row line",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "name",
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: label }),
											" · ",
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: "muted",
												children: t(region)
											}),
											id === data.activeId && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
												role: "status",
												className: "badge",
												children: [" · ", t("active")]
											})
										]
									}), removing === id ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
										className: "warning",
										children: t(id === data.activeId ? "disconnect" : "forget")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "actions",
										children: [button("cancel", () => setRemoving(null)), button("confirm", async () => {
											if (await store.request("remove", { id })) setRemoving(null);
										})]
									})] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "actions",
										children: [id !== data.activeId && button("select", () => {
											setRemoving(null);
											store.request("select", { id });
										}), button("remove", () => setRemoving(id))]
									})]
								}, id)),
								(!data.accounts.length || adding) && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(AddAccount, {
									t,
									store,
									busy: !!busy,
									close: data.accounts.length ? () => setAdding(false) : void 0
								}, data.accounts.length)
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "card",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: t("search") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: "muted",
								children: t("hint")
							})] }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "row line",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									role: "status",
									children: [
										"Moonrail · v",
										version,
										latest && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
											className: "muted",
											children: [
												t("latest"),
												" ",
												latest,
												" · ",
												t(latest === version ? "same" : "update")
											]
										})
									]
								}), button(busy === "checkUpdate" ? "working" : "check", () => store.request("checkUpdate"))]
							})]
						})
					] })
				]
			});
		}
		function QuotaLabel({ store, t, model }) {
			const { data, failed } = (0, react.useSyncExternalStore)(store.subscribe, store.snapshot);
			if (!data?.activeId || data.error || failed === "status") return null;
			const rows = quotaRows(data.usage, model);
			if (!rows.length) return null;
			const display = rows.map((row) => `${row.id} ${percent(row.remaining)}`).join("　");
			const low = rows.some((row) => row.remaining <= 15);
			const title = [
				`MiniMax · ${t("quota")} ${display}`,
				...rows.filter((r) => r.resetAt > 0).map((r) => `${t(r.id)} ${countdown(r.resetAt, Date.now(), t)}`),
				low && t("overage")
			].filter(Boolean).join("\n");
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				className: "mrMiniQuota",
				"data-low": low,
				title,
				role: "status",
				"aria-label": title,
				children: [low && "! ", display]
			});
		}
		function Composer({ directory, store, t }) {
			const { current } = (0, react.useSyncExternalStore)((fn) => directory.subscribe(fn), () => directory.getSnapshot());
			return current?.provider === "moonrail-minimax" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(QuotaLabel, {
				store,
				model: current.model,
				t
			}) : null;
		}
		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(NS, {
				zh,
				en
			}), "moonrail-minimax: locale");
			ctx.effect(() => {
				const tag = document.createElement("style");
				tag.dataset.plugin = "dsh-moonrail-minimax";
				tag.textContent = style;
				document.head.append(tag);
				return () => tag.remove();
			}, "moonrail-minimax: style");
			const t = ctx.locale.bind(NS);
			const store = createAccountStore(ctx.get("connection").rpc);
			ctx.slots.inject("settings.section", () => ctx.slots.register({
				name: "settings.section",
				id: provider,
				order: 18,
				locale: NS,
				label: () => t("title"),
				inject: () => ({
					t,
					store
				})
			}, Settings));
			ctx.slots.inject("conversation.input.right", () => ctx.slots.register({
				name: "conversation.input.right",
				id: `${provider}-usage`,
				order: 18,
				locale: NS,
				inject: (sessionId) => ({
					t,
					store,
					directory: ctx.modelDirectories.directoryFor(sessionId).store
				})
			}, Composer));
		}
		//#endregion
		module.exports = {
			inject,
			apply
		};
		return module.exports;
	}
});
