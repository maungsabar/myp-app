import { useState, useMemo, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import api from '../services/api';
import ConfirmDialog from '../components/shared/ConfirmDialog';
import {
  ArrowLeftRight,
  CheckCircle2,
  AlertTriangle,
  Search,
  X,
  Users,
  Calendar,
  ArrowRight,
} from 'lucide-react';

export default function TransferClass() {
  const {
    students,
    setStudents,
    activeYear,
    academicYears,
    classes,
    selectedAcademicYearId,
    showToast,
  } = useApp();

  // ─── Kelas Asal ────────────────────────────────────────────────────
  const [sourceGrade, setSourceGrade] = useState('');
  const [sourceClassId, setSourceClassId] = useState('');

  // ─── Kelas Tujuan ──────────────────────────────────────────────────
  // 'same' = Tingkat Sama, 'different' = Tingkat Beda
  const [levelMode, setLevelMode] = useState('same');
  const [targetClassId, setTargetClassId] = useState('');

  // ─── Pilihan & Pencarian Siswa ─────────────────────────────────────
  const [selectedIds, setSelectedIds] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  // Tahun pelajaran yang sedang dilihat/dikelola
  const selectedYearObj = useMemo(
    () => academicYears.find(y => y.id === selectedAcademicYearId) || activeYear || null,
    [academicYears, selectedAcademicYearId, activeYear]
  );
  const targetYearId = selectedYearObj?.id || null;

  // Reset pilihan ketika tahun pelajaran di header diganti
  useEffect(() => {
    setSourceGrade('');
    setSourceClassId('');
    setLevelMode('same');
    setTargetClassId('');
    setSelectedIds([]);
    setSearchQuery('');
  }, [targetYearId]);

  // Daftar kelas pada tahun pelajaran terpilih
  const yearClasses = useMemo(() => {
    const filtered = targetYearId
      ? classes.filter(c => !c.academicYearId || c.academicYearId === targetYearId)
      : classes;
    return [...filtered].sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  }, [classes, targetYearId]);

  // Hitung jumlah siswa aktif per nama kelas pada tahun pelajaran ini
  const studentCountByClass = useMemo(() => {
    const map = {};
    for (const s of students) {
      if (s.status === 'active' && s.class) {
        map[s.class] = (map[s.class] || 0) + 1;
      }
    }
    return map;
  }, [students]);

  // Daftar tingkat (Grade) yang tersedia
  const availableGrades = useMemo(
    () => [...new Set(yearClasses.map(c => c.level))].sort((a, b) => a - b),
    [yearClasses]
  );

  // Daftar Kelas Asal berdasarkan Tingkat Asal
  const sourceClassOptions = useMemo(() => {
    if (!sourceGrade) return [];
    return yearClasses.filter(c => c.level === Number(sourceGrade));
  }, [yearClasses, sourceGrade]);

  const sourceClass = useMemo(() => {
    if (!sourceClassId) return null;
    return sourceClassOptions.find(c => c.id === Number(sourceClassId)) || null;
  }, [sourceClassOptions, sourceClassId]);

  // Daftar Kelas Tujuan berdasarkan Status Tingkat (Tingkat Sama vs Tingkat Beda)
  const sameLevelTargetClasses = useMemo(() => {
    if (!sourceClass) return [];
    return yearClasses.filter(
      c => c.level === sourceClass.level && c.id !== sourceClass.id && c.name !== sourceClass.name
    );
  }, [yearClasses, sourceClass]);

  const diffLevelTargetGroups = useMemo(() => {
    if (!sourceClass) return [];
    const others = yearClasses.filter(c => c.level !== sourceClass.level);
    const levels = [...new Set(others.map(c => c.level))].sort((a, b) => a - b);
    return levels.map(lvl => ({
      level: lvl,
      items: others.filter(c => c.level === lvl),
    }));
  }, [yearClasses, sourceClass]);

  const allTargetOptions = useMemo(() => {
    if (!sourceClass) return [];
    if (levelMode === 'same') return sameLevelTargetClasses;
    return diffLevelTargetGroups.flatMap(g => g.items);
  }, [sourceClass, levelMode, sameLevelTargetClasses, diffLevelTargetGroups]);

  const targetClass = useMemo(() => {
    if (!targetClassId) return null;
    return allTargetOptions.find(c => c.id === Number(targetClassId)) || null;
  }, [allTargetOptions, targetClassId]);

  // Siswa aktif pada Kelas Asal
  const sourceStudents = useMemo(() => {
    if (!sourceClass) return [];
    return students
      .filter(s => s.class === sourceClass.name && s.status === 'active')
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [students, sourceClass]);

  // Filter pencarian siswa berdasarkan Nama atau NISN
  const visibleStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sourceStudents;
    return sourceStudents.filter(
      s => s.name?.toLowerCase().includes(q) || s.nis?.toLowerCase().includes(q)
    );
  }, [sourceStudents, searchQuery]);

  // Info kapasitas kelas tujuan
  const targetCurrentCount = targetClass ? (studentCountByClass[targetClass.name] || 0) : 0;
  const targetCapacity = targetClass?.capacity || 30;
  const projectedTargetCount = targetCurrentCount + selectedIds.length;
  const exceedsCapacity = targetClass && selectedIds.length > 0 && projectedTargetCount > targetCapacity;

  // ─── Handlers ──────────────────────────────────────────────────────
  const handleSourceGradeChange = (grade) => {
    setSourceGrade(grade);
    setSourceClassId('');
    setTargetClassId('');
    setSelectedIds([]);
    setSearchQuery('');
  };

  const handleSourceClassChange = (classId) => {
    setSourceClassId(classId);
    setTargetClassId('');
    setSelectedIds([]);
    setSearchQuery('');
  };

  const handleLevelModeChange = (mode) => {
    setLevelMode(mode);
    setTargetClassId('');
  };

  const toggleOne = (id) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const allVisibleSelected =
    visibleStudents.length > 0 && visibleStudents.every(s => selectedIds.includes(s.id));

  const toggleAllVisible = (checked) => {
    const visibleIdSet = new Set(visibleStudents.map(s => s.id));
    if (checked) {
      setSelectedIds(prev => [...new Set([...prev, ...visibleStudents.map(s => s.id)])]);
    } else {
      setSelectedIds(prev => prev.filter(id => !visibleIdSet.has(id)));
    }
  };

  // Fallback direct fetch apabila browser/CDN menyimpan cache api.js lama
  const runTransferRequest = async (payload) => {
    if (typeof api?.transferStudents === 'function') {
      return api.transferStudents(payload);
    }
    const token = localStorage.getItem('authToken');
    const res = await fetch('/api/students/transfer', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    if (res.status === 401) {
      localStorage.removeItem('authToken');
      window.location.href = '/login';
      throw new Error('Sesi berakhir, silakan login kembali.');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  };

  const handlePreSubmit = () => {
    if (!sourceClass) {
      showToast('error', 'Pilih kelas asal terlebih dahulu.');
      return;
    }
    if (!targetClass) {
      showToast('error', 'Pilih kelas tujuan terlebih dahulu.');
      return;
    }
    if (selectedIds.length === 0) {
      showToast('error', 'Pilih minimal satu siswa yang akan dipindahkan.');
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmTransfer = async () => {
    if (!sourceClass || !targetClass || selectedIds.length === 0) return;

    setSubmitting(true);
    try {
      const res = await runTransferRequest({
        studentIds: selectedIds,
        academicYearId: targetYearId,
        sourceClassName: sourceClass.name,
        targetClassName: targetClass.name,
      });

      const freshStudents = await api.getStudents(
        targetYearId ? { academicYearId: targetYearId } : undefined
      );
      setStudents(freshStudents);

      const movedCount = res?.count ?? selectedIds.length;
      const yearLabel = selectedYearObj?.year ? ` (${selectedYearObj.year})` : '';
      const msg = `${movedCount} siswa berhasil dipindahkan dari Kelas ${sourceClass.name} ke Kelas ${targetClass.name}${yearLabel}.`;

      setSuccessMsg(msg);
      showToast('success', msg);
      setSelectedIds([]);
      setSearchQuery('');
      setTimeout(() => setSuccessMsg(''), 5000);
    } catch (err) {
      showToast('error', `Gagal memindahkan kelas siswa: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const selectCls =
    'w-full px-3 py-2 text-sm border border-warm-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-400 bg-white disabled:bg-warm-50 disabled:text-gray-400 disabled:border-warm-100 disabled:cursor-not-allowed transition-colors';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-xl border border-warm-200 shadow-sm p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-primary-800 flex items-center gap-2 mb-1">
              <ArrowLeftRight size={20} className="text-primary-600" />
              Pindah Kelas
            </h2>
            <p className="text-sm text-gray-500">
              Pindahkan siswa antar kelas dalam satu tahun pelajaran (termasuk koreksi salah kelas hasil kenaikan kelas).
            </p>
          </div>
          {selectedYearObj && (
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-primary-50 border border-primary-100 shrink-0 self-start sm:self-center">
              <Calendar size={15} className="text-primary-600 shrink-0" />
              <div className="text-xs">
                <span className="text-gray-500">Tahun Pelajaran: </span>
                <span className="font-bold text-primary-800">{selectedYearObj.year}</span>
                {selectedYearObj.isActive ? (
                  <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-700 rounded">
                    Aktif
                  </span>
                ) : (
                  <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-700 rounded">
                    Non-Aktif
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Success Banner */}
      {successMsg && (
        <div className="flex items-center gap-3 bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl">
          <CheckCircle2 size={18} className="text-emerald-500 shrink-0" />
          <p className="text-sm font-medium">{successMsg}</p>
        </div>
      )}

      {/* Panel Kelas Asal & Kelas Tujuan */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Card 1: Kelas Asal */}
        <div className="bg-white rounded-xl border border-warm-200 shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-warm-100 pb-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold bg-primary-600 text-white">
                1
              </span>
              <h3 className="text-sm font-semibold text-primary-900">Kelas Asal</h3>
            </div>
            {sourceClass && (
              <span className="text-xs font-medium text-primary-700 bg-primary-50 px-2.5 py-0.5 rounded-full">
                Kelas {sourceClass.name} · {sourceStudents.length} siswa
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Pilih Tingkat</label>
              <select
                value={sourceGrade}
                onChange={e => handleSourceGradeChange(e.target.value)}
                className={selectCls}
              >
                <option value="">-- Pilih Tingkat --</option>
                {availableGrades.map(level => (
                  <option key={level} value={level}>
                    Grade {level}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={`block text-xs font-medium mb-1 ${sourceGrade ? 'text-gray-600' : 'text-gray-400'}`}>
                Pilih Kelas
              </label>
              <select
                value={sourceClassId}
                onChange={e => handleSourceClassChange(e.target.value)}
                disabled={!sourceGrade}
                className={selectCls}
              >
                <option value="">
                  {!sourceGrade ? '-- Pilih Tingkat Dulu --' : '-- Pilih Kelas Asal --'}
                </option>
                {sourceClassOptions.map(c => (
                  <option key={c.id} value={c.id}>
                    Kelas {c.name} ({studentCountByClass[c.name] || 0} siswa)
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Card 2: Kelas Tujuan */}
        <div className="bg-white rounded-xl border border-warm-200 shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-warm-100 pb-3">
            <div className="flex items-center gap-2">
              <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${
                sourceClass ? 'bg-primary-600 text-white' : 'bg-warm-200 text-gray-500'
              }`}>
                2
              </span>
              <h3 className="text-sm font-semibold text-primary-900">Kelas Tujuan</h3>
            </div>
            {sourceClass && targetClass && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                {sourceClass.name} <ArrowRight size={12} /> {targetClass.name}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={`block text-xs font-medium mb-1 ${sourceClass ? 'text-gray-600' : 'text-gray-400'}`}>
                Status Tingkat
              </label>
              <select
                value={levelMode}
                onChange={e => handleLevelModeChange(e.target.value)}
                disabled={!sourceClass}
                className={selectCls}
              >
                <option value="same">Tingkat Sama (Grade {sourceClass?.level || '-'})</option>
                <option value="different">Tingkat Beda</option>
              </select>
            </div>

            <div>
              <label className={`block text-xs font-medium mb-1 ${sourceClass ? 'text-gray-600' : 'text-gray-400'}`}>
                Pilih Kelas
              </label>
              <select
                value={targetClassId}
                onChange={e => setTargetClassId(e.target.value)}
                disabled={!sourceClass || allTargetOptions.length === 0}
                className={selectCls}
              >
                <option value="">
                  {!sourceClass
                    ? '-- Pilih Kelas Asal Dulu --'
                    : allTargetOptions.length === 0
                      ? '-- Tidak Ada Kelas Tujuan --'
                      : '-- Pilih Kelas Tujuan --'}
                </option>
                {levelMode === 'same'
                  ? sameLevelTargetClasses.map(c => (
                      <option key={c.id} value={c.id}>
                        Kelas {c.name} ({studentCountByClass[c.name] || 0}/{c.capacity || 30} siswa)
                      </option>
                    ))
                  : diffLevelTargetGroups.map(group => (
                      <optgroup key={group.level} label={`Grade ${group.level}`}>
                        {group.items.map(c => (
                          <option key={c.id} value={c.id}>
                            Kelas {c.name} ({studentCountByClass[c.name] || 0}/{c.capacity || 30} siswa)
                          </option>
                        ))}
                      </optgroup>
                    ))}
              </select>
            </div>
          </div>

          {/* Peringatan Lintas Tingkat */}
          {sourceClass && levelMode === 'different' && (
            <div className="flex items-start gap-2.5 px-3 py-2.5 bg-amber-50 border border-amber-200 rounded-lg">
              <AlertTriangle size={15} className="text-amber-500 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-800 leading-relaxed">
                <strong>Perhatian Tingkat Beda:</strong> Memindahkan siswa ke tingkat (Grade) berbeda akan menyesuaikan daftar mata pelajaran dan jumlah kriteria penilaian rapor sesuai tingkat kelas tujuan.
              </p>
            </div>
          )}

          {/* Soft Warning Kapasitas Kelas Tujuan */}
          {exceedsCapacity && (
            <div className="flex items-start gap-2.5 px-3 py-2 bg-amber-50/70 border border-amber-200 rounded-lg">
              <Users size={14} className="text-amber-600 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-700">
                Jumlah siswa Kelas {targetClass.name} akan menjadi <strong>{projectedTargetCount}/{targetCapacity}</strong> siswa (melebihi kapasitas kelas, namun tetap dapat dilanjutkan).
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Daftar Siswa Kelas Asal */}
      {sourceClass ? (
        <div className="bg-white rounded-xl border border-warm-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-warm-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-primary-800">
                Daftar Siswa Kelas {sourceClass.name} ({sourceStudents.length} siswa)
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                {selectedIds.length > 0
                  ? `${selectedIds.length} siswa dipilih untuk dipindahkan${targetClass ? ` ke Kelas ${targetClass.name}` : ''}.`
                  : 'Centang siswa yang ingin dipindahkan ke kelas tujuan.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Pencarian cepat Nama / NISN */}
              <div className="relative flex-1 sm:flex-initial sm:w-60">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Cari nama atau NISN..."
                  className="w-full pl-8 pr-8 py-1.5 text-xs border border-warm-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-400"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    title="Bersihkan pencarian"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {visibleStudents.length > 0 && (
                <label className="flex items-center gap-2 text-xs font-medium text-gray-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={e => toggleAllVisible(e.target.checked)}
                    className="rounded border-warm-300 text-primary-600 focus:ring-primary-500"
                  />
                  Pilih Semua{searchQuery ? ` (${visibleStudents.length})` : ''}
                </label>
              )}

              <button
                type="button"
                onClick={handlePreSubmit}
                disabled={submitting || selectedIds.length === 0 || !targetClass}
                className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-primary-600 hover:bg-primary-700 rounded-lg transition-all duration-200 inline-flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ArrowLeftRight size={15} />
                {submitting ? 'Memproses...' : `Pindahkan (${selectedIds.length})`}
              </button>
            </div>
          </div>

          {sourceStudents.length === 0 ? (
            <div className="px-5 py-12 text-center text-gray-400 text-sm">
              Tidak ada siswa aktif di Kelas {sourceClass.name} pada tahun pelajaran {selectedYearObj?.year || 'ini'}.
            </div>
          ) : visibleStudents.length === 0 ? (
            <div className="px-5 py-12 text-center text-gray-400 text-sm">
              Tidak ditemukan siswa dengan kata kunci &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            <div className="divide-y divide-warm-100 max-h-[480px] overflow-y-auto">
              {visibleStudents.map(student => {
                const isChecked = selectedIds.includes(student.id);
                return (
                  <label
                    key={student.id}
                    className={`flex items-center gap-3 px-5 py-3 cursor-pointer transition-colors duration-150 ${
                      isChecked ? 'bg-primary-50/50 hover:bg-primary-50/80' : 'hover:bg-warm-50/50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleOne(student.id)}
                      className="rounded border-warm-300 text-primary-600 focus:ring-primary-500"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-800 truncate">{student.name}</p>
                      <p className="text-xs text-gray-400">NISN: {student.nis}</p>
                    </div>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 text-xs font-medium rounded-full whitespace-nowrap shrink-0 ${
                        student.gender === 'L' ? 'bg-blue-50 text-blue-700' : 'bg-pink-50 text-pink-700'
                      }`}
                    >
                      {student.gender === 'L' ? 'Laki-laki' : 'Perempuan'}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-warm-200 shadow-sm p-14 text-center">
          <ArrowLeftRight size={38} className="mx-auto mb-3 text-gray-200" />
          <p className="text-sm text-gray-400">
            {!sourceGrade
              ? 'Pilih Tingkat dan Kelas Asal terlebih dahulu untuk menampilkan daftar siswa.'
              : 'Pilih Kelas Asal untuk menampilkan daftar siswa yang akan dipindahkan.'}
          </p>
        </div>
      )}

      {/* Dialog Konfirmasi Pemindahan */}
      <ConfirmDialog
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleConfirmTransfer}
        title="Konfirmasi Pindah Kelas"
        message={
          sourceClass && targetClass
            ? `Pindahkan ${selectedIds.length} siswa dari Kelas ${sourceClass.name} ke Kelas ${targetClass.name} pada Tahun Pelajaran ${selectedYearObj?.year || '-'}${
                levelMode === 'different' ? ' (Tingkat Beda)' : ''
              }?`
            : ''
        }
        confirmText="Ya, Pindahkan"
        variant="warning"
      />
    </div>
  );
}
