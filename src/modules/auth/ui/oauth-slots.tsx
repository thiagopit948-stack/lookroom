import { Button } from '@/components/ui/button';

function GoogleMark() {
  return (
    <svg aria-hidden="true" width="19" height="19" viewBox="0 0 18 18">
      <path fill="#4285F4" d="M17.64 9.205c0-.639-.057-1.252-.164-1.841H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.614Z"/>
      <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.181l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A9 9 0 0 0 9 18Z"/>
      <path fill="#FBBC05" d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A9 9 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332Z"/>
      <path fill="#EA4335" d="M9 3.58c1.321 0 2.507.454 3.44 1.346l2.581-2.581C13.463.892 11.426 0 9 0A9 9 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58Z"/>
    </svg>
  );
}

function DiscordMark() {
  return (
    <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="#5865F2">
      <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.211.375-.445.864-.609 1.249a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.618-1.249.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.675 4.37a.07.07 0 0 0-.032.027C.533 9.046-.319 13.58.099 18.057a.082.082 0 0 0 .031.056 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.027c.462-.63.873-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128l.372-.291a.074.074 0 0 1 .077-.011c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01l.373.292a.077.077 0 0 1-.006.128c-.598.35-1.22.65-1.873.891a.077.077 0 0 0-.041.107c.36.698.771 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.055c.5-5.177-.839-9.674-3.549-13.66a.061.061 0 0 0-.03-.028ZM8.02 15.33c-1.183 0-2.157-1.086-2.157-2.419s.955-2.419 2.157-2.419c1.211 0 2.176 1.095 2.157 2.42 0 1.332-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.086-2.157-2.419s.955-2.419 2.157-2.419c1.211 0 2.176 1.095 2.157 2.42 0 1.332-.946 2.418-2.157 2.418Z"/>
    </svg>
  );
}
export interface PreparedOAuthSlotsProps {
  readonly sectionLabel: string;
  readonly googleLabel: string;
  readonly discordLabel: string;
  readonly dividerLabel: string;
  readonly availabilityLabel: string;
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
  availabilityLabel,
}: PreparedOAuthSlotsProps) {
  return (
    <div aria-label={sectionLabel} className="space-y-3">
      <div className="relative flex items-center py-1">
        <div className="grow border-t border-subtle" />
        <span className="mx-3 shrink text-xs text-muted">{dividerLabel}</span>
        <div className="grow border-t border-subtle" />
      </div>
      <div className="grid gap-2">
        {[{ label: googleLabel, Mark: GoogleMark }, { label: discordLabel, Mark: DiscordMark }].map(({ label, Mark }) => (
          <Button key={label} variant="outline" disabled className="relative w-full justify-between text-xs">
            <span className="flex items-center gap-2 text-left"><span className="pointer-events-none shrink-0"><Mark /></span>{label}</span>
            <span className="rounded-full bg-elevated px-3 py-1">{availabilityLabel}</span>
          </Button>
        ))}
      </div>
    </div>
  );
}