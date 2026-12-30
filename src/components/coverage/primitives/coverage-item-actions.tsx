import { coverageBadges, type CoveragePhase } from "../detail-status";
import { FillCoverageButton } from "./fill-coverage-button";
import { WithdrawCoverageButton } from "./withdraw-coverage-button";
import { Badge } from "@/components/ui/badge";
import { WithPermission } from "@/components/utils/with-permission";
import type { ListCoverageRequestBase } from "@/models/coverage";

/** What a volunteer can do with an open request, or how a closed one ended. */
export function CoverageItemActions({
  item,
  phase,
  isMyRequest,
  tooltipAlign,
}: {
  item: ListCoverageRequestBase;
  phase: CoveragePhase;
  isMyRequest: boolean;
  tooltipAlign?: React.ComponentProps<
    typeof FillCoverageButton
  >["tooltipAlign"];
}) {
  if (phase !== "open") {
    const badge = coverageBadges[phase];
    return (
      <Badge variant="colored" color={badge.color}>
        {badge.label}
      </Badge>
    );
  }

  return isMyRequest ? (
    <WithPermission permissions={{ permission: { coverage: ["request"] } }}>
      <WithdrawCoverageButton item={item} />
    </WithPermission>
  ) : (
    <WithPermission permissions={{ permission: { coverage: ["fill"] } }}>
      <FillCoverageButton item={item} tooltipAlign={tooltipAlign} />
    </WithPermission>
  );
}
