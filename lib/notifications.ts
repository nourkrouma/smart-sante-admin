export type PushNotificationInput = {
  title: string;
  body: string;
  imageUrl?: string;
};

export type PushNotificationResult = {
  sent: boolean;
  message: string;
  messageId?: string;
  topic?: string;
};

export const ALL_USERS_TOPIC = "all_users";

const MAX_TITLE_LENGTH = 80;
const MAX_BODY_LENGTH = 500;

export function normalizePushNotification(
  input: PushNotificationInput,
): PushNotificationInput {
  const title = input.title.trim();
  const body = input.body.trim();
  const imageUrl = input.imageUrl?.trim() ?? "";

  if (!title) {
    throw new Error("Le titre est requis");
  }

  if (title.length > MAX_TITLE_LENGTH) {
    throw new Error(`Le titre ne peut pas dépasser ${MAX_TITLE_LENGTH} caractères`);
  }

  if (!body) {
    throw new Error("Le message est requis");
  }

  if (body.length > MAX_BODY_LENGTH) {
    throw new Error(`Le message ne peut pas dépasser ${MAX_BODY_LENGTH} caractères`);
  }

  if (imageUrl && !isProjectStorageImage(imageUrl)) {
    throw new Error(
      "L’image doit être une image HTTPS du stockage de ce projet",
    );
  }

  return {
    title,
    body,
    imageUrl: imageUrl || undefined,
  };
}

function isProjectStorageImage(value: string): boolean {
  const bucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim();
  if (!bucket) return false;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  if (url.protocol !== "https:") return false;
  if (url.hostname !== "firebasestorage.googleapis.com") return false;

  let path: string;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    return false;
  }

  const marker = `/b/${bucket}/o/`;
  const index = path.indexOf(marker);
  if (index === -1) return false;

  const objectPath = path.slice(index + marker.length);
  return (
    objectPath.startsWith("notifications/") ||
    objectPath.startsWith("products/")
  );
}
