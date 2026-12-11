import { StatusPill } from "@/components/ui/StatusPill";

export type GscVerifyPresentation = {
  badge?: string;
  description: string;
  title: string;
};

type StepConnectGscHeaderProps = {
  connected: boolean;
  defaultDescription: string;
  defaultTitle: string;
  statusLabel: string;
  verifyPresentation?: GscVerifyPresentation;
};

export function StepConnectGscHeader({
  connected,
  defaultDescription,
  defaultTitle,
  statusLabel,
  verifyPresentation,
}: Readonly<StepConnectGscHeaderProps>) {
  const pill = connected ? <StatusPill label={statusLabel} size="sm" status="connected" /> : null;

  if (verifyPresentation) {
    return (
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-fg">{verifyPresentation.title}</span>
            {verifyPresentation.badge ? (
              <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent-text">
                {verifyPresentation.badge}
              </span>
            ) : null}
          </div>
          <p className="m-0 text-xs leading-relaxed text-fg-muted">
            {verifyPresentation.description}
          </p>
        </div>
        {pill}
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex flex-col items-start gap-2">
          <span className="text-sm font-semibold text-fg">{defaultTitle}</span>
          {pill}
        </span>
      </div>
      <p className="m-0 mt-2 text-[13px] leading-[1.5] text-fg-muted">{defaultDescription}</p>
    </>
  );
}
