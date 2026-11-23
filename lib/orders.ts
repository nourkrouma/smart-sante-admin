import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  type Firestore,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import {
  DEFAULT_PAGE_SIZE,
  pageFetchLimit,
  type CursorPage,
} from "@/lib/page-query";
import {
  isOrderStatus,
  type Order,
  type OrderCollection,
  type OrderItem,
  type OrderStatus,
} from "@/types/order";

const ORDERS_COLLECTION = "orders";
const COMMANDES_COLLECTION = "commandes";
const DELIVERED_POINTS = 10;

let resolvedCollection: OrderCollection | null = null;

function parseString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function parseNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function timestampFromMillis(millis: number): string | null {
  if (!Number.isFinite(millis)) return null;
  const date = new Date(millis);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getUTCFullYear();
  if (year < 2000 || year > 2100) return null;
  return date.toISOString();
}

function parseFrenchDate(value: string): string | null {
  const match = value
    .trim()
    .match(
      /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
    );
  if (!match) return null;
  const date = new Date(
    Number(match[3]),
    Number(match[2]) - 1,
    Number(match[1]),
    match[4] ? Number(match[4]) : 0,
    match[5] ? Number(match[5]) : 0,
    match[6] ? Number(match[6]) : 0,
  );
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function parseTimestamp(value: unknown): string | null {
  if (value == null || value === "") return null;

  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }

  if (typeof value === "number") {
    const millis = Math.abs(value) >= 1e11 ? value : value * 1000;
    return timestampFromMillis(millis);
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) {
      const numeric = Number(trimmed);
      const millis = Math.abs(numeric) >= 1e11 ? numeric : numeric * 1000;
      return timestampFromMillis(millis);
    }
    const french = parseFrenchDate(trimmed);
    if (french) return french;
    const date = new Date(trimmed);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  if (typeof value === "object" && "seconds" in value) {
    const seconds = (value as { seconds: unknown }).seconds;
    if (typeof seconds === "number") {
      const nanos =
        "nanoseconds" in value &&
        typeof (value as { nanoseconds: unknown }).nanoseconds === "number"
          ? (value as { nanoseconds: number }).nanoseconds
          : 0;
      return timestampFromMillis(seconds * 1000 + Math.floor(nanos / 1e6));
    }
  }

  if (
    typeof value === "object" &&
    "toDate" in value &&
    typeof (value as { toDate: unknown }).toDate === "function"
  ) {
    const date = (value as { toDate: () => Date }).toDate();
    if (date instanceof Date && !Number.isNaN(date.getTime())) {
      return date.toISOString();
    }
  }

  return null;
}

function parseOrderItem(value: unknown): OrderItem {
  const data =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};

  return {
    imageUrl: parseString(data.imageUrl),
    name: parseString(data.name),
    price: parseNumber(data.price),
    productId: parseString(data.productId),
    quantity: parseNumber(data.quantity) || 1,
    selectedColor: parseString(data.selectedColor),
    selectedSize: parseString(data.selectedSize),
  };
}

function parseOrderItems(value: unknown): OrderItem[] {
  if (!Array.isArray(value)) return [];
  return value.map(parseOrderItem);
}

function mapFirestoreOrder(
  id: string,
  data: Record<string, unknown>,
  collectionName: OrderCollection,
): Order {
  return {
    id: parseString(data.id) || id,
    docId: id,
    collection: collectionName,
    address: parseString(data.address),
    createdAt: parseTimestamp(data.createdAt),
    date: parseTimestamp(data.date),
    deliveryService: parseString(data.deliveryService),
    fullName: parseString(data.fullName),
    items: parseOrderItems(data.items),
    notes: parseString(data.notes),
    phone: parseString(data.phone),
    shippingFee: parseNumber(data.shippingFee),
    status: parseString(data.status),
    subtotal: parseNumber(data.subtotal),
    total: parseNumber(data.total),
    updatedAt: parseTimestamp(data.updatedAt),
    userId: parseString(data.userId),
  };
}

/** When the customer submitted the order. `date` is only a fallback. */
export function orderSubmittedAt(order: Pick<Order, "createdAt" | "date">): string | null {
  return order.createdAt ?? order.date;
}

function orderTime(order: Order): number {
  const iso = orderSubmittedAt(order);
  if (!iso) return 0;
  const time = new Date(iso).getTime();
  return Number.isFinite(time) ? time : 0;
}

type SubmissionField = "createdAt" | "date";

let resolvedSortField: SubmissionField | null = null;

function encodeCursor(field: SubmissionField, value: unknown): string | null {
  if (value instanceof Timestamp) {
    return JSON.stringify({ field, kind: "ts", ms: value.toMillis() });
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return JSON.stringify({ field, kind: "ts", ms: value.getTime() });
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return JSON.stringify({ field, kind: "num", n: value });
  }
  if (typeof value === "string" && value.trim()) {
    return JSON.stringify({ field, kind: "str", s: value });
  }
  if (value && typeof value === "object" && "seconds" in value) {
    const seconds = (value as { seconds: unknown }).seconds;
    if (typeof seconds !== "number") return null;
    const nanos =
      "nanoseconds" in value &&
      typeof (value as { nanoseconds: unknown }).nanoseconds === "number"
        ? (value as { nanoseconds: number }).nanoseconds
        : 0;
    return JSON.stringify({
      field,
      kind: "ts",
      ms: seconds * 1000 + Math.floor(nanos / 1e6),
    });
  }
  return null;
}

function decodeCursor(
  cursorId: string | null | undefined,
  field: SubmissionField,
): unknown | undefined {
  if (!cursorId) return undefined;
  try {
    const parsed = JSON.parse(cursorId) as {
      field?: string;
      kind?: string;
      ms?: number;
      n?: number;
      s?: string;
    };
    if (parsed.field !== field) return undefined;
    if (parsed.kind === "ts" && typeof parsed.ms === "number") {
      return Timestamp.fromMillis(parsed.ms);
    }
    if (parsed.kind === "num" && typeof parsed.n === "number") return parsed.n;
    if (parsed.kind === "str" && typeof parsed.s === "string") return parsed.s;
  } catch {
    return undefined;
  }
  return undefined;
}

async function resolveOrdersCollection(
  db: Firestore,
): Promise<OrderCollection> {
  if (resolvedCollection) return resolvedCollection;

  const ordersProbe = await getDocs(
    query(collection(db, ORDERS_COLLECTION), limit(1)),
  );
  if (!ordersProbe.empty) {
    resolvedCollection = "orders";
    return "orders";
  }

  const commandesProbe = await getDocs(
    query(collection(db, COMMANDES_COLLECTION), limit(1)),
  );
  if (!commandesProbe.empty) {
    resolvedCollection = "commandes";
    return "commandes";
  }

  resolvedCollection = "orders";
  return "orders";
}

export async function getOrdersCount(
  db: Firestore = getFirebaseDb(),
): Promise<number> {
  const collectionName = await resolveOrdersCollection(db);
  const snapshot = await getCountFromServer(collection(db, collectionName));
  return snapshot.data().count;
}

async function resolveSortField(
  db: Firestore,
  collectionName: OrderCollection,
): Promise<SubmissionField> {
  if (resolvedSortField) return resolvedSortField;

  const withCreatedAt = await getDocs(
    query(collection(db, collectionName), orderBy("createdAt"), limit(1)),
  );
  resolvedSortField = withCreatedAt.empty ? "date" : "createdAt";
  return resolvedSortField;
}

export async function getOrdersPage(
  options: {
    cursorId?: string | null;
    pageSize?: number;
    sort?: "latest" | "oldest";
  } = {},
  db: Firestore = getFirebaseDb(),
): Promise<CursorPage<Order>> {
  const pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE;
  const direction = options.sort === "oldest" ? "asc" : "desc";
  const collectionName = await resolveOrdersCollection(db);
  const sortField = await resolveSortField(db, collectionName);
  const cursor = decodeCursor(options.cursorId, sortField);
  const snapshot = await getDocs(
    cursor === undefined
      ? query(
          collection(db, collectionName),
          orderBy(sortField, direction),
          limit(pageFetchLimit(pageSize)),
        )
      : query(
          collection(db, collectionName),
          orderBy(sortField, direction),
          startAfter(cursor),
          limit(pageFetchLimit(pageSize)),
        ),
  );
  const hasMore = snapshot.docs.length > pageSize;
  const pageDocs = hasMore ? snapshot.docs.slice(0, pageSize) : snapshot.docs;
  const items = pageDocs
    .map((docSnap) =>
      mapFirestoreOrder(
        docSnap.id,
        docSnap.data() as Record<string, unknown>,
        collectionName,
      ),
    )
    .sort((a, b) => {
      const diff = orderTime(a) - orderTime(b);
      if (diff !== 0) return direction === "asc" ? diff : -diff;
      return direction === "asc"
        ? a.docId.localeCompare(b.docId)
        : b.docId.localeCompare(a.docId);
    });

  const last = pageDocs[pageDocs.length - 1];
  return {
    items,
    nextCursorId: hasMore && last ? encodeCursor(sortField, last.get(sortField)) : null,
    hasMore,
  };
}

export async function updateOrderStatus(
  docId: string,
  status: OrderStatus,
  collectionName: OrderCollection = "orders",
  db: Firestore = getFirebaseDb(),
): Promise<void> {
  if (!docId.trim()) {
    throw new Error("L’identifiant de la commande est requis");
  }

  if (!isOrderStatus(status)) {
    throw new Error("Statut de commande invalide");
  }

  const orderRef = doc(db, collectionName, docId);
  const snapshot = await getDoc(orderRef);
  const previousStatus =
    typeof snapshot.data()?.status === "string" ? snapshot.data()?.status : "";
  const userId =
    typeof snapshot.data()?.userId === "string" ? snapshot.data()?.userId : "";

  await updateDoc(orderRef, {
    status,
    updatedAt: serverTimestamp(),
  });

  if (status === "delivered" && previousStatus !== "delivered" && userId) {
    try {
      await awardDeliveryPoints(db, docId, userId);
    } catch {
      // Status is already saved; points can be retried by setting delivered again.
    }
  }
}

async function awardDeliveryPoints(
  db: Firestore,
  orderId: string,
  userId: string,
): Promise<void> {
  const eventRef = doc(db, "pointEvents", `order_delivered_${orderId}`);
  const existing = await getDoc(eventRef);
  if (existing.exists()) return;

  await setDoc(eventRef, {
    uid: userId,
    type: "order_delivered",
    sourceId: orderId,
    amount: DELIVERED_POINTS,
    createdAt: serverTimestamp(),
  });

  const patch = {
    points: increment(DELIVERED_POINTS),
    updatedAt: serverTimestamp(),
  };

  await updateDoc(doc(db, "users", userId), patch);
  await setDoc(doc(db, "publicProfiles", userId), patch, { merge: true });
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("fr-DZ", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function formatOptionalText(value: string): string {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : "—";
}

export function itemCount(order: Order): number {
  return order.items.reduce((sum, item) => sum + item.quantity, 0);
}
