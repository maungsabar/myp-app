import { useState, useMemo, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import DataTable from '../components/shared/DataTable';
import Modal from '../components/shared/Modal';
import ConfirmDialog from '../components/shared/ConfirmDialog';
import ImportModal from '../components/shared/ImportModal';
import {
  buildStudentExportMeta,
  exportStudentsToExcel,
  exportStudentsToPdf,
  printStudentsData,
} from '../utils/studentExporter';
import {
  UserPlus,
  FileDown,
  Trash2,
  ChevronDown,
  RotateCcw,
  Filter,
  FileSpreadsheet,
  FileText,
  Printer,
} from 'lucide-react';

const DEFAULT_GRADES = [7, 8, 9];

const emptyForm = {
  nis: '', name: '', class: '', gender: 'L', birthDate: '', parentEmail: '', status: 'active',
};

export default function Students() {
  const {
    students,
    addStudent,
    updateStudent,
    deleteStudent,
    bulkDeleteStudents,
    showToast,
    classes,
    selectedAcademicYearId,
    academicYears,
    activeYear,
    schoolProfile,
  } = useApp();

  const [filterGrade, setFilterGrade] = useState('');
  const [filterClass, setFilterClass] = useState('');

  const selectedYearObj = useMemo(
    () => academicYears.find(y => y.id === selectedAcademicYearId) || activeYear || null,
    [academicYears, selectedAcademicYearId, activeYear]
  );

  // Kelas pada tahun pelajaran terpilih/aktif, diurutkan berdasarkan level lalu nama
  const yearClasses = useMemo(() => {
    const filtered = selectedAcademicYearId
      ? classes.filter(c => c.academicYearId === selectedAcademicYearId)
      : classes;
    return [...filtered].sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  }, [classes, selectedAcademicYearId]);

  // Daftar nama kelas untuk form & validasi impor
  const classNames = useMemo(() => yearClasses.map(c => c.name), [yearClasses]);

  // Daftar opsi Grade pada dropdown filter
  const gradeOptions = useMemo(() => {
    return [...new Set([...DEFAULT_GRADES, ...yearClasses.map(c => Number(c.level)).filter(Boolean)])]
      .sort((a, b) => a - b);
  }, [yearClasses]);

  // Daftar opsi Kelas yang muncul sesuai Grade yang dipilih
  const filteredClassOptions = useMemo(() => {
    if (!filterGrade) return [];
    return yearClasses.filter(c => Number(c.level) === Number(filterGrade));
  }, [yearClasses, filterGrade]);

  // Reset pilihan kelas jika tahun pelajaran berganti dan kelas tersebut tidak ada di daftar baru
  useEffect(() => {
    if (filterClass && !filteredClassOptions.some(c => c.name === filterClass)) {
      setFilterClass('');
    }
  }, [filteredClassOptions, filterClass]);

  // Data siswa hasil filter Grade & Kelas
  const filteredStudents = useMemo(() => {
    if (!filterGrade) return students;
    if (filterClass) {
      return students.filter(s => s.class === filterClass);
    }
    const classNamesInGrade = new Set(filteredClassOptions.map(c => c.name));
    return students.filter(
      s => classNamesInGrade.has(s.class) || parseInt(s.class, 10) === Number(filterGrade)
    );
  }, [students, filterGrade, filterClass, filteredClassOptions]);

  const handleGradeFilterChange = (grade) => {
    setFilterGrade(grade);
    setFilterClass('');
    setSelectedIds(new Set());
  };

  const handleClassFilterChange = (cls) => {
    setFilterClass(cls);
    setSelectedIds(new Set());
  };

  const handleResetFilter = () => {
    setFilterGrade('');
    setFilterClass('');
    setSelectedIds(new Set());
  };

  const getExportMeta = () =>
    buildStudentExportMeta({
      students: filteredStudents,
      filterGrade,
      filterClass,
      academicYear: selectedYearObj?.year || '',
      schoolProfile,
    });

  const handleDownloadExcel = () => {
    if (filteredStudents.length === 0) {
      showToast('error', 'Tidak ada data siswa untuk diunduh.');
      return;
    }
    try {
      const meta = getExportMeta();
      exportStudentsToExcel(meta);
      showToast('success', `File Excel (${meta.filterLabel} — ${meta.totalCount} siswa) berhasil diunduh.`);
    } catch (err) {
      showToast('error', `Gagal mengunduh Excel: ${err.message}`);
    }
  };

  const handleDownloadPdf = () => {
    if (filteredStudents.length === 0) {
      showToast('error', 'Tidak ada data siswa untuk diunduh.');
      return;
    }
    try {
      const meta = getExportMeta();
      exportStudentsToPdf(meta);
      showToast('success', `File PDF (${meta.filterLabel} — ${meta.totalCount} siswa) berhasil diunduh.`);
    } catch (err) {
      showToast('error', `Gagal mengunduh PDF: ${err.message}`);
    }
  };

  const handlePrint = () => {
    if (filteredStudents.length === 0) {
      showToast('error', 'Tidak ada data siswa untuk dicetak.');
      return;
    }
    try {
      printStudentsData(getExportMeta());
    } catch (err) {
      showToast('error', `Gagal mencetak data siswa: ${err.message}`);
    }
  };
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);

  const importColumns = useMemo(() => [
    { key: 'nis', header: 'NISN', required: true, sample: '0112301194' },
    { key: 'name', header: 'Nama Lengkap', required: true, sample: 'Ahmad Fauzi' },
    {
      key: 'class',
      header: 'Kelas',
      required: true,
      sample: classNames[0] || '7A',
      // Validasi dinamis: terima kelas apapun yang ada di database (case-insensitive)
      validate: (v) => classNames.length === 0 || classNames.map(n => n.toUpperCase()).includes(v?.toUpperCase()),
      transform: (v) => v?.toUpperCase(),
    },
    { key: 'gender', header: 'Gender', required: true, sample: 'L', validate: (v) => ['L', 'P'].includes(v?.toUpperCase()), transform: (v) => v?.toUpperCase() },
    { key: 'birthDate', header: 'Tanggal Lahir', sample: '2012-05-15', transform: (v) => v || '' },
    { key: 'parentEmail', header: 'Email Orang Tua', sample: 'parent@email.com', validate: (v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), transform: (v) => v || '' },
    { key: 'status', header: 'Status', sample: 'active', validate: (v) => ['active', 'inactive'].includes(v?.toLowerCase()), transform: (v) => v?.toLowerCase() || 'active' },
  ], [classNames]);

  const handleImport = async (rows) => {
    let successCount = 0;
    for (const row of rows) {
      const result = await addStudent({
        nis: row.nis,
        name: row.name,
        class: row.class || '7A',
        gender: row.gender || 'L',
        birthDate: row.birthDate || '',
        parentEmail: row.parentEmail || '',
        status: row.status || 'active',
      });
      if (result) successCount++;
    }
    if (successCount > 0) showToast('success', `${successCount} dari ${rows.length} siswa berhasil diimpor.`);
  };

  const openAdd = () => {
    setEditingId(null);
    setForm({ ...emptyForm, class: filterClass || '' });
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditingId(row.id);
    setForm({
      nis: row.nis || '',
      name: row.name || '',
      class: row.class || '7A',
      gender: row.gender || 'L',
      birthDate: row.birthDate || '',
      parentEmail: row.parentEmail || '',
      status: row.status || 'active',
    });
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!form.nis || !form.name) {
      showToast('error', 'NISN dan Nama wajib diisi.');
      return;
    }
    try {
      if (editingId) {
        await updateStudent(editingId, form);
        showToast('success', `Data siswa "${form.name}" berhasil diperbarui.`);
      } else {
        const result = await addStudent(form);
        if (result) showToast('success', `Siswa "${form.name}" berhasil ditambahkan.`);
      }
      setModalOpen(false);
    } catch (err) {
      showToast('error', `Gagal menyimpan data: ${err.message}`);
    }
  };

  const columns = [
    { key: 'nis', label: 'NISN' },
    { key: 'name', label: 'Nama' },
    { key: 'class', label: 'Kelas' },
    {
      key: 'gender',
      label: 'Gender',
      render: (val) =>
        val === 'L'
          ? <span className="inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full bg-blue-50 text-blue-700">Laki-laki</span>
          : <span className="inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full bg-pink-50 text-pink-700">Perempuan</span>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (val) =>
        val === 'active'
          ? <span className="inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full bg-emerald-50 text-emerald-700">Aktif</span>
          : <span className="inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full bg-gray-100 text-gray-500">Nonaktif</span>,
    },
  ];

  const inputCls = 'w-full px-3 py-2 text-sm border border-warm-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-400';
  const labelCls = 'block text-sm font-medium text-gray-700 mb-1';

  const filterSelectCls = 'w-full px-3 py-2 text-sm border border-warm-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-400 appearance-none bg-white pr-8 disabled:bg-warm-50 disabled:text-gray-400 disabled:cursor-not-allowed';

  const tableTitle = filterClass
    ? `Data Siswa — Kelas ${filterClass}`
    : filterGrade
      ? `Data Siswa — Grade ${filterGrade}`
      : 'Data Siswa';

  return (
    <div className="space-y-4">
      {/* Filter Panel: Pilih Grade -> Pilih Kelas */}
      <div className="bg-white rounded-xl border border-warm-200 shadow-sm p-4">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          {/* Step 1: Pilih Grade */}
          <div className="flex-1 sm:max-w-[210px]">
            <label className="block text-xs font-medium text-gray-500 mb-1">Pilih Grade</label>
            <div className="relative">
              <select
                value={filterGrade}
                onChange={e => handleGradeFilterChange(e.target.value)}
                className={filterSelectCls}
              >
                <option value="">Semua Grade</option>
                {gradeOptions.map(g => (
                  <option key={g} value={g}>Grade {g}</option>
                ))}
              </select>
              <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            </div>
          </div>

          {/* Step 2: Pilih Kelas (muncul sesuai Grade yang dipilih) */}
          <div className="flex-1 sm:max-w-[230px]">
            <label className={`block text-xs font-medium mb-1 ${filterGrade ? 'text-gray-500' : 'text-gray-400'}`}>
              Pilih Kelas
            </label>
            <div className="relative">
              <select
                value={filterClass}
                onChange={e => handleClassFilterChange(e.target.value)}
                disabled={!filterGrade}
                className={filterSelectCls}
              >
                <option value="">
                  {!filterGrade
                    ? '-- Pilih Grade Terlebih Dahulu --'
                    : `Semua Kelas Grade ${filterGrade}`}
                </option>
                {filteredClassOptions.map(c => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </select>
              <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            </div>
          </div>

          {/* Info, Reset Filter, & Export Actions (Excel, PDF, Print) */}
          <div className="flex flex-wrap items-center gap-2 lg:ml-auto pb-0.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-warm-100 text-gray-600">
              <Filter size={12} className="text-primary-600" />
              {filteredStudents.length} siswa ditampilkan
            </span>
            {filterGrade && (
              <button
                type="button"
                onClick={handleResetFilter}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-600 hover:text-primary-700 bg-warm-50 hover:bg-primary-50 border border-warm-200 rounded-lg transition-colors"
                title="Tampilkan semua siswa"
              >
                <RotateCcw size={12} />
                Reset
              </button>
            )}

            <div className="hidden sm:block w-px h-6 bg-warm-200 mx-0.5" />

            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleDownloadExcel}
                disabled={filteredStudents.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                title={`Download Excel (${filterClass ? `Kelas ${filterClass}` : filterGrade ? `Grade ${filterGrade}` : 'Semua Siswa'})`}
              >
                <FileSpreadsheet size={14} />
                Excel
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={filteredStudents.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                title={`Download PDF (${filterClass ? `Kelas ${filterClass}` : filterGrade ? `Grade ${filterGrade}` : 'Semua Siswa'})`}
              >
                <FileText size={14} />
                PDF
              </button>
              <button
                type="button"
                onClick={handlePrint}
                disabled={filteredStudents.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-primary-700 bg-primary-50 hover:bg-primary-100 border border-primary-200 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                title={`Print Data Siswa (${filterClass ? `Kelas ${filterClass}` : filterGrade ? `Grade ${filterGrade}` : 'Semua Siswa'})`}
              >
                <Printer size={14} />
                Print
              </button>
            </div>
          </div>
        </div>
      </div>

      <DataTable
        title={tableTitle}
        columns={columns}
        data={filteredStudents}
        onEdit={openEdit}
        onDelete={(row) => setDeleteConfirm(row)}
        selectable
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        bulkActions={
          <button
            onClick={() => setBulkDeleteConfirm(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-all duration-200 border border-red-200"
          >
            <Trash2 size={14} /> Hapus yang Dipilih
          </button>
        }
        actions={
          <div className="flex items-center gap-2">
            <button onClick={() => setImportOpen(true)} className="px-4 py-2 text-sm font-medium text-primary-700 bg-primary-50 hover:bg-primary-100 rounded-lg transition-all duration-200 flex items-center gap-2">
              <FileDown size={16} /> Impor
            </button>
            <button onClick={openAdd} className="px-4 py-2 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 rounded-lg transition-all duration-200 flex items-center gap-2">
              <UserPlus size={16} /> Tambah Siswa
            </button>
          </div>
        }
      />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? 'Edit Siswa' : 'Tambah Siswa'} size="lg">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>NISN</label>
            <input className={inputCls} value={form.nis} onChange={e => setForm(f => ({ ...f, nis: e.target.value.replace(/\D/g, '') }))} placeholder="Nomor Induk Siswa Nasional" />
          </div>
          <div>
            <label className={labelCls}>Nama Lengkap</label>
            <input className={inputCls} value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Nama siswa" />
          </div>
          <div>
            <label className={labelCls}>Kelas</label>
            <select className={inputCls} value={form.class} onChange={e => setForm(f => ({ ...f, class: e.target.value }))}>
              <option value="">-- Pilih Kelas --</option>
              {classNames.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Gender</label>
            <div className="flex items-center gap-4 mt-2">
              <label className="flex items-center gap-1.5 text-sm cursor-pointer">
                <input type="radio" name="gender" value="L" checked={form.gender === 'L'} onChange={e => setForm(f => ({ ...f, gender: e.target.value }))} className="text-primary-600 focus:ring-primary-500" />
                Laki-laki
              </label>
              <label className="flex items-center gap-1.5 text-sm cursor-pointer">
                <input type="radio" name="gender" value="P" checked={form.gender === 'P'} onChange={e => setForm(f => ({ ...f, gender: e.target.value }))} className="text-primary-600 focus:ring-primary-500" />
                Perempuan
              </label>
            </div>
          </div>
          <div>
            <label className={labelCls}>Tanggal Lahir</label>
            <input type="date" className={inputCls} value={form.birthDate} onChange={e => setForm(f => ({ ...f, birthDate: e.target.value }))} />
          </div>
          <div>
            <label className={labelCls}>Email Orang Tua</label>
            <input type="email" className={inputCls} value={form.parentEmail} onChange={e => setForm(f => ({ ...f, parentEmail: e.target.value }))} placeholder="parent@email.com" />
          </div>
          <div>
            <label className={labelCls}>Status</label>
            <select className={inputCls} value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))}>
              <option value="active">Aktif</option>
              <option value="inactive">Nonaktif</option>
            </select>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 mt-6 pt-4 border-t border-warm-200">
          <button onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm font-medium text-gray-600 bg-warm-100 hover:bg-warm-200 rounded-lg transition-all duration-200">Batal</button>
          <button onClick={handleSave} className="px-4 py-2 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 rounded-lg transition-all duration-200">{editingId ? 'Simpan Perubahan' : 'Tambah Siswa'}</button>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={deleteConfirm !== null}
        onClose={() => setDeleteConfirm(null)}
        onConfirm={() => {
          deleteStudent(deleteConfirm.id);
          setDeleteConfirm(null);
        }}
        title="Hapus Siswa"
        message={`Hapus siswa "${deleteConfirm?.name}"?`}
        confirmText="Ya, Hapus"
        variant="danger"
      />

      <ConfirmDialog
        isOpen={bulkDeleteConfirm}
        onClose={() => setBulkDeleteConfirm(false)}
        onConfirm={async () => {
          const ids = Array.from(selectedIds);
          const result = await bulkDeleteStudents(ids);
          if (result) {
            showToast('success', `${result.deletedCount} siswa berhasil dihapus.`);
            setSelectedIds(new Set());
          }
          setBulkDeleteConfirm(false);
        }}
        title="Hapus Massal Siswa"
        message={`Anda yakin ingin menghapus ${selectedIds.size} siswa yang dipilih? Tindakan ini tidak dapat dibatalkan.`}
        confirmText="Ya, Hapus Semua"
        variant="danger"
      />

      <ImportModal
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        onImport={handleImport}
        title="Impor Data Siswa"
        columns={importColumns}
        templateName="Template_Impor_Siswa"
      />
    </div>
  );
}
