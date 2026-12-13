import { SaxesParser } from "saxes";
import { fromBuffer, type Entry, type ZipFile } from "yauzl";

export const workbookBytes = 50_000_000;
const expandedBytes = 100_000_000;
const partBytes = 20_000_000;
const partName =
  /^(?:\[Content_Types\]\.xml|_rels\/\.rels|docProps\/(?:app|core|custom)\.xml|xl\/(?:workbook\.xml|styles\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|theme\/theme\d+\.xml|worksheets\/sheet\d+\.xml))$/u;

function inspectXml(contents: Buffer, path: string) {
  const parser = new SaxesParser({ xmlns: true });
  const worksheet = path.startsWith("xl/worksheets/");
  const tagLimit = worksheet ? 160_000 : 220_000;
  let count = 0;
  let depth = 0;
  parser.on("doctype", () => {
    throw new Error("PACKAGE");
  });
  parser.on("closetag", () => {
    depth--;
  });
  parser.on("opentag", (tag) => {
    if (++count > tagLimit || ++depth > 40) throw new Error("PACKAGE");
    if (
      [
        "f",
        "mergeCell",
        "drawing",
        "oleObjects",
        "externalReferences",
        "hyperlink",
      ].includes(tag.local)
    )
      throw new Error("PACKAGE");
    const attribute = (name: string) =>
      Object.values(tag.attributes).find((item) => item.local === name)?.value;
    if (
      tag.local === "Relationship" &&
      attribute("TargetMode")?.toLowerCase() === "external"
    )
      throw new Error("PACKAGE");
    if (
      tag.local === "Override" &&
      /macro|vba|oleobject/i.test(attribute("ContentType") ?? "")
    )
      throw new Error("PACKAGE");
    if (worksheet && tag.local === "row" && Number(attribute("r")) > 5001)
      throw new Error("PACKAGE");
    if (
      worksheet &&
      tag.local === "c" &&
      !/^[A-Z][1-9][0-9]{0,3}$/u.test(attribute("r") ?? "")
    )
      throw new Error("PACKAGE");
    if (
      worksheet &&
      tag.local === "dataValidation" &&
      !/^[A-Z][1-9][0-9]{0,3}(?::[A-Z][1-9][0-9]{0,3})?(?: [A-Z][1-9][0-9]{0,3}(?::[A-Z][1-9][0-9]{0,3})?){0,400}$/u.test(
        attribute("sqref") ?? "",
      )
    )
      throw new Error("PACKAGE");
  });
  parser.write(contents.toString("utf8")).close();
}

function stream(zip: ZipFile, entry: Entry) {
  return new Promise<NodeJS.ReadableStream>((resolve, reject) => {
    zip.openReadStream(entry, (error, value) =>
      error ? reject(error) : resolve(value),
    );
  });
}

export async function inspectWorkbook(bytes: Buffer) {
  if (
    bytes.length < 4 ||
    bytes.length > workbookBytes ||
    bytes.readUInt32LE(0) !== 0x04034b50
  )
    throw new Error("PACKAGE");
  const zip = await new Promise<ZipFile>((resolve, reject) => {
    fromBuffer(
      bytes,
      { lazyEntries: true, validateEntrySizes: true, strictFileNames: true },
      (error, value) => (error ? reject(error) : resolve(value)),
    );
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const seen = new Set<string>();
      let expanded = 0;
      async function read(entry: Entry) {
        if (
          entry.fileName.endsWith("/") &&
          /^[a-zA-Z0-9_/-]+\/$/u.test(entry.fileName)
        ) {
          zip.readEntry();
          return;
        }
        if (
          !partName.test(entry.fileName) ||
          seen.has(entry.fileName) ||
          seen.size >= 50 ||
          entry.uncompressedSize > partBytes ||
          expanded + entry.uncompressedSize > expandedBytes
        )
          throw new Error("PACKAGE");
        seen.add(entry.fileName);
        expanded += entry.uncompressedSize;
        const input = await stream(zip, entry);
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of input) {
          const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          size += buffer.length;
          if (size > entry.uncompressedSize || size > partBytes)
            throw new Error("PACKAGE");
          chunks.push(buffer);
        }
        if (size !== entry.uncompressedSize) throw new Error("PACKAGE");
        inspectXml(Buffer.concat(chunks), entry.fileName);
        zip.readEntry();
      }
      zip.on("error", reject);
      zip.on("entry", (entry: Entry) => {
        void read(entry).catch(reject);
      });
      zip.on("end", () =>
        seen.has("xl/workbook.xml") && seen.has("[Content_Types].xml")
          ? resolve()
          : reject(new Error("PACKAGE")),
      );
      if (zip.entryCount > 65) reject(new Error("PACKAGE"));
      else zip.readEntry();
    });
  } finally {
    zip.close();
  }
}
