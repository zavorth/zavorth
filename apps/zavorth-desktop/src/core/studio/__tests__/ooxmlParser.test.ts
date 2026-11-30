import { describe, expect, it } from 'vitest';
import {
  parseCsvRows,
  parseDocxBinary,
  parsePptxBinary,
  parseXlsxBinary,
} from '../ooxmlParser';

function buildStoredZip(files: Readonly<Record<string, string>>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const [name, content] of Object.entries(files)) {
    const nameBytes = encoder.encode(name);
    const dataBytes = encoder.encode(content);

    const local = new Uint8Array(30 + nameBytes.length + dataBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(dataBytes, 30 + nameBytes.length);
    localParts.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length;
  }

  const cdStart = offset;
  const cdSize = centralParts.reduce((acc, p) => acc + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, centralParts.length, true);
  ev.setUint16(10, centralParts.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, cdStart, true);

  const total = cdStart + cdSize + eocd.length;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

describe('ooxmlParser', () => {
  it('parses RFC-4180 CSV with quoted commas and escaped quotes', () => {
    const csv = 'Name,Role,Notes\n"Alice, Jr.",Engineer,"Likes ""clean"" code"\nBob,Architect,Local-first';
    const rows = parseCsvRows(csv);
    expect(rows).toEqual([
      ['Name', 'Role', 'Notes'],
      ['Alice, Jr.', 'Engineer', 'Likes "clean" code'],
      ['Bob', 'Architect', 'Local-first'],
    ]);
  });

  it('extracts headings, paragraphs, and tables from a DOCX archive', async () => {
    const zip = buildStoredZip({
      'word/document.xml':
        '<w:document><w:body>' +
        '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Architecture Report</w:t></w:r></w:p>' +
        '<w:p><w:r><w:t>Zero vendor lock-in.</w:t></w:r></w:p>' +
        '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Module</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Status</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
        '</w:body></w:document>',
    });

    const parsed = await parseDocxBinary(zip);
    expect(parsed.blocks).toEqual([
      { kind: 'heading', level: 1, text: 'Architecture Report' },
      { kind: 'paragraph', text: 'Zero vendor lock-in.' },
      { kind: 'table', rows: [['Module', 'Status']] },
    ]);
  });

  it('extracts ordered slides from a PPTX archive', async () => {
    const zip = buildStoredZip({
      'ppt/slides/slide1.xml':
        '<p:sld><a:p><a:t>Zavorth Roadmap</a:t></a:p><a:p><a:t>Local-first execution</a:t></a:p></p:sld>',
      'ppt/slides/slide2.xml':
        '<p:sld><a:p><a:t>Metrics</a:t></a:p><a:p><a:t>95% token savings</a:t></a:p></p:sld>',
    });

    const deck = await parsePptxBinary(zip);
    expect(deck.slides).toHaveLength(2);
    expect(deck.slides[0]).toEqual({
      index: 1,
      title: 'Zavorth Roadmap',
      lines: ['Local-first execution'],
    });
    expect(deck.slides[1].title).toBe('Metrics');
  });

  it('extracts sheets and shared strings from an XLSX archive', async () => {
    const zip = buildStoredZip({
      'xl/workbook.xml': '<workbook><sheets><sheet name="Summary" sheetId="1"/></sheets></workbook>',
      'xl/sharedStrings.xml': '<sst><si><t>Model</t></si><si><t>Latency</t></si><si><t>Nemotron</t></si></sst>',
      'xl/worksheets/sheet1.xml':
        '<worksheet><sheetData>' +
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
        '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>420</v></c></row>' +
        '</sheetData></worksheet>',
    });

    const wb = await parseXlsxBinary(zip);
    expect(wb.sheets).toHaveLength(1);
    expect(wb.sheets[0]).toEqual({
      name: 'Summary',
      rows: [
        ['Model', 'Latency'],
        ['Nemotron', '420'],
      ],
    });
  });
});
