import { describe, expect, it } from "vitest";
import {
  adminBookingHref,
  authoriseFailedMessage,
  cleanCustomerSearch,
  confirmCreditButtonLabel,
  createdAuthorisedMessage,
  createdHoldMessage,
  creditCoversVisit,
  holdButtonLabel,
  isCustomerId,
  ownerBookingBlockReason,
  paidCashButtonLabel,
  paidRevolutButtonLabel,
  parseDogs,
  parseDuration,
  bookVisitButtonLabel,
  canConfirmWithCredit,
  creditDoesNotCoverMessage,
  parseOutcome,
  paymentMethodForOutcome,
  shouldAuthoriseNow,
  unpaidHoldExplanation,
  unpaidHoldUntil,
  vaccinationStatusLabel,
  vaccinationsNeededMessage,
} from "./admin-booking";

describe("admin booking helpers", () => {
  it("accepts a customer id and rejects junk", () => {
    expect(isCustomerId("2c1b0a9e-4d3c-4b2a-9180-abcdef123456")).toBe(true);
    expect(isCustomerId("not-an-id")).toBe(false);
    expect(isCustomerId("")).toBe(false);
  });

  it("cleans a name, email or phone search", () => {
    expect(cleanCustomerSearch("  Ada, Lovelace%  ")).toBe("Ada Lovelace");
    expect(cleanCustomerSearch("07921_136975")).toBe("07921136975");
    expect(cleanCustomerSearch("x".repeat(80))).toHaveLength(60);
  });

  it("keeps dog counts and forces 60 minutes for 3–6 dogs", () => {
    expect(parseDogs("4")).toBe(4);
    expect(parseDogs("9")).toBe(1);
    expect(parseDuration(2, "30")).toBe(30);
    expect(parseDuration(3, "30")).toBe(60);
    expect(parseDuration(1, "60")).toBe(60);
  });

  it("reads the two booking outcomes, including credit and cash", () => {
    expect(parseOutcome("hold")).toBe("hold");
    expect(parseOutcome("paid_revolut")).toBe("paid_revolut");
    expect(parseOutcome("paid_cash")).toBe("paid_cash");
    expect(parseOutcome("confirm_credit")).toBe("confirm_credit");
    expect(parseOutcome("later")).toBeNull();
    expect(shouldAuthoriseNow("hold")).toBe(false);
    expect(shouldAuthoriseNow("paid_cash")).toBe(true);
    expect(paymentMethodForOutcome("paid_cash")).toBe("cash");
    expect(paymentMethodForOutcome("paid_revolut")).toBe("revolut");
    expect(paymentMethodForOutcome("confirm_credit")).toBe("revolut");
    expect(canConfirmWithCredit("confirm_credit", 0)).toBe(true);
    expect(canConfirmWithCredit("confirm_credit", 700)).toBe(false);
    expect(canConfirmWithCredit("paid_cash", 700)).toBe(true);
    expect(canConfirmWithCredit("hold", 700)).toBe(true);
    expect(creditDoesNotCoverMessage()).toMatch(/not fully covered by credit/);
    expect(bookVisitButtonLabel()).toBe("Book this visit");
  });

  it("builds a phone-friendly booking link that keeps the customer selected", () => {
    expect(
      adminBookingHref({
        customer: "2c1b0a9e-4d3c-4b2a-9180-abcdef123456",
        dogs: 2,
        duration: 30,
        date: "2026-11-10",
      }),
    ).toBe(
      "/admin/new-booking?customer=2c1b0a9e-4d3c-4b2a-9180-abcdef123456&dogs=2&duration=30&date=2026-11-10",
    );
  });

  it("explains vaccination status in plain English", () => {
    expect(vaccinationStatusLabel("none")).toBe("Vaccination records not sent yet");
    expect(vaccinationStatusLabel("pending")).toBe("Vaccination records waiting to be checked");
    expect(vaccinationStatusLabel("verified")).toBe("Vaccinations checked");
    expect(vaccinationsNeededMessage()).toMatch(/in person or they have told you by phone/);
  });

  it("blocks paused accounts and non-customers", () => {
    expect(ownerBookingBlockReason({ role: "customer", blocked: false })).toBeNull();
    expect(ownerBookingBlockReason({ role: "customer", blocked: true })).toMatch(/paused/);
    expect(ownerBookingBlockReason({ role: "owner", blocked: false })).toMatch(/not a customer/);
  });

  it("tells the owner how long an unpaid slot is held", () => {
    const booked = new Date("2026-11-02T10:00:00.000Z");
    const later = new Date("2026-11-05T10:00:00.000Z");
    const soon = new Date("2026-11-02T10:30:00.000Z");
    expect(unpaidHoldUntil(booked, later).toISOString()).toBe("2026-11-03T10:00:00.000Z");
    expect(unpaidHoldUntil(booked, soon).toISOString()).toBe(soon.toISOString());
    expect(unpaidHoldExplanation()).toMatch(/24 hours/);
    expect(unpaidHoldExplanation()).toMatch(/60 minutes/);
    expect(unpaidHoldExplanation()).toMatch(/released/);
  });

  it("uses credit-aware button labels and success messages", () => {
    expect(creditCoversVisit(0)).toBe(true);
    expect(creditCoversVisit(700)).toBe(false);
    expect(holdButtonLabel(0)).toBe("Hold the slot and email them");
    expect(holdButtonLabel(1200)).toBe("Hold the slot and email them to pay");
    expect(confirmCreditButtonLabel()).toBe("Confirm now — credit covers this visit");
    expect(paidRevolutButtonLabel()).toBe("Already paid by Revolut — confirm now");
    expect(paidCashButtonLabel()).toBe("Already paid cash — confirm now");
    expect(createdHoldMessage(0)).toMatch(/credit covers/);
    expect(createdHoldMessage(1200)).toMatch(/asked to pay/);
    expect(createdAuthorisedMessage()).toMatch(/confirmed/);
    expect(authoriseFailedMessage("Try again.")).toMatch(/slot is held/);
  });
});
