import { apiClient } from "@/core/network/api-client";

import type { ReservationResult, ReservationStatus } from "./reservation.types";

type ApiEnvelope<T> = { success?: boolean; code?: string; info?: string; data?: T };

type ApiReservationResult = {
  reservationType?: string;
  businessId?: number | string;
  businessCode?: string;
  reservationStatus?: string;
  canReserve?: boolean;
};

const RESERVATION_TYPE_ACTIVITY = "ACTIVITY";

/** 业务不可预约时的本地兜底（供 UI 走「即将开抢」）。 */
function unavailableResult(businessCode: string): ReservationResult {
  return {
    reservationType: RESERVATION_TYPE_ACTIVITY,
    businessId: "",
    businessCode,
    reservationStatus: "UNRESERVED",
    canReserve: false,
  };
}

function mapReservationResult(data: ApiReservationResult, fallbackCode: string): ReservationResult {
  const statusRaw = (data.reservationStatus || "").trim().toUpperCase();
  const reservationStatus: ReservationStatus =
    statusRaw === "RESERVED" ? "RESERVED" : "UNRESERVED";
  return {
    reservationType: (data.reservationType || RESERVATION_TYPE_ACTIVITY).trim(),
    businessId: data.businessId == null ? "" : String(data.businessId),
    businessCode: (data.businessCode || fallbackCode).trim(),
    reservationStatus,
    canReserve: Boolean(data.canReserve),
  };
}

/**
 * 查询预约状态。公开可匿名；登录时传 token。
 * success=false（业务不可预约）不抛错，映射为 canReserve=false。
 */
export async function fetchReservationStatus(
  businessCode: string,
  token?: string,
  signal?: AbortSignal,
): Promise<ReservationResult> {
  const response = await apiClient<ApiEnvelope<ApiReservationResult>>(
    "/client/v1/reservation/status",
    {
      method: "POST",
      token,
      body: {
        action: {
          reservationType: RESERVATION_TYPE_ACTIVITY,
          businessCode,
        },
      },
      signal,
    },
  );
  if (response.code !== "SUCCESS" || response.data == null) {
    return unavailableResult(businessCode);
  }
  return mapReservationResult(response.data, businessCode);
}

/** 创建预约，需登录。 */
export async function createReservation(
  businessCode: string,
  token: string,
  signal?: AbortSignal,
): Promise<ReservationResult> {
  const response = await apiClient<ApiEnvelope<ApiReservationResult>>(
    "/client/v1/reservation/reserve",
    {
      method: "POST",
      token,
      body: {
        action: {
          reservationType: RESERVATION_TYPE_ACTIVITY,
          businessCode,
        },
      },
      signal,
    },
  );
  if (response.code !== "SUCCESS" || response.data == null) {
    throw new Error(response.info || "预约失败，请重试");
  }
  return mapReservationResult(response.data, businessCode);
}
