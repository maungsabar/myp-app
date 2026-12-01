import { Router } from 'express';
import { prisma } from '../db.js';

const router = Router();

// GET /api/classes?level=X&academicYearId=Y
router.get('/', async (req, res) => {
  try {
    const { level, academicYearId } = req.query;
    const where = {};
    if (level) where.level = Number(level);

    // Filter by academicYearId (default: active year)
    if (academicYearId) {
      where.academicYearId = Number(academicYearId);
    } else {
      const activeYear = await prisma.academicYear.findFirst({ where: { isActive: true } });
      if (activeYear) where.academicYearId = activeYear.id;
    }

    const classes = await prisma.class.findMany({
      where,
      include: { homeroomTeacher: true, academicYear: true },
      orderBy: { name: 'asc' },
    });
    res.json(classes);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const cls = await prisma.class.findUnique({
      where: { id: Number(req.params.id) },
      include: { homeroomTeacher: true, academicYear: true },
    });
    if (!cls) return res.status(404).json({ error: 'Class not found' });
    res.json(cls);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/classes — create class (auto-assigns to active year if no academicYearId provided)
router.post('/', async (req, res) => {
  try {
    const { name, level, suffix, homeroomTeacherId = null, capacity = 30, academicYearId } = req.body;
    const activeYear = await prisma.academicYear.findFirst({ where: { isActive: true } });
    const targetYearId = academicYearId ? Number(academicYearId) : (activeYear?.id || null);
    const parsedHomeroomId = homeroomTeacherId ? Number(homeroomTeacherId) : null;

    // Jika wali kelas dipilih, pastikan tidak memegang kelas lain di tahun ajaran yang sama
    if (parsedHomeroomId && targetYearId) {
      const prevClasses = await prisma.class.findMany({
        where: { academicYearId: targetYearId, homeroomTeacherId: parsedHomeroomId },
      });
      if (prevClasses.length > 0) {
        await prisma.class.updateMany({
          where: { academicYearId: targetYearId, homeroomTeacherId: parsedHomeroomId },
          data: { homeroomTeacherId: null },
        });
      }
    }

    const cls = await prisma.class.create({
      data: {
        name,
        level: Number(level),
        suffix,
        homeroomTeacherId: parsedHomeroomId,
        capacity: Number(capacity) || 30,
        academicYearId: targetYearId,
      },
      include: { homeroomTeacher: true, academicYear: true },
    });

    // Sinkronkan Teacher.homeroom jika berada di tahun ajaran aktif
    if (!activeYear || !targetYearId || targetYearId === activeYear.id) {
      if (parsedHomeroomId) {
        await prisma.teacher.updateMany({
          where: { id: { not: parsedHomeroomId }, homeroom: cls.name },
          data: { homeroom: null },
        });
        await prisma.teacher.update({
          where: { id: parsedHomeroomId },
          data: { homeroom: cls.name },
        });
      }
    }

    res.status(201).json(cls);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const classId = Number(req.params.id);
    const existing = await prisma.class.findUnique({ where: { id: classId } });
    if (!existing) return res.status(404).json({ error: 'Class not found' });

    const { name, level, suffix, homeroomTeacherId, capacity, academicYearId } = req.body;
    const nextHomeroomId = homeroomTeacherId !== undefined
      ? (homeroomTeacherId ? Number(homeroomTeacherId) : null)
      : existing.homeroomTeacherId;
    const nextYearId = academicYearId !== undefined
      ? (academicYearId ? Number(academicYearId) : null)
      : existing.academicYearId;

    // Jika wali kelas dipilih, lepaskan dari kelas lain pada tahun ajaran yang sama
    if (nextHomeroomId && nextYearId) {
      await prisma.class.updateMany({
        where: {
          id: { not: classId },
          academicYearId: nextYearId,
          homeroomTeacherId: nextHomeroomId,
        },
        data: { homeroomTeacherId: null },
      });
    }

    const cls = await prisma.class.update({
      where: { id: classId },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(level !== undefined ? { level: Number(level) } : {}),
        ...(suffix !== undefined ? { suffix } : {}),
        ...(homeroomTeacherId !== undefined ? { homeroomTeacherId: nextHomeroomId } : {}),
        ...(capacity !== undefined ? { capacity: Number(capacity) } : {}),
        ...(academicYearId !== undefined ? { academicYearId: nextYearId } : {}),
      },
      include: { homeroomTeacher: true, academicYear: true },
    });

    // Sinkronkan Teacher.homeroom jika berada di tahun ajaran aktif
    const activeYear = await prisma.academicYear.findFirst({ where: { isActive: true } });
    if (!activeYear || !cls.academicYearId || cls.academicYearId === activeYear.id) {
      if (existing.homeroomTeacherId && existing.homeroomTeacherId !== cls.homeroomTeacherId) {
        await prisma.teacher.updateMany({
          where: { id: existing.homeroomTeacherId, homeroom: existing.name },
          data: { homeroom: null },
        });
      }
      if (cls.homeroomTeacherId) {
        await prisma.teacher.updateMany({
          where: { id: { not: cls.homeroomTeacherId }, homeroom: cls.name },
          data: { homeroom: null },
        });
        await prisma.teacher.update({
          where: { id: cls.homeroomTeacherId },
          data: { homeroom: cls.name },
        });
      } else {
        await prisma.teacher.updateMany({
          where: { homeroom: { in: [existing.name, cls.name] } },
          data: { homeroom: null },
        });
      }
    }

    res.json(cls);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const classId = Number(req.params.id);
    const existing = await prisma.class.findUnique({ where: { id: classId } });
    await prisma.class.delete({ where: { id: classId } });

    if (existing) {
      const activeYear = await prisma.academicYear.findFirst({ where: { isActive: true } });
      if (!activeYear || !existing.academicYearId || existing.academicYearId === activeYear.id) {
        await prisma.teacher.updateMany({
          where: { homeroom: existing.name },
          data: { homeroom: null },
        });
      }
    }

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
