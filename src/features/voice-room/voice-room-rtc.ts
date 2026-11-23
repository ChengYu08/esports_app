import { Platform } from 'react-native';
import type { IRtcEngine, IRtcEngineEventHandler } from 'react-native-agora';

import { env } from '@/core/config/env';
import { startVoiceRoomBackground, stopVoiceRoomBackground, updateVoiceRoomMicrophone } from './voice-room-background';
import {
  clampMicVolume,
  clampPlaybackVolume,
  loadVoiceAudioPrefs,
  type VoiceAudioPrefs,
} from './voice-room-audio-settings';
import { useVoiceRoomSessionStore } from './voice-room-session';
import { setVoiceRoomOwnsAudioSession } from './voice-room-video-audio-session';

export type VoiceRtcCallbacks = {
  onUserJoined?: (uid: string) => void;
  onUserOffline?: (uid: string) => void;
  onUserMuted?: (uid: string, muted: boolean) => void;
  onRemoteAudioActive?: (uid: string) => void;
  onSpeakingChanged?: (uids: string[]) => void;
  onConnectionRejected?: () => void;
  onConnectionStateChanged?: (state: "connected" | "connecting" | "failed") => void;
};

/** joinChannel 被拒：用户仍在频道内（须等 Disconnected 后再 join） */
const ERR_JOIN_CHANNEL_REJECTED = -17;
const LEAVE_DISCONNECT_TIMEOUT_MS = 3000;
const JOIN_CONNECT_TIMEOUT_MS = 15_000;

let engine: IRtcEngine | null = null;
let handler: IRtcEngineEventHandler | null = null;
let activeChannelName: string | null = null;
let activeCallbacks: VoiceRtcCallbacks | undefined;
const remoteUserIds = new Set<string>();

/** 进出房串行，避免并发 join/leave 触发 -17 */
let rtcOpChain: Promise<unknown> = Promise.resolve();
let disconnectWaiters: Array<() => void> = [];

function loadAgora(appId = env.agoraAppId) {
  if (Platform.OS === 'web' || !appId) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-agora') as typeof import('react-native-agora');
  } catch {
    return null;
  }
}

function enqueueRtcOp<T>(op: () => Promise<T>): Promise<T> {
  const run = rtcOpChain.then(op, op);
  rtcOpChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function notifyDisconnected() {
  const waiters = disconnectWaiters;
  disconnectWaiters = [];
  waiters.forEach((resolve) => resolve());
}

function isDisconnectedState(state: number, agora: typeof import('react-native-agora')) {
  return (
    state === agora.ConnectionStateType.ConnectionStateDisconnected ||
    state === agora.ConnectionStateType.ConnectionStateFailed
  );
}

function waitUntilDisconnected(
  agora: typeof import('react-native-agora'),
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

export function isVoiceRtcAvailable() {
  return Boolean(loadAgora());
}

/**
 * 语音个人设置应用（音量/降噪/输出路由）。与 PC 端 useRtc 语义一致：
 * 引擎未就绪时调用只返回 false，由进房成功后的 applyVoiceAudioPrefs 兜底生效。
 */
function withVoiceRtcEngine(action: (engine: IRtcEngine, agora: NonNullable<ReturnType<typeof loadAgora>>) => number): boolean {
  const agora = loadAgora();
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

export async function joinVoiceRtc(options: {
  appId?: string;
  token: string;
  channelName: string;
  uid: number;
  callbacks?: VoiceRtcCallbacks;
}) {
  return enqueueRtcOp(() => joinVoiceRtcLocked(options));
}

async function joinVoiceRtcLocked(options: {
  appId?: string;
  token: string;
  channelName: string;
  uid: number;
  callbacks?: VoiceRtcCallbacks;
}) {
  const appId = options.appId || env.agoraAppId;
  const agora = loadAgora(appId);
  if (!agora) return false;
  if (engine && activeChannelName === options.channelName
      && engine.getConnectionState() === agora.ConnectionStateType.ConnectionStateConnected) {
    activeCallbacks = options.callbacks;
    return true;
  }
  if (engine) await leaveVoiceRtcLocked();
  return createEngineAndJoin(agora, appId, options, true);
}

async function createEngineAndJoin(
  agora: typeof import('react-native-agora'),
  appId: string,
  options: {
    token: string;
    channelName: string;
    uid: number;
    callbacks?: VoiceRtcCallbacks;
  },
  allowRetryOnRejected: boolean,
): Promise<boolean> {
  if (!engine) engine = agora.createAgoraRtcEngine();
  activeCallbacks = options.callbacks;
  useVoiceRoomSessionStore.getState().setMicrophoneMuted(true);
  setVoiceRoomOwnsAudioSession(Platform.OS, true);
  try {
    engine.initialize({ appId });
    engine.setChannelProfile(agora.ChannelProfileType.ChannelProfileCommunication);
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
  let finishJoin!: (error?: Error) => void;
  handler = {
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
      activeCallbacks?.onConnectionStateChanged?.(
        state === agora.ConnectionStateType.ConnectionStateConnected ? "connected" :
          isDisconnectedState(state, agora) ? "failed" : "connecting",
      );
      if (isDisconnectedState(state, agora)) {
        notifyDisconnected();
        finishJoin(new Error(`语音连接失败（${reason}）`));
      }
      if (reason === agora.ConnectionChangedReasonType.ConnectionChangedSameUidLogin
          || reason === agora.ConnectionChangedReasonType.ConnectionChangedBannedByServer
          || reason === agora.ConnectionChangedReasonType.ConnectionChangedRejectedByServer) {
        activeCallbacks?.onConnectionRejected?.();
      }
    },
  };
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
        clientRoleType: agora.ClientRoleType.ClientRoleBroadcaster,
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
    if (result === ERR_JOIN_CHANNEL_REJECTED && allowRetryOnRejected) {
      return createEngineAndJoin(agora, appId, options, false);
    }
    throw error;
  }
  activeChannelName = options.channelName;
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

/** 仅更新当前频道的凭证，防止旧房间的请求覆盖新连接。 */
export function renewVoiceRtcToken(channelName: string, token: string) {
  if (!engine || activeChannelName !== channelName) {
    return -1;
  }
  return engine.renewToken(token);
}

export function muteVoiceRtc(muted: boolean) {
  if (!engine) return -1;
  const result = engine.updateChannelMediaOptions({
    autoSubscribeAudio: true,
    publishMicrophoneTrack: !muted,
  });
  if (result !== 0) return result;
  const muteResult = engine.muteLocalAudioStream(muted);
  if (muteResult === 0) {
    if (!muted) {
      // 开麦后恢复音频路由：默认外放扬声器（避免 iOS 被 SDK 压到听筒），
      // 但用户在语音设置里明确选过「耳机/听筒」时尊重其偏好。
      // 走带守卫的 setVoiceSpeakerphone：异步回来时可能已退房（engine 置空）
      void loadVoiceAudioPrefs()
        .then((prefs) => {
          setVoiceSpeakerphone(prefs.speakerphone);
        })
        .catch(() => {});
    }
    useVoiceRoomSessionStore.getState().setMicrophoneMuted(muted);
    void startVoiceRoomBackground(!muted);
    void updateVoiceRoomMicrophone(!muted);
  }
  return muteResult;
}

export async function leaveVoiceRtc() {
  return enqueueRtcOp(() => leaveVoiceRtcLocked());
}

async function leaveVoiceRtcLocked() {
  if (!engine) return;
  const current = engine;
  const agora = loadAgora();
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
    activeChannelName = null;
    activeCallbacks = undefined;
    useVoiceRoomSessionStore.getState().setMicrophoneMuted(true);
    remoteUserIds.clear();
    await stopVoiceRoomBackground();
    setVoiceRoomOwnsAudioSession(Platform.OS, false);
  }
}
