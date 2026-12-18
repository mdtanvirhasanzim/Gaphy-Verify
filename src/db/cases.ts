import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { users, verificationCases } from './schema.ts';

export async function getOrCreateUser(uid: string, email: string) {
  try {
    const result = await db
      .insert(users)
      .values({ uid, email })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function listCasesForUser(uid: string) {
  try {
    return await db
      .select({
        id: verificationCases.id,
        title: verificationCases.title,
        verdict: verificationCases.verdict,
        calibratedScore: verificationCases.calibratedScore,
        cvDistance: verificationCases.cvDistance,
        thresholdUsed: verificationCases.thresholdUsed,
        trainingConsent: verificationCases.trainingConsent,
        hasImages: verificationCases.imageADataUrl,
        reportJson: verificationCases.reportJson,
        createdAt: verificationCases.createdAt,
      })
      .from(verificationCases)
      .innerJoin(users, eq(verificationCases.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(verificationCases.createdAt));
  } catch (error) {
    console.error('Database listCasesForUser failed:', error);
    throw new Error('Failed to load verification cases.', { cause: error });
  }
}

export async function getCaseByIdForUser(uid: string, caseId: number) {
  try {
    const rows = await db
      .select({
        id: verificationCases.id,
        title: verificationCases.title,
        verdict: verificationCases.verdict,
        calibratedScore: verificationCases.calibratedScore,
        cvDistance: verificationCases.cvDistance,
        thresholdUsed: verificationCases.thresholdUsed,
        trainingConsent: verificationCases.trainingConsent,
        imageADataUrl: verificationCases.imageADataUrl,
        imageBDataUrl: verificationCases.imageBDataUrl,
        reportJson: verificationCases.reportJson,
        createdAt: verificationCases.createdAt,
      })
      .from(verificationCases)
      .innerJoin(users, eq(verificationCases.userId, users.id))
      .where(and(eq(users.uid, uid), eq(verificationCases.id, caseId)))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database getCaseByIdForUser failed:', error);
    throw new Error('Failed to load verification case.', { cause: error });
  }
}

export async function createCaseForUser(
  uid: string,
  email: string,
  payload: {
    title: string;
    verdict: string;
    calibratedScore: number;
    cvDistance: number;
    thresholdUsed: number;
    trainingConsent: boolean;
    imageADataUrl: string | null;
    imageBDataUrl: string | null;
    reportJson: string;
  },
) {
  try {
    const user = await getOrCreateUser(uid, email);
    const inserted = await db
      .insert(verificationCases)
      .values({
        userId: user.id,
        title: payload.title,
        verdict: payload.verdict,
        calibratedScore: payload.calibratedScore,
        cvDistance: payload.cvDistance,
        thresholdUsed: payload.thresholdUsed,
        trainingConsent: payload.trainingConsent,
        imageADataUrl: payload.imageADataUrl,
        imageBDataUrl: payload.imageBDataUrl,
        reportJson: payload.reportJson,
      })
      .returning({
        id: verificationCases.id,
        title: verificationCases.title,
        verdict: verificationCases.verdict,
        calibratedScore: verificationCases.calibratedScore,
        createdAt: verificationCases.createdAt,
      });
    return inserted[0];
  } catch (error) {
    console.error('Database createCaseForUser failed:', error);
    throw new Error('Failed to save verification case.', { cause: error });
  }
}

export async function scrubCaseImagesForUser(uid: string, caseId: number): Promise<boolean> {
  try {
    const userRows = await db.select({ id: users.id }).from(users).where(eq(users.uid, uid)).limit(1);
    if (!userRows[0]) return false;
    const updated = await db
      .update(verificationCases)
      .set({ imageADataUrl: null, imageBDataUrl: null })
      .where(and(eq(verificationCases.id, caseId), eq(verificationCases.userId, userRows[0].id)))
      .returning({ id: verificationCases.id });
    return updated.length > 0;
  } catch (error) {
    console.error('Database scrubCaseImagesForUser failed:', error);
    throw new Error('Failed to purge uploaded images.', { cause: error });
  }
}

export async function deleteCaseForUser(uid: string, caseId: number): Promise<boolean> {
  try {
    const userRows = await db.select({ id: users.id }).from(users).where(eq(users.uid, uid)).limit(1);
    if (!userRows[0]) return false;
    const deleted = await db
      .delete(verificationCases)
      .where(and(eq(verificationCases.id, caseId), eq(verificationCases.userId, userRows[0].id)))
      .returning({ id: verificationCases.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database deleteCaseForUser failed:', error);
    throw new Error('Failed to delete verification case.', { cause: error });
  }
}
