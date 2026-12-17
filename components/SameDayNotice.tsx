import {
  SAME_DAY_NOTICE_BODY,
  SAME_DAY_NOTICE_CONTACT,
  SAME_DAY_NOTICE_LEAD,
  SAME_DAY_PHONE_DISPLAY,
  SAME_DAY_PHONE_TEL,
} from "@/lib/same-day-notice";

export function SameDayNotice({
  variant = "today",
  className = "card muted",
}: {
  /** "today" leads with "Booking for today?". "general" is the always-on prices line. */
  variant?: "today" | "general";
  className?: string;
}) {
  return (
    <p className={className}>
      {variant === "today" ? <>{SAME_DAY_NOTICE_LEAD} </> : null}
      {SAME_DAY_NOTICE_BODY} {SAME_DAY_NOTICE_CONTACT}{" "}
      <a href={`tel:${SAME_DAY_PHONE_TEL}`}>{SAME_DAY_PHONE_DISPLAY}</a>.
    </p>
  );
}
