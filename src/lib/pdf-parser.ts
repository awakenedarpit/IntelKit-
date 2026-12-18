import zlib from 'zlib';

export interface ExtractedPdfSection {
  title: string;
  content: string;
  pageNumber?: number;
}

export interface PdfParseResult {
  text: string;
  pageCount: number;
  pages: { pageNumber: number; text: string }[];
  isScanned: boolean;
  sections: ExtractedPdfSection[];
  characterCount: number;
  metadata?: {
    title?: string;
    author?: string;
    creator?: string;
  };
}

const COMMON_SECTION_HEADERS = [
  { key: 'education', regex: /(?:^|\n)\s*(?:[0-9IVX]+\.?\s*)?(?:education|academic background|academics|qualifications)\b/i },
  { key: 'skills', regex: /(?:^|\n)\s*(?:[0-9IVX]+\.?\s*)?(?:technical skills|skills & proficiencies|skills & tools|core competencies|technologies|skills)\b/i },
  { key: 'experience', regex: /(?:^|\n)\s*(?:[0-9IVX]+\.?\s*)?(?:work experience|professional experience|experience|employment history|internships)\b/i },
  { key: 'projects', regex: /(?:^|\n)\s*(?:[0-9IVX]+\.?\s*)?(?:projects|academic projects|technical projects|key projects|personal projects)\b/i },
  { key: 'certifications', regex: /(?:^|\n)\s*(?:[0-9IVX]+\.?\s*)?(?:certifications|certificates|licenses & certifications|courses & certifications)\b/i },
  { key: 'achievements', regex: /(?:^|\n)\s*(?:[0-9IVX]+\.?\s*)?(?:achievements|awards|honors & awards|accomplishments|hackathons|competitions)\b/i },
  { key: 'extracurriculars', regex: /(?:^|\n)\s*(?:[0-9IVX]+\.?\s*)?(?:extracurricular activities|extracurriculars|leadership|volunteering|activities)\b/i },
  { key: 'summary', regex: /(?:^|\n)\s*(?:[0-9IVX]+\.?\s*)?(?:summary|professional summary|profile|about me|objective|career objective)\b/i },
];

const PDF_PARSE_TIMEOUT_MS = 15_000;

/**
 * Validates that binary data contains the PDF magic header (%PDF-) within the first 1024 bytes.
 */
export function isValidPdfBuffer(data: Buffer | ArrayBuffer | Uint8Array): boolean {
  const bytes =
    data instanceof ArrayBuffer
      ? new Uint8Array(data)
      : data instanceof Uint8Array
        ? data
        : new Uint8Array(data);
  if (bytes.length < 5) return false;

  const searchLimit = Math.min(bytes.length - 4, 1024);
  for (let i = 0; i < searchLimit; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Detects common resume sections from plain text.
 */
export function detectSections(fullText: string): ExtractedPdfSection[] {
  if (!fullText || fullText.trim().length === 0) return [];

  const foundHeaders: { key: string; index: number; headerText: string }[] = [];

  for (const item of COMMON_SECTION_HEADERS) {
    const match = item.regex.exec(fullText);
    if (match && match.index !== undefined) {
      foundHeaders.push({
        key: item.key,
        index: match.index,
        headerText: match[0].trim(),
      });
    }
  }

  // Sort detected headers by occurrence in the document
  foundHeaders.sort((a, b) => a.index - b.index);

  if (foundHeaders.length === 0) {
    return [{ title: 'Full Document', content: fullText.trim() }];
  }

  const sections: ExtractedPdfSection[] = [];

  // Preamble (header / personal info before first major section)
  if (foundHeaders[0].index > 0) {
    const preamble = fullText.slice(0, foundHeaders[0].index).trim();
    if (preamble.length > 0) {
      sections.push({
        title: 'Header / Personal Info',
        content: preamble,
      });
    }
  }

  for (let i = 0; i < foundHeaders.length; i++) {
    const current = foundHeaders[i];
    const startIndex = current.index;
    const endIndex = i + 1 < foundHeaders.length ? foundHeaders[i + 1].index : fullText.length;
    const content = fullText.slice(startIndex, endIndex).trim();

    sections.push({
      title: current.headerText,
      content,
    });
  }

  return sections;
}

function decodePdfHexString(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  if (clean.length < 2 || clean.length % 2 !== 0) return '';
  const bytes = Buffer.from(clean, 'hex');
  // UTF-16BE BOM or 2-byte zero-padded ASCII (e.g. 0048 0065)
  if (bytes.length >= 2 && ((bytes[0] === 0xfe && bytes[1] === 0xff) || (bytes.length % 2 === 0 && bytes[0] === 0x00))) {
    let out = '';
    const start = bytes[0] === 0xfe && bytes[1] === 0xff ? 2 : 0;
    for (let i = start; i + 1 < bytes.length; i += 2) {
      const code = (bytes[i] << 8) | bytes[i + 1];
      if (code >= 32 && code !== 127) out += String.fromCharCode(code);
    }
    return out;
  }
  return bytes.toString('latin1').replace(/[^\x20-\x7E\n\r\t]/g, ' ');
}

function decodePdfLiteralString(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\([()\\])/g, '$1');
}

/**
 * Direct stream extractor that parses text streams without requiring external worker scripts.
 * Used as a fallback when pdf-parse encounters worker or bundler resolution issues.
 */
export function extractTextDirectFromStreams(buffer: Buffer): {
  text: string;
  pageCount: number;
  pages: { pageNumber: number; text: string }[];
  isScanned: boolean;
} {
  const content = buffer.toString('latin1');
  const pageMatches = content.match(/\/Type\s*\/Page\b/g);
  const countMatch = content.match(/\/Count\s+(\d+)/);
  const pageCount = pageMatches ? pageMatches.length : (countMatch ? parseInt(countMatch[1], 10) : 1);

  const streamRegex = /stream\r?\n([\s\S]*?)endstream/g;
  let match;
  let fullText = '';
  const collectedChunks: string[] = [];

  while ((match = streamRegex.exec(content)) !== null) {
    const rawBody = match[1].replace(/\r?\n$/, '');
    const rawStream = Buffer.from(rawBody, 'latin1');
    let textChunk = '';
    try {
      const decompressed = zlib.inflateSync(rawStream);
      textChunk = decompressed.toString('latin1');
    } catch {
      textChunk = rawStream.toString('latin1');
    }

    const streamLines: string[] = [];
    // Parse text operators in order: (str) Tj, <hex> Tj, [...] TJ, (str) ', (str) "
    const opRegex = /(?:\(((?:\\.|[^\\)])*)\)\s*(?:Tj|'|")|<([0-9A-Fa-f\s]+)>\s*Tj|\[([\s\S]*?)\]\s*TJ|(\bT\*|\bTD|\bTd))/g;
    let m;
    let currentLine = '';

    while ((m = opRegex.exec(textChunk)) !== null) {
      if (m[1] !== undefined) {
        currentLine += decodePdfLiteralString(m[1]);
      } else if (m[2] !== undefined) {
        currentLine += decodePdfHexString(m[2]);
      } else if (m[3] !== undefined) {
        const innerRegex = /\(((?:\\.|[^\\)])*)\)|<([0-9A-Fa-f\s]+)>|(-?\d+(?:\.\d+)?)/g;
        let inner;
        while ((inner = innerRegex.exec(m[3])) !== null) {
          if (inner[1] !== undefined) {
            currentLine += decodePdfLiteralString(inner[1]);
          } else if (inner[2] !== undefined) {
            currentLine += decodePdfHexString(inner[2]);
          } else if (inner[3] !== undefined) {
            const kern = parseFloat(inner[3]);
            if (kern < -120) currentLine += ' ';
          }
        }
      } else if (m[4] !== undefined) {
        const cleanedLine = currentLine.replace(/\u0000/g, '').trim();
        if (cleanedLine.length > 0) {
          streamLines.push(cleanedLine);
        }
        currentLine = '';
      }
    }

    const trailing = currentLine.replace(/\u0000/g, '').trim();
    if (trailing.length > 0) {
      streamLines.push(trailing);
    }

    if (streamLines.length > 0) {
      const joined = streamLines.join('\n');
      collectedChunks.push(joined);
      fullText += joined + '\n';
    }
  }

  const cleanedText = fullText.trim();
  const isScanned = cleanedText.length < 40 || (pageCount > 0 && cleanedText.length / pageCount < 20);

  const pages = collectedChunks.length > 0
    ? collectedChunks.map((chunk, idx) => ({ pageNumber: idx + 1, text: chunk }))
    : [{ pageNumber: 1, text: cleanedText }];

  return { text: cleanedText, pageCount: Math.max(1, pageCount), pages, isScanned };
}

/**
 * Parses a PDF buffer or ArrayBuffer and returns structured text, page count,
 * section breakdown, and scanned-document flag.
 */
export async function parsePdf(
  input: Buffer | ArrayBuffer | Uint8Array,
  options?: { requestId?: string; timeoutMs?: number },
): Promise<PdfParseResult> {
  const requestId = options?.requestId || 'pdf-parse';
  const timeoutMs = options?.timeoutMs ?? PDF_PARSE_TIMEOUT_MS;
  const buffer = Buffer.isBuffer(input)
    ? input
    : input instanceof ArrayBuffer
      ? Buffer.from(input)
      : Buffer.from(input.buffer, input.byteOffset, input.byteLength);

  if (!buffer || buffer.length === 0) {
    throw new Error('PDF file is empty (0 bytes).');
  }

  if (!isValidPdfBuffer(buffer)) {
    throw new Error('Invalid file format: file does not have a valid PDF header.');
  }

  let parser: { getText: () => Promise<{ text?: string; total?: number; pages?: { num?: number; text?: string }[] }>; getInfo: () => Promise<{ info?: Record<string, unknown> }>; destroy: () => Promise<void> } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { PDFParse } = await import('pdf-parse');
    parser = new PDFParse({ data: buffer });
    const textResult = await Promise.race([
      parser.getText(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('PDF text extraction timed out.')), timeoutMs);
      }),
    ]);
    if (timer) clearTimeout(timer);
    const infoResult = await parser.getInfo().catch(() => null);

    const rawText = (textResult.text || '').replace(/\u0000/g, '').trim();
    // Strip default pdf-parse page footers like "-- 1 of 2 --"
    const cleanedText = rawText.replace(/(?:^|\n)--\s*\d+\s*of\s*\d+\s*--\s*(?:\n|$)/gi, '\n').trim();
    const pageCount = textResult.total || (textResult.pages ? textResult.pages.length : 1);
    const pages = (textResult.pages || []).map((p, idx) => ({
      pageNumber: p.num || idx + 1,
      text: (p.text || '')
        .replace(/\u0000/g, '')
        .replace(/(?:^|\n)--\s*\d+\s*of\s*\d+\s*--\s*(?:\n|$)/gi, '\n')
        .trim(),
    }));

    // If total text is empty or very low (< 40 characters total or < 20 per page),
    // document is likely a scanned image / OCR candidate.
    const isScanned = cleanedText.length < 40 || (pageCount > 0 && cleanedText.length / pageCount < 20);

    const sections = detectSections(cleanedText);

    console.info(
      `[pdf-parser][${requestId}] Parsed via pdf-parse (pages=${pageCount}, chars=${cleanedText.length}, isScanned=${isScanned})`,
    );

    return {
      text: cleanedText,
      pageCount,
      pages,
      isScanned,
      sections,
      characterCount: cleanedText.length,
      metadata: infoResult?.info ? {
        title: typeof infoResult.info.Title === 'string' ? infoResult.info.Title : undefined,
        author: typeof infoResult.info.Author === 'string' ? infoResult.info.Author : undefined,
        creator: typeof infoResult.info.Creator === 'string' ? infoResult.info.Creator : undefined,
      } : undefined,
    };
  } catch (error) {
    if (timer) clearTimeout(timer);
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`[pdf-parser][${requestId}] Primary pdf-parse failed (${reason}), using stream fallback`);
    // If standard parsing fails (e.g. Next.js fake worker load, serverless bundle),
    // fallback seamlessly to direct stream extraction
    try {
      const fallback = extractTextDirectFromStreams(buffer);
      const sections = detectSections(fallback.text);
      console.info(
        `[pdf-parser][${requestId}] Parsed via stream-fallback (pages=${fallback.pageCount}, chars=${fallback.text.length}, isScanned=${fallback.isScanned})`,
      );
      return {
        text: fallback.text,
        pageCount: fallback.pageCount,
        pages: fallback.pages,
        isScanned: fallback.isScanned,
        sections,
        characterCount: fallback.text.length,
      };
    } catch (fallbackError) {
      const msg = fallbackError instanceof Error ? fallbackError.message : String(fallbackError);
      throw new Error(`Failed to parse PDF: ${msg}`);
    }
  } finally {
    if (timer) clearTimeout(timer);
    if (parser) {
      await parser.destroy().catch(() => {});
    }
  }
}
