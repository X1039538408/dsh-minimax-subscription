# 月轨 · MiniMax 订阅 v1.1.4

独立的 DSH 社区插件，适用于 DSH `0.3.0-rc.1` 至 `0.3.0-rc.5`、`0.4.0-rc.1`、`0.4.0-rc.2` 以及 `0.4.1-alpha.1`、`0.4.1-alpha.2`。保留原有账号记录，可以和月轨 Kimi 共存。

## 通过插件市场安装与更新（推荐）

在 DSH 的插件市场设置中添加自定义索引：

```text
https://raw.githubusercontent.com/X1039538408/dsh-plugins/main/market.json
```

刷新「发现」，找到 **月轨 · MiniMax 订阅**（包名 `dsh-moonrail-minimax`）即可安装；后续新版本上架后，在同一入口确认更新。

## 本地目录安装

1. 解压后，在 DSH 的「插件 → 添加插件」选择包含 package.json 的目录。按宿主提示重启。
2. 打开「设置 → 月轨 · MiniMax 订阅」，选择会员所在站点，填写 [国内站](https://platform.minimax.cn/console/plan) 或 [国际站](https://platform.minimax.io/console/plan) 的 `sk-cp-` 订阅 Key。仅在设置里输入，不要发到聊天中。需要先通过额度查询才会保存并启用。
3. 在 Moonrail for MiniMax 分组选择 MiniMax-M4 或 MiniMax-M3.1-Flash。使用 Anthropic 兼容接口，配置 512K 上下文、128K 最大输出，实际权限由套餐决定。支持宿主工具调用、图片输入和推理档位。
4. 同一 DSH 配置内所有会话共享当前账号。切换前先结束正在进行的任务。删除当前账号后不会自动使用其他账号。凭据保存在 DSH 本地凭据库。卸载前可逐个移除。
5. 额度为剩余比例，状态查询缓存约一分钟。点击刷新获取最新值。M4 仅受周额度限制，无限窗口不显示。额度用完后，平台可能自动扣除积分包，请在官方套餐设置管理。插件不会切换到按量密钥。

搜索服务标识为 `moonrail-minimax`，默认保留现有搜索配置。启用后，搜索内容将提交到当前账号对应的 MiniMax 站点。若有其他订阅插件接管搜索，先确认路由。手动检查更新会访问 GitHub 的 X1039538408/dsh-plugins 市场，只有收录之后才能返回版本。

本版使用订阅 Key，未提供 OAuth、自动续期或积分余额查询。额度接口缺失时不估算。限个人交互使用，详见 [M Plan 规则](https://platform.minimax.cn/docs/m-plan/usage-rules)。

## 开发

Node 24.13，pnpm 10.32.1。运行 `pnpm install --frozen-lockfile`、`pnpm build`、`pnpm test` 和 `pnpm pack`。九个版本均使用模拟凭据及网络，不消费真实额度。仓库已提交构建产物 `lib/`，通过市场 Git 地址安装时直接使用。

沿用 [月轨 Kimi](https://github.com/X1039538408/dsh-kimi-subscription) 的构建配置、测试加载器和账户通道。原项目 [BaronCyrus/dsh-kimi-subscription](https://github.com/BaronCyrus/dsh-kimi-subscription)，MIT 许可，版权声明随包保留。
