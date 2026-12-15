import * as admin from 'firebase-admin';
import { onDocumentCreated, onDocumentDeleted } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

admin.initializeApp();

const db = admin.firestore();
const bucket = admin.storage().bucket();

const FREE_PLAN_FILE_LIMIT = 5;

function quotaRefFor(uid: string) {
  return db.doc(`users/${uid}/meta/fileQuota`);
}

function filesColFor(uid: string) {
  return db.collection(`users/${uid}/files`);
}

/**
 * Triggered whenever a file metadata doc is created under users/{uid}/files/{fileId}.
 * Runs an Admin SDK transaction against the authoritative file count:
 * - If the user already has more than 5 files (e.g., concurrent uploads or bypassed client),
 *   deletes the excess document and its backing Storage object, and clamps fileQuota to 5.
 * - Otherwise keeps users/{uid}/meta/fileQuota synchronized with the exact server count.
 */
export const enforceFreePlanFileLimit = onDocumentCreated(
  'users/{uid}/files/{fileId}',
  async (event) => {
    const { uid, fileId } = event.params;
    const snap = event.data;
    if (!snap) return;

    const createdData = snap.data() as { storagePath?: string } | undefined;
    let shouldDeleteStorage = false;

    await db.runTransaction(async (tx) => {
      const filesSnap = await tx.get(filesColFor(uid));
      const totalCount = filesSnap.size;
      const quotaRef = quotaRefFor(uid);

      if (totalCount > FREE_PLAN_FILE_LIMIT) {
        tx.delete(snap.ref);
        shouldDeleteStorage = true;
        tx.set(
          quotaRef,
          {
            fileCount: Math.max(0, Math.min(FREE_PLAN_FILE_LIMIT, totalCount - 1)),
            plan: 'free',
            limit: FREE_PLAN_FILE_LIMIT,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      } else {
        tx.set(
          quotaRef,
          {
            fileCount: totalCount,
            plan: 'free',
            limit: FREE_PLAN_FILE_LIMIT,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      }
    });

    if (shouldDeleteStorage && createdData?.storagePath) {
      try {
        await bucket.file(createdData.storagePath).delete({ ignoreNotFound: true });
      } catch (err) {
        console.error(`Failed deleting excess Storage object for ${uid}/${fileId}:`, err);
      }
    }
  },
);

/**
 * Triggered whenever a file metadata doc is deleted under users/{uid}/files/{fileId}.
 * Keeps users/{uid}/meta/fileQuota strictly synchronized with the true document count.
 */
export const syncFileQuotaOnDelete = onDocumentDeleted(
  'users/{uid}/files/{fileId}',
  async (event) => {
    const { uid } = event.params;
    await db.runTransaction(async (tx) => {
      const filesSnap = await tx.get(filesColFor(uid));
      tx.set(
        quotaRefFor(uid),
        {
          fileCount: Math.max(0, filesSnap.size),
          plan: 'free',
          limit: FREE_PLAN_FILE_LIMIT,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
    });
  },
);

/**
 * Authenticated callable returning the caller's authoritative Free Plan quota status.
 */
export const getFileQuota = onCall(async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required to check file quota.');
  }
  if (!request.auth.token?.email_verified) {
    throw new HttpsError('permission-denied', 'Email verification is required.');
  }

  const uid = request.auth.uid;
  const countSnap = await filesColFor(uid).count().get();
  const count = countSnap.data().count;

  await quotaRefFor(uid).set(
    {
      fileCount: Math.min(FREE_PLAN_FILE_LIMIT, count),
      plan: 'free',
      limit: FREE_PLAN_FILE_LIMIT,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  return {
    count,
    limit: FREE_PLAN_FILE_LIMIT,
    plan: 'free' as const,
  };
});
