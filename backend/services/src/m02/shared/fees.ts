/**
 * Đọc/ghi bản chụp học phí (Q14/Q15): hình thức, chính sách thu, lựa chọn của
 * học viên. Dữ liệu JSON đã lưu luôn được chuẩn hóa lại trước khi trả ra.
 */
import { Prisma } from "@qllh/database";
import {
  storedFeeChoice,
  storedFeePolicy,
  type FeeChoice,
  type FeePolicy,
  type FeeUnit,
} from "@qllh/domain";

export function feeTermsView(row: {
  feeUnit: FeeUnit;
  feePolicy: Prisma.JsonValue;
  feeChoice?: Prisma.JsonValue;
}): { feeUnit: FeeUnit; feePolicy: FeePolicy; feeChoice: FeeChoice | null } {
  const feePolicy = storedFeePolicy(row.feePolicy, row.feeUnit);
  return {
    feeUnit: row.feeUnit,
    feePolicy,
    feeChoice:
      row.feeChoice === undefined
        ? null
        : storedFeeChoice(feePolicy, row.feeChoice),
  };
}

/** Giá trị ghi vào cột JSON có thể null (`feeChoice`): null là NULL của SQL, không phải JSON null. */
export function jsonOrNull(value: FeeChoice | null) {
  return value ?? Prisma.DbNull;
}
