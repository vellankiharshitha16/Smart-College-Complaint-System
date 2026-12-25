import { CheckSquare } from "lucide-react";
import { Card, CardBody, CardHeader } from "../common/Card";

export function RecommendationPanel({ recommendation }) {
  if (!recommendation) return null;

  return (
    <Card>
      <CardHeader
        title="Operational Guidance & Routing"
        subtitle={`Department: ${recommendation.department_name} | Rule: ${recommendation.rule_code}`}
      />
      <CardBody className="space-y-3 text-sm">
        <p className="rounded-md border border-enterprise-grey bg-enterprise-offwhite p-3 text-xs font-medium text-enterprise-navy dark:border-enterprise-slate dark:bg-enterprise-graphite dark:text-slate-100">
          {recommendation.guidance_summary}
        </p>
        {Array.isArray(recommendation.recommended_actions) && recommendation.recommended_actions.length > 0 && (
          <ul className="space-y-2">
            {recommendation.recommended_actions.map((step, idx) => (
              <li key={idx} className="flex items-start gap-2 text-xs text-enterprise-slate dark:text-slate-300">
                <CheckSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-enterprise-blue" />
                <span>{step}</span>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
