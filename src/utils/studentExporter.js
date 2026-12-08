import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sortStudents(students = []) {
  return [...students].sort((a, b) => {
    const clsCmp = String(a.class || '').localeCompare(String(b.class || ''), 'id', { numeric: true });
    if (clsCmp !== 0) return clsCmp;
    return String(a.name || '').localeCompare(String(b.name || ''), 'id');
  });
}

export function buildStudentExportMeta({
  students = [],
  filterGrade = '',
  filterClass = '',
  academicYear = '',
  schoolProfile = {},
}) {
  const sorted = sortStudents(students);
  const maleCount = sorted.filter(s => s.gender === 'L').length;
  const femaleCount = sorted.filter(s => s.gender === 'P').length;

  const filterLabel = filterClass
    ? `Kelas ${filterClass}`
    : filterGrade
      ? `Grade ${filterGrade} (Semua Kelas)`
      : 'Semua Grade & Kelas';

  const filterSlug = filterClass
    ? `Kelas_${filterClass}`
    : filterGrade
      ? `Grade_${filterGrade}`
      : 'Semua_Kelas';

  const yearSlug = academicYear ? `_${academicYear.replace(/[^0-9a-zA-Z]+/g, '-')}` : '';
  const filename = `Data_Siswa_${filterSlug}${yearSlug}`.replace(/_+/g, '_');

  const printedAt = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return {
    students: sorted,
    totalCount: sorted.length,
    maleCount,
    femaleCount,
    filterLabel,
    academicYear: academicYear || '-',
    schoolName: schoolProfile?.name || 'Sekolah IB-MYP',
    schoolAddress: schoolProfile?.address || '',
    printedAt,
    filename,
  };
}

/**
 * Download filtered students as an Excel (.xlsx) file
 */
export function exportStudentsToExcel(meta) {
  const {
    students,
    totalCount,
    maleCount,
    femaleCount,
    filterLabel,
    academicYear,
    schoolName,
    printedAt,
    filename,
  } = meta;

  const aoa = [
    [schoolName.toUpperCase()],
    [`DAFTAR DATA SISWA — ${filterLabel.toUpperCase()}`],
    [`Tahun Pelajaran: ${academicYear}   |   Total: ${totalCount} Siswa (L: ${maleCount}, P: ${femaleCount})   |   Dicetak: ${printedAt}`],
    [],
    ['No', 'NISN', 'Nama Lengkap', 'Kelas', 'Jenis Kelamin', 'Tanggal Lahir', 'Email Orang Tua', 'Status'],
    ...students.map((s, idx) => [
      idx + 1,
      String(s.nis || ''),
      s.name || '',
      s.class || '-',
      s.gender === 'L' ? 'Laki-laki' : 'Perempuan',
      s.birthDate || '-',
      s.parentEmail || '-',
      s.status === 'active' ? 'Aktif' : 'Nonaktif',
    ]),
  ];

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Pastikan kolom NISN selalu bertipe teks agar angka 0 di depan tidak terpotong oleh Excel
  for (let i = 0; i < students.length; i++) {
    const cellRef = XLSX.utils.encode_cell({ r: i + 5, c: 1 });
    if (ws[cellRef]) {
      ws[cellRef].t = 's';
      ws[cellRef].z = '@';
    }
  }

  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 7 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 7 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: 7 } },
  ];

  ws['!cols'] = [
    { wch: 6 },  // No
    { wch: 16 }, // NISN
    { wch: 34 }, // Nama Lengkap
    { wch: 10 }, // Kelas
    { wch: 15 }, // Jenis Kelamin
    { wch: 15 }, // Tanggal Lahir
    { wch: 28 }, // Email Orang Tua
    { wch: 12 }, // Status
  ];

  const sheetTitle = (filterLabel.length <= 31 ? filterLabel : 'Data Siswa').replace(/[:\\/?*[\]]/g, ' ');
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetTitle);
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

/**
 * Download filtered students as a clean A4 vector PDF (.pdf) file
 */
export function exportStudentsToPdf(meta) {
  const {
    students,
    totalCount,
    maleCount,
    femaleCount,
    filterLabel,
    academicYear,
    schoolName,
    schoolAddress,
    printedAt,
    filename,
  } = meta;

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2; // 182mm

  // Definisi kolom tabel (total = 182mm)
  const cols = [
    { key: 'no', label: 'No', width: 10, align: 'center' },
    { key: 'nis', label: 'NISN', width: 28, align: 'left' },
    { key: 'name', label: 'Nama Lengkap', width: 66, align: 'left' },
    { key: 'class', label: 'Kelas', width: 16, align: 'center' },
    { key: 'gender', label: 'Gender', width: 22, align: 'center' },
    { key: 'birthDate', label: 'Tgl Lahir', width: 23, align: 'center' },
    { key: 'status', label: 'Status', width: 17, align: 'center' },
  ];

  const drawTableHeader = (startY) => {
    const h = 8;
    pdf.setFillColor(20, 83, 45); // primary-900/800 tone
    pdf.rect(marginX, startY, contentWidth, h, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(255, 255, 255);

    let x = marginX;
    for (const col of cols) {
      const textY = startY + 5.3;
      if (col.align === 'center') {
        pdf.text(col.label, x + col.width / 2, textY, { align: 'center' });
      } else {
        pdf.text(col.label, x + 2, textY);
      }
      x += col.width;
    }
    return startY + h;
  };

  // ─── Header Dokumen (Halaman 1) ────────────────────────────────────
  let y = 15;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13);
  pdf.setTextColor(20, 83, 45);
  pdf.text(schoolName.toUpperCase(), pageWidth / 2, y, { align: 'center' });

  if (schoolAddress) {
    y += 5;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(100, 116, 139);
    const addrLine = pdf.splitTextToSize(schoolAddress, contentWidth - 20)[0] || '';
    pdf.text(addrLine, pageWidth / 2, y, { align: 'center' });
  }

  y += 4;
  pdf.setDrawColor(20, 83, 45);
  pdf.setLineWidth(0.5);
  pdf.line(marginX, y, pageWidth - marginX, y);

  y += 7;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(30, 41, 59);
  pdf.text('DAFTAR DATA SISWA', pageWidth / 2, y, { align: 'center' });

  y += 6;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text(`Filter: ${filterLabel}`, marginX, y);
  pdf.text(`Tahun Pelajaran: ${academicYear}`, pageWidth - marginX, y, { align: 'right' });

  y += 4.8;
  pdf.text(`Total Siswa: ${totalCount} (Laki-laki: ${maleCount}, Perempuan: ${femaleCount})`, marginX, y);
  pdf.text(`Tanggal Cetak: ${printedAt}`, pageWidth - marginX, y, { align: 'right' });

  y += 4.5;
  y = drawTableHeader(y);

  // ─── Baris Tabel ───────────────────────────────────────────────────
  const bottomLimit = pageHeight - 16;

  students.forEach((student, idx) => {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.2);

    const nameLines = pdf.splitTextToSize(String(student.name || '-'), cols[2].width - 4);
    const lineCount = Math.max(1, nameLines.length);
    const rowHeight = Math.max(7, lineCount * 4.2 + 2.8);

    if (y + rowHeight > bottomLimit) {
      pdf.addPage('a4', 'portrait');
      y = 15;
      y = drawTableHeader(y);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.2);
    }

    // Zebra background
    if (idx % 2 === 1) {
      pdf.setFillColor(248, 250, 252);
      pdf.rect(marginX, y, contentWidth, rowHeight, 'F');
    }

    // Row border
    pdf.setDrawColor(226, 232, 240);
    pdf.setLineWidth(0.2);
    pdf.rect(marginX, y, contentWidth, rowHeight, 'S');

    pdf.setTextColor(30, 41, 59);

    const rowValues = {
      no: String(idx + 1),
      nis: String(student.nis || '-'),
      name: nameLines,
      class: String(student.class || '-'),
      gender: student.gender === 'L' ? 'Laki-laki' : 'Perempuan',
      birthDate: String(student.birthDate || '-'),
      status: student.status === 'active' ? 'Aktif' : 'Nonaktif',
    };

    let x = marginX;
    const baseTextY = y + 4.6;
    for (const col of cols) {
      const val = rowValues[col.key];
      if (col.key === 'name') {
        pdf.text(val, x + 2, baseTextY);
      } else if (col.align === 'center') {
        pdf.text(val, x + col.width / 2, baseTextY, { align: 'center' });
      } else {
        pdf.text(val, x + 2, baseTextY);
      }
      x += col.width;
    }

    y += rowHeight;
  });

  // ─── Nomor Halaman di Footer ───────────────────────────────────────
  const pageCount = pdf.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    pdf.setPage(p);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(148, 163, 184);
    pdf.text(`${schoolName} — Data Siswa (${filterLabel})`, marginX, pageHeight - 8);
    pdf.text(`Halaman ${p} dari ${pageCount}`, pageWidth - marginX, pageHeight - 8, { align: 'right' });
  }

  pdf.save(`${filename}.pdf`);
}

/**
 * Print filtered students directly via clean A4 print iframe (no popup blocker issue)
 */
export function printStudentsData(meta) {
  const {
    students,
    totalCount,
    maleCount,
    femaleCount,
    filterLabel,
    academicYear,
    schoolName,
    schoolAddress,
    printedAt,
  } = meta;

  const rowsHtml = students
    .map(
      (s, idx) => `
      <tr>
        <td class="center">${idx + 1}</td>
        <td class="mono">${escapeHtml(s.nis || '-')}</td>
        <td>${escapeHtml(s.name || '-')}</td>
        <td class="center bold">${escapeHtml(s.class || '-')}</td>
        <td class="center">${s.gender === 'L' ? 'Laki-laki' : 'Perempuan'}</td>
        <td class="center">${escapeHtml(s.birthDate || '-')}</td>
        <td>${escapeHtml(s.parentEmail || '-')}</td>
        <td class="center">${s.status === 'active' ? 'Aktif' : 'Nonaktif'}</td>
      </tr>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Data Siswa - ${escapeHtml(filterLabel)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      color: #1e293b;
      margin: 0;
      padding: 0;
      font-size: 11px;
    }
    .header {
      text-align: center;
      border-bottom: 2px solid #14532d;
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    .school-name {
      font-size: 16px;
      font-weight: 700;
      color: #14532d;
      text-transform: uppercase;
      margin: 0;
    }
    .school-addr {
      font-size: 10px;
      color: #64748b;
      margin: 3px 0 0;
    }
    .doc-title {
      text-align: center;
      font-size: 13px;
      font-weight: 700;
      margin: 0 0 10px;
      letter-spacing: 0.4px;
    }
    .meta-grid {
      display: flex;
      justify-content: space-between;
      margin-bottom: 10px;
      font-size: 10.5px;
      color: #334155;
      line-height: 1.5;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
    th {
      background-color: #14532d !important;
      color: #ffffff !important;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
      font-weight: 600;
      padding: 6px 7px;
      border: 1px solid #14532d;
      text-align: left;
      font-size: 10.5px;
    }
    td {
      padding: 5px 7px;
      border: 1px solid #cbd5e1;
      vertical-align: top;
      font-size: 10.5px;
    }
    tbody tr:nth-child(even) {
      background-color: #f8fafc !important;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .center { text-align: center; }
    .bold { font-weight: 600; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
  </style>
</head>
<body>
  <div class="header">
    <p class="school-name">${escapeHtml(schoolName)}</p>
    ${schoolAddress ? `<p class="school-addr">${escapeHtml(schoolAddress)}</p>` : ''}
  </div>
  <h2 class="doc-title">DAFTAR DATA SISWA</h2>
  <div class="meta-grid">
    <div>
      <div><strong>Filter:</strong> ${escapeHtml(filterLabel)}</div>
      <div><strong>Total Siswa:</strong> ${totalCount} (Laki-laki: ${maleCount}, Perempuan: ${femaleCount})</div>
    </div>
    <div style="text-align: right;">
      <div><strong>Tahun Pelajaran:</strong> ${escapeHtml(academicYear)}</div>
      <div><strong>Tanggal Cetak:</strong> ${escapeHtml(printedAt)}</div>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th class="center" style="width: 32px;">No</th>
        <th style="width: 95px;">NISN</th>
        <th>Nama Lengkap</th>
        <th class="center" style="width: 52px;">Kelas</th>
        <th class="center" style="width: 78px;">Gender</th>
        <th class="center" style="width: 82px;">Tgl Lahir</th>
        <th style="width: 145px;">Email Orang Tua</th>
        <th class="center" style="width: 58px;">Status</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1000);
  };

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    cleanup();
    throw new Error('Gagal menyiapkan jendela cetak.');
  }

  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } finally {
      cleanup();
    }
  }, 250);
}
