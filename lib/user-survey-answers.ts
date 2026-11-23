import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  Timestamp,
  where,
  type Firestore,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import { firestoreUserMessage } from "@/lib/firestore-errors";

const COMPLETIONS_COLLECTION = "popupSurveyCompletions";
const ARCHIVE_COLLECTION = "popupSurveyCompletionArchive";

/** One profile open reads at most this many docs per collection. */
const MAX_SUBMISSIONS = 40;

export type UserSurveyAnswer = {
  questionId: string;
  questionTitle: string;
  type: string;
  values: string[];
};

export type UserSurveySubmission = {
  id: string;
  surveyId: string;
  surveyTitle: string;
  answeredAt: string | null;
  archived: boolean;
  /** Null when the completion predates stored answers. */
  answers: UserSurveyAnswer[] | null;
};

function parseString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function parseTimestamp(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  return null;
}

function parseAnswers(value: unknown): UserSurveyAnswer[] | null {
  if (!Array.isArray(value)) return null;

  const answers: UserSurveyAnswer[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const questionId = parseString(record.questionId);
    const values = Array.isArray(record.values)
      ? record.values.map(parseString).filter(Boolean)
      : [];
    if (!questionId || values.length === 0) continue;
    answers.push({
      questionId,
      questionTitle: parseString(record.questionTitle) || "Question",
      type: parseString(record.type),
      values,
    });
  }

  return answers;
}

function parseSubmission(
  docSnap: QueryDocumentSnapshot,
  archived: boolean,
): UserSurveySubmission | null {
  const data = docSnap.data() as Record<string, unknown>;
  const surveyId = parseString(data.surveyId);
  if (!surveyId) return null;

  return {
    id: docSnap.id,
    surveyId,
    surveyTitle: parseString(data.surveyTitle) || "Enquête",
    answeredAt: parseTimestamp(data.answeredAt),
    archived,
    answers: parseAnswers(data.answers),
  };
}

function isMissingIndex(error: unknown): boolean {
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code: unknown }).code)
      : "";
  return code.includes("failed-precondition");
}

async function loadForUser(
  db: Firestore,
  collectionName: string,
  uid: string,
  archived: boolean,
): Promise<UserSurveySubmission[]> {
  const base = collection(db, collectionName);
  const scoped = query(base, where("uid", "==", uid), limit(MAX_SUBMISSIONS));

  let snapshot;
  try {
    snapshot = await getDocs(
      query(
        base,
        where("uid", "==", uid),
        orderBy("answeredAt", "desc"),
        limit(MAX_SUBMISSIONS),
      ),
    );
  } catch (error) {
    if (!isMissingIndex(error)) throw error;
    snapshot = await getDocs(scoped);
  }

  return snapshot.docs
    .map((docSnap) => parseSubmission(docSnap, archived))
    .filter((item): item is UserSurveySubmission => item !== null);
}

/**
 * Answers for one user. Two bounded queries — completions plus archived
 * revisions — and no survey-document reads. Titles are stored on the answer.
 */
export async function getUserSurveySubmissions(
  uid: string,
  db: Firestore = getFirebaseDb(),
): Promise<UserSurveySubmission[]> {
  const trimmed = uid.trim();
  if (!trimmed) return [];

  try {
    const [current, archived] = await Promise.all([
      loadForUser(db, COMPLETIONS_COLLECTION, trimmed, false),
      loadForUser(db, ARCHIVE_COLLECTION, trimmed, true),
    ]);

    return [...current, ...archived].sort((a, b) => {
      const aTime = a.answeredAt ? Date.parse(a.answeredAt) : 0;
      const bTime = b.answeredAt ? Date.parse(b.answeredAt) : 0;
      return bTime - aTime;
    });
  } catch (error) {
    throw new Error(
      firestoreUserMessage(error, "Impossible de charger les réponses"),
    );
  }
}
