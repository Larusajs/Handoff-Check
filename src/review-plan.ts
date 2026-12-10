import type { Manifest } from "./contracts.js";
import { markdownText, terminalText } from "./render.js";
import {
  type ReviewRegistry,
  type ReviewResult,
  reviewRules,
  reviewText,
} from "./review.js";
import { InputError, timestamp } from "./validation.js";

export const reviewPlanNotice =
  "Plans current active-rule reviews only; stale, missing, future and overdue records remain separate maintenance findings. A day is exactly 24 hours in UTC. Planning never refreshes records, expires constraints, schedules notifications or changes verify/check/run gates. Local metadata is not authenticated review or permission.";

export interface ReviewPlanResult {
  schemaVersion: 1;
  kind: "review-plan";
  status: "clear" | "attention";
  withinDays: number;
  windowEnd: string;
  dueSoonCount: number;
  laterCount: number;
  dueSoon: { id: string; owner: string; reviewBy: string }[];
  review: ReviewResult;
  notice: typeof reviewPlanNotice;
}

export function reviewWindowDays(value: unknown): number {
  if (
    !Number.isInteger(value) ||
    (value as number) < 1 ||
    (value as number) > 365
  )
    throw new InputError("--within-days: expected an integer from 1 to 365");
  return value as number;
}

/** Explicit planning reuses the existing review classifications without changing them. */
export function planReviews(
  manifest: Manifest,
  registry: ReviewRegistry,
  scope: string,
  asOf: string,
  withinDays: number,
): ReviewPlanResult {
  reviewWindowDays(withinDays);
  const review = reviewRules(manifest, registry, scope, asOf);
  const end = new Date(
    timestamp(review.asOf, "asOf") + withinDays * 86_400_000,
  );
  if (!Number.isFinite(end.getTime()) || end.getUTCFullYear() > 9999)
    throw new InputError(
      "Review planning window exceeds the supported UTC year range",
    );
  const windowEnd = end.toISOString();
  const dueSoon = review.rules
    .flatMap((rule) => {
      if (
        rule.status !== "CURRENT" ||
        rule.reviewBy === undefined ||
        rule.owner === undefined
      )
        return [];
      return timestamp(rule.reviewBy, "reviewBy") <= end.getTime()
        ? [{ id: rule.id, owner: rule.owner, reviewBy: rule.reviewBy }]
        : [];
    })
    .sort((a, b) =>
      a.reviewBy < b.reviewBy
        ? -1
        : a.reviewBy > b.reviewBy
          ? 1
          : a.id < b.id
            ? -1
            : a.id > b.id
              ? 1
              : 0,
    );
  return {
    schemaVersion: 1,
    kind: "review-plan",
    status:
      review.status === "attention" || dueSoon.length ? "attention" : "clear",
    withinDays,
    windowEnd,
    dueSoonCount: dueSoon.length,
    laterCount: review.currentReviewCount - dueSoon.length,
    dueSoon,
    review,
    notice: reviewPlanNotice,
  };
}

export function reviewPlanText(
  result: ReviewPlanResult,
  markdown: boolean,
): string {
  const safe = markdown ? markdownText : terminalText;
  const lines = [
    markdown ? "# Handoff Check review plan" : "REVIEW PLAN",
    `${result.status.toUpperCase()} | ${result.dueSoonCount} current reviews due within ${result.withinDays} days | through ${safe(result.windowEnd)} inclusive | ${result.laterCount} later`,
    ...result.dueSoon.map(
      (rule) =>
        `DUE_SOON ${safe(rule.id)} | owner ${safe(rule.owner)} | review by ${safe(rule.reviewBy)}`,
    ),
    reviewText(result.review, markdown).trimEnd(),
    result.notice,
  ];
  return `${lines.join(markdown ? "\n\n" : "\n")}\n`;
}
