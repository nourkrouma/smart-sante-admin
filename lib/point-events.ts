import {
  collection,
  getDocs,
  query,
  Timestamp,
  where,
  type Firestore,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import { firestoreUserMessage } from "@/lib/firestore-errors";

const POINT_EVENTS_COLLECTION = "pointEvents";

export type PointEventType = "order_placed" | "order_delivered" | "referral";

export type PointEvent = {
  id: string;
  type: PointEventType | "other";
  sourceId: string;
  amount: number;
  createdAt: string | null;
};

function parseString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function parseAmount(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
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
  if (typeof value === "object" && "seconds" in value) {
    const seconds = (value as { seconds: unknown }).seconds;
    if (typeof seconds === "number") {
      return new Date(seconds * 1000).toISOString();
    }
  }
  return null;
}

function parseType(value: unknown): PointEvent["type"] {
  if (
    value === "order_placed" ||
    value === "order_delivered" ||
    value === "referral"
  ) {
    return value;
  }
  return "other";
}

function parseEvent(docSnap: QueryDocumentSnapshot): PointEvent | null {
  const data = docSnap.data() as Record<string, unknown>;
  const amount = parseAmount(data.amount);
  if (amount <= 0) return null;

  return {
    id: docSnap.id,
    type: parseType(data.type),
    sourceId: parseString(data.sourceId),
    amount,
    createdAt: parseTimestamp(data.createdAt),
  };
}

function byNewest(a: PointEvent, b: PointEvent): number {
  const aTime = a.createdAt ? Date.parse(a.createdAt) : 0;
  const bTime = b.createdAt ? Date.parse(b.createdAt) : 0;
  if (aTime !== bTime) return bTime - aTime;
  return b.id.localeCompare(a.id);
}

/**
 * Ledger rows for one user. Equality on `uid` uses the automatic index, then
 * the list is sorted here so the profile does not need a composite index.
 */
export async function getUserPointEvents(
  uid: string,
  db: Firestore = getFirebaseDb(),
): Promise<PointEvent[]> {
  const trimmed = uid.trim();
  if (!trimmed) return [];

  try {
    const snapshot = await getDocs(
      query(
        collection(db, POINT_EVENTS_COLLECTION),
        where("uid", "==", trimmed),
      ),
    );

    return snapshot.docs
      .map(parseEvent)
      .filter((event): event is PointEvent => event !== null)
      .sort(byNewest);
  } catch (error) {
    throw new Error(
      firestoreUserMessage(error, "Impossible de charger l’historique"),
    );
  }
}

export function pointEventLabel(type: PointEvent["type"]): string {
  switch (type) {
    case "order_placed":
      return "Achat";
    case "order_delivered":
      return "Livraison";
    case "referral":
      return "Parrainage";
    default:
      return "Autre";
  }
}

function shortId(id: string): string {
  if (id.length <= 16) return id;
  return `${id.slice(0, 6)}…${id.slice(-4)}`;
}

export function pointEventDetail(event: PointEvent): string {
  if (!event.sourceId) return "";
  const id = shortId(event.sourceId);
  if (event.type === "referral") return `Filleul ${id}`;
  if (event.type === "order_placed" || event.type === "order_delivered") {
    return `Commande ${id}`;
  }
  return id;
}
