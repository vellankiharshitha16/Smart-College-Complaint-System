import { Copy } from "lucide-react";
import { Card, CardBody, CardHeader } from "../common/Card";
import { StatusBadge } from "./Badges";
import { formatConfidence } from "../../utils/formatters";

export function DuplicateMatchesCard({ analysis }) {
  if (!analysis?.is_possible_duplicate || !analysis.duplicate_matches?.length) return null;

  return (
    <Card className="border-amber-300 dark:border-amber-800/60">
      <CardHeader
        title="Possible Duplicate Matches Detected"
        subtitle={`Max cosine similarity: ${formatConfidence(analysis.max_similarity_score)} (flagged for review, never auto-merged)`}
        action={<Copy className="h-4 w-4 text-amber-600 dark:text-amber-400" />}
      />
      <CardBody className="space-y-2.5">
        {analysis.duplicate_matches.map((match) => (
          <div
            key={match.complaint_id}
            className="rounded-md border border-enterprise-grey bg-enterprise-offwhite p-3 text-xs dark:border-enterprise-slate dark:bg-enterprise-graphite"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-enterprise-navy dark:text-white">
                Complaint #{match.complaint_id} · {match.category}
              </span>
              <div className="flex items-center gap-2">
                <span className="font-mono text-slate-600 dark:text-slate-300">
                  {formatConfidence(match.similarity_score)} match
                </span>
                <StatusBadge status={match.status} />
              </div>
            </div>
            <p className="mt-1.5 text-slate-600 dark:text-slate-300">{match.excerpt}</p>
          </div>
        ))}
      </CardBody>
    </Card>
  );
}
