import type { Metadata } from "next";
import Link from "next/link";
import { createAdminBookingAction, markVaccinationsCheckedAction } from "@/app/actions/admin-booking";
import { PriceList } from "@/components/price-list";
import { SameDayNotice } from "@/components/SameDayNotice";
import { SubmitButton } from "@/components/submit-button";
import { Flash } from "@/components/ui";
import {
  adminBookingHref,
  bookVisitButtonLabel,
  cleanCustomerSearch,
  confirmCreditButtonLabel,
  holdButtonLabel,
  isCustomerId,
  ownerBookingBlockReason,
  paidCashButtonLabel,
  paidRevolutButtonLabel,
  parseDogs,
  parseDuration,
  unpaidHoldExplanation,
  vaccinationStatusLabel,
  vaccinationsNeededMessage,
} from "@/lib/domain/admin-booking";
import { applyCredit, quotePrice } from "@/lib/domain/pricing";
import { addLondonDays, generateSlots, zonedDateTime } from "@/lib/domain/slots";
import { formatGbp, formatSlot, formatTime, londonTodayISO } from "@/lib/format";
import { loadPublicSettings, toPriceList } from "@/lib/settings";
import { ACTIVE_BOOKING_STATUSES } from "@/lib/site";
import { isBookingLive, tryServiceClient } from "@/lib/supabase/admin";
import type { ProfileRow } from "@/lib/types";
import { customerName } from "@/lib/types";

export const metadata: Metadata = { title: "New booking" };

export default async function NewBookingPage({
  searchParams,
}: {
  searchParams: Promise<{
    customer?: string;
    q?: string;
    dogs?: string;
    duration?: string;
    date?: string;
    starts?: string;
    error?: string;
    ok?: string;
  }>;
}) {
  if (!isBookingLive()) return null;
  const params = await searchParams;
  const service = tryServiceClient()!;
  const settings = await loadPublicSettings();
  const today = londonTodayISO();
  const dogs = parseDogs(params.dogs);
  const duration = parseDuration(dogs, params.duration);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.date || "") ? params.date! : today;
  const maxDate = addLondonDays(today, 90);
  const safeDate = date < today ? today : date > maxDate ? maxDate : date;
  const q = cleanCustomerSearch(params.q || "");
  const customerId = isCustomerId(params.customer) ? params.customer : "";

  let customer: ProfileRow | null = null;
  let missingCustomer = false;
  if (customerId) {
    const { data } = await service.from("profiles").select("*").eq("id", customerId).maybeSingle();
    customer = (data as ProfileRow | null) ?? null;
    missingCustomer = !customer;
  }

  let matches: ProfileRow[] = [];
  if (!customer) {
    let query = service.from("profiles").select("*").eq("role", "customer").order("created_at", { ascending: false }).limit(40);
    if (q) {
      query = query.or(`first_name.ilike.%${q}%,surname.ilike.%${q}%,email.ilike.%${q}%,mobile.ilike.%${q}%`);
    }
    const { data } = await query;
    matches = (data ?? []) as ProfileRow[];
  }

  const href = (extra: { dogs?: number; duration?: number; date?: string; starts?: string } = {}) =>
    adminBookingHref({
      customer: customer?.id,
      dogs: extra.dogs ?? dogs,
      duration: extra.duration ?? duration,
      date: extra.date ?? safeDate,
      starts: extra.starts,
    });

  const days = Array.from({ length: 21 }, (_, index) => addLondonDays(today, index));
  const quote = quotePrice(dogs, duration, toPriceList(settings));

  let slots: ReturnType<typeof generateSlots> = [];
  if (customer) {
    const { data } = await service
      .from("bookings")
      .select("starts_at, ends_at")
      .in("status", [...ACTIVE_BOOKING_STATUSES])
      .lt("starts_at", zonedDateTime(addLondonDays(safeDate, 1), 0, 0).toISOString())
      .gt("ends_at", zonedDateTime(safeDate, 0, 0).toISOString());
    slots = generateSlots({
      dateISO: safeDate,
      durationMinutes: duration,
      openHour: settings.open_hour,
      closeHour: settings.close_hour,
      busy: (data ?? []).map((row) => ({ startsAt: new Date(row.starts_at), endsAt: new Date(row.ends_at) })),
      shortNoticeEnabled: settings.short_notice_enabled,
    });
  }

  const starts = params.starts ? new Date(params.starts) : null;
  const chosen =
    starts && !Number.isNaN(starts.getTime())
      ? slots.find((slot) => slot.available && slot.startsAt.getTime() === starts.getTime())
      : undefined;

  let creditBalance = 0;
  if (customer) {
    const { data: credits } = await service.from("credits_ledger").select("amount_pence").eq("user_id", customer.id);
    creditBalance = (credits ?? []).reduce((sum, row) => sum + row.amount_pence, 0);
  }
  const money = quote.ok ? applyCredit(quote.pricePence, creditBalance) : null;
  const blockReason = customer ? ownerBookingBlockReason(customer) : null;
  const vaccinationsReady = customer?.vaccination_status === "verified";

  return (
    <div className="stack-lg">
      <div>
        <h1>New booking</h1>
        <p>Book a visit for a customer who has asked you to hold a space.</p>
      </div>
      <Flash error={params.error || (missingCustomer ? "That customer could not be found." : undefined)} ok={params.ok} />

      {!customer ? (
        <section className="stack">
          <h2 className="text-xl">Who is the booking for?</h2>
          <p>Search by name, email or mobile. They need an account on this website.</p>
          <form className="grid grid-cols-[1fr_auto] gap-2">
            <label className="stack">
              <span className="sr-only">Search customers</span>
              <input className="input" name="q" defaultValue={q} placeholder="Name, email or mobile" />
            </label>
            <button className="btn btn-quiet self-end" type="submit">
              Search
            </button>
          </form>
          {matches.length === 0 ? <p>No customers matched. Try another name, email or mobile.</p> : null}
          {matches.map((profile) => (
            <Link
              key={profile.id}
              href={adminBookingHref({ customer: profile.id, dogs, duration, date: safeDate })}
              className="card grid gap-1 no-underline"
            >
              <span className="font-semibold text-ink">
                {customerName(profile)}
                {profile.blocked ? " · paused" : ""}
              </span>
              <span>
                {profile.email} · {profile.mobile}
              </span>
              <span className="pill w-fit">{vaccinationStatusLabel(profile.vaccination_status)}</span>
            </Link>
          ))}
        </section>
      ) : (
        <>
          <section className="card stack">
            <h2 className="text-xl">{customerName(customer)}</h2>
            <p>
              {customer.email} · {customer.mobile}
            </p>
            <p className="pill w-fit">{vaccinationStatusLabel(customer.vaccination_status)}</p>
            <p>Credit {formatGbp(creditBalance)}</p>
            <Link href={adminBookingHref({ dogs, duration, date: safeDate })}>Choose a different customer</Link>
          </section>

          {blockReason ? <p className="card">{blockReason}</p> : null}

          {!blockReason && !vaccinationsReady ? (
            <section className="card stack">
              <h2 className="text-xl">Vaccinations need checking</h2>
              <p>{vaccinationsNeededMessage()}</p>
              <form action={markVaccinationsCheckedAction} className="stack">
                <input type="hidden" name="user_id" value={customer.id} />
                <input type="hidden" name="dogs" value={dogs} />
                <input type="hidden" name="duration" value={duration} />
                <input type="hidden" name="date" value={safeDate} />
                {params.starts ? <input type="hidden" name="starts" value={params.starts} /> : null}
                <label className="check">
                  <input name="checked" type="checkbox" required />
                  <span>I have checked this customer’s vaccination records.</span>
                </label>
                <SubmitButton>Mark vaccinations as checked</SubmitButton>
              </form>
            </section>
          ) : null}

          {!blockReason && vaccinationsReady ? (
            <>
              <PriceList settings={settings} />
              <section className="stack">
                <h2 className="text-xl">How many dogs?</h2>
                <div className="grid grid-cols-3 gap-2">
                  {[1, 2, 3, 4, 5, 6].map((count) => (
                    <Link
                      key={count}
                      className={`choice ${count === dogs ? "is-on" : ""}`}
                      href={href({ dogs: count, duration: count >= 3 ? 60 : duration })}
                    >
                      {count}
                    </Link>
                  ))}
                </div>
              </section>
              <section className="stack">
                <h2 className="text-xl">How long?</h2>
                <div className="grid grid-cols-2 gap-2">
                  {dogs <= 2 ? (
                    <Link className={`choice ${duration === 30 ? "is-on" : ""}`} href={href({ duration: 30 })}>
                      30 min
                    </Link>
                  ) : (
                    <p className="choice opacity-60">30 min not available for 3–6 dogs</p>
                  )}
                  <Link className={`choice ${duration === 60 ? "is-on" : ""}`} href={href({ duration: 60 })}>
                    60 min
                  </Link>
                </div>
                {quote.ok ? <p>This visit {formatGbp(quote.pricePence)}</p> : null}
              </section>
              <section className="stack">
                <h2 className="text-xl">Which day?</h2>
                <div className="day-scroll">
                  {days.map((day) => (
                    <Link
                      key={day}
                      className={`choice min-w-24 px-3 ${day === safeDate ? "is-on" : ""}`}
                      href={href({ date: day })}
                    >
                      {new Intl.DateTimeFormat("en-GB", {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        timeZone: "Europe/London",
                      }).format(new Date(`${day}T12:00:00Z`))}
                    </Link>
                  ))}
                </div>
                <form action="/admin/new-booking" className="grid grid-cols-[1fr_auto] gap-2">
                  <input type="hidden" name="customer" value={customer.id} />
                  <input type="hidden" name="dogs" value={dogs} />
                  <input type="hidden" name="duration" value={duration} />
                  <label className="stack">
                    <span className="label">Another day in the next 90 days</span>
                    <input className="input" type="date" name="date" min={today} max={maxDate} defaultValue={safeDate} />
                  </label>
                  <button className="btn btn-quiet self-end" type="submit">
                    Show
                  </button>
                </form>
              </section>
              <section className="stack">
                <h2 className="text-xl">Free times</h2>
                {!settings.short_notice_enabled ? <p className="muted">Bookings that start within the next hour are turned off.</p> : null}
                {safeDate === today ? <SameDayNotice /> : null}
                {slots.length === 0 ? <p>Nothing left on this day. Try another date.</p> : null}
                <div className="grid gap-2">
                  {slots.map((slot) =>
                    slot.available ? (
                      <Link
                        key={slot.startsAt.toISOString()}
                        className={`choice justify-between px-4 ${chosen?.startsAt.getTime() === slot.startsAt.getTime() ? "is-on" : ""}`}
                        href={href({ starts: slot.startsAt.toISOString() })}
                      >
                        <span>
                          {formatTime(slot.startsAt)}–{formatTime(slot.endsAt)}
                        </span>
                        <span className="text-sm font-normal">{slot.shortNotice ? "Short notice" : "Choose"}</span>
                      </Link>
                    ) : (
                      <p key={slot.startsAt.toISOString()} className="choice justify-between px-4 opacity-50">
                        <span>
                          {formatTime(slot.startsAt)}–{formatTime(slot.endsAt)}
                        </span>
                        <span className="text-sm">Booked</span>
                      </p>
                    ),
                  )}
                </div>
              </section>

              {chosen && quote.ok && money ? (
                <section className="card stack">
                  <h2 className="text-xl">Confirm this visit</h2>
                  <p className="text-xl font-semibold text-heading">{formatSlot(chosen.startsAt, chosen.endsAt)}</p>
                  <p>
                    {dogs} {dogs === 1 ? "dog" : "dogs"} · {duration} minutes
                  </p>
                  <PriceList settings={settings} />
                  <p>This visit {formatGbp(quote.pricePence)}</p>
                  {money.creditAppliedPence > 0 ? <p>Account credit used {formatGbp(money.creditAppliedPence)}</p> : null}
                  <p className="text-2xl font-semibold text-heading">To pay {formatGbp(money.amountDuePence)}</p>
                  {money.amountDuePence === 0 ? (
                    <p>Their account credit covers this visit. You can hold the slot and email them, or confirm it now.</p>
                  ) : null}
                  <p>{unpaidHoldExplanation()}</p>
                  <form action={createAdminBookingAction} className="stack">
                    <input type="hidden" name="user_id" value={customer.id} />
                    <input type="hidden" name="startsAt" value={chosen.startsAt.toISOString()} />
                    <input type="hidden" name="duration" value={duration} />
                    <input type="hidden" name="dogs" value={dogs} />
                    <label className="check">
                      <input name="know" type="checkbox" required />
                      <span>The dogs in this booking already know each other.</span>
                    </label>
                    <label className="check">
                      <input name="terms" type="checkbox" required />
                      <span>
                        The customer has agreed to the <Link href="/terms">terms and conditions</Link>.
                      </span>
                    </label>
                    <fieldset className="stack">
                      <legend className="label">What should happen?</legend>
                      <label className="check">
                        <input name="outcome" type="radio" value="hold" defaultChecked required />
                        <span>{holdButtonLabel(money.amountDuePence)}</span>
                      </label>
                      {money.amountDuePence === 0 ? (
                        <label className="check">
                          <input name="outcome" type="radio" value="confirm_credit" required />
                          <span>{confirmCreditButtonLabel()}</span>
                        </label>
                      ) : (
                        <>
                          <label className="check">
                            <input name="outcome" type="radio" value="paid_revolut" required />
                            <span>{paidRevolutButtonLabel()}</span>
                          </label>
                          <label className="check">
                            <input name="outcome" type="radio" value="paid_cash" required />
                            <span>{paidCashButtonLabel()}</span>
                          </label>
                        </>
                      )}
                    </fieldset>
                    <SubmitButton>{bookVisitButtonLabel()}</SubmitButton>
                  </form>
                </section>
              ) : null}
            </>
          ) : null}
        </>
      )}
    </div>
  );
}
