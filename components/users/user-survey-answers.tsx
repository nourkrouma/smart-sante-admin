"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { formatDateTime } from "@/lib/orders";
import {
  getUserSurveySubmissions,
  type UserSurveyAnswer,
  type UserSurveySubmission,
} from "@/lib/user-survey-answers";
import { onboardingQuestionTypeLabel } from "@/types/onboarding";

type UserSurveyAnswersProps = {
  userId: string;
};

type SurveyGroup = {
  surveyId: string;
  surveyTitle: string;
  submissions: UserSurveySubmission[];
};

function groupSubmissions(submissions: UserSurveySubmission[]): SurveyGroup[] {
  const groups = new Map<string, SurveyGroup>();

  for (const submission of submissions) {
    const existing = groups.get(submission.surveyId);
    if (existing) {
      existing.submissions.push(submission);
      continue;
    }
    groups.set(submission.surveyId, {
      surveyId: submission.surveyId,
      surveyTitle: submission.surveyTitle,
      submissions: [submission],
    });
  }

  return [...groups.values()];
}

function answerCountLabel(count: number): string {
  return count === 1 ? "1 réponse" : `${count} réponses`;
}

function AnswerValues({ answer }: { answer: UserSurveyAnswer }) {
  if (answer.type === "text") {
    return (
      <p className="mt-1.5 rounded-md bg-background px-3 py-2 text-sm whitespace-pre-wrap break-words text-foreground">
        {answer.values.join("\n")}
      </p>
    );
  }

  return (
    <ul className="mt-1.5 flex flex-wrap gap-1.5">
      {answer.values.map((value, index) => (
        <li
          key={`${index}-${value}`}
          className="rounded-md bg-background px-2 py-1 text-sm break-words text-foreground"
        >
          {value}
        </li>
      ))}
    </ul>
  );
}

function SubmissionBody({ submission }: { submission: UserSurveySubmission }) {
  if (submission.answers === null) {
    return (
      <p className="text-sm text-muted">
        Réponse enregistrée avant le détail des choix. Le contenu n’est pas
        disponible.
      </p>
    );
  }

  if (submission.answers.length === 0) {
    return <p className="text-sm text-muted">Aucune réponse détaillée.</p>;
  }

  return (
    <ol className="space-y-3">
      {submission.answers.map((answer, index) => (
        <li key={answer.questionId}>
          <p className="text-xs text-muted">
            <span className="tabular-nums">{index + 1}.</span>{" "}
            {onboardingQuestionTypeLabel(answer.type)}
          </p>
          <p className="mt-0.5 text-sm font-medium text-foreground">
            {answer.questionTitle}
          </p>
          <AnswerValues answer={answer} />
        </li>
      ))}
    </ol>
  );
}

export function UserSurveyAnswers({ userId }: UserSurveyAnswersProps) {
  const [submissions, setSubmissions] = useState<UserSurveySubmission[] | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [openSurveyId, setOpenSurveyId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSubmissions(null);
    setError(null);
    setOpenSurveyId(null);

    getUserSurveySubmissions(userId)
      .then((loaded) => {
        if (cancelled) return;
        setSubmissions(loaded);
        setOpenSurveyId(loaded[0]?.surveyId ?? null);
      })
      .catch((loadError) => {
        if (cancelled) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Impossible de charger les réponses",
        );
        setSubmissions([]);
      });

    return () => {
      cancelled = true;
    };
  }, [userId, reloadKey]);

  const groups = useMemo(
    () => (submissions ? groupSubmissions(submissions) : []),
    [submissions],
  );

  return (
    <section
      className="mt-6 border-t border-border pt-4"
      aria-busy={submissions === null}
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">
          Réponses aux enquêtes
        </p>
        {groups.length > 0 ? (
          <p className="text-xs tabular-nums text-muted">
            {groups.length === 1 ? "1 enquête" : `${groups.length} enquêtes`}
          </p>
        ) : null}
      </div>

      {submissions === null ? (
        <div className="mt-3 space-y-2">
          <div className="h-14 animate-pulse rounded-lg bg-border/50" />
          <div className="h-14 animate-pulse rounded-lg bg-border/30" />
          <p className="sr-only">Chargement des réponses…</p>
        </div>
      ) : error ? (
        <div className="mt-3">
          <p className="text-sm text-red-700">{error}</p>
          <button
            type="button"
            onClick={() => setReloadKey((current) => current + 1)}
            className="mt-2 rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-background"
          >
            Réessayer
          </button>
        </div>
      ) : groups.length === 0 ? (
        <p className="mt-3 text-sm text-muted">Aucune enquête répondue.</p>
      ) : (
        <ul className="mt-3 overflow-hidden rounded-lg border border-border">
          {groups.map((group) => {
            const open = openSurveyId === group.surveyId;
            const latest = group.submissions[0];
            const panelId = `survey-answers-${group.surveyId}`;
            const archivedOnly = group.submissions.every(
              (submission) => submission.archived,
            );
            const previousCount = group.submissions.filter(
              (submission) => submission.archived,
            ).length;
            const versionLabel = archivedOnly
              ? previousCount === 1
                ? "Version précédente"
                : `${previousCount} versions précédentes`
              : previousCount === 1
                ? "1 version précédente"
                : previousCount > 1
                  ? `${previousCount} versions précédentes`
                  : null;

            return (
              <li key={group.surveyId} className="border-b border-border last:border-b-0">
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={panelId}
                  onClick={() =>
                    setOpenSurveyId((current) =>
                      current === group.surveyId ? null : group.surveyId,
                    )
                  }
                  className="flex w-full items-start gap-3 px-3 py-3 text-left transition-colors hover:bg-background"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-foreground">
                      {group.surveyTitle}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted">
                      {formatDateTime(latest.answeredAt)}
                      {latest.answers
                        ? ` · ${answerCountLabel(latest.answers.length)}`
                        : ""}
                      {versionLabel ? ` · ${versionLabel}` : ""}
                    </span>
                  </span>
                  <ChevronDown
                    size={16}
                    strokeWidth={2}
                    className={`mt-0.5 shrink-0 text-muted transition-transform ${
                      open ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {open ? (
                  <div id={panelId} className="space-y-4 px-3 pb-3">
                    {group.submissions.map((submission) => (
                      <div key={submission.id}>
                        {group.submissions.length > 1 ? (
                          <p className="mb-2 text-xs text-muted">
                            {submission.archived
                              ? "Version précédente"
                              : "Version actuelle"}
                            {" · "}
                            {formatDateTime(submission.answeredAt)}
                          </p>
                        ) : null}
                        <SubmissionBody submission={submission} />
                      </div>
                    ))}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
