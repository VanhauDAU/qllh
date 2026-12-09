# M03 — giao diện học viên, lịch học, điểm danh

Phân công và quyền sở hữu: [docs/02-tong-quan/m03-phan-cong.md](../../../../docs/02-tong-quan/m03-phan-cong.md) mục 3–4.

| Thư mục       | Phần                        | Điểm cắm (giữ nguyên chữ ký props)                                                              |
| ------------- | --------------------------- | ----------------------------------------------------------------------------------------------- |
| `shared/`     | Nền                         | `M03Coming` — thông báo "đang hoàn thiện" cho chỗ cắm chưa làm                                  |
| `student/`    | Nền                         | `StudentClassScreen` — khung chi tiết lớp của học viên (`/hocvien/lop-hoc/[membershipId]`)      |
| `schedule/`   | Lịch học (Claude)           | `ClassScheduleTab({ classId, readOnly })`, `MemberScheduleSection(MemberSectionProps)`          |
| `students/`   | Học viên (Codex)            | `MemberRequestsSection(MemberSectionProps)`                                                     |
| `attendance/` | Điểm danh, báo vắng (Codex) | `ClassAttendanceTab({ classId, readOnly })`, `MemberAttendanceSection`, `MemberAbsencesSection` |

`MemberSectionProps = { classId: string; membershipId: string }`. Mỗi phần thay nội dung stub trong thư mục của mình; không sửa `student/` hay trang chi tiết lớp M02.
