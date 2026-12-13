import { deflateRawSync } from "node:zlib";

/** Tạo ZIP tối giản (deflate, không CRC — bộ đọc không kiểm CRC). */
export function officeZip(files: Record<string, string>) {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const raw = Buffer.from(content, "utf8");
    const data = deflateRawSync(raw);
    const fileName = Buffer.from(name, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(fileName.length, 26);
    locals.push(local, fileName, data);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(fileName.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, fileName);
    offset += 30 + fileName.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  const out = Buffer.concat([...locals, directory, end]);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
}

const W =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const R =
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const REL =
  'xmlns="http://schemas.openxmlformats.org/package/2006/relationships"';
const relationship =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

export function wordLayoutFixture() {
  return officeZip({
    "word/document.xml": `<w:document ${W} ${R}><w:body>
      <w:p><w:pPr><w:pStyle w:val="LessonTitle"/></w:pPr><w:r><w:t>Luyện đọc tiếng Trung</w:t></w:r></w:p>
      <w:tbl><w:tblPr><w:tblLayout w:type="fixed"/><w:tblBorders>
        <w:top w:val="single" w:sz="8" w:color="245789"/><w:bottom w:val="single" w:sz="8" w:color="245789"/>
        <w:insideH w:val="dashed" w:sz="8" w:color="245789"/>
      </w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="2160"/><w:gridCol w:w="3600"/></w:tblGrid>
        <w:tr><w:tc><w:tcPr><w:vMerge w:val="restart"/><w:shd w:fill="D9E8F7"/></w:tcPr><w:p><w:r><w:t>汉字</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Pinyin</w:t></w:r></w:p></w:tc></w:tr>
        <w:tr><w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p/></w:tc><w:tc><w:p><w:r><w:t>hàn zì</w:t></w:r></w:p></w:tc></w:tr>
      </w:tbl>
      <w:p><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Mục số ba</w:t></w:r></w:p>
      <w:p><w:r><w:t>Cuối trang một</w:t><w:br w:type="page"/><w:lastRenderedPageBreak/><w:t>Đầu trang hai</w:t></w:r></w:p>
      <w:sectPr><w:headerReference w:type="default" r:id="header"/><w:footerReference w:type="default" r:id="footer"/>
        <w:pgSz w:w="11880" w:h="16838"/><w:pgMar w:left="1440" w:right="1080" w:top="1440" w:bottom="1440"/>
      </w:sectPr>
    </w:body></w:document>`,
    "word/styles.xml": `<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia" w:eastAsia="SimSun"/></w:rPr></w:rPrDefault></w:docDefaults>
      <w:style w:type="paragraph" w:styleId="Base"><w:pPr><w:spacing w:line="360" w:lineRule="auto"/></w:pPr><w:rPr><w:b/><w:color w:val="245789"/></w:rPr></w:style>
      <w:style w:type="paragraph" w:styleId="LessonTitle"><w:name w:val="Title"/><w:basedOn w:val="Base"/><w:pPr><w:jc w:val="center"/><w:spacing w:after="240"/></w:pPr><w:rPr><w:sz w:val="40"/></w:rPr></w:style>
    </w:styles>`,
    "word/numbering.xml": `<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:lvlText w:val="%1)"/><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>
      <w:num w:numId="1"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="3"/></w:lvlOverride></w:num>
    </w:numbering>`,
    "word/_rels/document.xml.rels": `<Relationships ${REL}>
      <Relationship Id="header" Type="${relationship}/header" Target="header1.xml"/>
      <Relationship Id="footer" Type="${relationship}/footer" Target="footer1.xml"/>
    </Relationships>`,
    "word/header1.xml": `<w:hdr ${W}><w:p><w:r><w:t>Lớp Hoa văn · 中文</w:t></w:r></w:p></w:hdr>`,
    "word/footer1.xml": `<w:ftr ${W}><w:p><w:r><w:t>Tài liệu thực hành</w:t></w:r></w:p></w:ftr>`,
  });
}
