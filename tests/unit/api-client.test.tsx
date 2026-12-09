import React, { useCallback, useEffect, useState } from "react";
import { cleanup, render, renderHook, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";
import { messages } from "@qllh/i18n";
import { apiRequest, useErrorText } from "../../frontend/src/lib/api-client";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <NextIntlClientProvider locale="vi" messages={messages.vi}>
    {children}
  </NextIntlClientProvider>
);

it("keeps useErrorText stable across renders", () => {
  const { result, rerender } = renderHook(() => useErrorText(), { wrapper });
  const first = result.current;
  rerender();
  expect(result.current).toBe(first);
});

/** Mẫu tải dữ liệu của các màn hình M02/M03: `load` phụ thuộc `errorText`. */
function Loader() {
  const errorText = useErrorText();
  const [data, setData] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const result = await apiRequest("/api/m03/lessons");
    if (result.ok) setData(result.data);
    else setError(errorText(result.code));
  }, [errorText]);
  useEffect(() => {
    void load();
  }, [load]);
  return <p>{data ? "ok" : (error ?? "…")}</p>;
}

it("fetches once instead of looping when data arrives", async () => {
  const fetchMock = vi.fn(
    async () =>
      new Response(JSON.stringify({ data: { lessons: [] } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
  const view = render(<Loader />, { wrapper });
  await waitFor(() => expect(view.getByText("ok")).toBeTruthy());
  // Chờ thêm vài vòng render: trước khi sửa, mỗi lần setData lại gọi API.
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
