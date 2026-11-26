import { Platform } from 'react-native';
import type { IRtcEngine, IRtcEngineEventHandler } from 'react-native-agora';

import { env } from '@/core/config/env';
import { logger } from '@/core/logging/logger';
import { loadAgoraModule, type AgoraModule } from './voice-rtc-sdk';
import { startVoiceRoomBackground, stopVoiceRoomBackground, updateVoiceRoomMicrophone } from './voice-room-background';
import {
  clampMicVolume,
  clampPlaybackVolume,
  loadVoiceAudioPrefs,
  type VoiceAudioPrefs,
} from './voice-room-audio-settings';
import { useVoiceRoomSessionStore } from './voice-room-session';
import { setVoiceRoomOwnsAudioSession } from './voice-room-video-audio-session';
import { createVoiceRtcLifecycle } from './voice-rtc-lifecycle';
import { createVoiceRtcRoleCoordinator, type VoiceRtcRole } from './voice-rtc-role';

/** 服务端签发的频道语音资格：在麦为主播（可发布），不在麦为观众（只收） */
export type VoiceRtcPublishRole = 'BROADCASTER' | 'AUDIENCE';
export type VoiceRtcConnectionState = 'connected' | 'connecting' | 'failed';
/** 连接被拒的原因：同账号在其它设备登录、被服务端封禁、被服务端拒绝 */
export type VoiceRtcRejectReason = 'same-uid' | 'banned' | 'rejected';

export type VoiceRtcCallbacks = {
  onUserJoined?: (uid: string) => void;
  onUserOffline?: (uid: string) => void;
  onUserMuted?: (uid: string, muted: boolean) => void;
  onRemoteAudioActive?: (uid: string) => void;
  onSpeakingChanged?: (uids: string[]) => void;
  onConnectionRejected?: (reason: VoiceRtcRejectReason) => void;
  /** 凭证将在 30 秒后过期（SDK 回调），应静默续期而不打断连接 */
  onTokenWillExpire?: () => void;
  /** 凭证已失效（SDK 回调），需要重新准入后续期或重入 */
  onTokenExpired?: () => void;
  /** 本地音频发布状态变化（SDK StreamPublishState，3 为发布成功） */
  onAudioPublishStateChanged?: (newState: number) => void;
  onConnectionStateChanged?: (state: VoiceRtcConnectionState) => void;
};

/** 当前连接的本地快照，供上层判断是否需要续期、切角色或重入 */
export type VoiceRtcSnapshot = {
  channelName: string | null;
  uid: number | null;
  /** 是否为频道房的直播场景 */
  live: boolean;
  /** SDK 已确认的角色（仅直播场景） */
  role: VoiceRtcRole | null;
  /** 最近的本地音频发布状态，尚未收到回调时为 null */
  publishState: number | null;
  connection: VoiceRtcConnectionState;
  connected: boolean;
};

type JoinOptions = {
  appId?: string;
  token: string;
  channelName: string;
  uid: number;
  callbacks?: VoiceRtcCallbacks;
  /** 频道房使用直播场景并按 role 设定主播/观众（对齐 PC 端）；缺省为个人语聊房的通信场景 */
  live?: boolean;
  /** 服务端签发的发布资格，仅 live 时生效；缺省按观众处理，发布资格只信服务端 */
  role?: VoiceRtcPublishRole;
  /**
   * 强制重建连接：观众连接上角色切换未获 SDK 确认、或凭证续签失败时，
   * 必须退房重进才能以主播身份发布；跳过同频道幂等分支。
   */
  force?: boolean;
};

type VoiceRtcSession = {
  channelName: string;
  uid: number;
  live: boolean;
  publishState: number | null;
};

/** joinChannel 被拒：用户仍在频道内（须等 Disconnected 后再 join） */
const ERR_JOIN_CHANNEL_REJECTED = -17;
/** 与 SDK ErrorCode 一致：凭证无效 / 凭证过期 */
const ERR_INVALID_TOKEN = 110;
const ERR_TOKEN_EXPIRED = 109;
const LEAVE_DISCONNECT_TIMEOUT_MS = 3000;
const JOIN_CONNECT_TIMEOUT_MS = 15_000;
/**
 * 等待 SDK 上报续签结果的上限。SDK 已受理但未在限时内上报时按已受理处理：
 * 凭证真正失效会由 onTokenWillExpire / onTokenExpired 再次触发续期，不会静默断线。
 */
const TOKEN_RENEW_TIMEOUT_MS = 3_000;
/** SDK StreamPublishState.PubStatePublished */
const PUBLISH_STATE_PUBLISHED = 3;
const BROADCASTER: VoiceRtcRole = 1;
const AUDIENCE: VoiceRtcRole = 2;

let engine: IRtcEngine | null = null;
let activeAgora: AgoraModule | null = null;
let handler: IRtcEngineEventHandler | null = null;
let session: VoiceRtcSession | null = null;
let activeCallbacks: VoiceRtcCallbacks | undefined;
const remoteUserIds = new Set<string>();
/** 同一时刻最多一个续签在等待结果，新的续签取代尚未完成的等待 */
let renewalWaiter: ((code: number) => void) | null = null;
/** 每次连接独立持有角色状态，退房时释放 */
let roleCoordinator: ReturnType<typeof createVoiceRtcRoleCoordinator> | null = null;

/** 进出房与连接内操作串行，避免并发 join/leave 触发 -17 */
const rtcLifecycle = createVoiceRtcLifecycle();
let disconnectWaiters: Array<() => void> = [];


function notifyDisconnected() {
  const waiters = disconnectWaiters;
  disconnectWaiters = [];
  waiters.forEach((resolve) => resolve());
}

function isDisconnectedState(state: number, agora: AgoraModule) {
  return (
    state === agora.ConnectionStateType.ConnectionStateDisconnected ||
    state === agora.ConnectionStateType.ConnectionStateFailed
  );
}

function readConnectionState(agora: AgoraModule): number {
  try {
    return engine ? engine.getConnectionState() : agora.ConnectionStateType.ConnectionStateDisconnected;
  } catch {
    return agora.ConnectionStateType.ConnectionStateDisconnected;
  }
}

function waitUntilDisconnected(
  agora: AgoraModule,
  timeoutMs: number,
): Promise<void> {
  if (!engine) return Promise.resolve();
  try {
    if (isDisconnectedState(engine.getConnectionState(), agora)) {
      return Promise.resolve();
    }
  } catch {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      disconnectWaiters = disconnectWaiters.filter((item) => item !== finish);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    disconnectWaiters.push(finish);
  });
}

function finishRenewal(code: number) {
  const waiter = renewalWaiter;
  renewalWaiter = null;
  waiter?.(code);
}

export function isVoiceRtcAvailable() {
  return Boolean(activeAgora ?? loadAgoraModule());
}

/**
 * 语音个人设置应用（音量/降噪/输出路由）。与 PC 端 useRtc 语义一致：
 * 引擎未就绪时调用只返回 false，由进房成功后的 applyVoiceAudioPrefs 兜底生效。
 */
function withVoiceRtcEngine(action: (engine: IRtcEngine, agora: AgoraModule) => number): boolean {
  const agora = activeAgora ?? loadAgoraModule();
  if (!engine || !agora) return false;
  try {
    return action(engine, agora) === 0;
  } catch {
    return false;
  }
}

/** 设置麦克风采集音量（0-100，影响远端听到的响度），返回钳制后的值 */
export function setVoiceMicVolume(volume: number) {
  const normalized = clampMicVolume(volume);
  const ok = withVoiceRtcEngine((rtc) => rtc.adjustRecordingSignalVolume(normalized));
  return ok ? normalized : -1;
}

/** 设置扬声器播放音量（0-400，100 为原始音量），返回钳制后的值 */
export function setVoicePlaybackVolume(volume: number) {
  const normalized = clampPlaybackVolume(volume);
  const ok = withVoiceRtcEngine((rtc) => rtc.adjustPlaybackSignalVolume(normalized));
  return ok ? normalized : -1;
}

/** 开关 AI 降噪（平衡模式） */
export function setVoiceNoiseSuppression(enabled: boolean) {
  return withVoiceRtcEngine((rtc, agora) => rtc.setAINSMode(enabled, agora.AudioAinsMode.AinsModeBalanced));
}

/** 切换音频输出路由：true=手机外放扬声器，false=听筒/耳机（系统路由） */
export function setVoiceSpeakerphone(enabled: boolean) {
  return withVoiceRtcEngine((rtc) => rtc.setEnableSpeakerphone(enabled));
}

/**
 * 把本地语音偏好应用到当前引擎；引擎未就绪时静默跳过。
 * 进房成功后调用，使「未上麦时仅保存偏好，进房后自动生效」成立。
 */
export async function applyVoiceAudioPrefs(): Promise<VoiceAudioPrefs | null> {
  const prefs = await loadVoiceAudioPrefs();
  if (!engine) return null;
  setVoiceMicVolume(prefs.micVolume);
  setVoicePlaybackVolume(prefs.playbackVolume);
  setVoiceNoiseSuppression(prefs.noiseSuppression);
  setVoiceSpeakerphone(prefs.speakerphone);
  return prefs;
}

export async function joinVoiceRtc(options: JoinOptions) {
  return rtcLifecycle.exclusive(async (isCurrent) => {
    if (options.force) {
      // 重建：连接还挂在频道上时也必须先完整退出，否则幂等分支会再次跳过重入
      await leaveVoiceRtcLocked();
      if (!isCurrent()) {
        return false;
      }
      const joined = await createEngineAndJoin(loadAgoraModule(options.appId || env.agoraAppId) as AgoraModule, options.appId || env.agoraAppId, options, true, isCurrent);
      if (!isCurrent()) {
        if (joined) {
          await leaveVoiceRtcLocked();
        }
        return false;
      }
      return joined;
    }
    const joined = await joinVoiceRtcLocked(options, isCurrent);
    if (!isCurrent()) {
      if (joined) {
        await leaveVoiceRtcLocked();
      }
      return false;
    }
    return joined;
  });
}

async function joinVoiceRtcLocked(options: JoinOptions, isCurrent: () => boolean): Promise<boolean> {
  const appId = options.appId || env.agoraAppId;
  const agora = loadAgoraModule(appId);
  if (!agora) return false;
  if (engine && session && session.channelName === options.channelName && session.uid === options.uid
      && readConnectionState(agora) === agora.ConnectionStateType.ConnectionStateConnected) {
    activeCallbacks = options.callbacks;
    // 同一连接重复进房保持幂等，不重进频道；服务端资格变化时只切换角色
    const targetRole = toRtcRole(agora, options.role);
    if (session.live && !roleCoordinator?.isCurrent(targetRole)) {
      return applyVoiceRtcRoleLocked(options.channelName, options.token, targetRole, isCurrent);
    }
    return true;
  }
  if (engine) await leaveVoiceRtcLocked();
  if (!isCurrent()) {
    return false;
  }
  return createEngineAndJoin(agora, appId, options, true, isCurrent);
}

/** 服务端资格对应的 SDK 角色；直播场景下资格缺省按观众处理 */
function toRtcRole(agora: AgoraModule, role?: VoiceRtcPublishRole): VoiceRtcRole {
  if (role === 'BROADCASTER') {
    return agora.ClientRoleType.ClientRoleBroadcaster;
  }
  return agora.ClientRoleType.ClientRoleAudience;
}

async function createEngineAndJoin(
  agora: AgoraModule,
  appId: string,
  options: JoinOptions,
  allowRetryOnRejected: boolean,
  isCurrent: () => boolean,
): Promise<boolean> {
  if (!engine) engine = agora.createAgoraRtcEngine();
  activeAgora = agora;
  activeCallbacks = options.callbacks;
  useVoiceRoomSessionStore.getState().setMicrophoneMuted(true);
  setVoiceRoomOwnsAudioSession(Platform.OS, true);
  try {
    engine.initialize({ appId });
    // 个人语聊房沿用通信场景（所有人都是主播）；频道房使用直播场景，与 PC 端保持一致，
    // 主播/观众由服务端按麦位资格决定并在同一连接内切换
    engine.setChannelProfile(options.live
      ? agora.ChannelProfileType.ChannelProfileLiveBroadcasting
      : agora.ChannelProfileType.ChannelProfileCommunication);
    // Chatroom 场景：频繁上下麦时保持音频路由稳定在扬声器，
    // 避免 SDK 按"纯听众"角色把输出压到听筒（iOS 上表现为必须先开麦才能听到声音）
    engine.setAudioScenario(agora.AudioScenarioType.AudioScenarioChatroom);
    engine.enableAudio();
    engine.setEnableSpeakerphone(true);
  } catch (error) {
    setVoiceRoomOwnsAudioSession(Platform.OS, false);
    throw error;
  }
  const current = engine;
  // 通信场景下所有人都是主播，角色仅在直播场景有意义
  const clientRoleType = options.live ? toRtcRole(agora, options.role) : agora.ClientRoleType.ClientRoleBroadcaster;
  const requestRole = (role: VoiceRtcRole) =>
    current.setClientRole(role, { audienceLatencyLevel: agora.AudienceLatencyLevelType.AudienceLatencyLevelUltraLowLatency });
  roleCoordinator = options.live
    ? createVoiceRtcRoleCoordinator(clientRoleType, requestRole)
    : null;
  let finishJoin!: (error?: Error) => void;
  handler = {
    onAudioPublishStateChanged: (channel, _oldState, newState) => {
      if (engine !== current || channel !== options.channelName) {
        return;
      }
      if (session) {
        session.publishState = newState;
      }
      activeCallbacks?.onAudioPublishStateChanged?.(newState);
    },
    // 只接受当前连接的续签结果：旧连接在途的结果不能结束新连接的等待
    onRenewTokenResult: (_connection, _token, code) => {
      if (engine === current) {
        finishRenewal(code);
      }
    },
    onClientRoleChanged: (connection, _oldRole, newRole) => {
      if (engine === current && connection.channelId === options.channelName) {
        roleCoordinator?.changed(newRole);
      }
    },
    onClientRoleChangeFailed: (connection, reason, currentRole) => {
      if (engine === current && connection.channelId === options.channelName) {
        logger.warn('voice_rtc.role_change_failed', { reason, currentRole });
        roleCoordinator?.failed(reason, currentRole);
      }
    },
    // 凭证将过期与已失效是两个不同阶段：前者静默续期，后者需要重新准入
    onTokenPrivilegeWillExpire: () => {
      if (engine === current) {
        activeCallbacks?.onTokenWillExpire?.();
      }
    },
    onRequestToken: () => {
      if (engine === current) {
        activeCallbacks?.onTokenExpired?.();
      }
    },
    onJoinChannelSuccess: (connection) => {
      if (engine === current && connection.channelId === options.channelName && connection.localUid === options.uid) {
        finishJoin();
      }
    },
    onUserJoined: (_connection, uid) => {
      const userId = String(uid);
      remoteUserIds.add(userId);
      activeCallbacks?.onUserJoined?.(userId);
    },
    onUserOffline: (_connection, uid) => {
      const userId = String(uid);
      remoteUserIds.delete(userId);
      activeCallbacks?.onUserOffline?.(userId);
    },
    onUserMuteAudio: (_connection, uid, muted) =>
      activeCallbacks?.onUserMuted?.(String(uid), muted),
    onRemoteAudioStateChanged: (_connection, uid, state) => {
      // Starting/Decoding 说明对端音频流真实到达，即使漏掉 mute 广播也能据此纠正麦位状态
      if (state === 1 || state === 2) activeCallbacks?.onRemoteAudioActive?.(String(uid));
    },
    onAudioVolumeIndication: (_connection, speakers) => {
      activeCallbacks?.onSpeakingChanged?.(
        speakers
          .filter((speaker) => (speaker.volume ?? 0) > 20)
          .map((speaker) => String(speaker.uid)),
      );
    },
    onConnectionStateChanged: (_connection, state, reason) => {
      if (engine !== current) {
        return;
      }
      // 续签等待期间连接因凭证问题变化，按失败结束而不是等到超时
      if (isDisconnectedState(state, agora)) {
        if (reason === agora.ConnectionChangedReasonType.ConnectionChangedInvalidToken) {
          finishRenewal(ERR_INVALID_TOKEN);
        }
        if (reason === agora.ConnectionChangedReasonType.ConnectionChangedTokenExpired) {
          finishRenewal(ERR_TOKEN_EXPIRED);
        }
      }
      activeCallbacks?.onConnectionStateChanged?.(
        state === agora.ConnectionStateType.ConnectionStateConnected ? "connected" :
          isDisconnectedState(state, agora) ? "failed" : "connecting",
      );
      if (isDisconnectedState(state, agora)) {
        notifyDisconnected();
        finishJoin(new Error(`语音连接失败（${reason}）`));
      }
      const rejectReason =
        reason === agora.ConnectionChangedReasonType.ConnectionChangedSameUidLogin ? "same-uid" :
          reason === agora.ConnectionChangedReasonType.ConnectionChangedBannedByServer ? "banned" :
            reason === agora.ConnectionChangedReasonType.ConnectionChangedRejectedByServer ? "rejected" : null;
      if (rejectReason) {
        activeCallbacks?.onConnectionRejected?.(rejectReason);
      }
    },
  };
  if (options.live) {
    // 进房前设定角色（对齐 PC 端 join 前 setClientRole）；进房前设为主播时 SDK 不再回调
    // onClientRoleChanged，协调器以初始角色作为已确认状态
    const roleResult = requestRole(clientRoleType);
    if (roleResult !== 0) {
      await leaveVoiceRtcLocked();
      throw new Error(`设置语音角色失败（${roleResult}）`);
    }
  }
  const joinHandler = handler;
  let result = 0;
  const joined = new Promise<void>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => finishJoin(new Error('语音连接超时，请重试')), JOIN_CONNECT_TIMEOUT_MS);
    finishJoin = (error) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    };
    try {
      current.registerEventHandler(joinHandler);
      current.enableAudioVolumeIndication(200, 3, true);
      result = current.joinChannel(options.token, options.channelName, options.uid, {
        autoSubscribeAudio: true,
        publishMicrophoneTrack: false,
        clientRoleType,
      });
      if (result !== 0) {
        finishJoin(new Error(`声网进房失败（${result}）`));
      }
    } catch (error) {
      finishJoin(error instanceof Error ? error : new Error('声网进房失败'));
    }
  });
  try {
    // 返回0只代表请求已受理，实际接入成功后才允许上层确认业务归属。
    await joined;
  } catch (error) {
    await leaveVoiceRtcLocked();
    if (result === ERR_JOIN_CHANNEL_REJECTED && allowRetryOnRejected && isCurrent()) {
      return createEngineAndJoin(agora, appId, options, false, isCurrent);
    }
    throw error;
  }
  session = { channelName: options.channelName, uid: options.uid, live: Boolean(options.live), publishState: null };
  logger.info('voice_rtc.joined', { channelName: options.channelName, live: Boolean(options.live), role: clientRoleType });
  // 本地保存的音量/降噪/路由偏好进房后自动生效（面板里改设置也是实时生效）
  void applyVoiceAudioPrefs().catch(() => {});
  void startVoiceRoomBackground(false);
  return true;
}

export function getVoiceRtcRemoteUserIds() {
  return [...remoteUserIds];
}

export function clearVoiceRtcCallbacks() {
  activeCallbacks = undefined;
}

export function getVoiceRtcMuted() {
  return useVoiceRoomSessionStore.getState().microphoneMuted;
}

/** 当前连接的本地快照，不产生网络请求 */
export function getVoiceRtcSnapshot(): VoiceRtcSnapshot {
  const agora = activeAgora ?? loadAgoraModule();
  const state = agora ? readConnectionState(agora) : 1;
  const connected = Boolean(agora && state === agora.ConnectionStateType.ConnectionStateConnected);
  return {
    channelName: session?.channelName ?? null,
    uid: session?.uid ?? null,
    live: session?.live ?? false,
    // 角色只以协调器确认的结果为准，不另存副本
    role: roleCoordinator ? (roleCoordinator.isCurrent(BROADCASTER) ? BROADCASTER : AUDIENCE) : null,
    publishState: session?.publishState ?? null,
    connection: connected ? "connected" : agora && isDisconnectedState(state, agora) ? "failed" : "connecting",
    connected,
  };
}

/**
 * 仅更新当前频道的凭证并等待 SDK 上报结果，防止旧房间的请求覆盖新连接。
 * 返回 SDK 的结果码：0 成功，其余为失败（-1 表示未连接到该频道或调用异常）。
 */
export function renewVoiceRtcToken(channelName: string, token: string): Promise<number> {
  const current = engine;
  if (!current || !session || session.channelName !== channelName) {
    return Promise.resolve(-1);
  }
  finishRenewal(-1);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (code: number) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      if (renewalWaiter === finish) {
        renewalWaiter = null;
      }
      resolve(code);
    };
    const timer = setTimeout(() => {
      logger.warn('voice_rtc.token_renew_unreported', { channelName });
      finish(0);
    }, TOKEN_RENEW_TIMEOUT_MS);
    renewalWaiter = finish;
    try {
      const result = current.renewToken(token);
      if (result !== 0) {
        finish(result);
      }
    } catch {
      finish(-1);
    }
  });
}

/**
 * 频道房切换主播/观众并换用服务端按新资格签发的凭证（对齐 PC 端 applyChannelRole）。
 * 返回 false 表示未生效：连接已断开、凭证续签失败、SDK 拒绝或未确认角色切换。
 */
export function applyVoiceRtcRole(channelName: string, token: string, role: VoiceRtcPublishRole): Promise<boolean> {
  const agora = activeAgora ?? loadAgoraModule();
  if (!agora) {
    return Promise.resolve(false);
  }
  return rtcLifecycle.exclusive((isCurrent) => applyVoiceRtcRoleLocked(channelName, token, toRtcRole(agora, role), isCurrent)) as Promise<boolean>;
}

/** 已在串行队列内执行时直接调用，避免嵌套排队相互等待 */
async function applyVoiceRtcRoleLocked(
  channelName: string,
  token: string,
  role: VoiceRtcRole,
  isCurrent: () => boolean,
): Promise<boolean> {
  const current = engine;
  const agora = activeAgora ?? loadAgoraModule();
  if (!current || !agora || !session || !session.live || session.channelName !== channelName) {
    return false;
  }
  // 角色切换要求连接可用；断线或 SDK 自动重连期间交给上层重入恢复
  if (readConnectionState(agora) !== agora.ConnectionStateType.ConnectionStateConnected) {
    return false;
  }
  // 降为观众前先停止发送；升为主播时凭证必须先于角色生效，否则服务端会拒绝切换
  if (role === AUDIENCE) {
    muteVoiceRtc(true);
  }
  const renewCode = await renewVoiceRtcToken(channelName, token);
  if (!isCurrent() || engine !== current) {
    return false;
  }
  if (renewCode !== 0) {
    logger.warn('voice_rtc.token_renew_failed', { channelName, code: renewCode });
    return false;
  }
  const applied = await roleCoordinator?.switchTo(role);
  if (applied) {
    logger.info('voice_rtc.role_applied', { channelName, role });
  }
  return Boolean(applied);
}

export function muteVoiceRtc(muted: boolean) {
  const current = engine;
  if (!current) return -1;
  // 闭麦先停止发送，频道选项更新失败也不能跳过本地静音。
  if (muted) {
    const muteResult = current.muteLocalAudioStream(true);
    const updateResult = current.updateChannelMediaOptions({
      autoSubscribeAudio: true,
      publishMicrophoneTrack: false,
    });
    if (muteResult === 0) {
      useVoiceRoomSessionStore.getState().setMicrophoneMuted(true);
      void startVoiceRoomBackground(false);
      void updateVoiceRoomMicrophone(false);
    }
    return muteResult || updateResult;
  }
  // 直播场景只有主播能发布：角色未经 SDK 确认为主播前不打开发送
  if (session?.live && !roleCoordinator?.isCurrent(BROADCASTER)) {
    return -5;
  }
  const result = current.updateChannelMediaOptions({
    autoSubscribeAudio: true,
    publishMicrophoneTrack: true,
  });
  if (result !== 0) return result;
  const muteResult = current.muteLocalAudioStream(false);
  if (muteResult === 0) {
    // 开麦后恢复音频路由：默认外放扬声器（避免 iOS 被 SDK 压到听筒），
    // 但用户在语音设置里明确选过「耳机/听筒」时尊重其偏好。
    // 走带守卫的 setVoiceSpeakerphone：异步回来时可能已退房（engine 置空）
    void loadVoiceAudioPrefs()
      .then((prefs) => {
        setVoiceSpeakerphone(prefs.speakerphone);
      })
      .catch(() => {});
    useVoiceRoomSessionStore.getState().setMicrophoneMuted(muted);
    void startVoiceRoomBackground(true);
    void updateVoiceRoomMicrophone(true);
  }
  return muteResult;
}

/** 本地音频是否已发布成功（SDK 上报 StreamPublishState.PubStatePublished） */
export function isVoiceRtcPublishing() {
  return session?.publishState === PUBLISH_STATE_PUBLISHED;
}

export async function leaveVoiceRtc() {
  return rtcLifecycle.leave(() => leaveVoiceRtcLocked());
}

/** 退出意图发生时立即取消旧连接的进房、续期与切角色任务，不等待服务端退房。 */
export function invalidateVoiceRtcOperations() {
  rtcLifecycle.invalidate();
}

async function leaveVoiceRtcLocked() {
  roleCoordinator?.dispose();
  roleCoordinator = null;
  finishRenewal(-1);
  if (!engine) return;
  const current = engine;
  const agora = activeAgora ?? loadAgoraModule();
  try {
    // 先 leave，保留 handler 以收到 Disconnected，再 release（避免未断线就 join 触发 -17）
    current.leaveChannel();
    if (agora) await waitUntilDisconnected(agora, LEAVE_DISCONNECT_TIMEOUT_MS);
  } finally {
    try {
      if (handler) current.unregisterEventHandler(handler);
      current.release();
    } catch {
      // release 在异常态下可能抛错，状态仍须清空
    }
    notifyDisconnected();
    handler = null;
    engine = null;
    activeAgora = null;
    session = null;
    activeCallbacks = undefined;
    useVoiceRoomSessionStore.getState().setMicrophoneMuted(true);
    remoteUserIds.clear();
    await stopVoiceRoomBackground();
    setVoiceRoomOwnsAudioSession(Platform.OS, false);
  }
}
