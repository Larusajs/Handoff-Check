import metadata from "../package.json" with { type: "json" };
import type { CombinedCheck } from "./check.js";
import { markdownText } from "./render.js";

export type MetadataIdentity =
  | { path: string; status: "read"; sha256: string }
  | { path: string; status: "unreadable" };
export interface CombinedReportInputs {
  config:
    | Extract<MetadataIdentity, { status: "read" }>
    | { path: string; status: "absent" };
  manifest: Extract<MetadataIdentity, { status: "read" }>;
  handoff: MetadataIdentity;
  review?: MetadataIdentity;
  sources?: MetadataIdentity;
  relations?: MetadataIdentity;
}
export function combinedReport(
  result: CombinedCheck,
  inputs: CombinedReportInputs,
) {
  return {
    schemaVersion: 1 as const,
    kind: "combined-check-report" as const,
    packageVersion: metadata.version,
    inputs,
    result,
    notice:
      "Local non-atomic reproducibility record, not an authenticated attestation, authorization or proof of behavior. Paths, hashes and nested content may be sensitive; revalidate before acting.",
  };
}
export function combinedReportMarkdown(
  report: ReturnType<typeof combinedReport>,
): string {
  const lines = [
    "",
    "## Reproducibility metadata",
    "",
    `- Package: ${markdownText(report.packageVersion)}`,
  ];
  for (const [role, identity] of Object.entries(report.inputs))
    lines.push(
      `- ${role}: ${markdownText(identity.path)}; ${identity.status}${"sha256" in identity ? `; ${markdownText(identity.sha256)}` : "; no digest"}`,
    );
  lines.push("", report.notice, "");
  return lines.join("\n");
}
