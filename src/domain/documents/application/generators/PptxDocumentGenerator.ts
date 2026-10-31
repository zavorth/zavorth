import JSZip from 'jszip';
import type {
  CanonicalDocumentDefinition,
  CanonicalSlide,
  DocumentFormat,
  DocumentGeneratorOptions,
  GeneratedDocumentResult,
  IDocumentFormatGenerator,
} from '../../contracts/UniversalDocumentContracts.js';

/**
 * Universal Native PowerPoint (.pptx) Presentation Generator.
 * Assembles valid ECMA-376 OpenXML presentation packages (16:9 Widescreen)
 * readable by Microsoft PowerPoint, Google Slides, Apple Keynote, and LibreOffice Impress.
 */
export class PptxDocumentGenerator implements IDocumentFormatGenerator {
  public readonly supportedFormats: readonly DocumentFormat[] = ['pptx'];

  public async generate(
    document: CanonicalDocumentDefinition,
    _format: DocumentFormat,
    _options?: DocumentGeneratorOptions,
  ): Promise<GeneratedDocumentResult> {
    const timestamp = new Date().toISOString();
    const cleanTitle = document.title || 'Untitled Presentation';
    const sanitizedFileName = cleanTitle.toLowerCase().replace(/[^a-z0-9_-]+/g, '_');

    // Collect slides
    const slides: CanonicalSlide[] = [];

    // Slide 1: Title slide
    slides.push({
      title: cleanTitle,
      subtitle: document.description || (document.author ? `Prepared by ${document.author}` : undefined),
    });

    if (document.slides && document.slides.length > 0) {
      slides.push(...document.slides);
    } else if (document.sections) {
      for (const section of document.sections) {
        if (section.heading) {
          const bullets = section.bulletPoints ? [...section.bulletPoints] : [];
          if (section.paragraphs && section.paragraphs.length > 0 && bullets.length === 0) {
            bullets.push(...section.paragraphs);
          }
          slides.push({
            title: section.heading,
            bulletPoints: bullets,
            table: section.tables?.[0],
          });
        }
      }
    }

    const zip = new JSZip();

    // 1. [Content_Types].xml
    zip.file('[Content_Types].xml', buildContentTypesXml(slides.length));

    // 2. _rels/.rels
    zip.file('_rels/.rels', buildRootRelsXml());

    // 3. docProps/core.xml & app.xml
    zip.file('docProps/core.xml', buildCorePropsXml(cleanTitle, document.author, timestamp));
    zip.file('docProps/app.xml', buildAppPropsXml());

    // 4. ppt/_rels/presentation.xml.rels
    zip.file('ppt/_rels/presentation.xml.rels', buildPresentationRelsXml(slides.length));

    // 5. ppt/presentation.xml
    zip.file('ppt/presentation.xml', buildPresentationXml(slides.length));

    // 6. ppt/slides/slide{N}.xml & ppt/slides/_rels/slide{N}.xml.rels
    for (let i = 0; i < slides.length; i++) {
      const isTitleSlide = i === 0;
      zip.file(`ppt/slides/slide${i + 1}.xml`, buildSlideXml(slides[i], isTitleSlide));
      zip.file(`ppt/slides/_rels/slide${i + 1}.xml.rels`, buildSlideRelsXml());
    }

    const buffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    return {
      format: 'pptx',
      fileName: `${sanitizedFileName}.pptx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      buffer,
      byteLength: buffer.length,
      metadata: {
        slideCount: slides.length,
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

function buildContentTypesXml(slideCount: number): string {
  const overrides: string[] = [];
  overrides.push('<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>');
  overrides.push('<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>');
  overrides.push('<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>');

  for (let i = 1; i <= slideCount; i++) {
    overrides.push(`<Override PartName="/ppt/slides/slide${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`);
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
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;
}

function buildPresentationRelsXml(slideCount: number): string {
  const rels: string[] = [];
  for (let i = 1; i <= slideCount; i++) {
    rels.push(`<Relationship Id="rId${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i}.xml"/>`);
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${rels.join('\n  ')}
</Relationships>`;
}

function buildSlideRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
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

function buildPresentationXml(slideCount: number): string {
  const sldIds: string[] = [];
  for (let i = 1; i <= slideCount; i++) {
    sldIds.push(`<p:sldId id="${255 + i}" r:id="rId${i}"/>`);
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:sldMasterIdLst/>
  <p:sldIdLst>
    ${sldIds.join('\n    ')}
  </p:sldIdLst>
  <p:sldSz cx="9144000" cy="5143500" type="screen16x9"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`;
}

function buildSlideXml(slide: CanonicalSlide, isTitleSlide: boolean): string {
  if (isTitleSlide) {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:grpSpPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <!-- Title -->
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="914400" y="1600000"/><a:ext cx="7315200" cy="1200000"/></a:xfrm></p:spPr>
        <p:txBody>
          <a:bodyPr anchor="ctr"/>
          <a:p>
            <a:pPr algn="ctr"/>
            <a:r><a:rPr sz="4400" b="1"><a:solidFill><a:srgbClr val="0969DA"/></a:solidFill></a:rPr><a:t>${escapeXml(slide.title)}</a:t></a:r>
          </a:p>
        </p:txBody>
      </p:sp>
      ${slide.subtitle ? `
      <!-- Subtitle -->
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Subtitle"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="914400" y="2900000"/><a:ext cx="7315200" cy="800000"/></a:xfrm></p:spPr>
        <p:txBody>
          <a:bodyPr anchor="ctr"/>
          <a:p>
            <a:pPr algn="ctr"/>
            <a:r><a:rPr sz="2200" i="1"><a:solidFill><a:srgbClr val="57606A"/></a:solidFill></a:rPr><a:t>${escapeXml(slide.subtitle)}</a:t></a:r>
          </a:p>
        </p:txBody>
      </p:sp>` : ''}
    </p:spTree>
  </p:cSld>
</p:sld>`;
  }

  // Content slide with Title and Body
  const bulletsXml = (slide.bulletPoints || [])
    .map(
      (bp) => `
          <a:p>
            <a:pPr marL="288000" indent="-288000"/>
            <a:r><a:rPr sz="2000"><a:solidFill><a:srgbClr val="24292F"/></a:solidFill></a:rPr><a:t>&#8226;  ${escapeXml(bp)}</a:t></a:r>
          </a:p>`,
    )
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:grpSpPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <!-- Header -->
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="609600" y="457200"/><a:ext cx="7924800" cy="700000"/></a:xfrm></p:spPr>
        <p:txBody>
          <a:bodyPr/>
          <a:p>
            <a:r><a:rPr sz="3200" b="1"><a:solidFill><a:srgbClr val="1F2328"/></a:solidFill></a:rPr><a:t>${escapeXml(slide.title)}</a:t></a:r>
          </a:p>
        </p:txBody>
      </p:sp>
      <!-- Body Text / Bullets -->
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Content"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="609600" y="1300000"/><a:ext cx="7924800" cy="3400000"/></a:xfrm></p:spPr>
        <p:txBody>
          <a:bodyPr/>
          ${bulletsXml}
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`;
}
