"use client";

import { useEffect, useState } from "react";
import { formatDateTime } from "@/lib/orders";
import {
  getUserPointEvents,
  pointEventDetail,
  pointEventLabel,
  type PointEvent,
} from "@/lib/point-events";
import { formatPoints } from "@/lib/users";

type UserPointsHistoryProps = {
  userId: string;
};

const PREVIEW_COUNT = 6;

function movementCountLabel(count: number): string {
  return count === 1 ? "1 mouvement" : `${count} mouvements`;
}

export function UserPointsHistory({ userId }: UserPointsHistoryProps) {
  const [events, setEvents] = useState<PointEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setEvents(null);
    setError(null);
    setExpanded(false);

    getUserPointEvents(userId)
      .then((loaded) => {
        if (!cancelled) setEvents(loaded);
      })
      .catch((loadError) => {
        if (cancelled) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Impossible de charger l’historique",
        );
        setEvents([]);
      });

    return () => {
      cancelled = true;
    };
  }, [userId, reloadKey]);

  const visible =
    events === null || expanded ? events : events.slice(0, PREVIEW_COUNT);
  const hiddenCount =
    events && !expanded ? Math.max(0, events.length - PREVIEW_COUNT) : 0;

  return (
    <section aria-busy={events === null}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">
          Historique
        </p>
        {events && events.length > 0 ? (
          <p className="text-xs tabular-nums text-muted">
            {movementCountLabel(events.length)}
          </p>
        ) : null}
      </div>

      {events === null ? (
        <div className="mt-3 space-y-2">
          <div className="h-12 animate-pulse rounded-lg bg-border/50" />
          <div className="h-12 animate-pulse rounded-lg bg-border/30" />
          <p className="sr-only">Chargement de l’historique…</p>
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
      ) : events.length === 0 ? (
        <p className="mt-3 text-sm text-muted">
          Aucun achat, livraison ou parrainage enregistré.
        </p>
      ) : (
        <>
          <ul className="mt-3 overflow-hidden rounded-lg border border-border">
            {visible?.map((event) => {
              const detail = pointEventDetail(event);
              return (
                <li
                  key={event.id}
                  className="flex items-start justify-between gap-3 border-b border-border px-3 py-2.5 last:border-b-0"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-foreground">
                      {pointEventLabel(event.type)}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted">
                      {event.createdAt
                        ? formatDateTime(event.createdAt)
                        : "Date inconnue"}
                      {detail ? (
                        <>
                          {" · "}
                          <span className="break-all" title={event.sourceId}>
                            {detail}
                          </span>
                        </>
                      ) : null}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-semibold tabular-nums text-brand">
                    +{formatPoints(event.amount)}
                  </span>
                </li>
              );
            })}
          </ul>

          {hiddenCount > 0 ? (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="mt-2 text-sm font-medium text-brand hover:underline"
            >
              Afficher {hiddenCount === 1 ? "le plus ancien" : `les ${hiddenCount} plus anciens`}
            </button>
          ) : expanded && events.length > PREVIEW_COUNT ? (
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="mt-2 text-sm font-medium text-brand hover:underline"
            >
              Réduire
            </button>
          ) : null}

          <p className="mt-2 text-xs text-muted">
            Les modifications manuelles du solde n’apparaissent pas ici.
          </p>
        </>
      )}
    </section>
  );
}
