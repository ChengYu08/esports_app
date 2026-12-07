import type { ImageSource } from "expo-image";
import type { OrderTransferInfo } from "./order-transfer";

export type OrderScope = "dispatch" | "accept" | "place";
export type OrderFilter = "all" | "inProgress" | "completed" | "cancelled" | "grabbing" | "history" | "transfer";

export type OrderStatus =
  | "pendingPayment"
  | "paid"
  | "waitingService"
  | "inService"
  | "completed"
  | "partiallyRefunded"
  | "cancelled"
  | "refunded";

export type OrderActionKey =
  | "cancel"
  | "pay"
  | "afterSales"
  | "review"
  | "reorder"
  | "complete"
  | "accept"
  | "reject"
  | "start"
  | "free"
  | "transferApply"
  | "transferAccept"
  | "transferReject"
  | "grab";

export type OrderAction = {
  key: OrderActionKey;
  label: string;
  variant: "primary" | "secondary";
};

export type MultiCompanionCandidateModel = {
  userId: string;
  nickname?: string;
  headImage?: string;
  clubId?: number;
  clubName?: string;
};

export type OrderItemModel = {
  id: string;
  /** 保留订单视角，确认弹窗切换标签后仍按原视角校验操作权限。 */
  scope?: OrderScope;
  orderNo?: string;
  status: OrderStatus;
  statusLabel: string;
  buyerTransferHint?: string;
  orderTransferInfo?: OrderTransferInfo;
  dispatchTransferStatus?: "PENDING" | "ACCEPTED" | "REJECTED" | "EXPIRED";
  sellerName: string;
  buyerUserId?: string;
  receiverUserId?: string;
  receiverName?: string;
  receiverAvatar?: ImageSource;
  clubId?: number;
  clubName?: string;
  reviewId?: number;
  reviewExists?: boolean;
  /** 后台已删除评价：不再展示评价入口（对齐 PC 端 placeActions） */
  reviewDeleted?: boolean;
  sellerAvatar: ImageSource | number;
  gameIcon?: ImageSource;
  serviceName: string;
  gameName: string;
  gameModeName?: string;
  gameLevelName?: string;
  orderServiceName?: string;
  billingUnitName?: string;
  requestNo?: string;
  voiceTag?: string;
  memberOrder?: boolean;
  /** 活动需求轻量标识（activityCode 非空时输出「活动」，普通需求不输出） */
  activityTag?: string;
  sourceLabel?: string;
  unitPrice: string;
  quantity: number;
  totalPrice: string;
  surchargeAmount?: number;
  hasSurcharge?: boolean;
  /** 订单类型（ACTIVITY=活动单，COMPANION=普通陪玩单等） */
  orderType?: string;
  /** 实付金额（买家视角合计口径，活动订单为折后金额） */
  realPayAmount?: string;
  /** 活动商品 ID（非空表示商品订单；不得用 activityId 反查活动商品） */
  productId?: number;
  /** 活动周期 ID（活动订单输出，普通订单不输出） */
  activityId?: number;
  /** 活动或盼享卡优惠金额 */
  discountAmount?: number;
  payMethodCode?: string;
  userCardId?: string;
  /** 订单绑定的盼享卡当前是否可续存，非卡支付或旧接口可为空 */
  allowRecharge?: boolean;
  cardName?: string;
  cardDeductAmount?: number;
  /** 原价口径退款基数（活动订单免单传参用，普通订单不输出） */
  refundBaseAmount?: number;
  /** 已免单的钻石金额，来自订单退款信息 */
  freeAmount?: string;
  remark?: string;
  createTime?: string;
  /** 待支付订单的支付截止时间，优先使用服务端值 */
  payDeadline?: string;
  paidTime?: string;
  acceptedTime?: string;
  dispatchTime?: string;
  dispatchDeadline?: string;
  serviceStartTime?: string;
  serviceEndTime?: string;
  completedTime?: string;
  /** 是否一单多陪 */
  multiCompanion?: boolean;
  /** 一单多陪总人数（含主单，2~4） */
  multiCompanionCount?: number;
  /** 参与陪玩（不含主单）；未选满时开始服务需先弹选人 */
  companions?: MultiCompanionCandidateModel[];
  actions: readonly OrderAction[];
};

export type OrderQueryStatus = "PROCESSING" | "FINISHED" | "CANCELED";
