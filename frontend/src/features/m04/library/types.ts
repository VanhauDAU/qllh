import type { FormatGroup } from "@qllh/domain";

/** Kiểu dữ liệu phía client của kho tài liệu (JSON: ngày là chuỗi ISO). */
export type LibraryGroup = FormatGroup | "LINK";

export type VersionView = {
  id: string;
  number: number;
  state: "READY" | "PROCESSING" | "ERROR" | "TRASHED";
  group: LibraryGroup | null;
  bytes: number | null;
  assetId: string | null;
  thumbAssetId: string | null;
  extension: string | null;
  externalUrl: string | null;
  externalProvider: "YOUTUBE" | "DRIVE" | "OTHER" | null;
  rejectionCode: string | null;
  changeNote: string | null;
  createdAt: string;
};

export type DocumentRowView = {
  id: string;
  code: string;
  name: string;
  kind: "FILE" | "LINK";
  folderId: string;
  description: string | null;
  tags: string[];
  favorite: boolean;
  status: "READY" | "PROCESSING" | "ERROR";
  current: VersionView | null;
  latest: VersionView | null;
  sharedClassCount: number;
  createdAt: string;
  updatedAt: string;
  version: number;
};

export type FolderView = {
  id: string;
  parentId: string | null;
  isRoot: boolean;
  name: string;
  color: string | null;
  description: string | null;
  favorite: boolean;
  depth: number;
  documentCount: number;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type ShareTarget = {
  id: string;
  code: string;
  name: string;
  status: string;
  students: number;
  shareId: string | null;
};

export type ShareState = "SCHEDULED" | "ACTIVE" | "EXPIRED" | "REVOKED";

/** Kiểu sau khi qua JSON: `Date` thành chuỗi ISO. */
export type Jsonify<T> = T extends Date
  ? string
  : T extends ReadonlyArray<infer U>
    ? Jsonify<U>[]
    : T extends object
      ? { [K in keyof T]: Jsonify<T[K]> }
      : T;

/** Đưa dữ liệu từ server component (có Date) về dạng JSON để truyền xuống client. */
export function serializable<T>(value: T): Jsonify<T> {
  return JSON.parse(JSON.stringify(value)) as Jsonify<T>;
}
