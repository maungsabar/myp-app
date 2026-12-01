import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, X, Check } from 'lucide-react';

function getRoleLabel(role) {
  if (role === 'homeroom') return 'Wali Kelas';
  if (role === 'subject') return 'Guru Mapel';
  return role;
}

export default function TeacherSearchSelect({
  teachers = [],
  value,
  onChange,
  placeholder = '-- Pilih / Cari Guru (Nama atau NIP) --',
  allowClear = false,
  clearLabel = '— Belum ditentukan —',
  showRoleBadge = true,
  getExtraBadge = null,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [dropdownStyle, setDropdownStyle] = useState({});

  const triggerRef = useRef(null);
  const dropdownRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const selectedTeacher = useMemo(
    () => (value ? teachers.find(t => Number(t.id) === Number(value)) || null : null),
    [teachers, value]
  );

  const filteredTeachers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return teachers;
    return teachers.filter(
      t =>
        (t.name && t.name.toLowerCase().includes(q)) ||
        (t.nip && String(t.nip).toLowerCase().includes(q))
    );
  }, [teachers, query]);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const dropdownMaxHeight = 310;
    const openUpward = spaceBelow < dropdownMaxHeight && rect.top > spaceBelow;

    setDropdownStyle({
      position: 'fixed',
      left: `${rect.left}px`,
      width: `${Math.max(rect.width, 280)}px`,
      ...(openUpward
        ? { bottom: `${window.innerHeight - rect.top + 4}px` }
        : { top: `${rect.bottom + 4}px` }),
      zIndex: 9999,
    });
  }, []);

  const openDropdown = () => {
    setQuery('');
    setHighlightIdx(0);
    updatePosition();
    setOpen(true);
  };

  const closeDropdown = useCallback(() => {
    setOpen(false);
    setQuery('');
  }, []);

  // Auto-focus search input when opened
  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [open]);

  // Reposition on scroll/resize and close on outside click
  useEffect(() => {
    if (!open) return;

    const handleOutsideClick = (e) => {
      if (
        triggerRef.current &&
        !triggerRef.current.contains(e.target) &&
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target)
      ) {
        closeDropdown();
      }
    };

    const handleScrollOrResize = (e) => {
      if (dropdownRef.current && dropdownRef.current.contains(e.target)) return;
      updatePosition();
    };

    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [open, closeDropdown, updatePosition]);

  // Keep highlighted option visible when navigating via keyboard
  useEffect(() => {
    if (!open || !listRef.current) return;
    const itemEl = listRef.current.querySelector(`[data-idx="${highlightIdx}"]`);
    if (itemEl) {
      itemEl.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightIdx, open]);

  const handleSelect = (teacherId) => {
    onChange(teacherId);
    closeDropdown();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeDropdown();
      triggerRef.current?.focus();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx(prev =>
        filteredTeachers.length === 0 ? 0 : Math.min(filteredTeachers.length - 1, prev + 1)
      );
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx(prev => Math.max(0, prev - 1));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredTeachers[highlightIdx]) {
        handleSelect(String(filteredTeachers[highlightIdx].id));
      }
    }
  };

  return (
    <>
      <div
        ref={triggerRef}
        role="button"
        tabIndex={0}
        onClick={() => (open ? closeDropdown() : openDropdown())}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            open ? closeDropdown() : openDropdown();
          }
        }}
        className={`w-full px-3 py-2 text-left text-sm border rounded-lg bg-white flex items-center justify-between gap-2 cursor-pointer transition-all focus:outline-none focus:ring-2 focus:ring-primary-400 ${
          open ? 'border-primary-400 ring-2 ring-primary-400/30' : 'border-warm-200 hover:border-warm-300'
        }`}
      >
        {selectedTeacher ? (
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 truncate">
              <span className="font-medium text-gray-800 truncate">{selectedTeacher.name}</span>
              {showRoleBadge && (
                <span className="inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium rounded bg-primary-50 text-primary-700 shrink-0">
                  {getRoleLabel(selectedTeacher.role)}
                </span>
              )}
            </div>
            {selectedTeacher.nip && (
              <div className="text-[11px] text-gray-400 font-mono truncate">
                NIP: {selectedTeacher.nip}
              </div>
            )}
          </div>
        ) : (
          <span className="text-gray-400 truncate">{placeholder}</span>
        )}

        <div className="flex items-center gap-1 shrink-0">
          {allowClear && selectedTeacher && (
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                onChange('');
              }}
              className="p-0.5 text-gray-400 hover:text-red-500 rounded transition-colors"
              title="Kosongkan wali kelas"
            >
              <X size={14} />
            </button>
          )}
          <ChevronDown
            size={14}
            className={`text-gray-400 transition-transform duration-150 ${open ? 'rotate-180 text-primary-600' : ''}`}
          />
        </div>
      </div>

      {open &&
        createPortal(
          <div
            ref={dropdownRef}
            style={dropdownStyle}
            className="bg-white rounded-xl border border-warm-200 shadow-xl overflow-hidden animate-fade-in"
          >
            {/* Search input */}
            <div className="p-2.5 border-b border-warm-100 bg-warm-50/60">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={e => {
                    setQuery(e.target.value);
                    setHighlightIdx(0);
                  }}
                  onKeyDown={handleKeyDown}
                  placeholder="Ketik nama guru atau NIP..."
                  className="w-full pl-8 pr-8 py-1.5 text-sm bg-white border border-warm-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-400"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setHighlightIdx(0);
                      inputRef.current?.focus();
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>

            {/* Results list */}
            <div ref={listRef} className="max-h-56 overflow-y-auto divide-y divide-warm-50">
              {allowClear && !query.trim() && (
                <button
                  type="button"
                  onClick={() => handleSelect('')}
                  className={`w-full px-3.5 py-2 text-left text-xs italic flex items-center justify-between transition-colors ${
                    !value ? 'bg-warm-50 text-primary-700 font-medium' : 'text-gray-400 hover:bg-warm-50 hover:text-gray-600'
                  }`}
                >
                  <span>{clearLabel}</span>
                  {!value && <Check size={14} className="text-primary-600 shrink-0" />}
                </button>
              )}

              {filteredTeachers.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-gray-400">
                  Guru dengan nama atau NIP &ldquo;{query}&rdquo; tidak ditemukan.
                </div>
              ) : (
                filteredTeachers.map((t, idx) => {
                  const isSelected = Number(t.id) === Number(value);
                  const isHighlighted = idx === highlightIdx;
                  const extraBadge = getExtraBadge ? getExtraBadge(t) : null;

                  return (
                    <button
                      key={t.id}
                      type="button"
                      data-idx={idx}
                      onMouseEnter={() => setHighlightIdx(idx)}
                      onClick={() => handleSelect(String(t.id))}
                      className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition-colors ${
                        isHighlighted
                          ? 'bg-primary-50 text-primary-900'
                          : isSelected
                            ? 'bg-primary-50/40 text-primary-800'
                            : 'hover:bg-warm-50 text-gray-700'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`text-sm truncate ${isSelected ? 'font-semibold text-primary-800' : 'font-medium text-gray-800'}`}>
                            {t.name}
                          </span>
                          {showRoleBadge && (
                            <span className={`inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium rounded shrink-0 ${
                              t.role === 'homeroom'
                                ? 'bg-gold-50 text-gold-700'
                                : 'bg-gray-100 text-gray-600'
                            }`}>
                              {getRoleLabel(t.role)}
                            </span>
                          )}
                          {extraBadge && (
                            <span className="inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium rounded bg-primary-50 text-primary-700 shrink-0">
                              {extraBadge}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-gray-400 font-mono mt-0.5 truncate">
                          NIP: {t.nip || '-'}
                        </div>
                      </div>
                      {isSelected && <Check size={15} className="text-primary-600 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
