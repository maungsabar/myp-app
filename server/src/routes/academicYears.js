import { Router } from 'express';
import { prisma } from '../db.js';

const router = Router();

router.get('/', async (req, res) => {
  try {
    const years = await prisma.academicYear.findMany({ orderBy: { year: 'desc' } });
    res.json(years);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const year = await prisma.academicYear.findUnique({ where: { id: Number(req.params.id) } });
    if (!year) return res.status(404).json({ error: 'Academic year not found' });
    res.json(year);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const year = await prisma.academicYear.create({ data: req.body });
    res.status(201).json(year);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const year = await prisma.academicYear.update({
      where: { id: Number(req.params.id) },
      data: req.body,
    });
    res.json(year);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/academic-years/:id/set-active — set this year as active, deactivate others, and sync student/teacher active records
router.put('/:id/set-active', async (req, res) => {
  try {
    const id = Number(req.params.id);
    await prisma.academicYear.updateMany({ data: { isActive: false } });
    const year = await prisma.academicYear.update({
      where: { id },
      data: { isActive: true },
    });

    // 1. Sinkronkan Student.class & Student.status agar mengikuti registrasi pada tahun aktif baru
    const registrations = await prisma.studentAcademicYear.findMany({
      where: { academicYearId: id },
    });

    const groupedByClassAndStatus = {};
    for (const reg of registrations) {
      const key = `${reg.className}|||${reg.status || 'active'}`;
      if (!groupedByClassAndStatus[key]) {
        groupedByClassAndStatus[key] = {
          className: reg.className,
          status: reg.status || 'active',
          studentIds: [],
        };
      }
      groupedByClassAndStatus[key].studentIds.push(reg.studentId);
    }

    for (const group of Object.values(groupedByClassAndStatus)) {
      await prisma.student.updateMany({
        where: { id: { in: group.studentIds } },
        data: { class: group.className, status: group.status },
      });
    }

    // Tandai alumni yang tidak terdaftar di tahun aktif baru sebagai inactive di tabel students
    const registeredIds = new Set(registrations.map(r => r.studentId));
    const alumniRecords = await prisma.alumni.findMany({ select: { nis: true } });
    if (alumniRecords.length > 0) {
      await prisma.student.updateMany({
        where: {
          nis: { in: alumniRecords.map(a => a.nis) },
          ...(registeredIds.size > 0 ? { id: { notIn: Array.from(registeredIds) } } : {}),
        },
        data: { status: 'inactive' },
      });
    }

    // 2. Sinkronkan Teacher.homeroom agar mengikuti Class.homeroomTeacherId di tahun aktif baru
    const yearClasses = await prisma.class.findMany({
      where: { academicYearId: id },
    });
    await prisma.teacher.updateMany({
      where: { role: 'homeroom' },
      data: { homeroom: null },
    });
    for (const cls of yearClasses) {
      if (cls.homeroomTeacherId) {
        await prisma.teacher.updateMany({
          where: { id: cls.homeroomTeacherId },
          data: { homeroom: cls.name },
        });
      }
    }

    res.json(year);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const year = await prisma.academicYear.findUnique({ where: { id: Number(req.params.id) } });
    if (year?.isActive) return res.status(400).json({ error: 'Cannot delete the active academic year' });
    await prisma.academicYear.delete({ where: { id: Number(req.params.id) } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
