// 语聊大厅批量灌人引擎（仅测试环境）
// 用法：node pour-room.js <房间号> [密码] [--loop] [--keepalive]
// 对每个测试账号执行：密码登录 → 换业务 token →（如在别的房间先退出）→ 频道房预检 + 准入
//   → 融云 Server API 加入聊天室（房间成员列表读融云实时成员，必须这步才能在房间里可见）
// 注意：融云会自动移出离线成员（实测约 30~40 秒），--loop 模式每 25 秒续灌一轮保持在线；
//   若融云控制台开通了「聊天室保活成员」服务，--keepalive 一次性把账号加入保活名单可永久保持。
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

// 业务 token 缓存（续用同一会话避免"语音房正在其他设备使用"冲突），仅本机使用
const TOKEN_CACHE_PATH = path.join(__dirname, ".pour-tokens.json");

function loadTokenCache() {
  try {
    return JSON.parse(fs.readFileSync(TOKEN_CACHE_PATH, "utf8"));
  } catch {
    return {};
  }
}

function saveTokenCache(cache) {
  fs.writeFileSync(TOKEN_CACHE_PATH, JSON.stringify(cache, null, 2), { mode: 0o600 });
}

// ─── 测试环境配置 ───
const SSO_BASE = "https://api.yingbowl.com";
const DJ_API_BASE = "https://djapi.yingbowl.com/api/dj-service";
const RC_API_BASE = "http://api.rong-api.com";
const CLIENT_ID = "dianjing-pc";
const CLIENT_SECRET = "NgMI47zZU0dJyGQvzygjU1eVE06PalWa";
const ACCESS_KEY = "3qXyB7uf";
const RC_APP_KEY = "pvxdm17jp021r";
const RC_APP_SECRET = "V2ID1tiQjV";

// ─── 灌入账号配置（克劳德大小姐系列测试号，密码统一） ───
const PHONE_START = 19000000006;
const PHONE_END = 19000000015;
const LOGIN_PASSWORD = "1953124aqw!";
const USER_DELAY_MS = 500;
// 循环续灌间隔：融云约 30~40 秒移出离线成员，25 秒一轮保证列表不断档
const LOOP_INTERVAL_MS = 25000;

const md5 = (s) => crypto.createHash("md5").update(s, "utf8").digest("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 与 PC 端 customEncodeURIComponent 保持一致（部分保留字符二次编码）
const customEncodeURIComponent = (str) =>
  encodeURIComponent(str).replace(/[*~!()']/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

const buildSign = (data, timestamp, random) =>
  md5(`PZTimestamp=${timestamp}&Random=${random}&2147483647=${customEncodeURIComponent(JSON.stringify(data ?? {}))}&accessKey=${ACCESS_KEY}`);

const randomString = (len) => {
  const chars = "0123456789";
  let result = "";
  for (let i = 0; i < len; i++) result += chars.charAt(Math.floor(Math.random() * chars.length));
  return result;
};

// SSO 网关签名请求头
const signHeaders = (body) => {
  const timestamp = Date.now();
  const random = randomString(6);
  return {
    "Content-Type": "application/json",
    PZVersion: "0.1.0",
    PZPlatform: CLIENT_ID,
    PZOs: "Unknown",
    PZTimestamp: String(timestamp),
    Random: random,
    Skey: "CLIENT",
    deviceId: "pour-room-script",
    sign: buildSign(body, timestamp, random),
  };
};

// 融云 Server API 请求头（签名：sha1(appSecret + nonce + timestamp)）
const rcHeaders = () => {
  const nonce = Math.ceil(Math.random() * 1e6).toString();
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = crypto.createHash("sha1").update(RC_APP_SECRET + nonce + timestamp).digest("hex");
  return {
    "Content-Type": "application/x-www-form-urlencoded",
    "RC-App-Key": RC_APP_KEY,
    "RC-Nonce": nonce,
    "RC-Timestamp": timestamp,
    "RC-Signature": signature,
  };
};

async function rcPost(path, params) {
  const res = await fetch(`${RC_API_BASE}${path}`, {
    method: "POST",
    headers: rcHeaders(),
    body: new URLSearchParams(params).toString(),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.code !== 200) {
    throw new Error(`融云接口 ${path} 失败: HTTP ${res.status} ${JSON.stringify(data)}`);
  }
  return data;
}

// 密码登录拿 SSO token（含 id_token）
async function passwordLogin(phone) {
  const body = { grant_type: "password", username: phone, password: md5(LOGIN_PASSWORD), scope: "openid" };
  const res = await fetch(`${SSO_BASE}/api/auth/oauth2/token`, {
    method: "POST",
    headers: { ...signHeaders(body), AUTHORIZATION: `basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64")}` },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!data?.access_token || !data?.id_token) {
    throw new Error(`登录失败: ${data?.info || data?.message || `HTTP ${res.status}`}`);
  }
  return data;
}

// idToken 换业务 token；带 previousToken 时续用同一会话（token 不变，规避换设备冲突）
async function exchangeBusinessToken(idToken, previousToken) {
  const res = await fetch(`${DJ_API_BASE}/client/v1/user/public/login/idtoken`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: { idToken, registerWay: "PASSWORD", ...(previousToken ? { previousToken } : {}) },
    }),
  });
  const data = await res.json().catch(() => null);
  if (data?.code !== "SUCCESS" || !data?.data?.token) {
    throw new Error(`换业务 token 失败: ${data?.info || `HTTP ${res.status}`}`);
  }
  return data.data;
}

// 登录并返回业务 token：优先续用缓存 token，缓存失效时回退全新登录
async function resolveBusinessToken(phone, tokenCache) {
  const ssoToken = await passwordLogin(phone);
  const cached = tokenCache[phone];
  if (cached) {
    try {
      const business = await exchangeBusinessToken(ssoToken.id_token, cached);
      return business;
    } catch {
      // 缓存 token 已失效（后端重启/过期），回退全新登录
    }
  }
  return exchangeBusinessToken(ssoToken.id_token);
}

// 业务接口 POST（panzhi R 包络，token 请求头认证）
async function bizPost(path, token, body) {
  const res = await fetch(`${DJ_API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", token },
    body: JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => null);
  return { envelope: data, httpStatus: res.status };
}

// 拉取当前登录用户信息（拿 userId/nickname）
async function fetchLoginInfo(token) {
  const { envelope } = await bizPost("/client/v1/user/login/info", token);
  if (envelope?.code !== "SUCCESS" || !envelope?.data) {
    throw new Error(`拉取用户信息失败: ${envelope?.info || "响应异常"}`);
  }
  return envelope.data;
}

// 查询当前账号所在房间（不在任何房间时 data 为 null）
async function getJoinedRoom(token) {
  const { envelope } = await bizPost("/client/v1/voiceRoom/joined/current", token, {});
  if (envelope?.code !== "SUCCESS") {
    throw new Error(`查询在房状态失败: ${envelope?.info || "响应异常"}`);
  }
  return envelope.data ?? null;
}

// 退出当前房间
async function leaveRoom(roomId, roomVersion, token) {
  await bizPost(`/client/v1/voiceRoom/${encodeURIComponent(roomId)}/leave?roomVersion=${encodeURIComponent(String(roomVersion))}`, token, {});
}

// 频道房预检（校验密码与容量）
async function preflightJoin(roomId, requestId, token, password) {
  const { envelope } = await bizPost("/client/v1/channel/rooms/preflight", token, {
    action: { roomId, requestId, ...(password ? { password } : {}) },
  });
  if (envelope?.code !== "SUCCESS") {
    throw new Error(`预检失败: ${envelope?.info || "响应异常"}`);
  }
  return envelope.data;
}

// 频道房正式准入
async function joinChannelRoom(roomId, requestId, token, password) {
  const { envelope } = await bizPost("/client/v1/channel/rooms/join", token, {
    action: { roomId, requestId, ...(password ? { password } : {}) },
  });
  if (envelope?.code !== "SUCCESS" || !envelope?.data) {
    throw new Error(`进房失败: ${envelope?.info || "响应异常"}`);
  }
  return envelope.data;
}

// 预检 + 正式准入；设备占用错误（"语音房正在其他设备使用"）说明上一会话的进房
// 阶段未过期（后端 JOIN_TIMEOUT_MS = 60 秒），等待后换新 requestId 重试
async function preflightAndJoin(roomId, token, password, retries = 2) {
  for (let attempt = 0; ; attempt++) {
    const requestId = crypto.randomUUID();
    try {
      const preflightRoom = await preflightJoin(roomId, requestId, token, password);
      const room = await joinChannelRoom(roomId, requestId, token, password);
      return { room, preflightRoom };
    } catch (error) {
      const busy = (error.message || "").includes("其他设备使用");
      if (!busy || attempt >= retries) throw error;
      console.log(`      房间会话切换中，等待 45 秒后重试（${attempt + 1}/${retries}）...`);
      await sleep(45000);
    }
  }
}

// 单个用户灌入流程，返回 { userId, nickname }
async function pourUser(phone, roomId, password, tokenCache) {
  // 1. 密码登录 → 业务 token（优先续用缓存会话）
  const business = await resolveBusinessToken(phone, tokenCache);
  const token = business.token;
  tokenCache[phone] = token;

  // 2. 用户信息
  const profile = await fetchLoginInfo(token);
  const userId = String(profile.id);
  const nickname = profile.nickname || phone;

  // 3. 如在其他房间先退出（对齐 App 大厅进房逻辑）
  const joined = await getJoinedRoom(token);
  const joinedId = joined ? String(joined.id ?? joined.roomId ?? joined.voiceRoomId ?? "") : "";
  if (joinedId && joinedId !== String(roomId)) {
    await leaveRoom(joinedId, joined.roomVersion ?? "", token).catch(() => {});
  }

  // 4. 预检 + 正式准入（含设备冲突等待重试）
  const { room, preflightRoom } = await preflightAndJoin(roomId, token, password);

  // 5. 融云加入聊天室（成员列表读融云实时成员，必须这步才真正在房间里）
  const chatroomId = room.rongChatroomId || preflightRoom.rongChatroomId;
  if (!chatroomId) {
    throw new Error(`进房成功但未返回融云聊天室 ID，响应: ${JSON.stringify(room).slice(0, 300)}`);
  }
  await rcPost("/chatroom/join.json", { userId, chatroomId });

  // 6. 确认已在融云聊天室
  const exist = await rcPost("/chatroom/user/exist.json", { userId, chatroomId });
  const inRoom = exist?.isInChrm === true || exist?.isInChrm === 1;
  if (!inRoom) {
    throw new Error(`融云在房确认失败: ${JSON.stringify(exist)}`);
  }
  return { userId, nickname, chatroomId };
}

async function main() {
  const args = process.argv.slice(2);
  const loopMode = args.includes("--loop");
  const keepaliveMode = args.includes("--keepalive");
  const positional = args.filter((arg) => !arg.startsWith("--"));
  const roomId = Number(positional[0]);
  const password = positional[1] || "";
  if (!Number.isInteger(roomId) || roomId <= 0) {
    console.error("用法: node pour-room.js <房间号> [密码] [--loop] [--keepalive]");
    process.exit(1);
  }

  const phones = [];
  for (let phone = PHONE_START; phone <= PHONE_END; phone++) phones.push(String(phone));
  console.log(`房间 ${roomId}，灌入 ${phones.length} 个账号（${phones[0]} ~ ${phones[phones.length - 1]}）${password ? "（密码房）" : ""}\n`);

  const tokenCache = loadTokenCache();
  let success = 0;
  let chatroomId = "";
  const pouredUserIds = [];
  const failures = [];
  for (const phone of phones) {
    try {
      const result = await pourUser(phone, roomId, password, tokenCache);
      saveTokenCache(tokenCache);
      chatroomId = result.chatroomId;
      pouredUserIds.push(result.userId);
      console.log(`✅ ${phone} id=${result.userId} ${result.nickname} → ${result.chatroomId}`);
      success++;
    } catch (error) {
      console.log(`❌ ${phone} ${error.message}`);
      failures.push({ phone, reason: error.message });
    }
    await sleep(USER_DELAY_MS);
  }

  console.log(`\n完成: ${success} 成功 / ${failures.length} 失败`);
  if (failures.length > 0) {
    for (const failure of failures) console.log(`  - ${failure.phone}: ${failure.reason}`);
  }

  // 保活成员：融云控制台开通「聊天室保活成员」服务后，加入保活名单的用户
  // 离线后不再被自动移出；未开通时接口报 1009，提示后继续。
  if (keepaliveMode && chatroomId) {
    console.log("\n尝试把账号加入融云保活成员名单...");
    for (const userId of pouredUserIds) {
      try {
        await rcPost("/chatroom/keepalive/add.json", { userId });
        console.log(`  已加入保活: ${userId}`);
      } catch (error) {
        console.log(`⚠️  ${userId} 保活失败: ${error.message}`);
        console.log("   （需先在融云控制台开通「聊天室保活成员」服务）");
        break;
      }
    }
  }

  // 循环续灌：融云约 30~40 秒自动移出离线成员，每 25 秒重新灌入保持成员列表可见
  if (loopMode && chatroomId) {
    console.log(`\n进入循环续灌模式（每 ${LOOP_INTERVAL_MS / 1000} 秒一轮，Ctrl+C 退出）...`);
    for (let round = 1; ; round++) {
      await sleep(LOOP_INTERVAL_MS);
      let inRoom = 0;
      for (const userId of pouredUserIds) {
        try {
          await rcPost("/chatroom/join.json", { userId, chatroomId });
          inRoom++;
        } catch {
          // 单个失败不影响本轮其他成员，下轮重试
        }
      }
      console.log(`第 ${round} 轮续灌完成: ${inRoom}/${pouredUserIds.length} 在房`);
    }
  } else if (success > 0) {
    console.log("\n提示：融云会在约 30~40 秒后自动移出离线成员，如需持续保持请加 --loop 参数。");
  }

  if (failures.length > 0) process.exit(1);
}

main().catch((error) => {
  console.error("FAILED:", error.message);
  process.exit(1);
});
