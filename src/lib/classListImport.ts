import { readSheet } from 'read-excel-file/browser';
import writeXlsxFile, { SheetData } from 'write-excel-file/browser';
import { ClassListImportErrorRow } from '../types/database';

export interface ParsedClassImportRow {
  rowNumber: number;
  student_number: string;
  full_name: string;
  personal_email: string;
  clientValid: boolean;
  clientError: string | null;
}

export interface ClassImportParseResult {
  ok: boolean;
  fileType?: 'CSV' | 'XLSX';
  fileName?: string;
  error?: string;
  rows: ParsedClassImportRow[];
  validCount: number;
  invalidCount: number;
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const STUDENT_ID_RE = /^[A-Z0-9][A-Z0-9-]{2,39}$/;

/**
 * RFC-4180 CSV parser supporting quoted commas, escaped quotes, and BOM stripping.
 */
export function parseCsvText(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ');
}

function validateNormalizedRows(rawTable: string[][]): {
  ok: boolean;
  error?: string;
  rows: ParsedClassImportRow[];
} {
  if (rawTable.length === 0) {
    return { ok: false, error: 'The uploaded file is empty.', rows: [] };
  }

  const headers = rawTable[0].map(normalizeHeader);
  const idIdx = headers.findIndex((h) =>
    ['student id', 'student number', 'id', 'matric number'].includes(h)
  );
  const nameIdx = headers.findIndex((h) =>
    ['full name', 'name', 'student name'].includes(h)
  );
  const emailIdx = headers.findIndex((h) =>
    ['personal email', 'email', 'email address'].includes(h)
  );

  if (idIdx === -1 || nameIdx === -1 || emailIdx === -1) {
    return {
      ok: false,
      error:
        'Invalid column headers. Required columns: "Student ID", "Full Name", and "Personal Email".',
      rows: [],
    };
  }

  const dataRows = rawTable.slice(1).filter((r) => r.some((cell) => String(cell ?? '').trim() !== ''));
  if (dataRows.length === 0) {
    return {
      ok: false,
      error: 'The uploaded file contains headers only and zero student records.',
      rows: [],
    };
  }

  const seenIds = new Set<string>();
  const seenEmails = new Set<string>();
  const parsed: ParsedClassImportRow[] = [];

  for (let i = 0; i < dataRows.length; i += 1) {
    const r = dataRows[i];
    const rowNumber = i + 2; // 1-indexed spreadsheet row including header
    const rawId = String(r[idIdx] ?? '').trim();
    const rawName = String(r[nameIdx] ?? '').trim();
    const rawEmail = String(r[emailIdx] ?? '').trim();

    const normId = rawId.toUpperCase();
    const normEmail = rawEmail.toLowerCase();
    let clientError: string | null = null;

    if (!normId) {
      clientError = 'Missing Student ID.';
    } else if (!STUDENT_ID_RE.test(normId)) {
      clientError = 'Student ID must be 3-40 alphanumeric/hyphen characters.';
    } else if (rawName.length < 2) {
      clientError = 'Missing or too short Full Name.';
    } else if (!normEmail) {
      clientError = 'Missing Personal Email address.';
    } else if (!EMAIL_RE.test(normEmail)) {
      clientError = 'Invalid Personal Email format.';
    } else if (seenIds.has(normId)) {
      clientError = 'Duplicate Student ID within file.';
    } else if (seenEmails.has(normEmail)) {
      clientError = 'Duplicate Personal Email within file.';
    }

    if (normId) seenIds.add(normId);
    if (normEmail) seenEmails.add(normEmail);

    parsed.push({
      rowNumber,
      student_number: normId || rawId,
      full_name: rawName,
      personal_email: normEmail,
      clientValid: clientError === null,
      clientError,
    });
  }

  return { ok: true, rows: parsed };
}

async function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error || new Error('Failed to read uploaded file.'));
    reader.readAsText(file);
  });
}

export async function parseClassListFile(file: File): Promise<ClassImportParseResult> {
  const lower = file.name.toLowerCase();
  let fileType: 'CSV' | 'XLSX';
  if (lower.endsWith('.csv')) {
    fileType = 'CSV';
  } else if (lower.endsWith('.xlsx')) {
    fileType = 'XLSX';
  } else {
    return {
      ok: false,
      error: 'Unsupported file format. Upload a Microsoft Excel (.xlsx) or CSV (.csv) file.',
      rows: [],
      validCount: 0,
      invalidCount: 0,
    };
  }

  try {
    let rawTable: string[][];
    if (fileType === 'CSV') {
      const text = await readFileAsText(file);
      rawTable = parseCsvText(text);
    } else {
      const sheetRows = await readSheet(file);
      rawTable = sheetRows.map((r) => r.map((cell) => (cell == null ? '' : String(cell).trim())));
    }

    const res = validateNormalizedRows(rawTable);
    if (!res.ok) {
      return {
        ok: false,
        fileType,
        fileName: file.name,
        error: res.error,
        rows: [],
        validCount: 0,
        invalidCount: 0,
      };
    }

    const validCount = res.rows.filter((r) => r.clientValid).length;
    return {
      ok: true,
      fileType,
      fileName: file.name,
      rows: res.rows,
      validCount,
      invalidCount: res.rows.length - validCount,
    };
  } catch (err) {
    return {
      ok: false,
      fileType,
      fileName: file.name,
      error: err instanceof Error ? err.message : 'Unable to read spreadsheet file.',
      rows: [],
      validCount: 0,
      invalidCount: 0,
    };
  }
}

export function downloadClassListCsvTemplate(classCode?: string): void {
  const lines = [
    'Student ID,Full Name,Personal Email',
    'LUCT-SL-2026-0101,Fatmata Sesay,fatmata.sesay@gmail.com',
    'LUCT-SL-2026-0102,Mohamed Bangura,mohamed.bangura@outlook.com',
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${classCode || 'leap-class-list'}-template.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function downloadClassListXlsxTemplate(classCode?: string): Promise<void> {
  const data: SheetData = [
    [
      { value: 'Student ID', fontWeight: 'bold' },
      { value: 'Full Name', fontWeight: 'bold' },
      { value: 'Personal Email', fontWeight: 'bold' },
    ],
    [
      { type: String, value: 'LUCT-SL-2026-0101' },
      { type: String, value: 'Fatmata Sesay' },
      { type: String, value: 'fatmata.sesay@gmail.com' },
    ],
    [
      { type: String, value: 'LUCT-SL-2026-0102' },
      { type: String, value: 'Mohamed Bangura' },
      { type: String, value: 'mohamed.bangura@outlook.com' },
    ],
  ];

  await writeXlsxFile(data, {
    sheet: 'Class List',
  }).toFile(`${classCode || 'leap-class-list'}-template.xlsx`);
}

export function downloadImportErrorsCsv(
  errors: Array<Pick<ClassListImportErrorRow, 'row_number' | 'student_number_raw' | 'full_name_raw' | 'email_raw' | 'error_code' | 'error_message'>>,
  fileName = 'class-import-validation-errors.csv'
): void {
  const esc = (v: string | null | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [
    ['Row Number', 'Student ID', 'Full Name', 'Personal Email', 'Error Code', 'Error Message'],
    ...errors.map((e) => [
      String(e.row_number),
      esc(e.student_number_raw),
      esc(e.full_name_raw),
      esc(e.email_raw),
      esc(e.error_code),
      esc(e.error_message),
    ]),
  ];
  const blob = new Blob([rows.map((r) => r.join(',')).join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
