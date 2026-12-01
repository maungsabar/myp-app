import { Router } from 'express';
import crypto from 'crypto';
import { prisma } from '../db.js';
import { authenticate, generateToken } from '../middleware/auth.js';

const router = Router();

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username dan password wajib diisi.' });
    }

    const user = await prisma.user.findUnique({ where: { username } });
    if (!user) {
      return res.status(401).json({ error: 'Username atau password salah.' });
    }

    // Verify password
    let passwordValid = false;
    if (user.isDefaultPassword) {
      // Default passwords are stored as plain text
      passwordValid = (password === user.password);
    } else {
      // Changed passwords are SHA-256 hashed
      const hashed = crypto.createHash('sha256').update(password).digest('hex');
      passwordValid = (hashed === user.password);
    }

    if (!passwordValid) {
      return res.status(401).json({ error: 'Username atau password salah.' });
    }

    // Update last login
    const today = new Date().toISOString().split('T')[0];
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLogin: today },
    });

    // Generate token
    const token = generateToken(user);

    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
        email: user.email,
        isDefaultPassword: user.isDefaultPassword,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/auth/me — get current user from token
router.get('/me', authenticate, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true, username: true, name: true, role: true,
        email: true, lastLogin: true, isDefaultPassword: true,
      },
    });
    if (!user) return res.status(404).json({ error: 'User tidak ditemukan.' });
    res.json(user);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/auth/profile — get full profile of logged-in user (including linked teacher/student record)
router.get('/profile', authenticate, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true, username: true, name: true, role: true,
        email: true, lastLogin: true, isDefaultPassword: true,
      },
    });
    if (!user) return res.status(404).json({ error: 'User tidak ditemukan.' });

    let teacherData = null;
    let studentData = null;

    if (user.role !== 'student') {
      let teacher = await prisma.teacher.findFirst({ where: { name: user.name } });
      if (!teacher && user.email) {
        teacher = await prisma.teacher.findFirst({ where: { email: user.email } });
      }
      if (teacher) {
        const activeYear = await prisma.academicYear.findFirst({ where: { isActive: true } });
        const homeroomClass = await prisma.class.findFirst({
          where: {
            homeroomTeacherId: teacher.id,
            ...(activeYear ? { academicYearId: activeYear.id } : {}),
          },
        });
        teacherData = {
          ...teacher,
          homeroom: teacher.role === 'homeroom'
            ? (homeroomClass?.name || teacher.homeroom || null)
            : null,
        };
      }
    } else {
      studentData = await prisma.student.findFirst({ where: { nis: user.username } })
        || await prisma.student.findFirst({ where: { name: user.name } });
    }

    res.json({ user, teacher: teacherData, student: studentData });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/auth/profile — update own profile and sync linked teacher/student record + refresh JWT
router.put('/profile', authenticate, async (req, res) => {
  try {
    const existingUser = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!existingUser) return res.status(404).json({ error: 'User tidak ditemukan.' });

    const { name, username, email, nip, gender, birthDate } = req.body;
    const cleanName = String(name ?? existingUser.name).trim();
    const cleanUsername = String(username ?? existingUser.username).trim();
    const cleanEmail = email !== undefined ? (String(email).trim() || null) : existingUser.email;

    if (!cleanName) {
      return res.status(400).json({ error: 'Nama lengkap wajib diisi.' });
    }
    if (!cleanUsername) {
      return res.status(400).json({ error: 'Username wajib diisi.' });
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Format email tidak valid.' });
    }

    // Check username uniqueness
    if (cleanUsername !== existingUser.username) {
      const duplicateUser = await prisma.user.findFirst({
        where: { username: cleanUsername, id: { not: existingUser.id } },
      });
      if (duplicateUser) {
        return res.status(400).json({ error: 'Username sudah digunakan oleh pengguna lain.' });
      }
    }

    // Locate linked teacher or student before updating name/username
    let existingTeacher = null;
    let existingStudent = null;

    if (existingUser.role !== 'student') {
      existingTeacher = await prisma.teacher.findFirst({ where: { name: existingUser.name } });
      if (!existingTeacher && existingUser.email) {
        existingTeacher = await prisma.teacher.findFirst({ where: { email: existingUser.email } });
      }

      if (existingTeacher && nip !== undefined) {
        const cleanNip = String(nip).trim();
        if (!cleanNip) {
          return res.status(400).json({ error: 'NIP wajib diisi.' });
        }
        if (cleanNip !== existingTeacher.nip) {
          const duplicateNip = await prisma.teacher.findFirst({
            where: { nip: cleanNip, id: { not: existingTeacher.id } },
          });
          if (duplicateNip) {
            return res.status(400).json({ error: 'NIP sudah terdaftar pada guru lain.' });
          }
        }
      }
    } else {
      existingStudent = await prisma.student.findFirst({ where: { nis: existingUser.username } })
        || await prisma.student.findFirst({ where: { name: existingUser.name } });
    }

    // Execute atomic update across users + teachers / students + homeroom_comments
    const result = await prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: existingUser.id },
        data: {
          name: cleanName,
          username: cleanUsername,
          email: cleanEmail,
        },
        select: {
          id: true, username: true, name: true, role: true,
          email: true, lastLogin: true, isDefaultPassword: true,
        },
      });

      let updatedTeacher = null;
      let updatedStudent = null;

      if (existingTeacher) {
        updatedTeacher = await tx.teacher.update({
          where: { id: existingTeacher.id },
          data: {
            name: cleanName,
            email: cleanEmail,
            ...(nip !== undefined ? { nip: String(nip).trim() } : {}),
          },
        });

        if (existingUser.name !== cleanName) {
          await tx.homeroomComment.updateMany({
            where: { teacherName: existingUser.name },
            data: { teacherName: cleanName },
          });
        }
      }

      if (existingStudent) {
        updatedStudent = await tx.student.update({
          where: { id: existingStudent.id },
          data: {
            name: cleanName,
            parentEmail: cleanEmail,
            ...(gender && ['L', 'P'].includes(gender) ? { gender } : {}),
            ...(birthDate !== undefined ? { birthDate: birthDate || null } : {}),
          },
        });
      }

      return { updatedUser, updatedTeacher, updatedStudent };
    });

    // Attach active homeroom class name if teacher
    let teacherResponse = result.updatedTeacher;
    if (teacherResponse) {
      const activeYear = await prisma.academicYear.findFirst({ where: { isActive: true } });
      const homeroomClass = await prisma.class.findFirst({
        where: {
          homeroomTeacherId: teacherResponse.id,
          ...(activeYear ? { academicYearId: activeYear.id } : {}),
        },
      });
      teacherResponse = {
        ...teacherResponse,
        homeroom: teacherResponse.role === 'homeroom'
          ? (homeroomClass?.name || teacherResponse.homeroom || null)
          : null,
      };
    }

    // Issue updated JWT token with new name & username
    const token = generateToken(result.updatedUser);

    res.json({
      token,
      user: result.updatedUser,
      teacher: teacherResponse,
      student: result.updatedStudent,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/change-password
router.post('/change-password', authenticate, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
    }

    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user) return res.status(404).json({ error: 'User tidak ditemukan.' });

    // Verify current password
    let currentValid = false;
    if (user.isDefaultPassword) {
      currentValid = (currentPassword === user.password);
    } else {
      const hashed = crypto.createHash('sha256').update(currentPassword).digest('hex');
      currentValid = (hashed === user.password);
    }

    if (!currentValid) {
      return res.status(401).json({ error: 'Password saat ini salah.' });
    }

    // Hash new password and save
    const hashedNew = crypto.createHash('sha256').update(newPassword).digest('hex');
    await prisma.user.update({
      where: { id: user.id },
      data: { password: hashedNew, isDefaultPassword: false },
    });

    res.json({ success: true, message: 'Password berhasil diubah.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
