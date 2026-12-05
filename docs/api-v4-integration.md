# 移动端 API v4 中转配置

移动端业务 API、SSO 登录/时间同步，以及火山 VOD 的控制面请求统一 POST 到
`{EXPO_PUBLIC_API_V4_PROXY_BASE_URL}/api/v4/{英文词组}-{requestId}`。词组由本次请求 ID
派生，路径每次不同；Go 后端按 `/api/v4/` 前缀接收。V4 请求与响应按 Go 服务协议使用
ChaCha20-Poly1305 加密；业务调用仍使用原来的响应数据结构。

在对应的 `config/env/*.env` 或构建环境中设置：

| 变量 | 用途 |
| --- | --- |
| `EXPO_PUBLIC_API_V4_PROXY_BASE_URL` | 独立部署的 Go 服务域名，不含 `/api/v4` 路径 |
| `EXPO_PUBLIC_API_V4_PROXY_KEY_ID` | Go 服务 `V4_PROXY_ACTIVE_KEY_ID` 对应的 key ID |
| `EXPO_PUBLIC_API_V4_PROXY_KEY_SECRET` | Go 服务 `V4_PROXY_KEYS_JSON` 中该 ID 对应的密钥，UTF-8 至少 32 字节 |

Go 端的 `api_base`、`api_auth` 目标仍需指向原业务与 SSO 上游。移动端 VOD
控制面请求使用 `oss_base`，该目标需指向 `https://vod.volcengineapi.com`。
大文件的 TOS 上传仍使用业务接口返回的一次性地址直传，不经过 JSON API 中转。

`EXPO_PUBLIC_*` 值会被内联进应用包；V4 对称密钥可被客户端提取，不能替代
服务端鉴权、限流或风控。未配置代理域名或密钥时，客户端会明确报配置错误，
不会退回到旧业务域名直连。
