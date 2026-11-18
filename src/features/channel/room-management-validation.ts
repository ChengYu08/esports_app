export function validateRoomManagementInput(kind: "name" | "password" | "capacity", value: string, min = 0, max = 0): string | null {
  if (kind === "name" && !value.trim()) {
    return "请输入房间名称";
  }
  if (kind === "password" && !/^[A-Za-z0-9]{4,8}$/.test(value)) {
    return "密码须为4至8位字母或数字";
  }
  if (kind === "capacity" && (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max)) {
    return `人数上限须为${min}至${max}人`;
  }
  return null;
}
