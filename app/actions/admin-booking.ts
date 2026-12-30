"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import {
  ADMIN_BOOKING_PATH,
  adminBookingHref,
  authoriseFailedMessage,
  canConfirmWithCredit,
  createdAuthorisedMessage,
  createdHoldMessage,
  creditDoesNotCoverMessage,
  isCustomerId,
  ownerBookingBlockReason,
  parseDuration,
  parseOutcome,
  paymentMethodForOutcome,
  shouldAuthoriseNow,
  vaccinationsNeededMessage,
} from "@/lib/domain/admin-booking";
import { addLondonDays, generateSlots, londonDateISO, zonedDateTime } from "@/lib/domain/slots";
import { publicDbError } from "@/lib/errors";
import { notifyAuthorized, notifyBookingCreated, notifyVaccinationVerified } from "@/lib/email/notify";
import { londonTodayISO } from "@/lib/format";
import { loadPublicSettings } from "@/lib/settings";
import { ACTIVE_BOOKING_STATUSES } from "@/lib/site";
import { isBookingLive, tryServiceClient } from "@/lib/supabase/admin";
import type { BookingRow, ProfileRow } from "@/lib/types";

async function requireOwner() {
  if (!isBookingLive()) redirect("/admin");
  const session = await getSession();
  if (!session) redirect("/login?next=/admin");
  if (session.profile.role !== "owner") redirect("/");
  return session;
}

function back(params: {
  customer?: string;
  dogs?: number;
  duration?: number;
  date?: string;
  starts?: string;
  error: string;
}): never {
  redirect(adminBookingHref(params));
}

async function busyForDate(dateISO: string) {
  const service = tryServiceClient();
  if (!service) return [];
  const start = zonedDateTime(dateISO, 0, 0).toISOString();
  const end = zonedDateTime(addLondonDays(dateISO, 1), 0, 0).toISOString();
  const { data } = await service
    .from("bookings")
    .select("starts_at, ends_at")
    .in("status", [...ACTIVE_BOOKING_STATUSES])
    .lt("starts_at", end)
    .gt("ends_at", start);
  return (data ?? []).map((row) => ({
    startsAt: new Date(row.starts_at),
    endsAt: new Date(row.ends_at),
  }));
}

async function loadCustomer(userId: string): Promise<ProfileRow | null> {
  const service = tryServiceClient();
  if (!service) return null;
  const { data } = await service.from("profiles").select("*").eq("id", userId).maybeSingle();
  return (data as ProfileRow | null) ?? null;
}

export async function markVaccinationsCheckedAction(formData: FormData) {
  const session = await requireOwner();
  const userId = String(formData.get("user_id") || "");
  const dogs = Number(formData.get("dogs") || 1);
  const duration = Number(formData.get("duration") || 60);
  const date = String(formData.get("date") || "");
  const starts = String(formData.get("starts") || "");
  if (!isCustomerId(userId)) {
    redirect(`${ADMIN_BOOKING_PATH}?error=` + encodeURIComponent("Choose a customer first."));
  }
  if (formData.get("checked") !== "on") {
    back({
      customer: userId,
      dogs,
      duration,
      date,
      starts,
      error: "Tick the box to confirm you have checked this customer’s vaccination records.",
    });
  }
  const profile = await loadCustomer(userId);
  if (!profile) {
    redirect(`${ADMIN_BOOKING_PATH}?error=` + encodeURIComponent("That customer could not be found."));
  }
  const blocked = ownerBookingBlockReason(profile);
  if (blocked) {
    back({ customer: userId, dogs, duration, date, starts, error: blocked });
  }
  if (profile.vaccination_status === "verified") {
    const next = adminBookingHref({ customer: userId, dogs, duration, date, starts });
    redirect(next + (next.includes("?") ? "&" : "?") + "ok=" + encodeURIComponent("Vaccinations are already checked. You can continue."));
  }
  const service = tryServiceClient()!;
  await service
    .from("vaccination_documents")
    .update({ status: "verified", reviewed_at: new Date().toISOString(), reviewed_by: session.userId })
    .eq("user_id", userId)
    .eq("status", "pending");
  const { error } = await service
    .from("profiles")
    .update({
      vaccination_status: "verified",
      vaccination_reject_reason: null,
      vaccination_expiry_reminded_on: null,
    })
    .eq("id", userId);
  if (error) {
    back({
      customer: userId,
      dogs,
      duration,
      date,
      starts,
      error: "Could not mark the vaccinations as checked. Please try again.",
    });
  }
  try {
    await notifyVaccinationVerified(profile);
  } catch (err) {
    console.error(err);
  }
  const next = adminBookingHref({ customer: userId, dogs, duration, date, starts });
  redirect(next + (next.includes("?") ? "&" : "?") + "ok=" + encodeURIComponent("Vaccinations marked as checked. You can book now."));
}

export async function createAdminBookingAction(formData: FormData) {
  const session = await requireOwner();
  const userId = String(formData.get("user_id") || "");
  const startsAt = new Date(String(formData.get("startsAt") || ""));
  const dogs = Number(formData.get("dogs"));
  const duration = parseDuration(dogs, Number(formData.get("duration")));
  const outcome = parseOutcome(String(formData.get("outcome") || ""));
  const dateISO = Number.isNaN(startsAt.getTime()) ? "" : londonDateISO(startsAt);
  const starts = Number.isNaN(startsAt.getTime()) ? "" : startsAt.toISOString();

  if (!isCustomerId(userId)) {
    redirect(`${ADMIN_BOOKING_PATH}?error=` + encodeURIComponent("Choose a customer first."));
  }
  function fail(error: string): never {
    back({ customer: userId, dogs, duration, date: dateISO, starts, error });
  }

  if (!outcome) fail("Choose whether to hold the slot or confirm it now.");
  if (formData.get("know") !== "on") {
    fail("Tick that the dogs already know each other.");
  }
  if (formData.get("terms") !== "on") {
    fail("Tick that the customer has agreed to the terms and conditions.");
  }
  if (![1, 2, 3, 4, 5, 6].includes(dogs) || ![30, 60].includes(duration) || Number.isNaN(startsAt.getTime())) {
    fail("Choose a free time from the list.");
  }

  const loaded = await loadCustomer(userId);
  if (!loaded) fail("That customer could not be found.");
  const profile = loaded;
  const blocked = ownerBookingBlockReason(profile);
  if (blocked) fail(blocked);
  if (profile.vaccination_status !== "verified") {
    fail(vaccinationsNeededMessage());
  }

  const settings = await loadPublicSettings();
  const today = londonTodayISO();
  if (dateISO < today || dateISO > addLondonDays(today, 90)) {
    fail("Choose a date in the next 90 days.");
  }
  const slots = generateSlots({
    dateISO,
    durationMinutes: duration,
    openHour: settings.open_hour,
    closeHour: settings.close_hour,
    busy: await busyForDate(dateISO),
    shortNoticeEnabled: settings.short_notice_enabled,
  });
  const offered = slots.some((slot) => slot.available && slot.startsAt.getTime() === startsAt.getTime());
  if (!offered) {
    fail("That slot is no longer available. Please choose another.");
  }

  const service = tryServiceClient();
  if (!service) redirect("/admin");
  const { data, error } = await service.rpc("create_booking", {
    p_user_id: userId,
    p_starts_at: startsAt.toISOString(),
    p_duration_minutes: duration,
    p_dog_count: dogs,
    p_dogs_know_each_other: true,
    p_terms_accepted: true,
  });
  if (error || !data) {
    fail(publicDbError(error));
  }
  const booking = data as BookingRow;

  if (!canConfirmWithCredit(outcome, booking.amount_due_pence)) {
    redirect(
      `/admin/bookings/${booking.reference}?error=` + encodeURIComponent(creditDoesNotCoverMessage()),
    );
  }

  if (!shouldAuthoriseNow(outcome)) {
    try {
      await notifyBookingCreated(booking, profile, { notifyOwner: false });
    } catch (err) {
      console.error(err);
    }
    redirect(
      `/admin/bookings/${booking.reference}?ok=` + encodeURIComponent(createdHoldMessage(booking.amount_due_pence)),
    );
  }

  const { data: authorised, error: authoriseError } = await service.rpc("authorize_booking", {
    p_actor: session.userId,
    p_booking_id: booking.id,
    p_method: paymentMethodForOutcome(outcome),
  });
  if (authoriseError || !authorised) {
    redirect(
      `/admin/bookings/${booking.reference}?error=` +
        encodeURIComponent(authoriseFailedMessage(publicDbError(authoriseError))),
    );
  }
  const payload = authorised as {
    booking: BookingRow;
    gate_code: string;
    check_in_code: string;
    already: boolean;
  };
  payload.booking.check_in_code = payload.check_in_code;
  if (!payload.already) {
    try {
      await notifyAuthorized(payload.booking, profile, payload.gate_code || "");
    } catch (err) {
      console.error(err);
    }
  }
  redirect(`/admin/bookings/${booking.reference}?ok=` + encodeURIComponent(createdAuthorisedMessage()));
}
