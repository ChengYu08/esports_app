/** 通用预约类型；活动固定 ACTIVITY。 */
export type ReservationType = "ACTIVITY";

/** 预约状态。 */
export type ReservationStatus = "UNRESERVED" | "RESERVED";

export type ReservationResult = {
  reservationType: string;
  businessId: string;
  businessCode: string;
  reservationStatus: ReservationStatus;
  canReserve: boolean;
};
