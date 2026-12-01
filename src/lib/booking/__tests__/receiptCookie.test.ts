import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createBookingReceiptToken, verifyBookingReceiptToken } from "@/lib/booking/receiptCookie";

const VALID_ID = "appointment-123";
const SECRET = "test-secret-value";

describe("booking receipt cookie helpers", () => {
	beforeEach(() => {
		vi.stubEnv("BOOKING_RECEIPT_SECRET", "");
		vi.stubEnv("SUPABASE_SECRET_KEY", "");
		vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
	});

	afterEach(() => {
		vi.unstubAllEnvs();
		vi.useRealTimers();
	});

	describe("createBookingReceiptToken", () => {
		it("returns null (fail-closed) when no signing secret is configured", () => {
			expect(createBookingReceiptToken(VALID_ID)).toBeNull();
		});

		it("returns null for invalid appointment ids", () => {
			vi.stubEnv("BOOKING_RECEIPT_SECRET", SECRET);

			expect(createBookingReceiptToken("")).toBeNull();
			expect(createBookingReceiptToken("bad.id")).toBeNull();
			expect(createBookingReceiptToken("a".repeat(200))).toBeNull();
		});

		it("returns a dot-separated token when secret and id are valid", () => {
			vi.stubEnv("BOOKING_RECEIPT_SECRET", SECRET);

			const token = createBookingReceiptToken(VALID_ID);

			expect(token).not.toBeNull();
			expect(token?.split(".")).toHaveLength(3);
		});
	});

	describe("verifyBookingReceiptToken", () => {
		it("accepts a freshly signed token for the matching id", () => {
			vi.stubEnv("BOOKING_RECEIPT_SECRET", SECRET);

			const token = createBookingReceiptToken(VALID_ID);

			expect(token).not.toBeNull();
			expect(verifyBookingReceiptToken(token, VALID_ID)).toBe(true);
		});

		it("rejects a token with a tampered signature", () => {
			vi.stubEnv("BOOKING_RECEIPT_SECRET", SECRET);

			const token = createBookingReceiptToken(VALID_ID);
			expect(token).not.toBeNull();

			const tampered = token!.slice(0, -1) + (token!.endsWith("a") ? "b" : "a");
			expect(verifyBookingReceiptToken(tampered, VALID_ID)).toBe(false);
		});

		it("rejects a valid token presented for a different appointment id", () => {
			vi.stubEnv("BOOKING_RECEIPT_SECRET", SECRET);

			const token = createBookingReceiptToken(VALID_ID);
			expect(verifyBookingReceiptToken(token, "other-appointment")).toBe(false);
		});

		it("rejects an expired token after the TTL elapses", () => {
			vi.useFakeTimers();
			vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
			vi.stubEnv("BOOKING_RECEIPT_SECRET", SECRET);

			const token = createBookingReceiptToken(VALID_ID);
			expect(token).not.toBeNull();

			// Advance past the 15-minute TTL.
			vi.setSystemTime(new Date("2026-01-01T00:20:00.000Z"));
			expect(verifyBookingReceiptToken(token, VALID_ID)).toBe(false);
		});

		it("fails closed when the secret is missing at verification time", () => {
			vi.stubEnv("BOOKING_RECEIPT_SECRET", SECRET);

			const token = createBookingReceiptToken(VALID_ID);
			expect(token).not.toBeNull();

			vi.stubEnv("BOOKING_RECEIPT_SECRET", "");
			expect(verifyBookingReceiptToken(token, VALID_ID)).toBe(false);
		});
	});
});
