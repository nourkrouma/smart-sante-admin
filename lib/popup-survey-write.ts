import "server-only";

import {
  FieldValue,
  Timestamp,
  type Firestore,
} from "firebase-admin/firestore";
import type { PopupSurveyInput } from "@/lib/popup-survey-input";

export const POPUP_SURVEY_COMPLETIONS_COLLECTION = "popupSurveyCompletions";
export const POPUP_SURVEY_COMPLETION_ARCHIVE_COLLECTION =
  "popupSurveyCompletionArchive";

function instantOrNull(value: string | null): Timestamp | null {
  if (!value) return null;
  return Timestamp.fromDate(new Date(value));
}

/** Schedule instants are Firestore timestamps so the app can compare them. */
export function surveyDocumentFields(input: PopupSurveyInput) {
  const { startsAt, endsAt, ...rest } = input;
  return {
    ...rest,
    startsAt: instantOrNull(startsAt),
    endsAt: instantOrNull(endsAt),
  };
}

/**
 * The app skips a survey when `popupSurveyCompletions/{uid}_{surveyId}` exists.
 * Those markers are archived, then removed, so the popup shows the new
 * questions. Each completion also stores that person's answers, so an admin
 * profile can read this one document instead of the shared survey stats.
 */
export async function retirePopupSurveyCompletions(
  db: Firestore,
  surveyId: string,
  answeredRevision: number,
): Promise<number> {
  const collection = db.collection(POPUP_SURVEY_COMPLETIONS_COLLECTION);
  const archive = db.collection(POPUP_SURVEY_COMPLETION_ARCHIVE_COLLECTION);
  let retired = 0;

  for (;;) {
    const snapshot = await collection
      .where("surveyId", "==", surveyId)
      .limit(200)
      .get();
    if (snapshot.empty) break;

    const batch = db.batch();
    for (const doc of snapshot.docs) {
      const data = doc.data();
      batch.set(archive.doc(`${doc.id}_r${answeredRevision}`), {
        ...data,
        surveyId,
        contentRevision: answeredRevision,
        archivedAt: FieldValue.serverTimestamp(),
      });
      batch.delete(doc.ref);
    }
    await batch.commit();
    retired += snapshot.size;
    if (snapshot.size < 200) break;
  }

  return retired;
}

export function deletedAggregateFields() {
  return {
    stats: FieldValue.delete(),
    statsUpdatedAt: FieldValue.delete(),
  };
}
