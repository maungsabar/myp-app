// MYP Grade Boundaries (standard, max 32 = 4 criteria × 8)
export const gradeBoundaries = [
  { grade: 1, min: 0, max: 5, label: "Produces work of very limited quality." },
  { grade: 2, min: 6, max: 9, label: "Produces work of limited quality." },
  { grade: 3, min: 10, max: 14, label: "Produces work of an acceptable quality." },
  { grade: 4, min: 15, max: 18, label: "Produces good-quality work." },
  { grade: 5, min: 19, max: 23, label: "Produces generally high-quality work." },
  { grade: 6, min: 24, max: 27, label: "Produces high-quality, occasionally innovative work." },
  { grade: 7, min: 28, max: 32, label: "Produces high-quality, frequently innovative work." },
];

export const ALL_CRITERIA = ['A', 'B', 'C', 'D'];

export function getCriteriaKeys(count = 4) {
  return ALL_CRITERIA.slice(0, count);
}

export function calculateGrade(totalScore) {
  const b = gradeBoundaries.find(b => totalScore >= b.min && totalScore <= b.max);
  return b ? b.grade : null;
}

export function calculateGradeDynamic(totalScore, numCriteria = 4) {
  if (numCriteria === 4) return calculateGrade(totalScore);
  const maxScore = numCriteria * 8;
  const scale = maxScore / 32;
  const b = gradeBoundaries.find(b =>
    totalScore >= Math.round(b.min * scale) && totalScore <= Math.round(b.max * scale)
  );
  return b ? b.grade : null;
}

export function getLocalGrade(finalGrade) {
  const map = { 1: "E", 2: "D", 3: "C", 4: "B", 5: "B+", 6: "A", 7: "A+" };
  return map[finalGrade] || "-";
}

export function getScaledBoundaries(numCriteria = 4) {
  if (numCriteria === 4) return gradeBoundaries;
  const scale = (numCriteria * 8) / 32;
  return gradeBoundaries.map(b => ({
    ...b,
    min: Math.round(b.min * scale),
    max: Math.round(b.max * scale),
  }));
}

export function getCriteriaCount(subject, gradeLevel) {
  if (!subject) return 4;
  if (subject.criteriaConfig && gradeLevel != null) {
    const gl = typeof gradeLevel === 'string' ? parseInt(gradeLevel) : gradeLevel;
    if (subject.criteriaConfig[gl] != null) return subject.criteriaConfig[gl];
    return subject.criteriaConfig.default || 4;
  }
  if (subject.criteriaCount != null) return subject.criteriaCount;
  return 4;
}

export function parseJsonIntArray(raw) {
  if (raw == null) return null;
  let arr = raw;
  if (typeof arr === 'string') {
    try { arr = JSON.parse(arr); } catch { return null; }
  }
  if (!Array.isArray(arr) || arr.length === 0) return null;
  const nums = arr.map(Number).filter(n => !Number.isNaN(n));
  return nums.length > 0 ? nums : null;
}

export function isSubjectAvailableForGrade(subject, gradeLevel) {
  if (!subject || gradeLevel == null || gradeLevel === '') return true;
  const g = Number(gradeLevel);
  if (Number.isNaN(g)) return true;
  const grades = parseJsonIntArray(subject.availableGrades);
  if (!grades) return true;
  return grades.includes(g);
}

export function isSubjectAvailableForSemester(subject, semester) {
  if (!subject || semester == null || semester === '') return true;
  const s = Number(semester);
  if (Number.isNaN(s)) return true;
  const semesters = parseJsonIntArray(subject.availableSemesters);
  if (!semesters) return true;
  return semesters.includes(s);
}

export function isSubjectAvailable(subject, { gradeLevel = null, semester = null } = {}) {
  return isSubjectAvailableForGrade(subject, gradeLevel) && isSubjectAvailableForSemester(subject, semester);
}

const SEMESTER_INIT_KEY = 'subject_semesters_init_v1';
const SEMESTER_2_ONLY_SUBJECTS = new Set([
  'community project',
  'interdisciplinary learning (math+design)',
  'interdisciplinary',
]);

let semesterDefaultsReady = false;
let semesterInitPromise = null;

/**
 * One-time idempotent initializer:
 * 1. Safely ensures `availableSemesters` column exists in `subjects`.
 * 2. Sets `availableSemesters = [2]` once on existing Community Project & Interdisciplinary subjects
 *    without overwriting any future manual edits by Admin/Coordinator.
 */
export async function ensureSubjectSemesterDefaults(prisma) {
  if (semesterDefaultsReady) return;
  if (semesterInitPromise) return semesterInitPromise;

  semesterInitPromise = (async () => {
    try {
      const cols = await prisma.$queryRaw`
        SELECT COLUMN_NAME
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'subjects'
          AND COLUMN_NAME = 'availableSemesters'
      `;
      if (!Array.isArray(cols) || cols.length === 0) {
        await prisma.$executeRawUnsafe('ALTER TABLE `subjects` ADD COLUMN `availableSemesters` JSON NULL');
      }

      const flag = await prisma.appSetting.findUnique({ where: { key: SEMESTER_INIT_KEY } });
      if (!flag) {
        const rows = await prisma.$queryRaw`SELECT id, name, shortName, availableSemesters FROM subjects`;
        for (const sub of rows) {
          const nameNorm = (sub.name || '').trim().toLowerCase();
          const shortNorm = (sub.shortName || '').trim().toLowerCase();
          const isTarget = SEMESTER_2_ONLY_SUBJECTS.has(nameNorm) || SEMESTER_2_ONLY_SUBJECTS.has(shortNorm);
          if (isTarget && parseJsonIntArray(sub.availableSemesters) == null) {
            const semJson = JSON.stringify([2]);
            await prisma.$executeRaw`UPDATE subjects SET availableSemesters = CAST(${semJson} AS JSON) WHERE id = ${sub.id}`;
          }
        }
        await prisma.appSetting.upsert({
          where: { key: SEMESTER_INIT_KEY },
          update: { value: { initialized: true, updatedAt: new Date().toISOString() } },
          create: { key: SEMESTER_INIT_KEY, value: { initialized: true, updatedAt: new Date().toISOString() } },
        });
      }
      semesterDefaultsReady = true;
    } catch (err) {
      console.warn('[ensureSubjectSemesterDefaults]', err.message);
    } finally {
      semesterInitPromise = null;
    }
  })();

  return semesterInitPromise;
}

/**
 * Fetches subjects with `availableSemesters` guaranteed to be hydrated,
 * even if `@prisma/client` has not been regenerated yet after pull.
 */
export async function findSubjectsWithSemesters(prisma, findManyArgs = {}) {
  await ensureSubjectSemesterDefaults(prisma);
  const subjects = await prisma.subject.findMany(findManyArgs);
  if (subjects.length === 0 || 'availableSemesters' in subjects[0]) {
    return subjects.map(s => ({
      ...s,
      availableSemesters: parseJsonIntArray(s.availableSemesters),
    }));
  }

  const semRows = await prisma.$queryRaw`SELECT id, availableSemesters FROM subjects`;
  const semMap = new Map(semRows.map(r => [Number(r.id), parseJsonIntArray(r.availableSemesters)]));
  return subjects.map(s => ({
    ...s,
    availableSemesters: semMap.get(Number(s.id)) ?? null,
  }));
}

export async function persistSubjectAvailableSemesters(prisma, subjectId, availableSemesters) {
  const parsed = parseJsonIntArray(availableSemesters);
  if (!parsed) {
    await prisma.$executeRaw`UPDATE subjects SET availableSemesters = NULL WHERE id = ${Number(subjectId)}`;
    return null;
  }
  const semJson = JSON.stringify(parsed);
  await prisma.$executeRaw`UPDATE subjects SET availableSemesters = CAST(${semJson} AS JSON) WHERE id = ${Number(subjectId)}`;
  return parsed;
}
