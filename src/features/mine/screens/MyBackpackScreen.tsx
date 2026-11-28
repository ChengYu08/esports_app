import { router } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { type BackpackPropType } from "../api/backpack.api";
import {
  BACKPACK_CATEGORIES,
  filterBackpackByType,
  type BackpackItem,
} from "../backpack";
import {
  BackpackBadgeEditBar,
  BackpackBadgeSection,
} from "../components/BackpackBadgeSection";
import { BackpackFeedback } from "../components/BackpackFeedback";
import { BackpackGrid, BackpackPropCard } from "../components/BackpackPropCard";
import { BackpackTabs } from "../components/BackpackTabs";
import { BackpackWearSheet } from "../components/BackpackWearSheet";
import { backpackColors } from "../components/backpack-theme";
import { useBackpackList, useBackpackWear } from "../hooks/use-backpack";
import { useBadgeEditor } from "../hooks/use-badge-editor";
import { ListFallbackState } from "@/shared/ui/AsyncStates";
import { showOverlayToast, showToast } from "@/shared/ui/app-toast";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";

const CATEGORY_TABS = BACKPACK_CATEGORIES.map((category) => ({
  key: category.propType,
  label: category.name,
}));

const DEFAULT_CATEGORY: BackpackPropType = "CARD";

// 编辑态底部操作栏：上留白 8 + 按钮 42 + 下留白 16（另加底部安全区）
const EDIT_BAR_HEIGHT = 8 + 42 + 16;

/**
 * 我的背包：分类页签 + 两列道具卡；徽章页签为独立版式（已佩戴横条 + 三列网格 + 编辑态）。
 * 数据与接口口径同 PC 端 useBackpack / pages/mine/backpack.vue。
 */
export default function MyBackpackScreen() {
  const insets = useSafeAreaInsets();
  const list = useBackpackList();
  const wear = useBackpackWear();
  const [category, setCategory] = useState<BackpackPropType>(
    CATEGORY_TABS[0]?.key ?? DEFAULT_CATEGORY,
  );
  const [activeItem, setActiveItem] = useState<BackpackItem | null>(null);
  // 弹层开合单独用状态控制：关闭后退场动画期间继续保留 activeItem，避免内容闪空
  const [sheetOpen, setSheetOpen] = useState(false);

  const isBadge = category === "BADGE";
  const categoryItems = filterBackpackByType(list.items, category);
  const badgeItems = filterBackpackByType(list.items, "BADGE");
  const editor = useBadgeEditor(badgeItems.filter((item) => item.wearing));
  const { editing, applying, cancelEdit } = editor;

  // 安卓返回键：编辑态先退出编辑，再按一次才离开页面（提交中不响应）
  useEffect(() => {
    if (!editing) {
      return;
    }
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      cancelEdit();
      return true;
    });
    return () => {
      subscription.remove();
    };
  }, [editing, cancelEdit]);

  const handleBack = () => {
    if (editing) {
      cancelEdit();
      return;
    }
    router.back();
  };

  const selectCategory = (next: BackpackPropType) => {
    if (next === category) {
      return;
    }
    cancelEdit();
    setCategory(next);
  };

  const openWearSheet = (item: BackpackItem) => {
    setActiveItem(item);
    setSheetOpen(true);
  };

  const closeWearSheet = () => {
    setSheetOpen(false);
  };

  const openDetail = () => {
    router.push("/backpack-detail");
  };

  const handleWearConfirm = (item: BackpackItem) => {
    wear.mutate(item, {
      onSuccess: () => {
        closeWearSheet();
        showToast(item.wearing ? "卸下成功" : "佩戴成功");
      },
      onError: (error) => {
        // 弹窗保持打开供重试，提示需挂在弹窗所在窗口内
        showOverlayToast(error instanceof Error ? error.message : "操作失败，请重试");
      },
    });
  };

  const renderBody = (): ReactNode => {
    if (list.status === "loading") {
      return <BackpackFeedback message="正在加载道具…" loading />;
    }
    if (list.status === "relogin") {
      return (
        <BackpackFeedback
          message="登录后查看您的道具背包"
          actionLabel="去登录"
          onAction={() => router.push("/login")}
        />
      );
    }
    if (list.status === "error") {
      return (
        <BackpackFeedback
          message={list.error || "背包加载失败"}
          actionLabel="重新加载"
          onAction={list.reload}
        />
      );
    }
    if (isBadge) {
      if (badgeItems.length === 0) {
        return <ListFallbackState kind="empty" />;
      }
      return (
        <View style={styles.badgeSection}>
          <BackpackBadgeSection
            items={badgeItems}
            worn={editor.wornItems}
            editing={editing}
            applying={applying}
            onStartEdit={editor.startEdit}
            onToggle={editor.toggle}
            onReorder={editor.reorder}
          />
        </View>
      );
    }
    if (categoryItems.length === 0) {
      return <ListFallbackState kind="empty" />;
    }
    return (
      <View style={styles.grid}>
        <BackpackGrid
          columns={2}
          items={categoryItems}
          renderItem={(item) => (
            <BackpackPropCard
              item={item}
              tag={item.wearing ? { label: "使用中", tone: "active" } : undefined}
              onPress={openWearSheet}
            />
          )}
        />
      </View>
    );
  };

  const ready = list.status === "ready";
  const hasContent = ready && (isBadge ? badgeItems.length > 0 : categoryItems.length > 0);

  return (
    <View style={styles.screen}>
      <ScreenHeader
        title="我的背包"
        onBack={handleBack}
        titleStyle={styles.title}
        backgroundColor={backpackColors.pageBg}
        style={{ paddingTop: insets.top, height: insets.top + 44 }}
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="道具明细"
            hitSlop={{ top: 10, bottom: 10, left: 12 }}
            onPress={openDetail}
            style={({ pressed }) => [styles.detailEntry, pressed && styles.detailEntryPressed]}
          >
            <Text style={styles.detailEntryText}>道具明细</Text>
          </Pressable>
        }
      />
      <BackpackTabs options={CATEGORY_TABS} value={category} onChange={selectCategory} />
      {editing ? (
        <View style={styles.editLayout}>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[
              styles.editContent,
              // 内容区避让底部操作栏，并另留 16 间距
              { paddingBottom: EDIT_BAR_HEIGHT + insets.bottom + 16 },
            ]}
            showsVerticalScrollIndicator={false}
          >
            {renderBody()}
          </ScrollView>
          <BackpackBadgeEditBar busy={applying} onCancel={cancelEdit} onFinish={editor.finish} />
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.content,
            // 空态在页签与底部安全区之间垂直居中（同设计稿），有内容时另留 16 底距
            { paddingBottom: hasContent ? insets.bottom + 16 : insets.bottom },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {renderBody()}
        </ScrollView>
      )}
      <BackpackWearSheet
        item={activeItem}
        visible={sheetOpen}
        submitting={wear.isPending}
        onClose={closeWearSheet}
        onClosed={() => setActiveItem(null)}
        onConfirm={handleWearConfirm}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: backpackColors.pageBg },
  title: { fontWeight: "600" },
  scroll: { flex: 1 },
  content: { flexGrow: 1 },
  // 导航右侧「道具明细」入口：整体 60% 透明，距右 16
  detailEntry: { marginRight: 16, opacity: 0.6 },
  detailEntryPressed: { opacity: 0.4 },
  detailEntryText: {
    color: backpackColors.textEntry,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "500",
  },
  grid: { paddingTop: 16 },
  badgeSection: { paddingTop: 8 },
  editLayout: { flex: 1 },
  editContent: { flexGrow: 1, paddingTop: 8 },
});
