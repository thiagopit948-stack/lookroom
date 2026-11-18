import { Button } from '@/components/ui/button';

export interface PreparedOAuthSlotsProps {
  readonly sectionLabel: string;
  readonly googleLabel: string;
  readonly discordLabel: string;
  readonly dividerLabel: string;
}

/**
 * Slots visuais desacoplados preparando a arquitetura de interface para
 * login social futuro (Google e Discord), desativados nesta etapa inicial.
 */
export function PreparedOAuthSlots({
  sectionLabel,
  googleLabel,
  discordLabel,
  dividerLabel,
}: PreparedOAuthSlotsProps) {
  return (
    <div aria-label={sectionLabel} className="space-y-3">
      <div className="grid gap-2.5 sm:grid-cols-2">
        <Button variant="outline" size="md" disabled className="w-full text-xs">
          {googleLabel}
        </Button>
        <Button variant="outline" size="md" disabled className="w-full text-xs">
          {discordLabel}
        </Button>
      </div>

      <div className="relative flex items-center py-1">
        <div className="grow border-t border-subtle" />
        <span className="mx-3 shrink text-xs text-muted">{dividerLabel}</span>
        <div className="grow border-t border-subtle" />
      </div>
    </div>
  );
}
