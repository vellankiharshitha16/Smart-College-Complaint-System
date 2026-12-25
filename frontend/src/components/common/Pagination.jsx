import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./Button";

export function Pagination({ page, hasNext, onPageChange, itemCount }) {
  return (
    <div className="flex items-center justify-between border-t border-enterprise-grey px-4 py-3 text-xs text-slate-600 dark:border-enterprise-slate dark:text-slate-400">
      <span>
        Page <strong className="text-enterprise-navy dark:text-slate-200">{page + 1}</strong>
        {typeof itemCount === "number" ? ` (${itemCount} shown)` : ""}
      </span>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={page === 0}
          onClick={() => onPageChange(Math.max(0, page - 1))}
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Previous
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={!hasNext}
          onClick={() => onPageChange(page + 1)}
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
