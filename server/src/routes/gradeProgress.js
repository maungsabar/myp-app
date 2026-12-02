import { Router } from 'express';
import { prisma } from '../db.js';

const router = Router();

function isSubjectAvailableForLevel(subject, level) {
  if (!subject.availableGrades) return true;
  let av = subject.availableGrades;
  if (typeof av === 'string') {
    try { av = JSON.parse(av); } catch { return true; }
  }
  if (!Array.isArray(av) || av.length === 0) return true;
  return av.some(g => Number(g) === Number(level));
}

// GET /api/grade-progress?academicYearId=X&level=7&className=7A&semester=1
router.get('/', async (req, res) => {
  try {
    const { academicYearId, level, className, semester } = req.query;

    // 1. Resolve target academic year
    let targetYear = null;
    if (academicYearId) {
      targetYear = await prisma.academicYear.findUnique({ where: { id: Number(academicYearId) } });
    } else {
      targetYear = await prisma.academicYear.findFirst({ where: { isActive: true } });
    }
    if (!targetYear) {
      return res.json({ classes: [], year: null, semester: null });
    }

    const ayId = targetYear.id;
    const yearStr = targetYear.year || '';
    const targetSemester = semester ? Number(semester) : (targetYear.activeSemester || 1);

    // 2. Fetch classes, subjects, student registrations, grades (filtered by semester), and teaching assignments in parallel
    const classWhere = { academicYearId: ayId };
    if (level) classWhere.level = Number(level);
    if (className) classWhere.name = className;

    const [classes, subjects, studentRegistrations, allGrades, assignments] = await Promise.all([
      prisma.class.findMany({
        where: classWhere,
        include: { homeroomTeacher: true },
        orderBy: [{ level: 'asc' }, { name: 'asc' }],
      }),
      prisma.subject.findMany({ orderBy: { name: 'asc' } }),
      prisma.studentAcademicYear.findMany({
        where: { academicYearId: ayId, status: 'active' },
        include: { student: true },
      }),
      prisma.grade.findMany({
        where: {
          academicYear: yearStr,
          semester: targetSemester,
        },
      }),
      prisma.teachingAssignment.findMany({
        where: { academicYearId: ayId },
        include: { teacher: true },
      }),
    ]);

    // 3. Group active students by class name
    const studentsByClass = {};
    for (const say of studentRegistrations) {
      if (!say.student) continue;
      if (!studentsByClass[say.className]) studentsByClass[say.className] = [];
      studentsByClass[say.className].push(say.student);
    }

    // Lookup map for teacher assignment: `${className}::${subjectId}` -> teacher name
    const teacherMap = new Map();
    for (const a of assignments) {
      if (a.teacher?.name) {
        teacherMap.set(`${a.className}::${a.subjectId}`, a.teacher.name);
      }
    }

    // 4. Build class-level & per-subject progress
    const classProgress = classes.map(cls => {
      const classStudents = studentsByClass[cls.name] || [];
      const totalStudents = classStudents.length;
      const studentIdSet = new Set(classStudents.map(s => s.id));

      const classSubjects = subjects.filter(sub => isSubjectAvailableForLevel(sub, cls.level));
      const totalSubjects = classSubjects.length;
      const classSubjectIdSet = new Set(classSubjects.map(s => s.id));

      const classGrades = totalStudents > 0 && totalSubjects > 0
        ? allGrades.filter(g => studentIdSet.has(g.studentId) && classSubjectIdSet.has(g.subjectId))
        : [];

      const subjectProgress = classSubjects.map(sub => {
        const gradedStudents = totalStudents > 0
          ? classGrades.filter(g => g.subjectId === sub.id).length
          : 0;
        const subPercent = totalStudents > 0
          ? Math.min(100, Math.round((gradedStudents / totalStudents) * 100))
          : 0;

        return {
          subjectId: sub.id,
          subjectName: sub.shortName,
          teacherName: teacherMap.get(`${cls.name}::${sub.id}`) || '-',
          gradedStudents,
          totalStudents,
          progressPercent: subPercent,
        };
      });

      const gradedCount = subjectProgress.reduce((sum, sp) => sum + sp.gradedStudents, 0);
      const totalPossible = totalStudents * totalSubjects;
      const progressPercent = totalPossible > 0
        ? Math.min(100, Math.round((gradedCount / totalPossible) * 100))
        : 0;

      return {
        className: cls.name,
        level: cls.level,
        homeroomTeacher: cls.homeroomTeacher?.name || '-',
        totalStudents,
        totalSubjects,
        gradedCount,
        totalPossible,
        progressPercent,
        subjects: subjectProgress,
      };
    });

    res.json({ classes: classProgress, year: yearStr, semester: targetSemester });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
