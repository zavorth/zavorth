import { describe, expect, it } from 'vitest';
import {
  parseCsvRows,
  parseDocxBinary,
  parseOdpBinary,
  parseOdsBinary,
  parseOdtBinary,
  parsePptxBinary,
  parseRtfText,
  parseXlsxBinary,
} from '../ooxmlParser';

function buildStoredZip(files: Readonly<Record<string, string | Uint8Array>>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const [name, content] of Object.entries(files)) {
    const nameBytes = encoder.encode(name);
    const dataBytes = typeof content === 'string' ? encoder.encode(content) : content;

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

const TINY_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
]);

describe('ooxmlParser (OOXML + OpenDocument + RTF + CSV)', () => {
  it('parses RFC-4180 CSV with quoted commas and escaped quotes', () => {
    const csv = 'Name,Role,Notes\n"Alice, Jr.",Engineer,"Likes ""clean"" code"\nBob,Architect,Local-first';
    const rows = parseCsvRows(csv);
    expect(rows).toEqual([
      ['Name', 'Role', 'Notes'],
      ['Alice, Jr.', 'Engineer', 'Likes "clean" code'],
      ['Bob', 'Architect', 'Local-first'],
    ]);
  });

  it('extracts headings, rich runs (bold/italic), embedded PNG images, and tables from DOCX', async () => {
    const zip = buildStoredZip({
      'word/_rels/document.xml.rels':
        '<Relationships><Relationship Id="rId1" Target="media/chart.png"/></Relationships>',
      'word/media/chart.png': TINY_PNG,
      'word/document.xml':
        '<w:document><w:body>' +
        '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Architecture Report</w:t></w:r></w:p>' +
        '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Zero</w:t></w:r><w:r><w:t> vendor lock-in.</w:t></w:r></w:p>' +
        '<w:p><w:r><w:drawing><a:blip r:embed="rId1"/></w:drawing></w:r></w:p>' +
        '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Module</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Status</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
        '</w:body></w:document>',
    });

    const parsed = await parseDocxBinary(zip);
    expect(parsed.blocks[0]).toEqual({ kind: 'heading', level: 1, text: 'Architecture Report' });
    expect(parsed.blocks[1]).toMatchObject({
      kind: 'paragraph',
      text: 'Zero vendor lock-in.',
      runs: [{ text: 'Zero', bold: true }, { text: ' vendor lock-in.' }],
    });
    expect(parsed.blocks[2]).toMatchObject({
      kind: 'image',
      media: { mimeType: 'image/png' },
    });
    expect(parsed.blocks[3]).toEqual({ kind: 'table', rows: [['Module', 'Status']] });
  });

  it('extracts slides and embedded images from PPTX and OpenDocument ODP decks', async () => {
    const pptxZip = buildStoredZip({
      'ppt/slides/_rels/slide1.xml.rels':
        '<Relationships><Relationship Id="rId2" Target="../media/hero.png"/></Relationships>',
      'ppt/media/hero.png': TINY_PNG,
      'ppt/slides/slide1.xml':
        '<p:sld><a:p><a:t>Zavorth Roadmap</a:t></a:p><a:p><a:t>Local-first execution</a:t></a:p><a:blip r:embed="rId2"/></p:sld>',
    });
    const pptxDeck = await parsePptxBinary(pptxZip);
    expect(pptxDeck.slides[0].images).toHaveLength(1);
    expect(pptxDeck.slides[0].images?.[0].mimeType).toBe('image/png');

    const odpZip = buildStoredZip({
      'Pictures/diagram.png': TINY_PNG,
      'content.xml':
        '<office:document-content><draw:page><text:p>OpenDocument Deck</text:p><text:p>Agnostic slides</text:p><draw:image xlink:href="Pictures/diagram.png"/></draw:page></office:document-content>',
    });
    const odpDeck = await parseOdpBinary(odpZip);
    expect(odpDeck.slides).toHaveLength(1);
    expect(odpDeck.slides[0].title).toBe('OpenDocument Deck');
    expect(odpDeck.slides[0].images).toHaveLength(1);
  });

  it('extracts ODT documents, RTF text, XLSX workbooks, and ODS spreadsheets', async () => {
    const odtZip = buildStoredZip({
      'content.xml':
        '<office:document-content><text:h text:outline-level="1">ODT Spec</text:h><text:p>Open format support.</text:p></office:document-content>',
    });
    const odt = await parseOdtBinary(odtZip);
    expect(odt.blocks).toEqual([
      { kind: 'heading', level: 1, text: 'ODT Spec' },
      { kind: 'paragraph', text: 'Open format support.' },
    ]);

    const rtf = parseRtfText('{\\rtf1\\ansi Hello World\\par Second paragraph.}');
    expect(rtf.blocks).toEqual([
      { kind: 'paragraph', text: 'Hello World' },
      { kind: 'paragraph', text: 'Second paragraph.' },
    ]);

    const xlsxZip = buildStoredZip({
      'xl/workbook.xml': '<workbook><sheets><sheet name="Summary" sheetId="1"/></sheets></workbook>',
      'xl/sharedStrings.xml': '<sst><si><t>Model</t></si><si><t>Latency</t></si><si><t>Nemotron</t></si></sst>',
      'xl/worksheets/sheet1.xml':
        '<worksheet><sheetData>' +
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
        '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>420</v></c></row>' +
        '</sheetData></worksheet>',
    });
    const xlsx = await parseXlsxBinary(xlsxZip);
    expect(xlsx.sheets[0].rows).toEqual([
      ['Model', 'Latency'],
      ['Nemotron', '420'],
    ]);

    const odsZip = buildStoredZip({
      'content.xml':
        '<office:document-content><table:table table:name="Metrics">' +
        '<table:table-row><table:table-cell><text:p>Engine</text:p></table:table-cell><table:table-cell><text:p>Mode</text:p></table:table-cell></table:table-row>' +
        '<table:table-row><table:table-cell><text:p>Zavorth</text:p></table:table-cell><table:table-cell><text:p>Local</text:p></table:table-cell></table:table-row>' +
        '</table:table></office:document-content>',
    });
    const ods = await parseOdsBinary(odsZip);
    expect(ods.sheets[0]).toEqual({
      name: 'Metrics',
      rows: [
        ['Engine', 'Mode'],
        ['Zavorth', 'Local'],
      ],
    });
  });
});
