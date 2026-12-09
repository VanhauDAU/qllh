import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { joinLesson } from "@qllh/services";

/**
 * "Vào lớp" của học viên (M03-D10): server kiểm tra quyền + cửa sổ bằng giờ
 * DB rồi 303 tới link họp đã giải mã; không đủ điều kiện thì về trang chờ
 * giải thích lý do. Link không bao giờ nằm trong HTML/JSON trả về.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ lessonId: string }> },
) {
  try {
    const actor = await getStudentActor(request.headers);
    const { lessonId } = await context.params;
    const result = await joinLesson(actor, lessonId);
    const location =
      result.url ??
      new URL(
        `/hocvien/lich-hoc/vao-lop/${encodeURIComponent(lessonId)}`,
        request.url,
      ).toString();
    return new Response(null, {
      status: 303,
      headers: {
        location,
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
      },
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
