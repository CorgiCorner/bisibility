import type { SetupCta, SetupStepState } from "@/lib/getting-started/setup-steps";
import { CircleNotchIcon as CircleNotch } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { ClockIcon as Clock } from "@phosphor-icons/react/dist/csr/Clock";
import { useFormatter, useTranslations } from "next-intl";
import { scheduledRunPresentation } from "./schedule-phrase";

type StepStateMetaProps = {
  hideRunCta?: boolean;
  id: string;
  now: Date;
  onCta: (cta: SetupCta) => void;
  state: SetupStepState;
};

export function StepStateMeta({
  hideRunCta = false,
  id,
  now,
  onCta,
  state,
}: Readonly<StepStateMetaProps>) {
  const format = useFormatter();
  const t = useTranslations("projectGettingStarted");
  if (state.family === "waiting") {
    const accelerate =
      hideRunCta && state.accelerate?.id === "run_first_check" ? undefined : state.accelerate;
    const time = format.dateTime(state.when.nextRunAt, {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: state.when.timezone,
    });
    const schedule = scheduledRunPresentation({ ...state.when, now });
    const scheduled =
      schedule.relative === "today"
        ? t("state.scheduledToday", { time, timezone: state.when.timezone })
        : schedule.relative === "tomorrow"
          ? t("state.scheduledTomorrow", { time, timezone: state.when.timezone })
          : t("state.scheduledInDays", {
              days: schedule.days,
              time,
              timezone: state.when.timezone,
            });
    return (
      <span
        className="pointer-events-auto relative z-10 mt-1 flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[12px] leading-5 text-fg-muted"
        id={id}
      >
        <Clock aria-hidden className="shrink-0" size={14} weight="regular" />
        <span>{accelerate ? `${scheduled} - ` : scheduled}</span>
        {accelerate ? (
          <button
            className="shrink-0 rounded-control font-semibold text-accent-text underline decoration-border underline-offset-2 outline-none hover:decoration-accent-text focus-visible:ring-2 focus-visible:ring-border-control"
            onClick={() => onCta(accelerate)}
            type="button"
          >
            {t("cta.run_first_check_now")}
          </button>
        ) : null}
      </span>
    );
  }
  if (state.family === "running") {
    return (
      <span className="mt-1 flex items-center gap-1.5 text-[12px] leading-5 text-fg-muted" id={id}>
        <CircleNotch aria-hidden className="motion-safe:animate-spin" size={14} weight="regular" />
        {t("state.running", state.progress)}
      </span>
    );
  }
  if (state.family === "blocked") {
    return (
      <span className="mt-1 block text-[12px] leading-5 text-fg-muted" id={id}>
        {t(`state.${state.reason}`)}
      </span>
    );
  }
  return null;
}
