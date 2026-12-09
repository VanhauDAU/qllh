import { redirect } from "next/navigation";

/** Đã gộp vào "Lớp của tôi"; giữ đường dẫn cũ cho link trong email/thông báo. */
export default function StudentPage() {
  redirect("/hocvien/lop-hoc#don-dang-ky");
}
