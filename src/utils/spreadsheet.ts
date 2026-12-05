import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { LeaderboardRow } from '../types';

function parseCsvText(text: string): Array<Record<string, string>> {
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const splitRow = (line: string): string[] => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const headers = splitRow(lines[0]);
  if (lines.length === 1) {
    return headers.map((val) => ({ 'PW ID': val }));
  }

  return lines.slice(1).map((line) => {
    const values = splitRow(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = values[idx] ?? '';
    });
    return obj;
  });
}

function cellToString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object') {
    if ('text' in (val as any)) return String((val as any).text ?? '').trim();
    if ('result' in (val as any)) return String((val as any).result ?? '').trim();
    return '';
  }
  return String(val).trim();
}

export async function parseSpreadsheetFile(file: File): Promise<Array<Record<string, string>>> {
  if (file.name.toLowerCase().endsWith('.csv') || file.type === 'text/csv') {
    const text = await file.text();
    return parseCsvText(text);
  }

  const buffer = await file.arrayBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];

  const headers: string[] = [];
  const rows: Array<Record<string, string>> = [];

  sheet.eachRow((row, rowNumber) => {
    const vals = (row.values as any[]).slice(1).map(cellToString);
    if (rowNumber === 1) {
      vals.forEach((h) => headers.push(h));
    } else {
      const obj: Record<string, string> = {};
      headers.forEach((h, idx) => {
        if (h) obj[h] = vals[idx] ?? '';
      });
      if (Object.values(obj).some((v) => v.length > 0)) {
        rows.push(obj);
      }
    }
  });

  return rows;
}

export function extractIdentifiersFromRows(rows: Array<Record<string, string>>): string[] {
  const result: string[] = [];
  for (const row of rows) {
    const val =
      row['PW ID'] ||
      row['pw_id'] ||
      row['pwId'] ||
      row['institutional_id'] ||
      row['College Email'] ||
      row['email'] ||
      row['Email'] ||
      Object.values(row).find((v) => v.trim().length > 0) ||
      '';
    if (val.trim()) result.push(val.trim());
  }
  return result;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportLeaderboardCSV(rows: LeaderboardRow[], filename: string) {
  const header = ['Rank', 'Student Name', 'Score'];
  const csvLines = [
    header.join(','),
    ...rows.map((r) => `${r.rank},"${r.studentName.replace(/"/g, '""')}",${r.score}`),
  ];
  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export async function exportLeaderboardExcel(
  rows: LeaderboardRow[],
  sheetTitle: string,
  filename: string,
) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetTitle.slice(0, 31));
  ws.columns = [
    { header: 'Rank', key: 'rank', width: 10 },
    { header: 'Student Name', key: 'studentName', width: 32 },
    { header: 'Score', key: 'score', width: 12 },
  ];
  rows.forEach((r) => ws.addRow({ rank: r.rank, studentName: r.studentName, score: r.score }));
  const buffer = await wb.xlsx.writeBuffer();
  triggerBlobDownload(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`,
  );
}

export async function exportAnalyticsExcel(params: {
  collegeName: string;
  dateRangeLabel: string;
  monthlyGrowth: any[];
  categoryBreakdown: any[];
  clubComparison: any[];
}) {
  const wb = new ExcelJS.Workbook();

  const wsMonthly = wb.addWorksheet('Monthly Growth');
  wsMonthly.columns = [
    { header: 'Month', key: 'month', width: 14 },
    { header: 'Total Submissions', key: 'totalSubmissions', width: 18 },
    { header: 'Approved Count', key: 'approvedCount', width: 16 },
    { header: 'Points Awarded', key: 'pointsAwarded', width: 16 },
    { header: 'Participating Students', key: 'uniqueStudents', width: 22 },
  ];
  params.monthlyGrowth.forEach((m) => wsMonthly.addRow(m));

  const wsCategory = wb.addWorksheet('On vs Off Campus');
  wsCategory.columns = [
    { header: 'Category', key: 'category', width: 18 },
    { header: 'Total Submissions', key: 'totalCount', width: 18 },
    { header: 'Approved Count', key: 'approvedCount', width: 16 },
    { header: 'Total Points', key: 'totalPoints', width: 14 },
  ];
  params.categoryBreakdown.forEach((c) => wsCategory.addRow(c));

  if (params.clubComparison.length > 0) {
    const wsCompare = wb.addWorksheet('Club Comparison');
    wsCompare.columns = [
      { header: 'Club', key: 'clubName', width: 30 },
      { header: 'Total Points', key: 'totalPoints', width: 14 },
      { header: 'Approved Achievements', key: 'approvedCount', width: 22 },
      { header: 'On-Campus Points', key: 'onCampusPoints', width: 18 },
      { header: 'Off-Campus Points', key: 'offCampusPoints', width: 18 },
      { header: 'Active Contributors', key: 'activeContributors', width: 18 },
    ];
    params.clubComparison.forEach((c) => wsCompare.addRow(c));
  }

  const buffer = await wb.xlsx.writeBuffer();
  triggerBlobDownload(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `PW_IOI_Analytics_Report_${new Date().toISOString().slice(0, 10)}.xlsx`,
  );
}

export function exportAnalyticsPDF(params: {
  collegeName: string;
  academicYear: string;
  dateRangeLabel: string;
  monthlyGrowth: any[];
  categoryBreakdown: any[];
  clubComparison: any[];
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  doc.setFontSize(16);
  doc.text(`${params.collegeName} — Institutional Analytics Report`, 40, 48);
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(`Academic Year: ${params.academicYear}  |  Window: ${params.dateRangeLabel}`, 40, 66);

  doc.setTextColor(20);
  doc.setFontSize(12);
  doc.text('1. Monthly Achievement Growth & Participation', 40, 96);
  autoTable(doc, {
    startY: 106,
    head: [['Month', 'Submissions', 'Approved', 'Points Awarded', 'Unique Students']],
    body: params.monthlyGrowth.map((m) => [
      m.month,
      String(m.totalSubmissions),
      String(m.approvedCount),
      String(m.pointsAwarded),
      String(m.uniqueStudents),
    ]),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [30, 41, 59] },
  });

  const yAfterMonthly = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 26 : 260;
  doc.setFontSize(12);
  doc.text('2. On-campus vs Off-campus Performance', 40, yAfterMonthly);
  autoTable(doc, {
    startY: yAfterMonthly + 10,
    head: [['Category', 'Total Submissions', 'Approved', 'Total Points']],
    body: params.categoryBreakdown.map((c) => [
      c.category,
      String(c.totalCount),
      String(c.approvedCount),
      String(c.totalPoints),
    ]),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [30, 41, 59] },
  });

  if (params.clubComparison.length === 2) {
    const yAfterCat = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 26 : 420;
    doc.setFontSize(12);
    doc.text('3. Two-Club Points Comparison', 40, yAfterCat);
    autoTable(doc, {
      startY: yAfterCat + 10,
      head: [['Club', 'Total Points', 'Approved', 'On-campus Pts', 'Off-campus Pts', 'Contributors']],
      body: params.clubComparison.map((c) => [
        c.clubName,
        String(c.totalPoints),
        String(c.approvedCount),
        String(c.onCampusPoints),
        String(c.offCampusPoints),
        String(c.activeContributors),
      ]),
      styles: { fontSize: 9 },
      headStyles: { fillColor: [79, 70, 229] },
    });
  }

  doc.save(`PW_IOI_Analytics_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
}
