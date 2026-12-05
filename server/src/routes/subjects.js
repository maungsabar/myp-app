import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import {
  ensureSubjectSemesterDefaults,
  findSubjectsWithSemesters,
  persistSubjectAvailableSemesters,
  parseJsonIntArray,
} from '../utils/gradeHelpers.js';

const router = Router();

function toNullableJson(val) {
  return val === null ? Prisma.DbNull : val;
}

function buildSubjectPayload(body = {}) {
  const data = {};
  if (body.name !== undefined) data.name = String(body.name).trim();
  if (body.category !== undefined) data.category = String(body.category).trim();
  if (body.shortName !== undefined) data.shortName = String(body.shortName).trim();
  if (body.criteriaConfig !== undefined) data.criteriaConfig = toNullableJson(body.criteriaConfig);
  if (body.availableGrades !== undefined) data.availableGrades = toNullableJson(body.availableGrades);
  return data;
}

router.get('/', async (req, res) => {
  try {
    const subjects = await findSubjectsWithSemesters(prisma, { orderBy: { name: 'asc' } });
    res.json(subjects);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const list = await findSubjectsWithSemesters(prisma, { where: { id } });
    if (list.length === 0) return res.status(404).json({ error: 'Subject not found' });
    res.json(list[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  try {
    await ensureSubjectSemesterDefaults(prisma);
    const created = await prisma.subject.create({ data: buildSubjectPayload(req.body) });
    const availableSemesters = req.body?.availableSemesters !== undefined
      ? await persistSubjectAvailableSemesters(prisma, created.id, req.body.availableSemesters)
      : null;
    res.status(201).json({ ...created, availableSemesters });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    await ensureSubjectSemesterDefaults(prisma);
    const id = Number(req.params.id);
    const updated = await prisma.subject.update({
      where: { id },
      data: buildSubjectPayload(req.body),
    });
    let availableSemesters;
    if (req.body?.availableSemesters !== undefined) {
      availableSemesters = await persistSubjectAvailableSemesters(prisma, id, req.body.availableSemesters);
    } else if ('availableSemesters' in updated) {
      availableSemesters = parseJsonIntArray(updated.availableSemesters);
    } else {
      const rows = await prisma.$queryRaw`SELECT availableSemesters FROM subjects WHERE id = ${id}`;
      availableSemesters = rows[0] ? parseJsonIntArray(rows[0].availableSemesters) : null;
    }
    res.json({ ...updated, availableSemesters });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    await prisma.subject.delete({ where: { id: Number(req.params.id) } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
