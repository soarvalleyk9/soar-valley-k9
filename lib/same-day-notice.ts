/** One wording for the same-day booking notice, shared by the site, terms, and emails. */

export const SAME_DAY_PHONE_DISPLAY = "07921 136975";
export const SAME_DAY_PHONE_TEL = "07921136975";

export const SAME_DAY_NOTICE_LEAD = "Booking for today?";
export const SAME_DAY_NOTICE_BODY =
  "Same-day bookings may need you to contact us so we can confirm your slot and that your payment has been received.";
export const SAME_DAY_NOTICE_CONTACT = "Call or text";

export function sameDayNoticeText(variant: "today" | "general" = "today"): string {
  const sentence = `${SAME_DAY_NOTICE_BODY} ${SAME_DAY_NOTICE_CONTACT} ${SAME_DAY_PHONE_DISPLAY}.`;
  return variant === "today" ? `${SAME_DAY_NOTICE_LEAD} ${sentence}` : sentence;
}

export const SAME_DAY_NOTICE_GENERAL = sameDayNoticeText("general");

export function sameDayNoticeEmailHtml(): string {
  return `<p style="margin:16px 0 0;font-size:16px;line-height:1.5;">${SAME_DAY_NOTICE_LEAD} ${SAME_DAY_NOTICE_BODY} ${SAME_DAY_NOTICE_CONTACT} <a href="tel:${SAME_DAY_PHONE_TEL}" style="color:#2F5D7B;">${SAME_DAY_PHONE_DISPLAY}</a>.</p>`;
}
