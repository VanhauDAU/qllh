"use client";
import { useState, type ReactNode } from "react";
import { activateDraftScope, type DraftScopeIds } from "./draft-backup";

function ActiveScope({
  userId,
  workspaceId,
  children,
}: DraftScopeIds & { children: ReactNode }) {
  // Chạy trong lần render đầu, TRƯỚC các màn con: chúng đọc bản sao ngay khi
  // khởi tạo state nên đặt trong effect là quá muộn.
  useState(() => activateDraftScope({ userId, workspaceId }));
  return children;
}

/**
 * Gắn bản sao nháp trên máy với tài khoản + workspace của phiên server hiện
 * tại. Đổi tài khoản thì dựng lại toàn bộ nội dung (không giữ nháp trong bộ nhớ
 * của người trước).
 */
export function DraftScope(props: DraftScopeIds & { children: ReactNode }) {
  return (
    <ActiveScope key={`${props.workspaceId}:${props.userId}`} {...props} />
  );
}
