import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { messages } from "@qllh/i18n";
import {
  officeZip as zip,
  wordLayoutFixture,
} from "../support/office-fixtures";
import { FilePreview } from "../../frontend/src/features/m04/shared/file-preview";
import { OfficePreview } from "../../frontend/src/features/m04/shared/office/office-preview";
import { parseCsv } from "../../frontend/src/features/m04/shared/office/csv";
import { parseDocx } from "../../frontend/src/features/m04/shared/office/docx";
import { parsePptx } from "../../frontend/src/features/m04/shared/office/pptx";
import { parseXlsx } from "../../frontend/src/features/m04/shared/office/xlsx";
import {
  readZip,
  resolvePart,
} from "../../frontend/src/features/m04/shared/office/zip";

const W =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const R =
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const A = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
const P =
  'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const S = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const REL =
  'xmlns="http://schemas.openxmlformats.org/package/2006/relationships"';

describe("Xem trước Office trên trình duyệt", () => {
  it("đọc ZIP deflate và đường dẫn tương đối", async () => {
    const archive = readZip(zip({ "a/b.txt": "xin chào" }));
    expect(await archive.text("a/b.txt")).toBe("xin chào");
    expect(await archive.text("khong-co")).toBeNull();
    expect(resolvePart("ppt/slides/slide1.xml", "../media/x.png")).toBe(
      "ppt/media/x.png",
    );
  });

  it("CSV: ngoặc kép, dấu chấm phẩy, xuống dòng trong ô, BOM", () => {
    const table = parseCsv(
      '﻿Tên;Ghi chú\n"Lan";"dòng 1\ndòng 2"\nNam;"a ""b"""\n',
    );
    expect(table.rows).toEqual([
      ["Tên", "Ghi chú"],
      ["Lan", "dòng 1\ndòng 2"],
      ["Nam", 'a "b"'],
    ]);
    expect(table.truncated).toBe(false);
    expect(parseCsv("a\nb\nc", 2)).toMatchObject({
      totalRows: 3,
      truncated: true,
    });
  });

  it("Word: tiêu đề, chữ đậm, danh sách số, bảng, liên kết an toàn", async () => {
    const buffer = zip({
      "word/document.xml": `<w:document ${W} ${R}><w:body>
        <w:p><w:pPr><w:pStyle w:val="H1"/></w:pPr><w:r><w:t>Bài 1</w:t></w:r></w:p>
        <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Đậm</w:t></w:r><w:r><w:t xml:space="preserve"> thường</w:t></w:r></w:p>
        <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Một</w:t></w:r></w:p>
        <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Hai</w:t></w:r></w:p>
        <w:p><w:hyperlink r:id="rLink"><w:r><w:t>web</w:t></w:r></w:hyperlink><w:hyperlink r:id="rBad"><w:r><w:t>xấu</w:t></w:r></w:hyperlink></w:p>
        <w:tbl><w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p><w:r><w:t>Ô gộp</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
      </w:body></w:document>`,
      "word/_rels/document.xml.rels": `<Relationships ${REL}>
        <Relationship Id="rLink" Type="hyperlink" Target="https://example.com/" TargetMode="External"/>
        <Relationship Id="rBad" Type="hyperlink" Target="javascript:alert(1)" TargetMode="External"/>
      </Relationships>`,
      "word/styles.xml": `<w:styles ${W}><w:style w:styleId="H1"><w:name w:val="heading 1"/></w:style></w:styles>`,
      "word/numbering.xml": `<w:numbering ${W}>
        <w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>
        <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
      </w:numbering>`,
    });
    const { blocks } = await parseDocx(buffer, []);
    expect(blocks[0]).toMatchObject({ kind: "paragraph", heading: 1 });
    expect(blocks[1]).toMatchObject({
      runs: [
        { kind: "text", text: "Đậm", bold: true },
        { kind: "text", text: " thường", bold: false },
      ],
    });
    expect(blocks[2]).toMatchObject({ marker: "1." });
    expect(blocks[3]).toMatchObject({ marker: "2." });
    const links = blocks[4]!.kind === "paragraph" ? blocks[4]!.runs : [];
    expect(links[0]).toMatchObject({
      text: "web",
      href: "https://example.com/",
    });
    expect(links[1]).toMatchObject({ text: "xấu", href: undefined });
    expect(blocks[5]).toMatchObject({
      kind: "table",
      rows: [{ cells: [{ colSpan: 2 }] }],
    });
  });

  it("Word giữ khổ giấy, lề, ngắt trang đã lưu, kiểu kế thừa, đầu chân trang và định dạng bảng", async () => {
    const { pages } = await parseDocx(wordLayoutFixture(), []);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toMatchObject({
      layout: {
        width: 792,
        height: 16838 / 15,
        margin: { left: 96, right: 72 },
      },
      header: [{ runs: [{ text: "Lớp Hoa văn · 中文" }] }],
      footer: [{ runs: [{ text: "Tài liệu thực hành" }] }],
      blocks: [
        {
          heading: 7,
          format: {
            style: { textAlign: "center", lineHeight: 1.5, marginBottom: 16 },
          },
          runs: [
            {
              text: "Luyện đọc tiếng Trung",
              bold: true,
              style: {
                color: "#245789",
                fontFamily: '"Georgia"',
                fontSize: "20pt",
              },
            },
          ],
        },
        {
          kind: "table",
          columns: [144, 240],
          rows: [
            {
              cells: [
                {
                  rowSpan: 2,
                  style: {
                    backgroundColor: "#D9E8F7",
                    borderTop: "1pt solid #245789",
                  },
                },
                {},
              ],
            },
            { cells: [{ hidden: true }, {}] },
          ],
        },
        { marker: "3)", runs: [{ text: "Mục số ba" }] },
        { runs: [{ text: "Cuối trang một" }] },
      ],
    });
    expect(pages[1]).toMatchObject({
      header: pages[0]!.header,
      footer: pages[0]!.footer,
      blocks: [{ runs: [{ text: "Đầu trang hai" }] }],
    });
  });

  it("Excel: chuỗi dùng chung, số, ngày, ô gộp, bỏ trang tính ẩn", async () => {
    const buffer = zip({
      "xl/workbook.xml": `<workbook ${S} ${R}><sheets>
        <sheet name="Điểm" sheetId="1" r:id="rId1"/>
        <sheet name="Ẩn" sheetId="2" state="hidden" r:id="rId2"/>
      </sheets></workbook>`,
      "xl/_rels/workbook.xml.rels": `<Relationships ${REL}>
        <Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/>
        <Relationship Id="rId2" Type="worksheet" Target="worksheets/sheet2.xml"/>
      </Relationships>`,
      "xl/sharedStrings.xml": `<sst ${S}><si><t>Họ tên</t></si><si><r><t>Lê </t></r><r><t>Lan</t></r></si></sst>`,
      "xl/styles.xml": `<styleSheet ${S}><fonts><font/><font><b/></font></fonts>
        <cellXfs><xf numFmtId="0" fontId="0"/><xf numFmtId="14" fontId="0"/><xf numFmtId="0" fontId="1"/></cellXfs></styleSheet>`,
      "xl/worksheets/sheet1.xml": `<worksheet ${S}><sheetData>
        <row r="1"><c r="A1" t="s" s="2"><v>0</v></c><c r="C1"><v>9.5</v></c></row>
        <row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" s="1"><v>46000</v></c></row>
      </sheetData><mergeCells><mergeCell ref="A1:B1"/></mergeCells></worksheet>`,
    });
    const workbook = await parseXlsx(buffer, "vi");
    expect(workbook.sheets.map((sheet) => sheet.name)).toEqual(["Điểm"]);
    const sheet = await workbook.sheets[0]!.load();
    expect(sheet.columns).toBe(3);
    expect(sheet.rows[0]![0]).toMatchObject({
      text: "Họ tên",
      bold: true,
      colSpan: 2,
    });
    expect(sheet.rows[0]![1]).toMatchObject({ hidden: true });
    expect(sheet.rows[0]![2]).toMatchObject({ text: "9,5", numeric: true });
    expect(sheet.rows[1]![0]!.text).toBe("Lê Lan");
    expect(sheet.rows[1]![1]!.text).toMatch(/2025/);
  });

  it("PowerPoint: thứ tự trang, hộp chữ, cỡ chữ theo tỷ lệ trang", async () => {
    const buffer = zip({
      "ppt/presentation.xml": `<p:presentation ${P} ${R}>
        <p:sldIdLst><p:sldId id="257" r:id="rS2"/><p:sldId id="256" r:id="rS1"/></p:sldIdLst>
        <p:sldSz cx="12192000" cy="6858000"/></p:presentation>`,
      "ppt/_rels/presentation.xml.rels": `<Relationships ${REL}>
        <Relationship Id="rS1" Type="slide" Target="slides/slide1.xml"/>
        <Relationship Id="rS2" Type="slide" Target="slides/slide2.xml"/>
      </Relationships>`,
      "ppt/slides/slide1.xml": `<p:sld ${P} ${A}><p:cSld><p:spTree>
        <p:sp><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="6096000" cy="3429000"/></a:xfrm></p:spPr>
        <p:txBody><a:bodyPr/><a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="4800" b="1"/><a:t>Xin chào</a:t></a:r></a:p></p:txBody></p:sp>
      </p:spTree></p:cSld></p:sld>`,
      "ppt/slides/slide2.xml": `<p:sld ${P} ${A}><p:cSld><p:spTree/></p:cSld></p:sld>`,
    });
    const presentation = await parsePptx(buffer, []);
    expect(presentation.slides).toHaveLength(2);
    expect(presentation.slides[0]!.items).toEqual([]);
    const item = presentation.slides[1]!.items[0]!;
    expect(item).toMatchObject({
      kind: "text",
      box: { x: 0, y: 0, w: 50, h: 50 },
      paragraphs: [
        { align: "center", runs: [{ text: "Xin chào", bold: true }] },
      ],
    });
    // 48pt trên trang rộng 960pt = 5% chiều rộng.
    expect(
      item.kind === "text" && item.paragraphs[0]!.runs[0]!.size,
    ).toBeCloseTo(5);
  });

  describe("Hộp xem trước", () => {
    afterEach(() => {
      cleanup();
      vi.unstubAllGlobals();
    });
    const show = (body: ArrayBuffer | string, group: "CSV" | "WORD") => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response(body, { status: 200 })),
      );
      const onError = vi.fn();
      render(
        <NextIntlClientProvider locale="vi" messages={messages.vi}>
          <OfficePreview src="/tep" group={group} onError={onError} />
        </NextIntlClientProvider>,
      );
      return onError;
    };

    it("CSV hiện thành bảng có tên cột", async () => {
      const onError = show("Tên,Điểm\nLan,9\n", "CSV");
      expect(await screen.findByText("Lan")).toBeTruthy();
      expect(screen.getByRole("columnheader", { name: "B" })).toBeTruthy();
      expect(onError).not.toHaveBeenCalled();
    });

    it("Word hiện tiêu đề, đoạn và điều khiển tỷ lệ xem", async () => {
      const onError = show(
        zip({
          "word/document.xml": `<w:document ${W}><w:body>
            <w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>Bài học</w:t></w:r></w:p>
            <w:p><w:r><w:t>Nội dung</w:t></w:r></w:p></w:body></w:document>`,
          "word/styles.xml": `<w:styles ${W}><w:style w:styleId="Title"><w:name w:val="Title"/></w:style></w:styles>`,
        }),
        "WORD",
      );
      expect(
        await screen.findByRole("heading", { name: "Bài học" }),
      ).toBeTruthy();
      expect(screen.getByText("Nội dung")).toBeTruthy();
      expect(screen.getByText(/Phông chữ và cách ngắt trang/)).toBeTruthy();
      expect(
        screen.getByRole("button", { name: "Vừa chiều rộng", pressed: true }),
      ).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "100%" }));
      expect(
        screen.getByRole("button", { name: "100%", pressed: true }),
      ).toBeTruthy();
      expect(onError).not.toHaveBeenCalled();
    });

    it("tệp hỏng báo lỗi đọc nội dung", async () => {
      const onError = show(new ArrayBuffer(10), "WORD");
      await vi.waitFor(() =>
        expect(onError).toHaveBeenCalledWith("unreadable"),
      );
    });

    it("phân loại lỗi tải theo mã HTTP và mạng", async () => {
      const cases: Array<[() => Promise<Response>, string]> = [
        [async () => new Response(null, { status: 404 }), "missing"],
        [async () => new Response(null, { status: 403 }), "denied"],
        [async () => new Response(null, { status: 500 }), "server"],
        [
          async () => {
            throw new TypeError("Failed to fetch");
          },
          "network",
        ],
      ];
      for (const [respond, expected] of cases) {
        vi.stubGlobal("fetch", vi.fn(respond));
        const onError = vi.fn();
        render(
          <NextIntlClientProvider locale="vi" messages={messages.vi}>
            <OfficePreview src="/tep" group="CSV" onError={onError} />
          </NextIntlClientProvider>,
        );
        await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(expected));
        cleanup();
      }
    });
  });

  describe("Hộp thoại xem trước báo đúng nguyên nhân", () => {
    afterEach(() => {
      cleanup();
      vi.unstubAllGlobals();
    });
    const open = (status: number, group: "CSV" | "IMAGE" = "CSV") => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response(null, { status })),
      );
      render(
        <NextIntlClientProvider locale="vi" messages={messages.vi}>
          <FilePreview
            open
            onOpenChange={() => undefined}
            name="Bài 1"
            group={group}
            src="/tep"
            downloadHref="/tep?download=1"
          />
        </NextIntlClientProvider>,
      );
    };

    it("tệp mất trên máy chủ: báo tải lên lại, không có nút Thử lại", async () => {
      open(404);
      expect(
        await screen.findByText("Không tìm thấy nội dung tệp trên máy chủ"),
      ).toBeTruthy();
      expect(screen.getByText(/cần tải tệp lên lại/)).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Thử lại" })).toBeNull();
      expect(screen.queryByText(/Kiểm tra kết nối/)).toBeNull();
    });

    it("máy chủ lỗi tạm thời: có nút Thử lại", async () => {
      open(503);
      expect(await screen.findByText("Máy chủ chưa trả được tệp")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Thử lại" })).toBeTruthy();
    });

    it("ảnh lỗi: hỏi lại route để biết tệp còn hay không", async () => {
      open(404, "IMAGE");
      fireEvent.error(screen.getByRole("img", { name: "Bài 1" }));
      expect(
        await screen.findByText("Không tìm thấy nội dung tệp trên máy chủ"),
      ).toBeTruthy();
    });
  });
});
