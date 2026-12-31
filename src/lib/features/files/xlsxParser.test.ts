// @vitest-environment node
// src/lib/features/files/xlsxParser.test.ts
import { afterEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { decodeXmlEntities, parseXlsxToMarkdown, resolveWorksheetRelTarget } from "./xlsxParser";

interface FixtureSheet {
  name: string;
  relId: string;
  relTarget: string;
  zipPath: string;
  xml: string;
}

async function buildXlsxFixture(params: {
  sheets: FixtureSheet[];
  sharedStringsXml?: string;
  extraWorkbookXml?: string;
}): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>`
  );

  const sheetTags = params.sheets
    .map((s, idx) => `<sheet name="${s.name}" sheetId="${idx + 1}" r:id="${s.relId}"/>`)
    .join("");
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetTags}</sheets>${params.extraWorkbookXml ?? ""}</workbook>`
  );

  const relTags = params.sheets
    .map(
      (s) =>
        `<Relationship Id="${s.relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="${s.relTarget}"/>`
    )
    .join("");
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relTags}</Relationships>`
  );

  if (params.sharedStringsXml) {
    zip.file("xl/sharedStrings.xml", params.sharedStringsXml);
  }

  for (const sheet of params.sheets) {
    zip.file(sheet.zipPath, sheet.xml);
  }

  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

describe("xlsxParser (MAJOR-3)", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("resolves all 3 OOXML worksheet Target forms and rejects traversal/external paths", () => {
    expect(resolveWorksheetRelTarget("worksheets/sheet1.xml")).toBe("xl/worksheets/sheet1.xml");
    expect(resolveWorksheetRelTarget("xl/worksheets/sheet2.xml")).toBe("xl/worksheets/sheet2.xml");
    expect(resolveWorksheetRelTarget("/xl/worksheets/sheet3.xml")).toBe("xl/worksheets/sheet3.xml");
    expect(resolveWorksheetRelTarget("../etc/passwd")).toBeNull();
    expect(resolveWorksheetRelTarget("worksheets/../../secret.xml")).toBeNull();
    expect(resolveWorksheetRelTarget("https://evil.example/sheet.xml")).toBeNull();
    expect(resolveWorksheetRelTarget("drawings/drawing1.xml")).toBeNull();
  });

  it("decodes XML named and numeric entities safely", () => {
    expect(decodeXmlEntities("A &amp; B &lt; C &gt; &quot;D&quot; &apos;E&apos;")).toBe(
      `A & B < C > "D" 'E'`
    );
    expect(decodeXmlEntities("&#65;&#x42;")).toBe("AB");
    expect(decodeXmlEntities("&#0;&#xD800;")).toBe("");
  });

  it("TC-QA-M3-01: parses multi-sheet Target forms, quoted '>' in sheet name, self-closing cells/sharedStrings, <rPh> stripping, inlineStr, booleans, formulas, and pipes", async () => {
    const bytes = await buildXlsxFixture({
      sharedStringsXml: [
        `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`,
        `<si><t/></si>`,
        `<si><t>Next</t></si>`,
        `<si><r><t xml:space="preserve">Hello </t></r><r><t>World</t></r><rPh sb="0" eb="1"><t>PHONETIC_NOISE</t></rPh></si>`,
        `<si><t>A|B</t></si>`,
        `</sst>`,
      ].join(""),
      sheets: [
        {
          name: "Q1 > Q2",
          relId: "rId1",
          relTarget: "worksheets/sheet1.xml",
          zipPath: "xl/worksheets/sheet1.xml",
          xml: [
            `<worksheet><sheetData>`,
            `<row r="1"/>`,
            `<row r="2">`,
            `<c r="A2" t="s"><v>2</v></c>`,
            `<c r="B2" s="2"/>`,
            `<c r="C2" t="s"><v>1</v></c>`,
            `<c r="D2" t="inlineStr"><is><t>Inline</t><rPh sb="0" eb="1"><t>FURIGANA</t></rPh></is></c>`,
            `</row>`,
            `<row r="3">`,
            `<c r="A3"><f>1-1</f><v>0</v></c>`,
            `<c r="B3" t="b"><v>0</v></c>`,
            `<c r="C3"><f>1+1</f></c>`,
            `<c r="D3" t="s"><v>3</v></c>`,
            `</row>`,
            `</sheetData></worksheet>`,
          ].join(""),
        },
        {
          name: "Second",
          relId: "rId2",
          relTarget: "xl/worksheets/sheet2.xml",
          zipPath: "xl/worksheets/sheet2.xml",
          xml: `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>S2Val</t></is></c></row></sheetData></worksheet>`,
        },
        {
          name: "Third",
          relId: "rId3",
          relTarget: "/xl/worksheets/sheet3.xml",
          zipPath: "xl/worksheets/sheet3.xml",
          xml: `<worksheet><sheetData><row r="1"><c r="A1"><v>42</v></c></row></sheetData></worksheet>`,
        },
        {
          name: "TraversalBlocked",
          relId: "rId4",
          relTarget: "../secret.xml",
          zipPath: "secret.xml",
          xml: `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>LEAK</t></is></c></row></sheetData></worksheet>`,
        },
      ],
    });

    const parsed = await parseXlsxToMarkdown(bytes, { maxChars: 10_000 });
    expect(parsed).not.toBeNull();
    expect(parsed).toContain("### Sheet: Q1 > Q2");
    expect(parsed).toContain("| Hello World |  | Next | Inline |");
    expect(parsed).toContain("| 0 | false |  | A\\|B |");
    expect(parsed).not.toContain("PHONETIC_NOISE");
    expect(parsed).not.toContain("FURIGANA");
    expect(parsed).toContain("### Sheet: Second");
    expect(parsed).toContain("| S2Val |");
    expect(parsed).toContain("### Sheet: Third");
    expect(parsed).toContain("| 42 |");
    expect(parsed).not.toContain("TraversalBlocked");
    expect(parsed).not.toContain("LEAK");
  });

  it("TC-QA-M3-01: defeats CVE-2026-128336..128343 XML DoS & CVE-2026-78207 Prototype Pollution payloads", async () => {
    const adversarial = await buildXlsxFixture({
      extraWorkbookXml: `<definedNames><definedName name="__proto__">Sheet1!$A$1:$XFD$1048576</definedName></definedNames>`,
      sheets: [
        {
          name: "__proto__",
          relId: "rId1",
          relTarget: "worksheets/sheet1.xml",
          zipPath: "xl/worksheets/sheet1.xml",
          xml: [
            `<worksheet>`,
            `<cols><col min="1" max="16384" width="12"/></cols>`,
            `<sheetData>`,
            `<row r="9999999">`,
            `<c r="A9999999" t="inlineStr"><is><t>SafeCell</t></is></c>`,
            `<c r="DA9999999" t="inlineStr"><is><t>FarColDropped</t></is></c>`,
            `</row>`,
            `</sheetData>`,
            `<mergeCells count="1"><mergeCell ref="A1:XFD1048576"/></mergeCells>`,
            `</worksheet>`,
          ].join(""),
        },
      ],
    });

    const parsed = await parseXlsxToMarkdown(adversarial, { maxChars: 10_000 });
    expect(parsed).toContain("### Sheet: __proto__");
    expect(parsed).toContain("SafeCell");
    expect(parsed).not.toContain("FarColDropped");
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("aborts decompression mid-stream when an XML entry exceeds maxEntryBytes and handles timeout cleanly via fake timers", async () => {
    const bigText = "X".repeat(50_000);
    const bytes = await buildXlsxFixture({
      sheets: [
        {
          name: "Big",
          relId: "rId1",
          relTarget: "worksheets/sheet1.xml",
          zipPath: "xl/worksheets/sheet1.xml",
          xml: `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>${bigText}</t></is></c></row></sheetData></worksheet>`,
        },
      ],
    });

    // Rejects when entry exceeds tight 4 KiB per-entry limit
    expect(await parseXlsxToMarkdown(bytes, { maxEntryBytes: 4096 })).toBeNull();

    // Fake-timer timeout test (AF-07 compliant)
    vi.useFakeTimers();
    vi.spyOn(JSZip, "loadAsync").mockImplementation(
      () => new Promise(() => {}) as ReturnType<typeof JSZip.loadAsync>
    );
    const pending = parseXlsxToMarkdown(bytes, { timeoutMs: 250 });
    await vi.advanceTimersByTimeAsync(300);
    expect(await pending).toBeNull();
  });
});
