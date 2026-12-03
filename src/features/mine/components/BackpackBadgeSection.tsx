import {
  CheckmarkCircle20Filled,
  DismissCircle16Filled,
} from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MAX_BADGE_WEAR_COUNT, type BackpackItem } from "../backpack";
import { BackpackCoverImage, BackpackSvgaAnimation } from "./BackpackPropPreview";
import { resolvePropMaterial } from "@/shared/prop-material";
import { BackpackGrid } from "./BackpackPropCard";
import { backpackColors, backpackSizes } from "./backpack-theme";

// 佩戴位空位：虚线框 + 灰色勋章（Figma 切图）
const emptySlotImage = require("../../../../assets/mine/backpack/badge-slot-empty.svg");

/** 佩戴位固定 4 个：已佩戴在前，其余展示空位 */
const SLOT_COUNT = MAX_BADGE_WEAR_COUNT;
const LONG_PRESS_MS = 350;
const SLOT_ANIMATION_MS = 170;
const SLOT_EASING = Easing.bezier(0.2, 0.7, 0.2, 1);

type SlotBadgeProps = {
  item: BackpackItem;
  /** 当前所在槽位下标 */
  index: number;
  /** 相邻槽位的间距（含徽章宽度） */
  pitch: number;
  /** 可拖拽的徽章数量，用于限制拖拽范围 */
  count: number;
  dragging: boolean;
  onDragChange: (id: string | null) => void;
  onReorder: (id: string, toIndex: number) => void;
  onRemove: (id: string) => void;
  onTouchChange: (touching: boolean) => void;
};

/** 编辑态的已佩戴徽章：点击取消选中，长按后可横向拖拽换位 */
function SlotBadge({
  item,
  index,
  pitch,
  count,
  dragging,
  onDragChange,
  onReorder,
  onRemove,
  onTouchChange,
}: SlotBadgeProps) {
  const reorderRef = useRef(onReorder);
  const removeRef = useRef(onRemove);
  useEffect(() => { reorderRef.current = onReorder; removeRef.current = onRemove; }, [onReorder, onRemove]);
  const reorder = useCallback((id: string, target: number) => reorderRef.current(id, target), []);
  const remove = useCallback((id: string) => removeRef.current(id), []);
  const x = useSharedValue(index * pitch);
  const startX = useSharedValue(0);
  const slot = useSharedValue(index);
  const lifted = useSharedValue(0);

  // 被拖拽项经过时让位：平滑移动到新槽位（拖拽中的项位置由手势驱动，不在此处干预）
  useEffect(() => {
    slot.value = index;
    if (!dragging) {
      x.value = withTiming(index * pitch, { duration: SLOT_ANIMATION_MS, easing: SLOT_EASING });
    }
  }, [dragging, index, pitch, slot, x]);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activateAfterLongPress(LONG_PRESS_MS)
        .maxPointers(1)
        .onBegin(() => { runOnJS(onTouchChange)(true); })
        .onStart(() => {
          startX.set(x.get());
          lifted.set(1);
          runOnJS(onDragChange)(item.id);
        })
        // 回调只在手势触发时读取最新排序函数，不在渲染阶段读取。
        // eslint-disable-next-line react-hooks/refs
        .onUpdate((event) => {
          const next = startX.get() + event.translationX;
          x.set(next);
          const target = Math.min(count - 1, Math.max(0, Math.round(next / pitch)));
          if (target !== slot.get()) {
            slot.set(target);
            runOnJS(reorder)(item.id, target);
          }
        })
        .onFinalize(() => {
          lifted.set(0);
          x.set(withTiming(slot.get() * pitch, { duration: SLOT_ANIMATION_MS, easing: SLOT_EASING }));
          runOnJS(onDragChange)(null);
          runOnJS(onTouchChange)(false);
        }),
    [count, item.id, lifted, onDragChange, onTouchChange, reorder, pitch, slot, startX, x],
  );

  const tap = useMemo(
    () =>
      Gesture.Tap()
        .maxDistance(8)
        .runOnJS(true)
        // eslint-disable-next-line react-hooks/refs
        .onEnd((_event, success) => {
          if (success) {
            remove(item.id);
          }
        }),
    [item.id, remove],
  );

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() - index * pitch }, { scale: 1 + lifted.get() * 0.06 }],
  }));

  // 短按交给 tap（取消选中），按住达到长按时长才交给 pan（拖拽换位）
  const gesture = useMemo(() => Gesture.Race(pan, tap), [pan, tap]);

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        collapsable={false}
        accessibilityRole="button"
        accessibilityLabel={`取消佩戴${item.name}`}
        style={[styles.slotItem, dragging && styles.slotItemDragging, animatedStyle]}
      >
        {resolvePropMaterial(item).svgaUrl ? <BackpackSvgaAnimation uri={resolvePropMaterial(item).svgaUrl!} coverUrl={item.coverUrl} fallbackName="徽章" style={styles.wornCover} /> : <BackpackCoverImage uri={item.coverUrl} fallbackName="徽章" style={styles.wornCover} />}
        {/* 右上角移除标识：热层 16×16 贴徽章右上角，圆点约 12.5 居中 */}
        <View pointerEvents="none" style={styles.removeBadge}>
          <DismissCircle16Filled color="rgba(0, 0, 0, 0.54)" width={12.5} height={12.5} />
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

type WornCardProps = {
  worn: BackpackItem[];
  editing: boolean;
  applying: boolean;
  draggingId: string | null;
  pitch: number;
  onStartEdit: () => void;
  onDragChange: (id: string | null) => void;
  onReorder: (id: string, toIndex: number) => void;
  onRemove: (id: string) => void;
  onTouchChange: (touching: boolean) => void;
};

/** 「已佩戴」白色横条：高 104（内边距 16 + 徽章 72），四个佩戴位两端对齐 */
function WornCard({
  worn,
  editing,
  applying,
  draggingId,
  pitch,
  onStartEdit,
  onDragChange,
  onReorder,
  onRemove,
  onTouchChange,
}: WornCardProps) {
  if (!editing && worn.length === 0) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="编辑佩戴徽章"
        onPress={onStartEdit}
        style={({ pressed }) => [styles.wornCard, styles.wornCardEmpty, pressed && styles.pressed]}
      >
        <Text style={styles.emptyTitle}>未佩戴徽章</Text>
        <Text style={styles.emptyHint}>点击编辑立即佩戴</Text>
      </Pressable>
    );
  }

  const slots = [];
  for (let slotIndex = 0; slotIndex < SLOT_COUNT; slotIndex += 1) {
    const item = worn[slotIndex];
    slots.push(
      <View key={item ? item.id : `empty-${slotIndex}`} style={[styles.slot, { left: slotIndex * pitch }]}>
        {item ? (
          editing ? (
            <SlotBadge
              item={item}
              index={slotIndex}
              pitch={pitch}
              count={worn.length}
              dragging={draggingId === item.id}
              onDragChange={onDragChange}
              onReorder={onReorder}
              onRemove={onRemove}
              onTouchChange={onTouchChange}
            />
          ) : (
            resolvePropMaterial(item).svgaUrl ? <BackpackSvgaAnimation uri={resolvePropMaterial(item).svgaUrl!} coverUrl={item.coverUrl} fallbackName="徽章" style={styles.wornCover} /> : <BackpackCoverImage uri={item.coverUrl} fallbackName="徽章" style={styles.wornCover} />
          )
        ) : (
          <Image source={emptySlotImage} contentFit="contain" style={styles.wornCover} />
        )}
      </View>,
    );
  }

  const card = (
    <View style={styles.wornCard}>
      <View style={styles.slotRow}>{slots}</View>
    </View>
  );

  if (editing) {
    return card;
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="编辑佩戴徽章"
      disabled={applying}
      onPress={onStartEdit}
      style={({ pressed }) => pressed && styles.pressed}
    >
      {card}
    </Pressable>
  );
}

type BadgeCardProps = {
  item: BackpackItem;
  editing: boolean;
  selected: boolean;
  disabled: boolean;
  onPress: (id: string) => void;
};

/** 徽章卡：白底圆角 16，预览 80（封面 72 居中）→ 4 → 名称 12/18；编辑态右上角带勾选标识 */
function BadgeCard({ item, editing, selected, disabled, onPress }: BadgeCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: editing ? selected : undefined, disabled }}
      accessibilityLabel={editing && selected ? `${item.name}，已选中` : item.name}
      disabled={disabled}
      onPress={() => onPress(item.id)}
      style={({ pressed }) => [styles.badgeCard, !disabled && pressed && styles.pressed]}
    >
      <View style={styles.badgePreview}>
          {resolvePropMaterial(item).svgaUrl ? <BackpackSvgaAnimation uri={resolvePropMaterial(item).svgaUrl!} coverUrl={item.coverUrl} fallbackName="徽章" style={styles.badgeCover} /> : <BackpackCoverImage uri={item.coverUrl} fallbackName="徽章" style={styles.badgeCover} />}
      </View>
      <Text style={styles.badgeName} numberOfLines={1}>
        {item.name}
      </Text>
      {editing ? (
        <>
          {selected ? <View pointerEvents="none" style={styles.badgeCardBorder} /> : null}
          <View style={styles.badgeCheck}>
            {selected ? (
              <CheckmarkCircle20Filled color={backpackColors.brand} width={20} height={20} />
            ) : (
              <View style={styles.badgeCheckRing} />
            )}
          </View>
        </>
      ) : null}
    </Pressable>
  );
}

function DraggableBadgeCard({ item, selected, disabled, onPress, onTouchChange, onDragStart, onDragMove, onDrop, onDragEnd }: {
  item: BackpackItem; selected: boolean; disabled: boolean; onPress: (id: string) => void;
  onTouchChange: (touching: boolean) => void;
  onDragStart: (id: string, x: number, y: number) => void;
  onDragMove: (x: number, y: number) => void;
  onDrop: (id: string, x: number, y: number) => void;
  onDragEnd: () => void;
}) {
  const pressRef = useRef(onPress);
  useEffect(() => { pressRef.current = onPress; }, [onPress]);
  const press = useCallback((id: string) => pressRef.current(id), []);
  const pan = useMemo(() => Gesture.Pan().enabled(!disabled && !selected).activateAfterLongPress(LONG_PRESS_MS).maxPointers(1)
    .runOnJS(true)
    .onBegin(() => onTouchChange(true))
    .onStart((event) => onDragStart(item.id, event.absoluteX, event.absoluteY))
    .onUpdate((event) => onDragMove(event.absoluteX, event.absoluteY))
    .onEnd((event, success) => { if (success) { onDrop(item.id, event.absoluteX, event.absoluteY); } })
    .onFinalize(() => { onDragEnd(); onTouchChange(false); }),
  [disabled, selected, item.id, onTouchChange, onDragStart, onDragMove, onDrop, onDragEnd]);
  const tap = useMemo(() => Gesture.Tap().enabled(!disabled).maxDistance(8).runOnJS(true)
    // eslint-disable-next-line react-hooks/refs
    .onEnd((_event, success) => { if (success) { press(item.id); } }), [disabled, item.id, press]);
  const gesture = useMemo(() => Gesture.Race(pan, tap), [pan, tap]);
  return <GestureDetector gesture={gesture}><Animated.View><BadgeCard item={item} editing selected={selected} disabled onPress={press} /></Animated.View></GestureDetector>;
}

type BackpackBadgeSectionProps = {
  /** 徽章分类的全部道具 */
  items: BackpackItem[];
  /** 已佩戴徽章（编辑态为选择集，按展示顺序） */
  worn: BackpackItem[];
  editing: boolean;
  applying: boolean;
  onStartEdit: () => void;
  onToggle: (id: string) => void;
  onReorder: (id: string, toIndex: number) => void;
  onTouchChange: (touching: boolean) => void;
};

/**
 * 徽章页签（Figma「徽章 / 未佩戴 / 有空位 / 编辑徽章」）：
 * 上方「已佩戴」白色横条最多 4 枚、不足补空位、未佩戴时给编辑引导；
 * 下方「我的徽章」三列网格，编辑态变为「选择徽章」并带勾选态。
 */
export function BackpackBadgeSection({
  items,
  worn,
  editing,
  applying,
  onStartEdit,
  onToggle,
  onReorder,
  onTouchChange,
}: BackpackBadgeSectionProps) {
  const { width } = useWindowDimensions();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [ghost, setGhost] = useState<{ id: string; x: number; y: number } | null>(null);
  const sectionRef = useRef<View>(null);
  const wornRef = useRef<View>(null);
  const sectionOrigin = useRef({ x: 0, y: 0 });
  const wornBounds = useRef<{ x: number; y: number; width: number; height: number } | null>(null);
  const wornRefValues = useRef(worn);
  const toggleRef = useRef(onToggle);
  useEffect(() => { wornRefValues.current = worn; toggleRef.current = onToggle; }, [worn, onToggle]);
  // 横条内容宽 = 屏宽 - 两侧各 16 - 卡片内边距 16×2，四个佩戴位两端对齐
  const pitch = (width - 32 - 32 - backpackSizes.badge) / (SLOT_COUNT - 1);

  // 供 UI 线程手势回调使用，保持引用稳定
  const onDragChange = useCallback((id: string | null) => {
    setDraggingId(id);
  }, []);
  const startGridDrag = useCallback((id: string, x: number, y: number) => {
    sectionRef.current?.measureInWindow((left, top) => {
      sectionOrigin.current = { x: left, y: top };
      setGhost({ id, x: x - left, y: y - top });
    });
    wornRef.current?.measureInWindow((left, top, width, height) => { wornBounds.current = { x: left, y: top, width, height }; });
  }, []);
  const moveGridDrag = useCallback((x: number, y: number) => {
    setGhost((current) => current ? { ...current, x: x - sectionOrigin.current.x, y: y - sectionOrigin.current.y } : current);
  }, []);
  const dropGridBadge = useCallback((id: string, x: number, y: number) => {
    const bounds = wornBounds.current;
    if (!bounds || y < bounds.y || y > bounds.y + bounds.height) {
      return;
    }
    const slot = Math.round((x - bounds.x - 16 - backpackSizes.badge / 2) / pitch);
    const slotLeft = bounds.x + 16 + slot * pitch;
    if (slot >= wornRefValues.current.length && slot < SLOT_COUNT && x >= slotLeft && x <= slotLeft + backpackSizes.badge) {
      toggleRef.current(id);
    }
  }, [pitch]);
  const endGridDrag = useCallback(() => { setGhost(null); }, []);

  const handleStartEdit = () => {
    if (applying) {
      return;
    }
    onStartEdit();
  };

  return (
    <View ref={sectionRef} collapsable={false} style={styles.section}>
      <View>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>已佩戴</Text>
          {editing ? (
            <Text style={styles.editHint}>长按拖动可调整佩戴顺序</Text>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="编辑佩戴徽章"
              hitSlop={{ top: 8, bottom: 8, left: 12 }}
              onPress={handleStartEdit}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <Text style={styles.editText}>编辑</Text>
            </Pressable>
          )}
        </View>
        <View ref={wornRef} collapsable={false} style={styles.wornWrap}>
          <WornCard
            worn={worn}
            editing={editing}
            applying={applying}
            draggingId={draggingId}
            pitch={pitch}
            onStartEdit={handleStartEdit}
            onDragChange={onDragChange}
            onReorder={onReorder}
            onRemove={onToggle}
            onTouchChange={onTouchChange}
          />
        </View>
      </View>
      <View>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{editing ? "选择徽章" : "我的徽章"}</Text>
        </View>
        <BackpackGrid
          columns={3}
          items={items}
          renderItem={(item) => (
            editing ? <DraggableBadgeCard item={item} selected={worn.some((wornItem) => wornItem.id === item.id)} disabled={applying || Boolean(draggingId)} onPress={onToggle} onTouchChange={onTouchChange} onDragStart={startGridDrag} onDragMove={moveGridDrag} onDrop={dropGridBadge} onDragEnd={endGridDrag} /> : <BadgeCard
              item={item}
              editing={editing}
              selected={editing && worn.some((wornItem) => wornItem.id === item.id)}
              disabled={applying || Boolean(draggingId)}
              onPress={onToggle}
            />
          )}
        />
      </View>
      {ghost ? <View pointerEvents="none" style={[styles.dragGhost, { left: ghost.x - backpackSizes.badge / 2, top: ghost.y - backpackSizes.badge / 2 }]}><BackpackCoverImage uri={items.find((item) => item.id === ghost.id)?.coverUrl ?? ""} fallbackName="徽章" style={styles.wornCover} /></View> : null}
    </View>
  );
}

type BackpackBadgeEditBarProps = {
  busy: boolean;
  onCancel: () => void;
  onFinish: () => void;
};

/** 编辑态底部操作栏：「取消」描边按钮 + 「完成」品牌色按钮均分，通栏白底 */
export function BackpackBadgeEditBar({ busy, onCancel, onFinish }: BackpackBadgeEditBarProps) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.editBar, { paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.editBarRow}>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={onCancel}
          style={({ pressed }) => [
            styles.editBarButton,
            styles.cancelButton,
            !busy && pressed && styles.pressed,
          ]}
        >
          <Text style={styles.cancelText}>取消</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy }}
          disabled={busy}
          onPress={onFinish}
          style={({ pressed }) => [
            styles.editBarButton,
            styles.finishButton,
            !busy && pressed && styles.pressed,
          ]}
        >
          {busy ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <Text style={styles.finishText}>完成</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 16 },
  dragGhost: { position: "absolute", zIndex: 10, elevation: 10 },
  sectionHeader: {
    height: 38,
    paddingHorizontal: 24,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionTitle: {
    color: backpackColors.textPrimary,
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  editText: {
    color: backpackColors.brand,
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  editHint: {
    color: backpackColors.textTertiary,
    fontSize: 12,
    lineHeight: 18,
  },
  wornWrap: { paddingHorizontal: 16 },
  wornCard: {
    minHeight: 104,
    padding: 16,
    backgroundColor: backpackColors.card,
    borderRadius: 16,
  },
  wornCardEmpty: {
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  emptyTitle: {
    color: backpackColors.textPrimary,
    fontSize: 14,
    lineHeight: 22,
  },
  emptyHint: {
    color: backpackColors.textTertiary,
    fontSize: 12,
    lineHeight: 18,
  },
  slotRow: {
    height: backpackSizes.badge,
    position: "relative",
  },
  slot: {
    position: "absolute",
    top: 0,
    width: backpackSizes.badge,
    height: backpackSizes.badge,
  },
  slotItem: {
    width: backpackSizes.badge,
    height: backpackSizes.badge,
  },
  slotItemDragging: { zIndex: 2, elevation: 2 },
  wornCover: { width: backpackSizes.badge, height: backpackSizes.badge },
  removeBadge: {
    position: "absolute",
    right: 0,
    top: 0,
    width: 16,
    height: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeCard: {
    paddingTop: 8,
    paddingHorizontal: 8,
    paddingBottom: 12,
    alignItems: "center",
    gap: 4,
    backgroundColor: backpackColors.card,
    borderRadius: 16,
  },
  badgePreview: {
    width: backpackSizes.badgePreview,
    height: backpackSizes.badgePreview,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeCover: { width: backpackSizes.badge, height: backpackSizes.badge },
  badgeName: {
    alignSelf: "stretch",
    color: backpackColors.textPrimary,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  // 选中描边画在独立浮层上，避免边框挤占内容导致与未选中卡片错位
  // （RN 0.86 已移除 StyleSheet.absoluteFillObject，直接写四边绝对定位）
  badgeCardBorder: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 1.4,
    borderColor: backpackColors.brand,
    borderRadius: 16,
  },
  badgeCheck: {
    position: "absolute",
    right: 6,
    top: 6,
    width: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeCheckRing: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: backpackColors.divider,
    backgroundColor: backpackColors.card,
  },
  editBar: { backgroundColor: backpackColors.card },
  editBarRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  editBarButton: {
    flex: 1,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  // 设计稿「取消」为 hug 高度 38（上下各 8 + 行高 22），「完成」为固定 42，按稿还原
  cancelButton: {
    height: 38,
    borderWidth: 1,
    borderColor: backpackColors.borderLine,
    backgroundColor: backpackColors.card,
  },
  cancelText: {
    color: backpackColors.textPrimary,
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  finishButton: { height: 42, backgroundColor: backpackColors.brand },
  finishText: {
    color: "#FFFFFF",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  pressed: { opacity: 0.8 },
});
