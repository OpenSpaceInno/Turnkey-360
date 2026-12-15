import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Link } from "wouter";
import { MapPinOff, ArrowRight } from "lucide-react";

interface NoProjectAssignedCardProps {
  roleLabel?: string;
  secondaryActionLabel?: string;
  secondaryActionHref?: string;
  onCheckStatus?: () => void;
}

export function NoProjectAssignedCard({
  roleLabel = "your role",
  secondaryActionLabel,
  secondaryActionHref,
  onCheckStatus,
}: NoProjectAssignedCardProps) {
  return (
    <Card className="rounded-2xl border-amber-300/70 bg-amber-50/40 dark:bg-amber-950/20 shadow-2xs">
      <CardContent className="p-5 text-center space-y-3">
        <div className="w-11 h-11 rounded-2xl bg-amber-500/15 text-amber-600 flex items-center justify-center mx-auto">
          <MapPinOff className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-foreground">No Project Assigned Yet</h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            No active project site is linked to {roleLabel}. Please ask your Project Manager or
            Administrator to assign your account under Project Team.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {onCheckStatus && (
            <Button size="sm" variant="outline" className="h-9 rounded-xl text-xs" onClick={onCheckStatus}>
              Site Details
            </Button>
          )}
          {secondaryActionLabel && secondaryActionHref && (
            <Link href={secondaryActionHref}>
              <Button size="sm" className="h-9 rounded-xl text-xs gap-1">
                <span>{secondaryActionLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </Link>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
