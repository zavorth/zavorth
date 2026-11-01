import JSZip from 'jszip';
import type {
  CanonicalDocumentDefinition,
  CanonicalSheet,
  DocumentFormat,
  DocumentGeneratorOptions,
  GeneratedDocumentResult,
  IDocumentFormatGenerator,
} from '../../contracts/UniversalDocumentContracts.js';

/**
 * Universal Native Excel (.xlsx) Spreadsheet Generator.
 * Assembles valid ECMA-376 OpenXML spreadsheet packages
 * readable by Microsoft Excel, Google Sheets, and LibreOffice Calc.
 */
export class XlsxDocumentGenerator implements IDocumentFormatGenerator {
  public readonly supportedFormats: readonly DocumentFormat[] = ['xlsx'];

  public async generate(
    document: CanonicalDocumentDefinition,
    _format: DocumentFormat,
    _options?: DocumentGeneratorOptions,
  ): Promise<GeneratedDocumentResult> {
    const timestamp = new Date().toISOString();
    const cleanTitle = document.title || 'Untitled Spreadsheet';
    const sanitizedFileName = cleanTitle.toLowerCase().replace(/[^a-z0-9_-]+/g, '_');

    // Collect sheets
    const sheets: CanonicalSheet[] = [];
    if (document.sheets && document.sheets.length > 0) {
      sheets.push(...document.sheets);
    } else if (document.sections) {
      // Derive sheets from tables in sections
      for (const section of document.sections) {
        if (section.tables && section.tables.length > 0) {
          for (let i = 0; i < section.tables.length; i++) {
            const tbl = section.tables[i];
            const name = sanitizeSheetName(section.heading || `Sheet ${sheets.length + 1}`);
            sheets.push({
              name: sheets.some((s) => s.name === name) ? `${name}_${i + 1}` : name,
              headers: tbl.headers,
              rows: tbl.rows as (string | number | boolean | null)[][],
            });
          }
        }
      }
    }

    // Default fallback sheet if nothing found
    if (sheets.length === 0) {
      sheets.push({
        name: 'Sheet1',
        headers: ['Title', 'Description'],
        rows: [[cleanTitle, document.description || '']],
      });
    }

    const zip = new JSZip();

    // 1. [Content_Types].xml
    zip.file('[Content_Types].xml', buildContentTypesXml(sheets.length));

    // 2. _rels/.rels
    zip.file('_rels/.rels', buildRootRelsXml());

    // 3. docProps/core.xml & app.xml
    zip.file('docProps/core.xml', buildCorePropsXml(cleanTitle, document.author, timestamp));
    zip.file('docProps/app.xml', buildAppPropsXml());

    // 4. xl/_rels/workbook.xml.rels
    zip.file('xl/_rels/workbook.xml.rels', buildWorkbookRelsXml(sheets.length));

    // 5. xl/styles.xml
    zip.file('xl/styles.xml', buildStylesXml());

    // 6. xl/workbook.xml
    zip.file('xl/workbook.xml', buildWorkbookXml(sheets));

    // 7. xl/worksheets/sheet{N}.xml
    for (let idx = 0; idx < sheets.length; idx++) {
      zip.file(`xl/worksheets/sheet${idx + 1}.xml`, buildWorksheetXml(sheets[idx]));
    }

    const buffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    return {
      format: 'xlsx',
      fileName: `${sanitizedFileName}.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer,
      byteLength: buffer.length,
      metadata: {
        sheetCount: sheets.length,
        generatedAt: timestamp,
      },
    };
  }
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeSheetName(name: string): string {
  const sanitized = name.replace(/[\\/*?[\]:]+/g, ' ').trim().slice(0, 31);
  return sanitized || 'Sheet';
}

function columnToLetter(colIndex: number): string {
  let temp: number;
  let letter = '';
  let col = colIndex + 1;
  while (col > 0) {
    temp = (col - 1) % 26;
    letter = String.fromCharCode(temp + 65) + letter;
    col = Math.floor((col - temp) / 26);
  }
  return letter;
}

function buildContentTypesXml(sheetCount: number): string {
  const overrides: string[] = [];
  overrides.push('<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>');
  overrides.push('<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>');
  overrides.push('<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>');
  overrides.push('<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>');

  for (let i = 1; i <= sheetCount; i++) {
    overrides.push(`<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${overrides.join('\n  ')}
</Types>`;
}

function buildRootRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;
}

function buildWorkbookRelsXml(sheetCount: number): string {
  const rels: string[] = [];
  for (let i = 1; i <= sheetCount; i++) {
    rels.push(`<Relationship Id="rId${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i}.xml"/>`);
  }
  const stylesRelId = sheetCount + 1;
  rels.push(`<Relationship Id="rId${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`);

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${rels.join('\n  ')}
</Relationships>`;
}

function buildCorePropsXml(title: string, author?: string, timestamp?: string): string {
  const dateStr = timestamp || new Date().toISOString();
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${escapeXml(title)}</dc:title>
  <dc:creator>${escapeXml(author || 'Zavorth Sovereign Document Engine')}</dc:creator>
  <cp:lastModifiedBy>${escapeXml(author || 'Zavorth Sovereign Document Engine')}</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">${dateStr}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${dateStr}</dcterms:modified>
</cp:coreProperties>`;
}

function buildAppPropsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
  <Application>Zavorth Sovereign Fabric</Application>
  <DocSecurity>0</DocSecurity>
</Properties>`;
}

function buildStylesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF000000"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF2F4F7"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFD0D7DE"/></left>
      <right style="thin"><color rgb="FFD0D7DE"/></right>
      <top style="thin"><color rgb="FFD0D7DE"/></top>
      <bottom style="thin"><color rgb="FFD0D7DE"/></bottom>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>
  </cellXfs>
</styleSheet>`;
}

function buildWorkbookXml(sheets: readonly CanonicalSheet[]): string {
  const sheetNodes = sheets
    .map((s, idx) => `<sheet name="${escapeXml(s.name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`)
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${sheetNodes}
  </sheets>
</workbook>`;
}

function buildWorksheetXml(sheet: CanonicalSheet): string {
  const rowsXml: string[] = [];
  let rowIndex = 1;

  // Header row
  if (sheet.headers && sheet.headers.length > 0) {
    const cellsXml = sheet.headers
      .map((header, colIdx) => {
        const cellRef = `${columnToLetter(colIdx)}${rowIndex}`;
        return `<c r="${cellRef}" s="1" t="inlineStr"><is><t>${escapeXml(header)}</t></is></c>`;
      })
      .join('');
    rowsXml.push(`<row r="${rowIndex}" spans="1:${sheet.headers.length}">${cellsXml}</row>`);
    rowIndex++;
  }

  // Data rows
  for (const row of sheet.rows) {
    const cellsXml = row
      .map((val: string | number | boolean | null, colIdx: number) => {
        const cellRef = `${columnToLetter(colIdx)}${rowIndex}`;
        if (val === null || val === undefined) {
          return '';
        }
        if (typeof val === 'number') {
          return `<c r="${cellRef}" s="2"><v>${val}</v></c>`;
        }
        if (typeof val === 'boolean') {
          return `<c r="${cellRef}" s="2" t="b"><v>${val ? 1 : 0}</v></c>`;
        }
        return `<c r="${cellRef}" s="2" t="inlineStr"><is><t>${escapeXml(String(val))}</t></is></c>`;
      })
      .filter(Boolean)
      .join('');

    if (cellsXml.length > 0) {
      rowsXml.push(`<row r="${rowIndex}">${cellsXml}</row>`);
    }
    rowIndex++;
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    ${rowsXml.join('\n    ')}
  </sheetData>
</worksheet>`;
}
