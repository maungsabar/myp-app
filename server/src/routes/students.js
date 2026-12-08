import { Router } from 'express';
import { prisma } from '../db.js';

const router = Router();
const DEFAULT_STUDENT_PASSWORD = 'siswamilbos';

// Generate username from NIS/NISN
function generateStudentUsername(nis) {
  return nis.toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Auto-create user account for a student
async function createStudentUser(student) {
  try {
    const username = generateStudentUsername(student.nis);
    const existing = await prisma.user.findUnique({ where: { username } });
    if (existing) return;
    await prisma.user.create({
      data: {
        username,
        name: student.name,
        role: 'student',
        email: student.parentEmail || null,
        password: DEFAULT_STUDENT_PASSWORD,
        isDefaultPassword: true,
      },
    });
  } catch (err) {
    console.warn('Failed to auto-create student user:', err.message);
  }
}

// Auto-recovery (self-healing) for students promoted before StudentAcademicYear multi-year sync existed
let recoveryDone = false;

async function autoRecoverPromotedStudents() {
  if (recoveryDone) return;
  try {
    const [years, allClasses, allStudents] = await Promise.all([
      prisma.academicYear.findMany({ orderBy: { year: 'asc' } }),
      prisma.class.findMany(),
      prisma.student.findMany({
        include: { academicYears: { include: { academicYear: true } } },
      }),
    ]);

    if (years.length === 0 || allStudents.length === 0) {
      recoveryDone = true;
      return;
    }

    const activeYear = years.find(y => y.isActive) || years[years.length - 1];

    for (const student of allStudents) {
      // 1. Jika siswa sama sekali belum punya record StudentAcademicYear, daftarkan ke tahun aktif
      if (!student.academicYears || student.academicYears.length === 0) {
        if (activeYear && student.class) {
          await prisma.studentAcademicYear.upsert({
            where: {
              studentId_academicYearId: {
                studentId: student.id,
                academicYearId: activeYear.id,
              },
            },
            update: {},
            create: {
              studentId: student.id,
              academicYearId: activeYear.id,
              className: student.class,
              status: student.status || 'active',
            },
          });
        }
        continue;
      }

      // 2. Pulihkan siswa yang sudah terlanjur dinaikkan (Student.class naik tingkat, tapi belum masuk ke StudentAcademicYear tahun berikutnya)
      const currentLevel = parseInt(student.class, 10);
      if (isNaN(currentLevel) || student.status !== 'active') continue;

      for (const say of student.academicYears) {
        const sayLevel = parseInt(say.className, 10);
        if (isNaN(sayLevel) || !say.academicYear?.year) continue;

        if (currentLevel === sayLevel + 1) {
          const parts = say.academicYear.year.split('/');
          if (parts.length !== 2) continue;
          const nextYearStr = `${parseInt(parts[0], 10) + 1}/${parseInt(parts[1], 10) + 1}`;
          const nextYear = years.find(y => y.year === nextYearStr);
          if (!nextYear) continue;

          const alreadyInNextYear = student.academicYears.some(r => r.academicYearId === nextYear.id);
          if (!alreadyInNextYear) {
            const classValid = allClasses.some(
              c => (c.academicYearId === nextYear.id && c.name === student.class) || c.name === student.class
            );
            if (classValid) {
              await prisma.studentAcademicYear.upsert({
                where: {
                  studentId_academicYearId: {
                    studentId: student.id,
                    academicYearId: nextYear.id,
                  },
                },
                update: { className: student.class, status: 'active' },
                create: {
                  studentId: student.id,
                  academicYearId: nextYear.id,
                  className: student.class,
                  status: 'active',
                },
              });
            }
          }
        }
      }
    }

    recoveryDone = true;
  } catch (err) {
    console.warn('Auto-recover promoted students warning:', err.message);
  }
}

function formatStudentForYear(studentObj, targetYearId) {
  const { academicYears: regs = [], ...s } = studentObj;
  const currentReg = targetYearId
    ? regs.find(r => r.academicYearId === Number(targetYearId))
    : null;
  return {
    ...s,
    class: currentReg?.className || s.class,
    status: currentReg?.status || s.status,
    registrations: regs.map(r => ({
      academicYearId: r.academicYearId,
      year: r.academicYear?.year || null,
      className: r.className,
      status: r.status,
    })),
  };
}

// GET /api/students — list all, optional filters
router.get('/', async (req, res) => {
  try {
    await autoRecoverPromotedStudents();

    const { status, class: className, search, academicYearId } = req.query;
    let targetYearId = academicYearId ? Number(academicYearId) : null;
    if (!targetYearId) {
      const activeYear = await prisma.academicYear.findFirst({ where: { isActive: true } });
      targetYearId = activeYear?.id || null;
    }

    const where = {};
    if (search) {
      where.OR = [
        { name: { contains: search } },
        { nis: { contains: search } },
      ];
    }

    // Filter by academic year via StudentAcademicYear & resolve per-year class/status
    if (targetYearId) {
      where.academicYears = {
        some: {
          academicYearId: targetYearId,
          ...(status ? { status } : {}),
          ...(className ? { className } : {}),
        },
      };
    } else {
      if (status) where.status = status;
      if (className) where.class = className;
    }

    const students = await prisma.student.findMany({
      where,
      include: {
        academicYears: {
          include: { academicYear: { select: { id: true, year: true } } },
        },
      },
      orderBy: { name: 'asc' },
    });

    res.json(students.map(s => formatStudentForYear(s, targetYearId)));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/students/:id
router.get('/:id', async (req, res) => {
  try {
    const student = await prisma.student.findUnique({ where: { id: Number(req.params.id) } });
    if (!student) return res.status(404).json({ error: 'Student not found' });
    res.json(student);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/students — create single + auto-register to target/active academic year
router.post('/', async (req, res) => {
  try {
    const {
      nis, name, class: studentClass, gender,
      birthDate = null, parentEmail = null, status = 'active', academicYearId,
    } = req.body;

    const student = await prisma.student.create({
      data: {
        nis,
        name,
        class: studentClass,
        gender,
        birthDate,
        parentEmail,
        status,
      },
    });
    await createStudentUser(student);

    // Register to selected academic year (fallback to active year)
    let targetYearId = academicYearId ? Number(academicYearId) : null;
    if (!targetYearId) {
      const activeYear = await prisma.academicYear.findFirst({ where: { isActive: true } });
      targetYearId = activeYear?.id || null;
    }

    if (targetYearId) {
      await prisma.studentAcademicYear.upsert({
        where: {
          studentId_academicYearId: {
            studentId: student.id,
            academicYearId: targetYearId,
          },
        },
        update: { className: student.class, status: student.status || 'active' },
        create: {
          studentId: student.id,
          academicYearId: targetYearId,
          className: student.class,
          status: student.status || 'active',
        },
      });
    }

    const fullStudent = await prisma.student.findUnique({
      where: { id: student.id },
      include: { academicYears: { include: { academicYear: { select: { id: true, year: true } } } } },
    });

    res.status(201).json(formatStudentForYear(fullStudent, targetYearId));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/students/bulk — bulk import
router.post('/bulk', async (req, res) => {
  try {
    const { students, academicYearId } = req.body;
    if (!Array.isArray(students)) return res.status(400).json({ error: 'Expected array of students' });

    const sanitized = students.map(s => ({
      nis: s.nis,
      name: s.name,
      class: s.class,
      gender: s.gender || 'L',
      birthDate: s.birthDate || null,
      parentEmail: s.parentEmail || null,
      status: s.status || 'active',
    }));

    const created = await prisma.student.createMany({ data: sanitized, skipDuplicates: true });

    let targetYearId = academicYearId ? Number(academicYearId) : null;
    if (!targetYearId) {
      const activeYear = await prisma.academicYear.findFirst({ where: { isActive: true } });
      targetYearId = activeYear?.id || null;
    }

    const allStudents = await prisma.student.findMany({
      where: { nis: { in: sanitized.map(s => s.nis) } },
    });

    for (const s of allStudents) {
      await createStudentUser(s);
      const importedRow = sanitized.find(row => row.nis === s.nis);
      const targetClass = importedRow?.class || s.class;
      const targetStatus = importedRow?.status || s.status || 'active';

      if (targetYearId) {
        await prisma.studentAcademicYear.upsert({
          where: {
            studentId_academicYearId: {
              studentId: s.id,
              academicYearId: targetYearId,
            },
          },
          update: { className: targetClass, status: targetStatus },
          create: {
            studentId: s.id,
            academicYearId: targetYearId,
            className: targetClass,
            status: targetStatus,
          },
        });
      }
    }
    res.status(201).json({ count: created.count });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/students/promote — transactional class promotion & grade 9 graduation
router.post('/promote', async (req, res) => {
  try {
    const {
      studentIds,
      sourceAcademicYearId,
      targetAcademicYearId,
      sourceClassName,
      targetClassName,
      action = 'promote', // 'promote' | 'graduate'
      graduationYear,
    } = req.body;

    if (!Array.isArray(studentIds) || studentIds.length === 0) {
      return res.status(400).json({ error: 'Pilih minimal satu siswa.' });
    }

    const numericIds = studentIds.map(Number).filter(n => !isNaN(n));
    const activeYear = await prisma.academicYear.findFirst({ where: { isActive: true } });

    if (action === 'graduate') {
      const result = await prisma.$transaction(async (tx) => {
        const gradStudents = await tx.student.findMany({ where: { id: { in: numericIds } } });
        const existingAlumni = await tx.alumni.findMany({
          where: { nis: { in: gradStudents.map(s => s.nis) } },
        });
        const existingNisSet = new Set(existingAlumni.map(a => a.nis));

        // 1. Pastikan riwayat tahun asal tetap tercatat rapi untuk arsip rapor kelas 9
        if (sourceAcademicYearId) {
          for (const s of gradStudents) {
            await tx.studentAcademicYear.upsert({
              where: {
                studentId_academicYearId: {
                  studentId: s.id,
                  academicYearId: Number(sourceAcademicYearId),
                },
              },
              update: {},
              create: {
                studentId: s.id,
                academicYearId: Number(sourceAcademicYearId),
                className: sourceClassName || s.class,
                status: 'active',
              },
            });
          }
        }

        // 2. Hapus registrasi di tahun ajaran berikutnya jika sempat ada
        if (targetAcademicYearId) {
          await tx.studentAcademicYear.deleteMany({
            where: {
              studentId: { in: numericIds },
              academicYearId: Number(targetAcademicYearId),
            },
          });
        }

        // 3. Tambahkan ke tabel alumni tanpa duplikat
        const toCreateAlumni = gradStudents
          .filter(s => !existingNisSet.has(s.nis))
          .map(s => ({
            nis: s.nis,
            name: s.name,
            class: sourceClassName || s.class,
            graduationYear: graduationYear || activeYear?.year || '',
            nextSchool: '',
          }));

        if (toCreateAlumni.length > 0) {
          await tx.alumni.createMany({ data: toCreateAlumni });
        }

        // 4. Jika tahun aktif sudah berpindah dari tahun kelulusan, tandai inactive di tabel students
        if (activeYear && sourceAcademicYearId && activeYear.id !== Number(sourceAcademicYearId)) {
          await tx.student.updateMany({
            where: { id: { in: numericIds } },
            data: { status: 'inactive' },
          });
        }

        return { count: gradStudents.length };
      });

      return res.json({ success: true, ...result });
    }

    // Default action: 'promote' (Grade 7 -> 8 or Grade 8 -> 9)
    if (!targetAcademicYearId || !targetClassName) {
      return res.status(400).json({ error: 'Tahun pelajaran tujuan dan kelas tujuan wajib dipilih.' });
    }

    const srcYearId = sourceAcademicYearId ? Number(sourceAcademicYearId) : null;
    const tgtYearId = Number(targetAcademicYearId);

    const result = await prisma.$transaction(async (tx) => {
      const promStudents = await tx.student.findMany({ where: { id: { in: numericIds } } });

      for (const s of promStudents) {
        // 1. Jaga riwayat kelas asal pada tahun ajaran asal tetap utuh
        if (srcYearId) {
          await tx.studentAcademicYear.upsert({
            where: {
              studentId_academicYearId: {
                studentId: s.id,
                academicYearId: srcYearId,
              },
            },
            update: {},
            create: {
              studentId: s.id,
              academicYearId: srcYearId,
              className: sourceClassName || s.class,
              status: 'active',
            },
          });
        }

        // 2. Daftarkan siswa ke kelas baru pada tahun pelajaran tujuan (mis. 2026/2027)
        await tx.studentAcademicYear.upsert({
          where: {
            studentId_academicYearId: {
              studentId: s.id,
              academicYearId: tgtYearId,
            },
          },
          update: {
            className: targetClassName,
            status: 'active',
          },
          create: {
            studentId: s.id,
            academicYearId: tgtYearId,
            className: targetClassName,
            status: 'active',
          },
        });
      }

      // 3. Jika tahun tujuan adalah tahun yang sedang aktif saat ini, sinkronkan Student.class juga
      if (!activeYear || activeYear.id === tgtYearId) {
        await tx.student.updateMany({
          where: { id: { in: numericIds } },
          data: { class: targetClassName, status: 'active' },
        });
      }

      return { count: promStudents.length };
    });

    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/students/transfer — transactional class transfer within a single academic year
router.post('/transfer', async (req, res) => {
  try {
    const {
      studentIds,
      academicYearId,
      sourceClassName,
      targetClassName,
    } = req.body;

    if (!Array.isArray(studentIds) || studentIds.length === 0) {
      return res.status(400).json({ error: 'Pilih minimal satu siswa untuk dipindahkan.' });
    }

    const numericIds = [...new Set(studentIds.map(Number).filter(n => !Number.isNaN(n)))];
    if (numericIds.length === 0) {
      return res.status(400).json({ error: 'Daftar ID siswa tidak valid.' });
    }

    const cleanTargetClass = typeof targetClassName === 'string' ? targetClassName.trim() : '';
    const cleanSourceClass = typeof sourceClassName === 'string' ? sourceClassName.trim() : '';

    if (!cleanTargetClass) {
      return res.status(400).json({ error: 'Kelas tujuan wajib dipilih.' });
    }

    if (cleanSourceClass && cleanSourceClass === cleanTargetClass) {
      return res.status(400).json({ error: 'Kelas tujuan tidak boleh sama dengan kelas asal.' });
    }

    const activeYear = await prisma.academicYear.findFirst({ where: { isActive: true } });
    const targetYearId = academicYearId ? Number(academicYearId) : (activeYear?.id || null);

    if (!targetYearId || Number.isNaN(targetYearId)) {
      return res.status(400).json({ error: 'Tahun pelajaran tidak ditemukan.' });
    }

    const yearObj = await prisma.academicYear.findUnique({ where: { id: targetYearId } });
    if (!yearObj) {
      return res.status(404).json({ error: 'Tahun pelajaran yang dipilih tidak valid.' });
    }

    const targetClassObj = await prisma.class.findFirst({
      where: {
        name: cleanTargetClass,
        OR: [{ academicYearId: targetYearId }, { academicYearId: null }],
      },
    });
    if (!targetClassObj) {
      return res.status(400).json({
        error: `Kelas tujuan "${cleanTargetClass}" tidak ditemukan pada tahun pelajaran ${yearObj.year}.`,
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const targetStudents = await tx.student.findMany({
        where: { id: { in: numericIds } },
        include: {
          academicYears: {
            where: { academicYearId: targetYearId },
          },
        },
      });

      if (targetStudents.length === 0) {
        throw new Error('Siswa yang dipilih tidak ditemukan.');
      }

      for (const s of targetStudents) {
        const currentReg = s.academicYears?.[0];
        await tx.studentAcademicYear.upsert({
          where: {
            studentId_academicYearId: {
              studentId: s.id,
              academicYearId: targetYearId,
            },
          },
          update: {
            className: cleanTargetClass,
          },
          create: {
            studentId: s.id,
            academicYearId: targetYearId,
            className: cleanTargetClass,
            status: currentReg?.status || s.status || 'active',
          },
        });
      }

      // Sinkronkan Student.class hanya apabila tahun pelajaran yang diubah adalah tahun aktif
      if (!activeYear || activeYear.id === targetYearId) {
        await tx.student.updateMany({
          where: { id: { in: targetStudents.map(s => s.id) } },
          data: { class: cleanTargetClass },
        });
      }

      return {
        count: targetStudents.length,
        targetClassName: cleanTargetClass,
        academicYear: yearObj.year,
      };
    });

    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/students/:id
router.put('/:id', async (req, res) => {
  try {
    const studentId = Number(req.params.id);
    const existing = await prisma.student.findUnique({ where: { id: studentId } });
    if (!existing) return res.status(404).json({ error: 'Student not found' });

    const {
      nis, name, class: studentClass, gender,
      birthDate, parentEmail, status, academicYearId,
    } = req.body;

    const activeYear = await prisma.academicYear.findFirst({ where: { isActive: true } });
    const targetYearId = academicYearId ? Number(academicYearId) : (activeYear?.id || null);
    const isEditingActiveYear = !activeYear || !targetYearId || targetYearId === activeYear.id;

    const updateData = {
      ...(nis !== undefined ? { nis } : {}),
      ...(name !== undefined ? { name } : {}),
      ...(gender !== undefined ? { gender } : {}),
      ...(birthDate !== undefined ? { birthDate } : {}),
      ...(parentEmail !== undefined ? { parentEmail } : {}),
      ...(isEditingActiveYear && studentClass !== undefined ? { class: studentClass } : {}),
      ...(isEditingActiveYear && status !== undefined ? { status } : {}),
    };

    await prisma.student.update({
      where: { id: studentId },
      data: updateData,
    });

    if (targetYearId && (studentClass !== undefined || status !== undefined)) {
      const currentReg = await prisma.studentAcademicYear.findUnique({
        where: {
          studentId_academicYearId: {
            studentId,
            academicYearId: targetYearId,
          },
        },
      });
      await prisma.studentAcademicYear.upsert({
        where: {
          studentId_academicYearId: {
            studentId,
            academicYearId: targetYearId,
          },
        },
        update: {
          ...(studentClass !== undefined ? { className: studentClass } : {}),
          ...(status !== undefined ? { status } : {}),
        },
        create: {
          studentId,
          academicYearId: targetYearId,
          className: studentClass ?? currentReg?.className ?? existing.class,
          status: status ?? currentReg?.status ?? existing.status ?? 'active',
        },
      });
    }

    const fullStudent = await prisma.student.findUnique({
      where: { id: studentId },
      include: { academicYears: { include: { academicYear: { select: { id: true, year: true } } } } },
    });

    res.json(formatStudentForYear(fullStudent, targetYearId));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/students/bulk-delete — delete multiple students at once
router.post('/bulk-delete', async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'Expected non-empty array of ids' });
    }
    const numericIds = ids.map(Number).filter(n => !isNaN(n));
    const result = await prisma.student.deleteMany({ where: { id: { in: numericIds } } });
    res.json({ success: true, deletedCount: result.count });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/students/:id
router.delete('/:id', async (req, res) => {
  try {
    await prisma.student.delete({ where: { id: Number(req.params.id) } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
