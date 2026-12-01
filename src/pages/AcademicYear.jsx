import { useState } from 'react';
import { useApp } from '../context/AppContext';
import api from '../services/api';
import { Calendar, Plus, CheckCircle, Zap } from 'lucide-react';
import DataTable from '../components/shared/DataTable';
import Modal from '../components/shared/Modal';
import ConfirmDialog from '../components/shared/ConfirmDialog';

export default function AcademicYear() {
  const { academicYears, setAcademicYears, showToast, setSelectedAcademicYearId } = useApp();
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ year: '', semesters: [1, 2] });
  const [deleteConfirm, setDeleteConfirm] = useState(null);

  const handleAdd = async () => {
    if (!form.year) return;
    try {
      const created = await api.createAcademicYear({ year: form.year, activeSemester: 1, isActive: false });
      setAcademicYears(prev => [...prev, created]);
      showToast('success', `Tahun pelajaran "${form.year}" berhasil ditambahkan.`);
    } catch (err) {
      showToast('error', `Gagal menambah tahun pelajaran: ${err.message}`);
    }
    setShowModal(false);
    setForm({ year: '', semesters: [1, 2] });
  };

  const setActive = async (id) => {
    try {
      const updated = await api.setActiveAcademicYear(id);
      setAcademicYears(prev => prev.map(y => ({ ...y, isActive: y.id === id, ...(y.id === id ? updated : {}) })));
      setSelectedAcademicYearId(id);
      showToast('success', `Tahun pelajaran "${updated.year}" diaktifkan.`);
    } catch (err) {
      showToast('error', `Gagal mengaktifkan tahun pelajaran: ${err.message}`);
    }
  };

  const handleSemesterChange = async (row, semester) => {
    if (row.activeSemester === semester) return;
    try {
      const updated = await api.updateAcademicYear(row.id, { activeSemester: semester });
      setAcademicYears(prev => prev.map(y => y.id === row.id ? { ...y, ...updated } : y));
      showToast('success', `Semester aktif untuk ${row.year} diubah ke Semester ${semester} (${semester === 1 ? 'Ganjil' : 'Genap'}).`);
    } catch (err) {
      showToast('error', `Gagal mengubah semester: ${err.message}`);
    }
  };

  const handleDelete = (row) => {
    if (row.isActive) return showToast('error', 'Tidak bisa menghapus tahun pelajaran yang sedang aktif.');
    setDeleteConfirm(row);
  };

  const columns = [
    { key: 'year', label: 'Tahun Pelajaran' },
    {
      key: 'activeSemester', label: 'Semester Aktif',
      render: (v, row) => (
        <div className="inline-flex items-center gap-1 bg-warm-100 p-0.5 rounded-lg border border-warm-200">
          <button
            type="button"
            onClick={() => handleSemesterChange(row, 1)}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-all ${
              v === 1
                ? 'bg-primary-600 text-white shadow-xs'
                : 'text-gray-600 hover:text-primary-700 hover:bg-white/70'
            }`}
          >
            1 (Ganjil)
          </button>
          <button
            type="button"
            onClick={() => handleSemesterChange(row, 2)}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-all ${
              v === 2
                ? 'bg-primary-600 text-white shadow-xs'
                : 'text-gray-600 hover:text-primary-700 hover:bg-white/70'
            }`}
          >
            2 (Genap)
          </button>
        </div>
      ),
    },
    {
      key: 'isActive', label: 'Status',
      render: (v) => v
        ? <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-50 text-green-700"><CheckCircle size={12} />Aktif</span>
        : <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-500">Tidak Aktif</span>
    },
    {
      key: '_action', label: '', sortable: false,
      render: (_, row) => !row.isActive ? (
        <button onClick={() => setActive(row.id)}
          className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-gold-600 bg-gold-50 hover:bg-gold-100 rounded-lg transition-all duration-200">
          <Zap size={12} /> Set Aktif
        </button>
      ) : null
    },
  ];

  return (
    <div className="animate-fade-in">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-primary-800">Tahun Pelajaran</h1>
        <p className="text-sm text-gray-500 mt-1">Kelola tahun ajaran dan semester aktif</p>
      </div>

      <DataTable
        title="Daftar Tahun Pelajaran"
        columns={columns}
        data={academicYears}
        onDelete={handleDelete}
        actions={
          <button onClick={() => setShowModal(true)}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 rounded-lg transition-all duration-200">
            <Plus size={16} /> Tambah Tahun
          </button>
        }
      />

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title="Tambah Tahun Pelajaran" size="sm">
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">Tahun Pelajaran</label>
            <input type="text" value={form.year} onChange={e => setForm(prev => ({ ...prev, year: e.target.value }))}
              placeholder="Contoh: 2026/2027"
              className="w-full px-3 py-2.5 text-sm border border-warm-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-400" />
          </div>
          <div className="flex gap-3 justify-end pt-2">
            <button onClick={() => setShowModal(false)} className="px-4 py-2 text-sm font-medium text-gray-600 bg-warm-100 hover:bg-warm-200 rounded-lg transition-all duration-200">Batal</button>
            <button onClick={handleAdd} className="px-4 py-2 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 rounded-lg transition-all duration-200">Simpan</button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={deleteConfirm !== null}
        onClose={() => setDeleteConfirm(null)}
        onConfirm={async () => {
          setAcademicYears(prev => prev.filter(y => y.id !== deleteConfirm.id));
          try { await api.deleteAcademicYear(deleteConfirm.id); } catch (err) { console.warn(err.message); }
          setDeleteConfirm(null);
        }}
        title="Hapus Tahun Pelajaran"
        message={`Hapus tahun pelajaran "${deleteConfirm?.year}"?`}
        confirmText="Ya, Hapus"
        variant="danger"
      />
    </div>
  );
}
