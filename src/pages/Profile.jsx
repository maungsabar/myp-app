import { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import api from '../services/api';
import {
  User, Mail, BadgeCheck, KeyRound, Save, CheckCircle,
  Eye, EyeOff, Lock, ShieldCheck, AlertTriangle, School, BookOpen, Hash, Calendar
} from 'lucide-react';

const ROLE_LABELS = {
  admin: 'Administrator',
  coordinator: 'Koordinator MYP',
  homeroom: 'Wali Kelas',
  subject: 'Guru Mata Pelajaran',
  student: 'Siswa',
};

function getInitials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
}

export default function Profile() {
  const { currentUser, updateMyProfile, changeMyPassword, showToast } = useApp();

  const [loadingProfile, setLoadingProfile] = useState(true);
  const [teacherInfo, setTeacherInfo] = useState(null);
  const [studentInfo, setStudentInfo] = useState(null);

  const [form, setForm] = useState({
    name: currentUser?.name || '',
    username: currentUser?.username || '',
    email: currentUser?.email || '',
    nip: '',
    gender: 'L',
    birthDate: '',
  });

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);

  // Password form state
  const [pwForm, setPwForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [showPw, setShowPw] = useState({
    current: false,
    next: false,
    confirm: false,
  });
  const [savingPw, setSavingPw] = useState(false);
  const [pwSaved, setPwSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function fetchProfile() {
      setLoadingProfile(true);
      try {
        const data = await api.getMyProfile();
        if (cancelled) return;
        const u = data.user || currentUser || {};
        const t = data.teacher || null;
        const s = data.student || null;

        setTeacherInfo(t);
        setStudentInfo(s);
        setForm({
          name: u.name || '',
          username: u.username || '',
          email: u.email ?? s?.parentEmail ?? '',
          nip: t?.nip || '',
          gender: s?.gender || 'L',
          birthDate: s?.birthDate || '',
        });
      } catch (err) {
        if (!cancelled) {
          showToast('error', `Gagal memuat data profil: ${err.message}`);
        }
      } finally {
        if (!cancelled) setLoadingProfile(false);
      }
    }
    fetchProfile();
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      showToast('error', 'Nama lengkap wajib diisi.');
      return;
    }
    if (!form.username.trim()) {
      showToast('error', 'Username wajib diisi.');
      return;
    }
    if (teacherInfo && !form.nip.trim()) {
      showToast('error', 'NIP wajib diisi.');
      return;
    }

    setSavingProfile(true);
    try {
      const payload = {
        name: form.name.trim(),
        username: form.username.trim(),
        email: form.email.trim(),
        ...(teacherInfo ? { nip: form.nip.trim() } : {}),
        ...(studentInfo ? { gender: form.gender, birthDate: form.birthDate } : {}),
      };
      const res = await updateMyProfile(payload);
      if (res?.teacher) setTeacherInfo(res.teacher);
      if (res?.student) setStudentInfo(res.student);
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 3000);
      showToast('success', 'Data profil berhasil diperbarui.');
    } catch (err) {
      showToast('error', err.message || 'Gagal memperbarui profil.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePassword = async (e) => {
    e.preventDefault();
    if (!pwForm.currentPassword) {
      showToast('error', 'Masukkan password saat ini.');
      return;
    }
    if (!pwForm.newPassword || pwForm.newPassword.length < 6) {
      showToast('error', 'Password baru minimal 6 karakter.');
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      showToast('error', 'Konfirmasi password baru tidak cocok.');
      return;
    }

    setSavingPw(true);
    try {
      await changeMyPassword(pwForm.currentPassword, pwForm.newPassword);
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPwSaved(true);
      setTimeout(() => setPwSaved(false), 3000);
      showToast('success', 'Password akun berhasil diperbarui.');
    } catch (err) {
      showToast('error', err.message || 'Gagal mengubah password.');
    } finally {
      setSavingPw(false);
    }
  };

  const role = currentUser?.role || 'subject';
  const isDefaultPw = Boolean(currentUser?.isDefaultPassword);

  const inputCls = 'w-full px-3.5 py-2.5 text-sm border border-warm-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-400 bg-white transition-all';
  const readOnlyCls = 'w-full px-3.5 py-2.5 text-sm border border-warm-200 rounded-lg bg-warm-50 text-gray-500 cursor-not-allowed';
  const labelCls = 'block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5';

  if (loadingProfile) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center">
        <div className="text-center">
          <div className="w-9 h-9 border-3 border-primary-200 border-t-primary-600 rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-gray-500">Memuat profil pengguna...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fade-in pb-10">
      {/* Page Title */}
      <div>
        <h1 className="text-2xl font-bold text-primary-900">Profil Saya</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          Kelola informasi data diri dan keamanan kata sandi akun Anda
        </p>
      </div>

      {/* Identity Summary Banner */}
      <div className="bg-gradient-to-br from-primary-700 via-primary-600 to-primary-800 rounded-2xl p-6 text-white shadow-md relative overflow-hidden">
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center gap-4 justify-between">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-white/15 backdrop-blur-sm border border-white/25 flex items-center justify-center text-xl font-bold text-gold-300 shrink-0 shadow-sm">
              {getInitials(currentUser?.name)}
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-tight">{currentUser?.name}</h2>
              <p className="text-xs text-primary-200 mt-0.5">
                @{currentUser?.username} {currentUser?.email ? `· ${currentUser.email}` : ''}
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-2.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white/15 text-white border border-white/20">
                  <BadgeCheck size={13} className="text-gold-400" />
                  {ROLE_LABELS[role] || role}
                </span>
                {role === 'homeroom' && teacherInfo?.homeroom && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gold-400/20 text-gold-200 border border-gold-300/30">
                    <BookOpen size={12} />
                    Wali Kelas {teacherInfo.homeroom}
                  </span>
                )}
                {role === 'student' && studentInfo?.class && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gold-400/20 text-gold-200 border border-gold-300/30">
                    <School size={12} />
                    Kelas {studentInfo.class}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Password Security Status */}
          <div className="sm:text-right">
            {isDefaultPw ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-amber-400/20 text-amber-100 border border-amber-300/30">
                <AlertTriangle size={14} className="text-amber-300 shrink-0" />
                Password Default Aktif
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-400/20 text-emerald-100 border border-emerald-300/30">
                <ShieldCheck size={14} className="text-emerald-300 shrink-0" />
                Password Kustom Aman
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Form 1: Data Diri */}
      <form onSubmit={handleSaveProfile} className="bg-white rounded-xl border border-warm-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-warm-100 flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-primary-50 text-primary-600">
            <User size={18} />
          </div>
          <div>
            <h3 className="text-base font-bold text-gray-800">Informasi Data Diri</h3>
            <p className="text-xs text-gray-400">Perbarui nama lengkap, identitas, username, atau alamat email Anda</p>
          </div>
        </div>

        <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-5">
          {/* Nama Lengkap */}
          <div className="sm:col-span-2">
            <label className={labelCls}>Nama Lengkap</label>
            <input
              type="text"
              value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              placeholder="Masukkan nama lengkap beserta gelar (jika ada)"
              className={inputCls}
              required
            />
          </div>

          {/* NIP — tampil jika terhubung dengan data tabel Guru */}
          {teacherInfo && (
            <div>
              <label className={labelCls}>NIP (Nomor Induk Pegawai)</label>
              <div className="relative">
                <input
                  type="text"
                  value={form.nip}
                  onChange={e => setForm(f => ({ ...f, nip: e.target.value }))}
                  placeholder="Nomor Induk Pegawai"
                  className={inputCls}
                  required
                />
              </div>
            </div>
          )}

          {/* NISN — Read-only untuk Siswa */}
          {studentInfo && (
            <div>
              <label className={labelCls}>
                <span className="inline-flex items-center gap-1"><Hash size={12} /> NISN (Terkunci)</span>
              </label>
              <input
                type="text"
                value={studentInfo.nis || ''}
                readOnly
                disabled
                className={readOnlyCls}
              />
            </div>
          )}

          {/* Username */}
          <div>
            <label className={labelCls}>Username Login</label>
            <input
              type="text"
              value={form.username}
              onChange={e => setForm(f => ({ ...f, username: e.target.value }))}
              placeholder="Username untuk login"
              className={inputCls}
              required
            />
          </div>

          {/* Email */}
          <div>
            <label className={labelCls}>
              <span className="inline-flex items-center gap-1">
                <Mail size={12} /> {role === 'student' ? 'Email Orang Tua / Siswa' : 'Alamat Email'}
              </span>
            </label>
            <input
              type="email"
              value={form.email}
              onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
              placeholder="contoh@sekolah.sch.id"
              className={inputCls}
            />
          </div>

          {/* Biodata Tambahan Siswa */}
          {studentInfo && (
            <>
              <div>
                <label className={labelCls}>Gender</label>
                <div className="flex items-center gap-5 pt-2">
                  <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                    <input
                      type="radio"
                      name="profileGender"
                      value="L"
                      checked={form.gender === 'L'}
                      onChange={e => setForm(f => ({ ...f, gender: e.target.value }))}
                      className="text-primary-600 focus:ring-primary-500"
                    />
                    Laki-laki
                  </label>
                  <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                    <input
                      type="radio"
                      name="profileGender"
                      value="P"
                      checked={form.gender === 'P'}
                      onChange={e => setForm(f => ({ ...f, gender: e.target.value }))}
                      className="text-primary-600 focus:ring-primary-500"
                    />
                    Perempuan
                  </label>
                </div>
              </div>

              <div>
                <label className={labelCls}>
                  <span className="inline-flex items-center gap-1"><Calendar size={12} /> Tanggal Lahir</span>
                </label>
                <input
                  type="date"
                  value={form.birthDate || ''}
                  onChange={e => setForm(f => ({ ...f, birthDate: e.target.value }))}
                  className={inputCls}
                />
              </div>
            </>
          )}

          {/* Role / Jabatan (Read-Only) */}
          <div>
            <label className={labelCls}>
              <span className="inline-flex items-center gap-1"><Lock size={11} /> Role / Jabatan</span>
            </label>
            <input
              type="text"
              value={ROLE_LABELS[role] || role}
              readOnly
              disabled
              className={readOnlyCls}
            />
            <p className="text-[11px] text-gray-400 mt-1">Role akun diatur oleh Administrator sistem.</p>
          </div>

          {/* Kelas Wali (Read-Only untuk Wali Kelas) */}
          {role === 'homeroom' && (
            <div>
              <label className={labelCls}>
                <span className="inline-flex items-center gap-1"><Lock size={11} /> Kelas Wali (Homeroom)</span>
              </label>
              <input
                type="text"
                value={teacherInfo?.homeroom ? `Kelas ${teacherInfo.homeroom}` : 'Belum ditetapkan'}
                readOnly
                disabled
                className={readOnlyCls}
              />
              <p className="text-[11px] text-gray-400 mt-1">Penetapan kelas wali dikelola oleh Administrator.</p>
            </div>
          )}

          {/* Kelas Siswa (Read-Only untuk Siswa) */}
          {studentInfo && (
            <div>
              <label className={labelCls}>
                <span className="inline-flex items-center gap-1"><Lock size={11} /> Kelas Saat Ini</span>
              </label>
              <input
                type="text"
                value={studentInfo.class || '-'}
                readOnly
                disabled
                className={readOnlyCls}
              />
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-warm-50/60 border-t border-warm-100 flex items-center justify-end gap-3">
          {profileSaved && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
              <CheckCircle size={15} /> Tersimpan
            </span>
          )}
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-primary-600 hover:bg-primary-700 rounded-xl shadow-sm transition-all disabled:opacity-50"
          >
            <Save size={16} />
            <span>{savingProfile ? 'Menyimpan...' : 'Simpan Perubahan Data'}</span>
          </button>
        </div>
      </form>

      {/* Form 2: Ubah Password */}
      <form onSubmit={handleSavePassword} className="bg-white rounded-xl border border-warm-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-warm-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-gold-50 text-gold-600">
              <KeyRound size={18} />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-800">Keamanan &amp; Ubah Password</h3>
              <p className="text-xs text-gray-400">Gunakan kombinasi minimal 6 karakter untuk menjaga keamanan akun Anda</p>
            </div>
          </div>
        </div>

        {isDefaultPw && (
          <div className="mx-6 mt-5 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-xs text-amber-800">
            <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
            <span>
              Akun Anda saat ini masih menggunakan <strong>password default</strong>. Sangat disarankan untuk segera menggantinya dengan password pribadi Anda.
            </span>
          </div>
        )}

        <div className="p-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* Password Saat Ini */}
          <div>
            <label className={labelCls}>Password Saat Ini</label>
            <div className="relative">
              <input
                type={showPw.current ? 'text' : 'password'}
                value={pwForm.currentPassword}
                onChange={e => setPwForm(f => ({ ...f, currentPassword: e.target.value }))}
                placeholder="Masukkan password lama"
                className={`${inputCls} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPw(s => ({ ...s, current: !s.current }))}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                tabIndex={-1}
              >
                {showPw.current ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {/* Password Baru */}
          <div>
            <label className={labelCls}>Password Baru</label>
            <div className="relative">
              <input
                type={showPw.next ? 'text' : 'password'}
                value={pwForm.newPassword}
                onChange={e => setPwForm(f => ({ ...f, newPassword: e.target.value }))}
                placeholder="Minimal 6 karakter"
                className={`${inputCls} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPw(s => ({ ...s, next: !s.next }))}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                tabIndex={-1}
              >
                {showPw.next ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {/* Konfirmasi Password Baru */}
          <div>
            <label className={labelCls}>Konfirmasi Password Baru</label>
            <div className="relative">
              <input
                type={showPw.confirm ? 'text' : 'password'}
                value={pwForm.confirmPassword}
                onChange={e => setPwForm(f => ({ ...f, confirmPassword: e.target.value }))}
                placeholder="Ulangi password baru"
                className={`${inputCls} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPw(s => ({ ...s, confirm: !s.confirm }))}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                tabIndex={-1}
              >
                {showPw.confirm ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>
        </div>

        <div className="px-6 py-4 bg-warm-50/60 border-t border-warm-100 flex items-center justify-end gap-3">
          {pwSaved && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
              <CheckCircle size={15} /> Password diperbarui
            </span>
          )}
          <button
            type="submit"
            disabled={savingPw}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-primary-700 bg-primary-50 hover:bg-primary-100 border border-primary-200 rounded-xl transition-all disabled:opacity-50"
          >
            <KeyRound size={16} />
            <span>{savingPw ? 'Memproses...' : 'Perbarui Password'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
