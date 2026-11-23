import { NextResponse } from "next/server";
import {
  isPopupSurveyInput,
  normalizeSurveyInput,
  POPUP_SURVEYS_COLLECTION,
} from "@/lib/popup-survey-input";
import { surveyDocumentFields } from "@/lib/popup-survey-write";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function jsonError(message: string, status: number) {
  return NextResponse.json({ message }, { status });
}

export async function POST(request: Request) {
  try {
    const { AdminApiAuthError, requireAdminUid } = await import(
      "@/lib/admin-api-auth"
    );
    const { getAdminDb } = await import("@/lib/firebase-admin");
    const { FieldValue } = await import("firebase-admin/firestore");

    try {
      await requireAdminUid(request);
    } catch (error) {
      if (error instanceof AdminApiAuthError) {
        return jsonError(error.message, error.status);
      }
      return jsonError("Session invalide", 401);
    }

    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return jsonError("Requête invalide", 400);
    }

    if (!isPopupSurveyInput(payload)) {
      return jsonError("Données invalides", 400);
    }

    let normalized;
    try {
      normalized = normalizeSurveyInput(payload);
    } catch (error) {
      return jsonError(
        error instanceof Error ? error.message : "Données invalides",
        400,
      );
    }

    const id = `${Date.now()}`;
    const now = new Date().toISOString();

    try {
      await getAdminDb()
        .collection(POPUP_SURVEYS_COLLECTION)
        .doc(id)
        .set({
          id,
          ...surveyDocumentFields(normalized),
          contentRevision: 1,
          completionsStale: false,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
    } catch (error) {
      return jsonError(
        error instanceof Error ? error.message : "Impossible de créer l’enquête",
        500,
      );
    }

    return NextResponse.json({
      survey: {
        id,
        ...normalized,
        contentRevision: 1,
        stats: null,
        statsUpdatedAt: null,
        createdAt: now,
        updatedAt: now,
      },
    });
  } catch (error) {
    console.error("[surveys/POST]", error);
    return jsonError(
      error instanceof Error
        ? `Échec Admin SDK : ${error.message}`
        : "Erreur serveur inattendue",
      500,
    );
  }
}
