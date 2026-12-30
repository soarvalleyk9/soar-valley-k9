import { paymentDeadline } from "./deadline";

export const ADMIN_BOOKING_PATH = "/admin/new-booking";

export type AdminBookingOutcome = "hold" | "paid_revolut" | "paid_cash" | "confirm_credit";

export type AdminBookingQuery = {
  customer?: string;
  q?: string;
  dogs?: number;
  duration?: number;
  date?: string;
  starts?: string;
  error?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isCustomerId(value: string | undefined | null): value is string {
  return Boolean(value && UUID.test(value));
}

/** Strip characters that would break a PostgREST `or` filter. */
export function cleanCustomerSearch(value: string): string {
  return value.replace(/[%_,]/g, "").trim().slice(0, 60);
}

export function parseDogs(value: string | number | undefined): number {
  const dogs = Number(value);
  return [1, 2, 3, 4, 5, 6].includes(dogs) ? dogs : 1;
}

export function parseDuration(dogs: number, value: string | number | undefined): 30 | 60 {
  if (dogs >= 3) return 60;
  return Number(value) === 30 ? 30 : 60;
}

export function parseOutcome(value: string | undefined | null): AdminBookingOutcome | null {
  if (value === "hold" || value === "paid_revolut" || value === "paid_cash" || value === "confirm_credit") {
    return value;
  }
  return null;
}

export function paymentMethodForOutcome(outcome: AdminBookingOutcome): "revolut" | "cash" {
  return outcome === "paid_cash" ? "cash" : "revolut";
}

export function shouldAuthoriseNow(outcome: AdminBookingOutcome): boolean {
  return outcome !== "hold";
}

/** Credit confirmation is only allowed when nothing is left to pay. */
export function canConfirmWithCredit(outcome: AdminBookingOutcome, amountDuePence: number): boolean {
  if (outcome !== "confirm_credit") return true;
  return amountDuePence <= 0;
}

export function adminBookingHref(params: AdminBookingQuery): string {
  const search = new URLSearchParams();
  if (params.customer) search.set("customer", params.customer);
  if (params.q) search.set("q", params.q);
  if (params.dogs) search.set("dogs", String(params.dogs));
  if (params.duration) search.set("duration", String(params.duration));
  if (params.date) search.set("date", params.date);
  if (params.starts) search.set("starts", params.starts);
  if (params.error) search.set("error", params.error);
  const query = search.toString();
  return query ? `${ADMIN_BOOKING_PATH}?${query}` : ADMIN_BOOKING_PATH;
}

export function vaccinationStatusLabel(status: string): string {
  if (status === "verified") return "Vaccinations checked";
  if (status === "pending") return "Vaccination records waiting to be checked";
  if (status === "rejected") return "Vaccination records were rejected";
  return "Vaccination records not sent yet";
}

export function unpaidHoldExplanation(): string {
  return "If they still need to pay, the slot is held for 24 hours, or until the visit starts if that is sooner. If the visit starts within the next hour, it is held for 60 minutes, or until the visit starts if that is sooner. After that, an unpaid slot is released.";
}

export function unpaidHoldUntil(bookedAt: Date, slotStart: Date): Date {
  return paymentDeadline(bookedAt, slotStart);
}

export function ownerBookingBlockReason(profile: {
  role: string;
  blocked: boolean;
}): string | null {
  if (profile.role !== "customer") return "This account is not a customer account.";
  if (profile.blocked) return "This account is paused, so they cannot be booked in.";
  return null;
}

export function vaccinationsNeededMessage(): string {
  return "This customer’s vaccination records have not been checked yet, so the field cannot be booked. If you have seen the card in person or they have told you by phone, mark them as checked below, then continue.";
}

export function creditCoversVisit(amountDuePence: number): boolean {
  return amountDuePence <= 0;
}

export function holdButtonLabel(amountDuePence: number): string {
  return creditCoversVisit(amountDuePence)
    ? "Hold the slot and email them"
    : "Hold the slot and email them to pay";
}

export function confirmCreditButtonLabel(): string {
  return "Confirm now — credit covers this visit";
}

export function paidRevolutButtonLabel(): string {
  return "Already paid by Revolut — confirm now";
}

export function paidCashButtonLabel(): string {
  return "Already paid cash — confirm now";
}

export function createdHoldMessage(amountDuePence: number): string {
  return creditCoversVisit(amountDuePence)
    ? "The slot is held. The customer has been emailed that their credit covers this visit."
    : "The slot is held. The customer has been emailed and asked to pay.";
}

export function createdAuthorisedMessage(): string {
  return "The visit is confirmed. The customer has been emailed.";
}

export function authoriseFailedMessage(detail: string): string {
  return `The slot is held, but confirming failed. ${detail} You can authorise it from this page.`;
}

export function creditDoesNotCoverMessage(): string {
  return "The slot is held, but this visit is not fully covered by credit, so it was not confirmed. Authorise it from this page only if payment has been received.";
}

export function bookVisitButtonLabel(): string {
  return "Book this visit";
}
