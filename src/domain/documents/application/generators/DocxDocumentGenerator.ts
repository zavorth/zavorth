import JSZip from 'jszip';
import type {
  CanonicalDocumentDefinition,
  DocumentFormat,
  DocumentGeneratorOptions,
  GeneratedDocumentResult,
  IDocumentFormatGenerator,
} from '../../contracts/UniversalDocumentContracts.js';

/**
 * Universal Native Word (.docx) Document Generator.
 * Assembles fully compliant ECMA-376 / ISO/IEC 29500 OpenXML packages
 * readable by Microsoft Word, Google Docs, Apple Pages, and LibreOffice.
 */
export class DocxDocumentGenerator implements IDocumentFormatGenerator {
  public readonly supportedFormats: readonly DocumentFormat[] = ['docx'];

  public async generate(
    document: CanonicalDocumentDefinition,
    _format: DocumentFormat,
    _options?: DocumentGeneratorOptions,
  ): Promise<GeneratedDocumentResult> {
    const timestamp = new Date().toISOString();
    const cleanTitle = document.title || 'Untitled Document';
    const sanitizedFileName = cleanTitle.toLowerCase().replace(/[^a-z0-9_-]+/g, '_');

    const zip = new JSZip();

    // 1. [Content_Types].xml
    zip.file('[Content_Types].xml', buildContentTypesXml());

    // 2. _rels/.rels
    zip.file('_rels/.rels', buildRootRelsXml());

    // 3. docProps/core.xml & app.xml
    zip.file('docProps/core.xml', buildCorePropsXml(cleanTitle, document.author, timestamp));
    zip.file('docProps/app.xml', buildAppPropsXml());

    // 4. word/_rels/document.xml.rels
    zip.file('word/_rels/document.xml.rels', buildDocumentRelsXml());

    // 5. word/styles.xml
    zip.file('word/styles.xml', buildStylesXml());

    // 6. word/document.xml
    zip.file('word/document.xml', buildDocumentBodyXml(document));

    const buffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    return {
      format: 'docx',
      fileName: `${sanitizedFileName}.docx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer,
      byteLength: buffer.length,
      metadata: {
        sectionCount: document.sections?.length ?? 0,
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

function buildContentTypesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;
}

function buildRootRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;
}

function buildDocumentRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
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
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>
        <w:sz w:val="22"/>
        <w:szCs w:val="22"/>
        <w:color w:val="24292F"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:styleId="Title">
    <w:name w:val="Title"/>
    <w:rPr>
      <w:b/>
      <w:sz w:val="48"/>
      <w:color w:val="0969DA"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:rPr>
      <w:b/>
      <w:sz w:val="36"/>
      <w:color w:val="1F2328"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:rPr>
      <w:b/>
      <w:sz w:val="28"/>
      <w:color w:val="24292F"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Subtitle">
    <w:name w:val="Subtitle"/>
    <w:rPr>
      <w:i/>
      <w:sz w:val="24"/>
      <w:color w:val="57606A"/>
    </w:rPr>
  </w:style>
</w:styles>`;
}

function buildDocumentBodyXml(doc: CanonicalDocumentDefinition): string {
  const parts: string[] = [];

  // Title
  parts.push(`
  <w:p>
    <w:pPr><w:pStyle w:val="Title"/><w:spacing w:after="240"/></w:pPr>
    <w:r><w:t>${escapeXml(doc.title)}</w:t></w:r>
  </w:p>`);

  // Subtitle / Description
  if (doc.description) {
    parts.push(`
  <w:p>
    <w:pPr><w:pStyle w:val="Subtitle"/><w:spacing w:after="200"/></w:pPr>
    <w:r><w:t>${escapeXml(doc.description)}</w:t></w:r>
  </w:p>`);
  }

  // Metadata line
  if (doc.author || doc.createdAt) {
    const metaStr = [doc.author && `Author: ${doc.author}`, doc.createdAt && `Date: ${doc.createdAt}`].filter(Boolean).join('  |  ');
    parts.push(`
  <w:p>
    <w:pPr><w:spacing w:after="280"/></w:pPr>
    <w:r><w:rPr><w:color w:val="6E7781"/><w:sz w:val="18"/></w:rPr><w:t>${escapeXml(metaStr)}</w:t></w:r>
  </w:p>`);
  }

  // Sections
  if (doc.sections) {
    for (const section of doc.sections) {
      if (section.heading) {
        const styleId = section.level === 1 ? 'Heading1' : 'Heading2';
        parts.push(`
  <w:p>
    <w:pPr><w:pStyle w:val="${styleId}"/><w:spacing w:before="240" w:after="120"/></w:pPr>
    <w:r><w:t>${escapeXml(section.heading)}</w:t></w:r>
  </w:p>`);
      }

      if (section.paragraphs) {
        for (const p of section.paragraphs) {
          parts.push(`
  <w:p>
    <w:pPr><w:spacing w:after="140"/></w:pPr>
    <w:r><w:t>${escapeXml(p)}</w:t></w:r>
  </w:p>`);
        }
      }

      if (section.bulletPoints) {
        for (const bp of section.bulletPoints) {
          parts.push(`
  <w:p>
    <w:pPr><w:ind w:left="400"/><w:spacing w:after="80"/></w:pPr>
    <w:r><w:rPr><w:b/></w:rPr><w:t>&#8226; </w:t></w:r>
    <w:r><w:t>${escapeXml(bp)}</w:t></w:r>
  </w:p>`);
        }
      }

      if (section.codeBlocks) {
        for (const cb of section.codeBlocks) {
          parts.push(`
  <w:p>
    <w:pPr>
      <w:shd w:val="clear" w:color="auto" w:fill="F6F8FA"/>
      <w:ind w:left="200" w:right="200"/>
      <w:spacing w:before="100" w:after="100"/>
    </w:pPr>
    <w:r>
      <w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="18"/></w:rPr>
      <w:t xml:space="preserve">${escapeXml(cb.code)}</w:t>
    </w:r>
  </w:p>`);
        }
      }

      if (section.tables) {
        for (const tbl of section.tables) {
          parts.push(renderWordTableXml(tbl.headers, tbl.rows));
        }
      }
    }
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${parts.join('')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>
    </w:sectPr>
  </w:body>
</w:document>`;
}

function renderWordTableXml(headers: readonly string[], rows: readonly (readonly string[])[]): string {
  const rowXmls: string[] = [];

  // Header row
  if (headers.length > 0) {
    const cells = headers
      .map(
        (h) => `
      <w:tc>
        <w:tcPr>
          <w:shd w:val="clear" w:color="auto" w:fill="F6F8FA"/>
          <w:tcMar><w:top w:w="120"/><w:left w:w="140"/><w:bottom w:w="120"/><w:right w:w="140"/></w:tcMar>
        </w:tcPr>
        <w:p><w:r><w:rPr><w:b/><w:sz w:val="20"/></w:rPr><w:t>${escapeXml(h)}</w:t></w:r></w:p>
      </w:tc>`,
      )
      .join('');
    rowXmls.push(`
    <w:tr>${cells}
    </w:tr>`);
  }

  // Data rows
  for (const row of rows) {
    const cells = row
      .map(
        (val) => `
      <w:tc>
        <w:tcPr>
          <w:tcMar><w:top w:w="100"/><w:left w:w="140"/><w:bottom w:w="100"/><w:right w:w="140"/></w:tcMar>
        </w:tcPr>
        <w:p><w:r><w:sz w:val="20"/><w:t>${escapeXml(val)}</w:t></w:r></w:p>
      </w:tc>`,
      )
      .join('');
    rowXmls.push(`
    <w:tr>${cells}
    </w:tr>`);
  }

  return `
  <w:tbl>
    <w:tblPr>
      <w:tblW w:w="5000" w:type="pct"/>
      <w:tblBorders>
        <w:top w:val="single" w:sz="6" w:space="0" w:color="D0D7DE"/>
        <w:left w:val="none"/>
        <w:bottom w:val="single" w:sz="6" w:space="0" w:color="D0D7DE"/>
        <w:right w:val="none"/>
        <w:insideH w:val="single" w:sz="4" w:space="0" w:color="EAECEF"/>
        <w:insideV w:val="none"/>
      </w:tblBorders>
      <w:tblCellMar><w:top w:w="80"/><w:bottom w:w="80"/><w:left w:w="100"/><w:right w:w="100"/></w:tblCellMar>
    </w:tblPr>
    ${rowXmls.join('')}
  </w:tbl>`;
}
