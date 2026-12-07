import {
  ChevronDown16Regular,
  ChevronLeft24Regular,
  ChevronRight16Regular,
  Dismiss24Regular,
} from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import {
  loadVoiceAudioPrefs,
  saveVoiceAudioPrefs,
  type VoiceAudioDevice,
  type VoiceAudioPrefs,
} from "@/features/voice-room/voice-room-audio-settings";
import {
  setVoiceMicVolume,
  setVoiceNoiseSuppression,
  setVoicePlaybackVolume,
  setVoiceSpeakerphone,
} from "@/features/voice-room/voice-room-rtc";

import type { EffectBlockItem, EffectBlocking } from "../api/effect-blocking.api";
import { blockedChannelEffects } from "../effect-blocking";
import { ChannelSheet } from "./ChannelSheet";
import { VolumeSlider } from "./VolumeSlider";

/** 音量图标按开/关状态切换（Figma 3215-120460）：音量 > 0 用「开」形，拖到 0 切「关」形 */
const micOnIcon = require("../../../../assets/svgs/channel-settings-mic.svg");
const micOffIcon = require("../../../../assets/svgs/channel-settings-mic-off.svg");
const speakerOnIcon = require("../../../../assets/svgs/channel-settings-speaker-on.svg");
const speakerOffIcon = require("../../../../assets/svgs/channel-settings-speaker-off.svg");
const checkIcon = require("../../../../assets/svgs/channel-settings-check.svg");

/** Figma 3215:120378 设备下拉气泡：宽 148、圆角 16、投影 */
const DROPDOWN_WIDTH = 148;

/** 防抖落盘间隔：拖动滑条过程中不每次写存储，停手后统一保存 */
const SAVE_DEBOUNCE_MS = 400;

/**
 * 扬声器可选路由。「耳机」实为「关外放、交给系统路由」：插了耳机走耳机，未插时走听筒，
 * 并不保证真有耳机——文案如实标注（根治见根目录 bug_todo.md 第 8 条 A 方案原生设备检测）
 */
const DEVICE_OPTIONS: { value: VoiceAudioDevice; label: string }[] = [
  { value: "phone", label: "手机" },
  { value: "headset", label: "听筒/耳机" },
];

function deviceLabel(value: VoiceAudioDevice) {
  const option = DEVICE_OPTIONS.find((item) => item.value === value);
  return option ? option.label : "手机";
}

/** 设计稿 3308-141517 降噪开关（Switch/Large-38）：轨道 38×20、圆钮 16、四周内边距 2；关态 #CCCCCC，开态品牌红 */
function VoiceSwitch({ value, onToggle, dark = false, disabled = false }: { value: boolean; onToggle: (next: boolean) => void; dark?: boolean; disabled?: boolean }) {
  const progress = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    progress.value = withTiming(value ? 1 : 0, { duration: 160, easing: Easing.out(Easing.quad) });
  }, [progress, value]);
  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [dark ? "#595959" : "#CCCCCC", disabled ? "#FF708D" : "#FE1F4C"]),
  }));
  const knobStyle = useAnimatedStyle(() => ({
    // 圆钮行程 = 轨道宽 38 − 左右内边距 2×2 − 圆钮宽 16，两端都停在内边距里
    transform: [{ translateX: progress.value * 18 }],
  }));
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      hitSlop={10}
      onPress={() => onToggle(!value)}
      style={styles.switch}
    >
      {/* reanimated 动画样式必须挂在 reanimated 的 Animated.View 上，挂在普通组件会崩 */}
      <Animated.View style={[styles.switchTrack, trackStyle]}>
        <Animated.View style={[styles.switchKnob, knobStyle]} />
      </Animated.View>
    </Pressable>
  );
}

type DeviceRowProps = {
  label: string;
  value: VoiceAudioDevice;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (value: VoiceAudioDevice) => void;
};

/** 设备选择行：右侧当前值 + 下箭头，点击弹出设备下拉气泡 */
function DeviceRow({ label, value, open, onOpenChange, onSelect }: DeviceRowProps) {
  return (
    <View>
      <Pressable
        accessibilityLabel={`选择${label}`}
        accessibilityRole="button"
        onPress={() => onOpenChange(!open)}
        style={styles.deviceRow}
      >
        <Text style={styles.deviceLabel}>{label}</Text>
        <View style={styles.deviceValue}>
          <Text style={styles.deviceValueText}>{deviceLabel(value)}</Text>
          {/* 设计稿下拉箭头 18×18（fluent 基础字形 16，显式放大对齐） */}
          <ChevronDown16Regular color="#FFFFFF" width={18} height={18} />
        </View>
      </Pressable>
      {open ? (
        <View style={styles.dropdown}>
          {DEVICE_OPTIONS.map((option) => (
            <Pressable
              key={option.value}
              accessibilityLabel={option.label}
              accessibilityRole="button"
              onPress={() => {
                onSelect(option.value);
                onOpenChange(false);
              }}
              style={styles.dropdownOption}
            >
              <Text style={styles.dropdownOptionText}>{option.label}</Text>
              {value === option.value ? <Image source={checkIcon} style={styles.dropdownCheck} contentFit="contain" /> : null}
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** 静态设备行：无可选项时仅展示当前路由来源（麦克风设备由系统路由管理，选择无实际效果，见 bug_todo.md 第 8 条） */
function StaticDeviceRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.deviceRow}>
      <Text style={styles.deviceLabel}>{label}</Text>
      <Text style={styles.deviceValueText}>{value}</Text>
    </View>
  );
}

type ChannelVoiceSettingsSheetProps = {
  visible: boolean;
  onClose: () => void;
  effectSettings?: EffectBlocking;
  effectLoading: boolean;
  effectError: boolean;
  onRetryEffects: () => void;
  onChangeEffect: (item: EffectBlockItem | "all", value: boolean) => void;
};

/**
 * 频道大厅「更多设置」语音设置面板（设计稿 3308-141517，无底部按钮）。
 * 语义对齐 PC 端 ChannelAudioSettings：音量/降噪/路由调节即实时生效并落盘本地偏好，无需确认按钮。
 */
export function ChannelVoiceSettingsSheet({ visible, onClose, effectSettings, effectLoading, effectError, onRetryEffects, onChangeEffect }: ChannelVoiceSettingsSheetProps) {
  const [prefs, setPrefs] = useState<VoiceAudioPrefs | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [openDropdown, setOpenDropdown] = useState<"speaker" | null>(null);
  const [effectPage, setEffectPage] = useState(false);

  useEffect(() => {
    if (!visible) {
      return;
    }
    let active = true;
    loadVoiceAudioPrefs().then((loaded) => {
      if (!active) return;
      setOpenDropdown(null);
      setPrefs(loaded);
    });
    return () => {
      active = false;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [visible]);

  function closeSettings() {
    setEffectPage(false);
    onClose();
  }

  /** 立即落盘（开关/设备选择类低频操作） */
  function persistNow(next: VoiceAudioPrefs) {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
    void saveVoiceAudioPrefs(next);
  }

  /** 防抖落盘（滑条拖动类高频操作） */
  function persistDebounced(next: VoiceAudioPrefs) {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      void saveVoiceAudioPrefs(next);
    }, SAVE_DEBOUNCE_MS);
  }

  function changeMicVolume(value: number) {
    if (!prefs) return;
    const next = { ...prefs, micVolume: value };
    setPrefs(next);
    setVoiceMicVolume(value);
    persistDebounced(next);
  }

  function changePlaybackVolume(value: number) {
    if (!prefs) return;
    const next = { ...prefs, playbackVolume: value };
    setPrefs(next);
    setVoicePlaybackVolume(value);
    persistDebounced(next);
  }

  function changeNoiseSuppression(enabled: boolean) {
    if (!prefs) return;
    const next = { ...prefs, noiseSuppression: enabled };
    setPrefs(next);
    setVoiceNoiseSuppression(enabled);
    persistNow(next);
  }

  function changeSpeakerphone(enabled: boolean) {
    if (!prefs) return;
    const next = { ...prefs, speakerphone: enabled };
    setPrefs(next);
    setVoiceSpeakerphone(enabled);
    persistNow(next);
  }

  return (
    <ChannelSheet
      visible={visible && prefs !== null}
      onClose={closeSettings}
      contentStyle={[styles.sheet, effectPage && styles.effectSheet]}
      scrollable
    >
      {prefs && effectPage ? (
        <View style={styles.effectContainer}>
          <View style={styles.effectHeader}>
            <Pressable accessibilityRole="button" accessibilityLabel="返回更多设置" hitSlop={8} onPress={() => setEffectPage(false)}><ChevronLeft24Regular color="#FFFFFF" /></Pressable>
            <Text style={styles.effectTitle}>特效屏蔽</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="关闭特效屏蔽" hitSlop={8} onPress={closeSettings}><Dismiss24Regular color="#FFFFFF" /></Pressable>
          </View>
          {effectLoading && !effectSettings ? (
            <View style={styles.effectRow}><Text style={styles.effectLabel}>正在加载特效屏蔽设置…</Text></View>
          ) : effectError && !effectSettings ? (
            <Pressable accessibilityRole="button" onPress={onRetryEffects} style={styles.effectRow}>
              <Text style={styles.effectLabel}>加载失败，点击重试</Text>
            </Pressable>
          ) : ([
            { label: "频道特效展示", key: "all" },
            { label: "送礼横幅滚动特效", key: "giftBanner" },
            { label: "礼物动画特效", key: "giftAnimation" },
            { label: "礼物轨迹特效", key: "giftTrajectory" },
            { label: "进场横幅", key: "entryEffect" },
            { label: "专属坐骑动画", key: "mountAnimation" },
          ] as const).map(({ label, key }, index, rows) => (
            <View key={key} style={[styles.effectRow, index === 0 ? styles.effectFirst : undefined, index === 1 ? styles.effectGroupFirst : undefined, index === rows.length - 1 ? styles.effectLast : undefined]}>
              <Text style={styles.effectLabel}>{label}</Text>
              <VoiceSwitch dark disabled={effectLoading || (key !== "all" && !effectSettings?.enabled)} value={key === "all" ? Boolean(!effectSettings?.eligible || effectSettings.enabled) : !blockedChannelEffects(effectSettings)[key]} onToggle={(value) => { if (!effectLoading) { onChangeEffect(key, !value); } }} />
            </View>
          ))}
        </View>
      ) : prefs ? (
        <View style={styles.container}>
          {/* 下拉气泡展开时拦截内容区的点击，点外部收起气泡（底部操作区在其外，按钮可直接点） */}
          {openDropdown ? (
            <Pressable accessibilityLabel="收起设备选择" style={styles.dropdownBackdrop} onPress={() => setOpenDropdown(null)} />
          ) : null}

          <View style={styles.titleRow}>
            <Text style={styles.title}>更多设置</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="关闭更多设置" hitSlop={8} onPress={closeSettings} style={styles.closeButton}>
              <Dismiss24Regular color="#FFFFFF" />
            </Pressable>
          </View>

          <View style={styles.contentGap}>
            <View style={styles.noiseRow}>
              <Text style={styles.noiseLabel}>降噪</Text>
              <VoiceSwitch dark value={prefs.noiseSuppression} onToggle={changeNoiseSuppression} />
            </View>
            <View style={styles.card}>
              {/* 采集设备由系统路由管理、选项无实际效果，先静态展示；待 A 方案（bug_todo.md 第 8 条）原生检测落地后恢复可选 */}
              <StaticDeviceRow label="麦克风设备" value="跟随系统" />
              <View style={styles.divider} />
              <View style={styles.sliderRow}>
                <Image source={prefs.micVolume > 0 ? micOnIcon : micOffIcon} style={styles.sliderIcon} contentFit="contain" />
                <View style={styles.slider}>
                  <VolumeSlider
                    accessibilityLabel="麦克风音量"
                    max={100}
                    value={prefs.micVolume}
                    onChange={changeMicVolume}
                  />
                </View>
              </View>
            </View>

            <View style={styles.card}>
              <DeviceRow
                label="扬声器设备"
                value={prefs.speakerphone ? "phone" : "headset"}
                open={openDropdown === "speaker"}
                onOpenChange={(open) => setOpenDropdown(open ? "speaker" : null)}
                onSelect={(device) => changeSpeakerphone(device === "phone")}
              />
              <View style={styles.divider} />
              <View style={styles.sliderRow}>
                <Image source={prefs.playbackVolume > 0 ? speakerOnIcon : speakerOffIcon} style={styles.sliderIcon} contentFit="contain" />
                <View style={styles.slider}>
                  <VolumeSlider
                    accessibilityLabel="扬声器音量"
                    max={400}
                    value={prefs.playbackVolume}
                    onChange={changePlaybackVolume}
                  />
                </View>
              </View>
            </View>

            <Pressable accessibilityRole="button" accessibilityLabel="特效屏蔽" onPress={() => { setEffectPage(true); if (!effectLoading) { onRetryEffects(); } }} style={styles.noiseRow}>
              <Text style={styles.noiseLabel}>特效屏蔽</Text><ChevronRight16Regular color="#FFFFFF" />
            </Pressable>
          </View>
        </View>
      ) : null}
    </ChannelSheet>
  );
}

const styles = StyleSheet.create({
  effectSheet: { backgroundColor: "#252525", borderTopLeftRadius: 32, borderTopRightRadius: 32 },
  effectContainer: { paddingHorizontal: 16 },
  effectHeader: { height: 56, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  effectTitle: { color: "#FFFFFF", fontSize: 16, lineHeight: 24, fontWeight: "500" },
  effectRow: { backgroundColor: "#333333", minHeight: 54, paddingVertical: 16, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#454545" },
  effectFirst: { borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  effectGroupFirst: {},
  effectLast: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16, borderBottomWidth: 0 },
  effectLabel: { color: "#FFFFFF", fontSize: 14, lineHeight: 22, fontWeight: "500" },
  sheet: {
    backgroundColor: "#252525",
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
  },
  container: {
    position: "relative",
  },
  dropdownBackdrop: {
    // RN 0.86 已移除 StyleSheet.absoluteFillObject，直接展开等价的四边绝对定位属性
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1,
  },
  // 标题区白底 + 顶部圆角（设计稿 3308-141517：标题条白色、面板主体灰底 #F5F6F7），高 56 = 16 + 24 + 16
  titleRow: {
    zIndex: 3,
    height: 56,
    justifyContent: "center",
    alignItems: "center",
    paddingLeft: 16,
    paddingRight: 12,
    backgroundColor: "#252525",
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
  },
  title: {
    color: "#FFFFFF",
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "500",
  },
  closeButton: {
    position: "absolute",
    right: 12,
    top: 12,
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  contentGap: {
    gap: 8,
    zIndex: 2,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 34,
  },
  // 卡片白底、左右内边距 16，上下不留内边距（设备行、滑条行各自带上下内边距 16，行高 54，设计稿 3308-141517）；
  // zIndex 让卡片内向下溢出的设备下拉气泡盖住后面绘制的降噪行（RN 的 zIndex 只在同一父节点的兄弟间排序）
  card: {
    zIndex: 1,
    backgroundColor: "#333333",
    paddingHorizontal: 16,
    borderRadius: 16,
  },
  deviceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 16,
    minHeight: 54,
  },
  deviceLabel: {
    color: "#FFFFFF",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  deviceValue: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  deviceValueText: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "400",
  },
  // 相对设备行定位（外层容器即整行，高 54）：气泡顶在行内文字下方 4（16 + 22 + 4），
  // 右缘与卡片内容区右缘对齐，即距面板右边 16（设计稿 3308-141517：x=211、y=98）
  dropdown: {
    position: "absolute",
    right: 0,
    top: 42,
    width: DROPDOWN_WIDTH,
    backgroundColor: "#333333",
    borderRadius: 16,
    paddingVertical: 8,
    zIndex: 3,
    // 阴影 iOS
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 30,
    // 阴影 Android
    elevation: 8,
  },
  dropdownOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  dropdownOptionText: {
    color: "#FFFFFF",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "400",
  },
  dropdownCheck: {
    width: 18,
    height: 18,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255,255,255,0.15)",
  },
  sliderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 16,
  },
  sliderIcon: {
    width: 24,
    height: 24,
  },
  slider: {
    flex: 1,
  },
  noiseRow: {
    backgroundColor: "#333333",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderRadius: 16,
  },
  noiseLabel: {
    color: "#FFFFFF",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  // 触控区域与轨道同尺寸；背景色与圆角画在轨道上（见 switchTrack），圆钮始终在轨道内边距里
  switch: {
    width: 38,
    height: 20,
  },
  switchTrack: {
    flex: 1,
    borderRadius: 999,
    padding: 2,
    flexDirection: "row",
    alignItems: "center",
  },
  switchKnob: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
  },
});
