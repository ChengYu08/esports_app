import { queryClient } from "@/core/query/query-client";
import { useAuthStore } from "@esports/auth";
import { Add24Regular } from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, BackHandler, Keyboard, StyleSheet, Text, TextInput, View } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import {
    KeyboardAwareScrollView,
    KeyboardStickyView,
} from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { pickCompanionGalleryImages } from "@/features/mine/companion-gallery-picker";
import { createImagePreviewParams } from "@/features/mine/image-preview.params";
import { useAppConfirm } from "@/shared/ui/app-confirm";
import { showToast } from "@/shared/ui/app-toast";
import { refreshExamOrderAfterAction } from "../exam-order-refresh";
import { fetchExamReview, submitExamReview } from "../exam-order.api";
import {
    invalidateOrderQueries,
    orderDetailQueryKey,
    refreshOrderAfterAction,
} from "../order-query";
import {
    getOrderReviewSnapshot,
    saveOrderReviewSnapshot,
} from "../order-review-cache";
import { uploadReviewImage } from "../order-review-upload";
import {
    fetchOrderReview,
    submitOrderReview,
    type OrderReview,
    type OrderReviewInput,
} from "../order.api";

const RATING_LABELS = ["非常差", "差", "一般", "好", "非常好"];
const MAX_IMAGES = 5;
const MAX_CONTENT_LENGTH = 50;
const starIcon = require("../../../../assets/svgs/review-star.svg");

type ReviewParams = {
  /** 订单类型：exam=考核订单，order=普通陪练订单 */
  kind?: string;
  /** 订单 id（缓存刷新用） */
  id?: string;
  /** 普通订单的订单号（提交用，缺省回退 id） */
  orderNo?: string;
  /** 普通订单已评回显的评价 id */
  reviewId?: string;
  readonly?: string;
};

/**
 * 评价反馈页（路由页而非原生弹层）：
 * 跳转相册/图片预览就是普通页面压栈，本页留在栈中原样保留，
 * 返回时草稿与已选图片不丢，也不再有「收起弹窗-恢复弹窗」的动画。
 */
export function OrderReviewScreen() {
  const params = useLocalSearchParams<ReviewParams>();
  const kind = params.kind === "exam" ? "exam" : "order";
  const id = params.id
    ? Array.isArray(params.id)
      ? params.id[0]
      : params.id
    : "";
  const orderNo = params.orderNo
    ? Array.isArray(params.orderNo)
      ? params.orderNo[0]
      : params.orderNo
    : "";
  const reviewId = params.reviewId
    ? Array.isArray(params.reviewId)
      ? params.reviewId[0]
      : params.reviewId
    : "";
  const readonly = params.readonly === "1";
  const insets = useSafeAreaInsets();
  const accessToken = useAuthStore((state) => state.accessToken);
  const currentUserId = useAuthStore((state) => state.user?.id);
  const [rating, setRating] = useState(5);
  const [content, setContent] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [anonymous, setAnonymous] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [footerHeight, setFooterHeight] = useState(0);

  // 已评订单的只读回显数据落到表单状态
  const setDetailState = (detail: OrderReview | null) => {
    if (!detail) {
      return;
    }
    setRating(Math.min(5, Math.max(1, Number(detail.rating) || 5)));
    setContent(detail.content || "");
    setImages(detail.imageUrls?.slice(0, MAX_IMAGES) ?? []);
  };

  // 已评订单进入只读回显：按类型拉取评价内容
  useEffect(() => {
    if (!readonly || !accessToken) {
      return;
    }
    if (kind === "exam") {
      fetchExamReview(accessToken, id)
        .then(setDetailState)
        .catch(() => undefined);
    } else if (reviewId) {
      fetchOrderReview(Number(reviewId), accessToken)
        .then(setDetailState)
        .catch(() => undefined);
    } else {
      // 列表接口没回填 reviewId 时，用本机刚提交的快照回显（对齐 PC 端缓存兜底语义）
      const snapshot = getOrderReviewSnapshot(orderNo || id);
      if (snapshot) {
        setDetailState(snapshot);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken, id, kind, readonly, reviewId]);

  // 提交中拦截安卓返回键，避免提交半途退出页面
  useEffect(() => {
    if (!submitting) {
      return;
    }
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => true,
    );
    return () => subscription.remove();
  }, [submitting]);

  const pickImages = () => {
    if (readonly || submitting || images.length >= MAX_IMAGES) {
      return;
    }
    Keyboard.dismiss();
    // 相册页内部处理权限，选图结果经会话桥接回传；取消时返回空数组
    pickCompanionGalleryImages(MAX_IMAGES - images.length)
      .then((picked) => {
        if (picked.length) {
          setImages((current) =>
            [...current, ...picked.map((image) => image.uri)].slice(
              0,
              MAX_IMAGES,
            ),
          );
        }
      })
      .catch((error: unknown) => {
        showToast(
          error instanceof Error ? error.message : "图片选择失败，请重试",
        );
      });
  };

  const openPreview = (index: number) => {
    router.push({
      pathname: "/image-preview",
      params: createImagePreviewParams(images, index),
    });
  };

  const removeImage = (index: number) => {
    setImages((current) => current.filter((_, i) => i !== index));
  };

  // 与 Web 端 canSubmit 口径一致：评分有效即可提交，评价内容与图片均为选填
  const canSubmit = rating >= 1 && rating <= 5;

  const submit = async () => {
    if (submitting) {
      return;
    }
    if (!accessToken) {
      useAppConfirm.getState().confirm({
        title: "评价提交失败",
        message: "登录状态已变化，请重新登录后提交",
      });
      return;
    }
    setSubmitting(true);
    try {
      // 本地图片先上传 OSS（与 Web 端选图即上传 bizType 111 一致），远端 URL 直接沿用
      const imageUrls: string[] = [];
      for (const uri of images) {
        if (/^https?:\/\//i.test(uri)) {
          imageUrls.push(uri);
          continue;
        }
        imageUrls.push(await uploadReviewImage(accessToken, uri));
      }
      const input: OrderReviewInput = {
        rating,
        content: content.trim(),
        anonymous,
        imageUrls,
      };
      if (kind === "exam") {
        await submitExamReview(accessToken, id, input);
        // 列表缓存就地刷新；详情页若在栈下也一并标记并立即重拉「已评价」态
        await refreshExamOrderAfterAction(id, accessToken);
        queryClient.invalidateQueries({
          queryKey: ["exam-order-detail", id],
          refetchType: "active",
        });
        showToast("评价成功");
      } else {
        await submitOrderReview(orderNo || id, input, accessToken);
        // 本机快照立即生效：列表接口回填 reviewExists 前按钮就要显示「已评价」
        saveOrderReviewSnapshot(orderNo || id, input);
        if (currentUserId) {
          await refreshOrderAfterAction(id, accessToken, currentUserId);
        } else {
          await invalidateOrderQueries(id);
        }
        // 详情页「已评价」状态即时刷新：invalidateOrderQueries 对详情缓存只标记不重拉，
        // 旧流程由宿主显式 refetch 详情，这里等价补上（详情页正压在本页之下，属 active 查询）
        queryClient.invalidateQueries({
          queryKey: orderDetailQueryKey(id),
          refetchType: "active",
        });
      }
      Keyboard.dismiss();
      router.back();
    } catch (error) {
      useAppConfirm.getState().confirm({
        title: "评价提交失败",
        message: error instanceof Error ? error.message : "请稍后重试",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const submitPress = () => {
    void submit();
  };

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top }]}>
        <Pressable
          accessibilityLabel="关闭评价反馈"
          accessibilityRole="button"
          disabled={submitting}
          hitSlop={8}
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <Text style={styles.backIcon}>‹</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>
          评价反馈
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <KeyboardAwareScrollView
        // 滚动区自动避让键盘（避开底部提交栏），提交栏由 KeyboardStickyView 单独跟随
        bottomOffset={footerHeight + 12}
        extraKeyboardSpace={footerHeight + 12}
        contentContainerStyle={styles.form}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.ratingSection}>
          <Text style={styles.sectionLabel}>
            <Text style={styles.required}>*</Text>整体评价
          </Text>
          <View style={styles.ratings}>
            {RATING_LABELS.map((label, index) => {
              const value = index + 1;
              const selected = value === rating;
              return (
                <Pressable
                  key={label}
                  accessibilityLabel={`${value}星，${label}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected, disabled: readonly }}
                  disabled={readonly || submitting}
                  onPress={() => setRating(value)}
                  style={styles.ratingItem}
                >
                  <Image
                    contentFit="contain"
                    source={starIcon}
                    style={[styles.star, value > rating && styles.starOff]}
                  />
                  <Text
                    style={[
                      styles.ratingLabel,
                      selected && styles.ratingLabelOn,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.contentSection}>
          <Text style={styles.sectionLabel}>评价内容</Text>
          {readonly ? (
            <Text
              style={[styles.readonlyContent, !content && styles.placeholder]}
            >
              {content || "暂未填写评价内容"}
            </Text>
          ) : (
            <TextInput
              accessibilityLabel="评价内容"
              editable={!submitting}
              maxLength={MAX_CONTENT_LENGTH}
              multiline
              onChangeText={setContent}
              placeholder="请输入个人诉求"
              placeholderTextColor="#CCCCCC"
              scrollEnabled
              style={styles.input}
              textAlignVertical="top"
              value={content}
              cursorColor="#FE1F4C"
            />
          )}
          {!readonly && (
            <Text style={styles.counter}>
              {content.length}/{MAX_CONTENT_LENGTH}
            </Text>
          )}
        </View>

        {(!readonly || images.length > 0) && (
          <View style={styles.imageSection}>
            <Text style={styles.sectionLabel}>图片</Text>
            <View style={styles.imageRow}>
              {images.map((uri, index) => (
                <View key={`${uri}-${index}`} style={styles.imageFrame}>
                  <Pressable
                    accessibilityLabel={`预览第${index + 1}张评价图片`}
                    accessibilityRole="button"
                    onPress={() => openPreview(index)}
                  >
                    <Image
                      contentFit="cover"
                      source={{ uri }}
                      style={styles.thumbnail}
                    />
                  </Pressable>
                  {!readonly && (
                    <Pressable
                      accessibilityLabel={`删除第${index + 1}张图片`}
                      accessibilityRole="button"
                      disabled={submitting}
                      onPress={() => removeImage(index)}
                      style={styles.removeImage}
                    >
                      <Text style={styles.removeImageText}>×</Text>
                    </Pressable>
                  )}
                </View>
              ))}
              {!readonly && images.length < MAX_IMAGES && (
                <Pressable
                  accessibilityLabel="添加评价图片"
                  accessibilityRole="button"
                  disabled={submitting}
                  onPress={pickImages}
                  style={styles.addImage}
                >
                  <View style={styles.addIcon}>
                    <Add24Regular color="#CCCCCC" width={24} height={24} />
                  </View>
                </Pressable>
              )}
            </View>
          </View>
        )}

        {!readonly && (
          <View style={styles.anonymousSection}>
            <Text style={styles.sectionLabel}>
              <Text style={styles.required}>*</Text>匿名评价
            </Text>
            <View style={styles.anonymousOptions}>
              {[true, false].map((value) => (
                <Pressable
                  key={String(value)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: anonymous === value }}
                  disabled={submitting}
                  haptic={anonymous === value ? undefined : "selection"}
                  onPress={() => setAnonymous(value)}
                  style={[
                    styles.anonymousOption,
                    anonymous === value && styles.anonymousOptionSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.anonymousOptionText,
                      anonymous === value && styles.anonymousOptionTextSelected,
                    ]}
                  >
                    {value ? "隐藏个人信息" : "公开个人信息"}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
      </KeyboardAwareScrollView>

      {!readonly && (
        <KeyboardStickyView
          onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}
          style={[
            styles.footer,
            { paddingBottom: Math.max(insets.bottom, 12) },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityState={{
              disabled: submitting || !canSubmit,
              busy: submitting,
            }}
            disabled={submitting || !canSubmit}
            onPress={submitPress}
            style={[
              styles.submit,
              (submitting || !canSubmit) && styles.submitDisabled,
            ]}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.submitText}>发布评价</Text>
            )}
          </Pressable>
        </KeyboardStickyView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F7F7F7" },
  header: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
  },
  backButton: {
    width: 56,
    height: 44,
    justifyContent: "center",
    paddingLeft: 18,
  },
  backIcon: { color: "#0A0A0A", fontSize: 32, lineHeight: 36 },
  title: {
    flex: 1,
    color: "#0A0A0A",
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "500",
    textAlign: "center",
  },
  headerSpacer: { width: 56 },
  form: { gap: 8, paddingTop: 8, paddingBottom: 8 },
  sectionLabel: {
    color: "#0A0A0A",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  required: { color: "#FE1F4C" },
  ratingSection: {
    paddingHorizontal: 16,
    paddingTop: 16,
    backgroundColor: "#FFFFFF",
  },
  ratings: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 16,
  },
  ratingItem: { flex: 1, alignItems: "center", gap: 12 },
  star: { width: 32, height: 32 },
  starOff: { tintColor: "#ABABAD" },
  ratingLabel: { color: "#ABABAD", fontSize: 12, lineHeight: 18 },
  ratingLabelOn: { color: "#FF943D", fontWeight: "500" },
  contentSection: {
    minHeight: 130,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  input: {
    flex: 1,
    minHeight: 74,
    paddingHorizontal: 0,
    paddingTop: 12,
    paddingBottom: 24,
    color: "#0A0A0A",
    fontSize: 14,
    lineHeight: 22,
  },
  readonlyContent: {
    minHeight: 74,
    paddingHorizontal: 0,
    paddingTop: 12,
    paddingBottom: 24,
    color: "#0A0A0A",
    fontSize: 14,
    lineHeight: 22,
  },
  placeholder: { color: "#CCCCCC" },
  counter: {
    position: "absolute",
    right: 16,
    bottom: 4,
    color: "#CCCCCC",
    fontSize: 12,
    lineHeight: 18,
  },
  imageSection: {
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 16,
  },
  imageRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 8,
    paddingHorizontal: 0,
  },
  imageFrame: { width: 62, height: 62, position: "relative" },
  thumbnail: {
    width: 62,
    height: 62,
    borderRadius: 6,
    backgroundColor: "#F7F7F7",
  },
  removeImage: {
    position: "absolute",
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
    backgroundColor: "rgba(0,0,0,.6)",
  },
  removeImageText: { color: "#FFFFFF", fontSize: 18, lineHeight: 20 },
  addImage: {
    width: 62,
    height: 62,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
    backgroundColor: "#F7F7F7",
  },
  addIcon: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  anonymousSection: {
    minHeight: 130,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  anonymousOptions: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 0,
    paddingTop: 16,
    paddingBottom: 16,
  },
  anonymousOption: {
    flex: 1,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
    padding: 8,
    borderRadius: 4,
    backgroundColor: "#F7F7F7",
  },
  anonymousOptionSelected: { backgroundColor: "#FFF2F5" },
  anonymousOptionText: { color: "#0A0A0A", fontSize: 12, lineHeight: 18 },
  anonymousOptionTextSelected: { color: "#FE1F4C", fontWeight: "500" },
  footer: {
    paddingTop: 8,
    paddingHorizontal: 16,
    backgroundColor: "#FFFFFF",
  },
  submit: {
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    // 可用态高亮红（与小法庭表单提交按钮同规范）
    backgroundColor: "#FE1F4C",
  },
  submitDisabled: { backgroundColor: "#FF708D" },
  submitText: {
    color: "#FFFFFF",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
});
