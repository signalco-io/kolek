import { ListChecks, Shield, ShieldAlert, ShieldX, Sparkles } from "lucide-react";
import { type SuggestionCategory, suggestionCategory, type suggestionCounts } from "../lib/catalog";

const icons = {
  improvement: Sparkles,
  "good-practice": ListChecks,
  "security-low": Shield,
  "security-medium": ShieldAlert,
  "security-high": ShieldX,
};

export const suggestionLabels = {
  improvement: "Improvement",
  "good-practice": "Good practice",
  "security-low": "Security · Low",
  "security-medium": "Security · Medium",
  "security-high": "Security · High",
};

export function CategoryOptions() {
  return suggestionCategory.options.map((category) => (
    <option key={category} value={category}>
      {suggestionLabels[category]}
    </option>
  ));
}

export function SuggestionBadge({
  category,
  count,
  compact = false,
}: {
  category: SuggestionCategory;
  count?: number;
  compact?: boolean;
}) {
  const Icon = icons[category];
  const label = suggestionLabels[category];
  return (
    <span className="suggestion-badge" data-category={category} title={compact ? label : undefined}>
      <Icon aria-hidden="true" />
      {compact ? label.replace("Security · ", "") : label}
      {count !== undefined && <b>{count}</b>}
    </span>
  );
}

type Counts = ReturnType<typeof suggestionCounts>;

export function describeCounts(counts: Counts, unit: "app" | "suggestion") {
  return counts
    .map(
      ({ category, count }) =>
        `${suggestionLabels[category]} · ${count} ${unit}${count === 1 ? "" : "s"}`,
    )
    .join(", ");
}

export function SuggestionBadges({ counts }: { counts: Counts }) {
  const multipleLevels =
    counts.filter(({ category }) => category.startsWith("security-")).length > 1;
  return counts.map(({ category, count }) => (
    <SuggestionBadge key={category} category={category} count={count} compact={multipleLevels} />
  ));
}
