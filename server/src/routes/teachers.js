import { Router } from 'express';
import crypto from 'crypto';
import { prisma } from '../db.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
const DEFAULT_PASSWORDS = {
  admin: 'adminmilbos',
  coordinator: 'adminmilbos',
  homeroom: 'gurumilbos',
  subject: 'gurumilbos',
};

// Generate username from full email, fallback to name if no email
function generateUsername(teacher) {
  if (teacher.email) {
    return teacher.email.toLowerCase().trim();
  }
  return teacher.name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, '.')
    .substring(0, 50);
}

// Auto-create user account for a teacher
async function createTeacherUser(teacher) {
  try {
    const username = generateUsername(teacher);
    // Check if username already exists
    const existing = await prisma.user.findUnique({ where: { username } });
    if (existing) return; // User already exists, skip
    const role = teacher.role || 'subject';
    await prisma.user.create({
      data: {
        username,
        name: teacher.name,
        role,
        email: teacher.email || null,
        password: DEFAULT_PASSWORDS[role] || 'gurumilbos',
        isDefaultPassword: true,
      },
    });
  } catch (err) {
    console.warn('Failed to auto-create teacher user:', err.message);
  }
}

// Sync Teacher.homeroom <-> Class.homeroomTeacherId for the target/active academic year
async function syncTeacherHomeroomClass(teacher, academicYearId = null) {
  let ayId = academicYearId ? Number(academicYearId) : null;
  if (!ayId) {
    const activeYear = await prisma.academicYear.findFirst({ where: { isActive: true } });
    ayId = activeYear?.id || null;
  }

  // 1. Lepaskan guru ini dari kelas lain di tahun ajaran tersebut
  const clearWhere = {
    homeroomTeacherId: teacher.id,
    ...(ayId ? { academicYearId: ayId } : {}),
  };
  if (teacher.role === 'homeroom' && teacher.homeroom) {
    clearWhere.NOT = { name: teacher.homeroom };
  }
  await prisma.class.updateMany({
    where: clearWhere,
    data: { homeroomTeacherId: null },
  });

  // 2. Jika role wali kelas dan memilih kelas, tautkan ke tabel classes
  if (teacher.role === 'homeroom' && teacher.homeroom) {
    const targetClass = await prisma.class.findFirst({
      where: {
        name: teacher.homeroom,
        ...(ayId ? { academicYearId: ayId } : {}),
      },
    });

    // Kosongkan atribut homeroom pada guru lain yang sebelumnya memegang nama kelas yang sama
    await prisma.teacher.updateMany({
      where: {
        id: { not: teacher.id },
        homeroom: teacher.homeroom,
      },
      data: { homeroom: null },
    });

    if (targetClass && targetClass.homeroomTeacherId !== teacher.id) {
      await prisma.class.update({
        where: { id: targetClass.id },
        data: { homeroomTeacherId: teacher.id },
      });
    }
  }
}

router.get('/', async (req, res) => {
  try {
    const { role, search, academicYearId } = req.query;
    const where = {};
    if (role) where.role = role;
    if (search) {
      where.OR = [
        { name: { contains: search } },
        { nip: { contains: search } },
      ];
    }

    let ayId = academicYearId ? Number(academicYearId) : null;
    if (!ayId) {
      const activeYear = await prisma.academicYear.findFirst({ where: { isActive: true } });
      ayId = activeYear?.id || null;
    }

    const teachers = await prisma.teacher.findMany({
      where,
      include: {
        homeroomClasses: ayId ? { where: { academicYearId: ayId } } : true,
      },
      orderBy: { name: 'asc' },
    });

    const formatted = teachers.map(({ homeroomClasses, ...t }) => ({
      ...t,
      homeroom: t.role === 'homeroom'
        ? (homeroomClasses?.[0]?.name || t.homeroom || null)
        : null,
    }));

    res.json(formatted);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/teachers/me — get teacher record for current logged-in user
// Juga mencari kelas wali kelas dari tabel classes (homeroomTeacherId)
// agar field `homeroom` selalu akurat walau Teacher.homeroom tidak di-update manual.
router.get('/me', async (req, res) => {
  try {
    if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
    const teacher = await prisma.teacher.findFirst({ where: { name: req.user.name } });
    if (!teacher) return res.status(404).json({ error: 'Teacher record not found for this user' });

    // Cari kelas wali: cek tabel classes.homeroomTeacherId (sumber kebenaran dari admin)
    // Prioritaskan kelas dari tahun ajaran aktif
    const activeYear = await prisma.academicYear.findFirst({ where: { isActive: true } });
    const homeroomClass = await prisma.class.findFirst({
      where: {
        homeroomTeacherId: teacher.id,
        ...(activeYear ? { academicYearId: activeYear.id } : {}),
      },
    });

    // Inject homeroom dari Class jika ditemukan, fallback ke teacher.homeroom
    const homeroom = homeroomClass?.name || teacher.homeroom || null;

    res.json({ ...teacher, homeroom });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


router.get('/:id', async (req, res) => {
  try {
    const teacher = await prisma.teacher.findUnique({ where: { id: Number(req.params.id) } });
    if (!teacher) return res.status(404).json({ error: 'Teacher not found' });
    res.json(teacher);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { nip, name, role = 'subject', subject = null, homeroom = null, email = null, academicYearId } = req.body;
    const normalizedHomeroom = role === 'homeroom' && homeroom ? String(homeroom).trim() : null;

    const teacher = await prisma.teacher.create({
      data: {
        nip,
        name,
        role,
        subject,
        homeroom: normalizedHomeroom,
        email,
      },
    });
    await syncTeacherHomeroomClass(teacher, academicYearId);
    await createTeacherUser(teacher);
    res.status(201).json(teacher);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/bulk', async (req, res) => {
  try {
    const { teachers } = req.body;
    if (!Array.isArray(teachers)) return res.status(400).json({ error: 'Expected array' });
    const sanitized = teachers.map(t => ({
      nip: t.nip,
      name: t.name,
      role: t.role || 'subject',
      subject: t.subject || null,
      homeroom: t.role === 'homeroom' && t.homeroom ? String(t.homeroom).trim() : null,
      email: t.email || null,
    }));
    const created = await prisma.teacher.createMany({ data: sanitized, skipDuplicates: true });
    // Auto-create user accounts & sync homeroom for imported teachers
    const allTeachers = await prisma.teacher.findMany({
      where: { nip: { in: sanitized.map(t => t.nip) } },
    });
    for (const t of allTeachers) {
      await createTeacherUser(t);
      if (t.role === 'homeroom' && t.homeroom) {
        await syncTeacherHomeroomClass(t);
      }
    }
    res.status(201).json({ count: created.count });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const teacherId = Number(req.params.id);
    const existing = await prisma.teacher.findUnique({ where: { id: teacherId } });
    if (!existing) return res.status(404).json({ error: 'Teacher not found' });

    const { nip, name, role, subject, homeroom, email, academicYearId } = req.body;
    const nextRole = role ?? existing.role;
    const nextHomeroom = nextRole === 'homeroom'
      ? (homeroom !== undefined ? (homeroom ? String(homeroom).trim() : null) : existing.homeroom)
      : null;

    const updateData = {
      ...(nip !== undefined ? { nip } : {}),
      ...(name !== undefined ? { name } : {}),
      ...(role !== undefined ? { role: nextRole } : {}),
      ...(subject !== undefined ? { subject } : {}),
      homeroom: nextHomeroom,
      ...(email !== undefined ? { email } : {}),
    };

    const teacher = await prisma.teacher.update({
      where: { id: teacherId },
      data: updateData,
    });

    await syncTeacherHomeroomClass(teacher, academicYearId);

    // Auto-sync: update corresponding user's role if teacher role changed
    if (req.body.role) {
      const user = await prisma.user.findFirst({ where: { name: teacher.name } });
      if (user && user.role !== req.body.role) {
        await prisma.user.update({
          where: { id: user.id },
          data: { role: req.body.role },
        });
      }
    }

    res.json(teacher);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/teachers/bulk-delete — delete multiple teachers at once
router.post('/bulk-delete', async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'Expected non-empty array of ids' });
    }
    const numericIds = ids.map(Number).filter(n => !isNaN(n));
    const result = await prisma.teacher.deleteMany({ where: { id: { in: numericIds } } });
    res.json({ success: true, deletedCount: result.count });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    await prisma.teacher.delete({ where: { id: Number(req.params.id) } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
