// 轻量零依赖 .xlsx 解析器（Node 原生 node:zlib）：把第一个工作表读成 string[][] 交给账单导入管线。
// 支持 sharedStrings、inlineStr（微信流式导出常用）、数字精度规整与 Excel 1900 序列日期，带解压上限防 zip 炸弹。
import { inflateRawSync } from 'node:zlib';
import { StatementFormatError } from './import-parser';

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;
const MAX_ENTRY_BYTES = 24 * 1024 * 1024;
const MAX_TOTAL_BYTES = 40 * 1024 * 1024;

const BUILTIN_DATE_FMTS = new Set([
  14, 15, 16, 17, 18, 19, 20, 21, 22,
  27, 28, 29, 30, 31, 32, 33, 34, 35, 36,
  45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58,
]);

interface ZipEntry {
  method: number;
  compressedSize: number;
  localOffset: number;
}

/** PK\x03\x04 或空包 PK\x05\x06 开头：按 zip / xlsx 走，不按 CSV 文本解。 */
export function isZipBuffer(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05)
  );
}

function readZipEntries(buffer: Buffer): Map<string, ZipEntry> {
  const minOffset = Math.max(0, buffer.length - 65_558);
  let eocd = -1;
  for (let pos = buffer.length - 22; pos >= minOffset; pos -= 1) {
    if (buffer.readUInt32LE(pos) === EOCD_SIG) {
      eocd = pos;
      break;
    }
  }
  if (eocd < 0) throw new StatementFormatError('这不是有效的 xlsx 表格文件（可能已损坏）');

  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const entries = new Map<string, ZipEntry>();
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== CD_SIG) {
      throw new StatementFormatError('xlsx 文件目录结构损坏，无法读取');
    }
    const flags = buffer.readUInt16LE(offset + 8);
    if (flags & 0x01) {
      throw new StatementFormatError('这个文件带有打开密码：先在 Excel / WPS 里取消密码保存后再上传');
    }
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    if (offset + 46 + nameLen > buffer.length) {
      throw new StatementFormatError('xlsx 文件目录不完整');
    }
    const name = buffer.subarray(offset + 46, offset + 46 + nameLen).toString('utf8');
    entries.set(name, { method, compressedSize, localOffset });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function createReader(buffer: Buffer, entries: Map<string, ZipEntry>) {
  let unpacked = 0;
  return (name: string): string | null => {
    const entry = entries.get(name);
    if (!entry) return null;
    const pos = entry.localOffset;
    if (pos + 30 > buffer.length || buffer.readUInt32LE(pos) !== LFH_SIG) {
      throw new StatementFormatError('xlsx 内部数据块损坏');
    }
    const nameLen = buffer.readUInt16LE(pos + 26);
    const extraLen = buffer.readUInt16LE(pos + 28);
    const dataStart = pos + 30 + nameLen + extraLen;
    const dataEnd = dataStart + entry.compressedSize;
    if (dataEnd > buffer.length) throw new StatementFormatError('xlsx 内部数据不完整');
    const slice = buffer.subarray(dataStart, dataEnd);
    let raw: Buffer;
    if (entry.method === 0) {
      if (slice.length > MAX_ENTRY_BYTES) throw new StatementFormatError('xlsx 解压内容过大');
      raw = slice;
    } else if (entry.method === 8) {
      try {
        raw = inflateRawSync(slice, { maxOutputLength: MAX_ENTRY_BYTES });
      } catch {
        throw new StatementFormatError('xlsx 解压失败或内容超出安全上限');
      }
    } else {
      throw new StatementFormatError('不支持的 xlsx 压缩算法，请另存为标准 xlsx 或 csv');
    }
    unpacked += raw.length;
    if (unpacked > MAX_TOTAL_BYTES) throw new StatementFormatError('xlsx 解压总大小超出安全上限');
    return raw.toString('utf8');
  };
}

function decodeXmlText(raw: string): string {
  return raw
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/_x([0-9a-fA-F]{4})_/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

function extractTextNodes(xml: string): string {
  const withoutPhonetic = xml.replace(/<(?:[\w-]+:)?rPh\b[^>]*>[\s\S]*?<\/(?:[\w-]+:)?rPh>/g, '');
  let out = '';
  const pattern = /<(?:[\w-]+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w-]+:)?t>/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(withoutPhonetic)) !== null) {
    out += decodeXmlText(match[1]);
  }
  return out;
}

function parseSharedStrings(xml: string | null): string[] {
  if (!xml) return [];
  const strings: string[] = [];
  const pattern = /<(?:[\w-]+:)?si\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?si>/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(xml)) !== null) {
    strings.push(extractTextNodes(match[1]));
  }
  return strings;
}

function parseDateStyles(xml: string | null): Set<number> {
  const styles = new Set<number>();
  if (!xml) return styles;
  const customDates = new Set<number>();
  const fmtPattern = /<(?:[\w-]+:)?numFmt\b([^>]*)\/?>/g;
  let match: RegExpExecArray | null;
  while ((match = fmtPattern.exec(xml)) !== null) {
    const attrs = match[1];
    const id = Number(/numFmtId="(\d+)"/.exec(attrs)?.[1]);
    const code = decodeXmlText(/formatCode="([^"]*)"/.exec(attrs)?.[1] ?? '');
    const stripped = code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').toLowerCase();
    if (Number.isFinite(id) && stripped.includes('y') && /[md]/.test(stripped) && !/[#0]\.[0#]/.test(stripped)) {
      customDates.add(id);
    }
  }
  const cellXfs = /<(?:[\w-]+:)?cellXfs\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?cellXfs>/.exec(xml)?.[1];
  if (!cellXfs) return styles;
  const xfPattern = /<(?:[\w-]+:)?xf\b([^>]*)(?:\/>|>[\s\S]*?<\/(?:[\w-]+:)?xf>)/g;
  let index = 0;
  while ((match = xfPattern.exec(cellXfs)) !== null) {
    const fmtId = Number(/numFmtId="(\d+)"/.exec(match[1])?.[1]);
    if (BUILTIN_DATE_FMTS.has(fmtId) || customDates.has(fmtId)) styles.add(index);
    index += 1;
  }
  return styles;
}

function serialToDate(serial: number): string {
  const wholeDays = Math.floor(serial);
  // Excel 1900 闰年历史兼容：serial >= 60 对应 1899-12-30 起算天数；< 60 少偏一天
  const baseUtc = Date.UTC(1899, 11, wholeDays >= 60 ? 30 : 31);
  const date = new Date(baseUtc + wholeDays * 86_400_000);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function columnIndex(ref: string): number {
  let col = 0;
  for (let i = 0; i < ref.length; i += 1) {
    const code = ref.charCodeAt(i);
    if (code < 65 || code > 90) break;
    col = col * 26 + (code - 64);
  }
  return col - 1;
}

function firstWorksheetPath(entries: Map<string, ZipEntry>, read: (name: string) => string | null): string {
  const workbook = read('xl/workbook.xml');
  const rels = read('xl/_rels/workbook.xml.rels');
  if (workbook && rels) {
    const relId = /<(?:[\w-]+:)?sheet\b[^>]*\br:id="([^"]+)"/.exec(workbook)?.[1];
    if (relId) {
      const targetPattern = new RegExp(`<Relationship\\b[^>]*\\bId="${relId}"[^>]*\\bTarget="([^"]+)"`, 'i');
      const targetReverse = new RegExp(`<Relationship\\b[^>]*\\bTarget="([^"]+)"[^>]*\\bId="${relId}"`, 'i');
      const rawTarget = (targetPattern.exec(rels) ?? targetReverse.exec(rels))?.[1];
      if (rawTarget) {
        const normalized = rawTarget.startsWith('/')
          ? rawTarget.slice(1)
          : rawTarget.startsWith('xl/')
            ? rawTarget
            : `xl/${rawTarget}`;
        if (entries.has(normalized)) return normalized;
      }
    }
  }
  if (entries.has('xl/worksheets/sheet1.xml')) return 'xl/worksheets/sheet1.xml';
  const fallback = [...entries.keys()].find((key) => /^xl\/worksheets\/[^/]+\.xml$/i.test(key));
  if (!fallback) throw new StatementFormatError('这是 zip 压缩包：先解压，上传里面的 xlsx 或 csv');
  return fallback;
}

function formatNumericCell(raw: string, styleIndex: number | null, dateStyles: Set<number>): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^-?\d{15,}$/.test(trimmed)) return trimmed;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return trimmed;
  if (styleIndex !== null && dateStyles.has(styleIndex) && num > 1000 && num < 2_958_465) {
    return serialToDate(num);
  }
  return String(Number(num.toPrecision(15)));
}

/** 解析 xlsx 第一个工作表为二维字符串数组。 */
export function parseXlsx(buffer: Buffer): string[][] {
  const entries = readZipEntries(buffer);
  const read = createReader(buffer, entries);
  const sheetPath = firstWorksheetPath(entries, read);
  const sheetXml = read(sheetPath);
  if (!sheetXml) throw new StatementFormatError('xlsx 工作表为空');
  const sharedStrings = parseSharedStrings(read('xl/sharedStrings.xml'));
  const dateStyles = parseDateStyles(read('xl/styles.xml'));

  const rows: string[][] = [];
  const rowPattern = /<(?:[\w-]+:)?row\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?row>/g;
  const cellPattern = /<(?:[\w-]+:)?c\b([^>]*)(?:\/>|>([\s\S]*?)<\/(?:[\w-]+:)?c>)/g;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowPattern.exec(sheetXml)) !== null) {
    const rowXml = rowMatch[1];
    const row: string[] = [];
    let nextCol = 0;
    cellPattern.lastIndex = 0;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellPattern.exec(rowXml)) !== null) {
      const attrs = cellMatch[1];
      const inner = cellMatch[2] ?? '';
      const ref = /\br="([A-Z]+)\d+"/.exec(attrs)?.[1];
      const col = ref ? columnIndex(ref) : nextCol;
      while (row.length < col) row.push('');
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1] ?? '';
      const styleAttr = /\bs="(\d+)"/.exec(attrs)?.[1];
      const styleIndex = styleAttr !== undefined ? Number(styleAttr) : null;
      const vRaw = /<(?:[\w-]+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w-]+:)?v>/.exec(inner)?.[1] ?? '';
      let value: string;
      if (type === 'inlineStr') {
        value = extractTextNodes(inner);
      } else if (type === 's') {
        const idx = Number(vRaw.trim());
        value = Number.isInteger(idx) && idx >= 0 ? (sharedStrings[idx] ?? '') : '';
      } else if (type === 'b') {
        value = vRaw.trim() === '1' ? 'TRUE' : 'FALSE';
      } else if (type === 'str' || type === 'e') {
        value = decodeXmlText(vRaw);
      } else {
        value = formatNumericCell(decodeXmlText(vRaw), styleIndex, dateStyles);
      }
      row[col] = value;
      nextCol = col + 1;
    }
    rows.push(row);
  }
  return rows;
}
