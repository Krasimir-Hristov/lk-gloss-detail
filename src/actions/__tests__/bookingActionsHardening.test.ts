import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createBooking } from "@/actions/booking";
import { addDaysBerlinIso, getBerlinTodayIso } from "@/lib/date/berlinDate";

const { mockRpc, mockCookieSet, mockIpHolder } = vi.hoisted(() => ({
	mockRpc: vi.fn(),
	mockCookieSet: vi.fn(),
	mockIpHolder: { value: "10.0.0.1" },
}));

vi.mock("next/headers", () => ({
	headers: vi.fn(async () => ({
		get: (name: string) => (name === "x-vercel-forwarded-for" ? mockIpHolder.value : null),
	})),
	cookies: vi.fn(async () => ({
		set: mockCookieSet,
		get: vi.fn(() => undefined),
	})),
}));

vi.mock("@/lib/supabase/service", () => ({
	createServiceClient: vi.fn(() => ({ rpc: mockRpc })),
}));

describe("Booking Server Action Hardening", () => {
	const todayIso = getBerlinTodayIso();
	const futureDate = addDaysBerlinIso(todayIso, 15);
	const VALID_UUID = "123e4567-e89b-12d3-a456-426614174000";

	const payload = {
		firstName: "John",
		lastName: "Doe",
		email: "john.doe@example.com",
		phone: "+4915123456789",
		selectedServiceIds: [VALID_UUID],
		bookingDate: futureDate,
	};

	beforeEach(() => {
		vi.clearAllMocks();
		vi.stubEnv("VERCEL", "1");
		vi.stubEnv("BOOKING_RECEIPT_SECRET", "test-secret-value");
		mockIpHolder.value = `10.0.0.${Math.floor(Math.random() * 9000) + 100}`;
		mockRpc.mockResolvedValue({ data: "appointment-uuid-123", error: null });
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("rejects a past Berlin date without calling the RPC", async () => {
		const result = await createBooking({ ...payload, bookingDate: addDaysBerlinIso(todayIso, -1) });

		expect(result).toEqual({ success: false, error: "INVALID_DATA" });
		expect(mockRpc).not.toHaveBeenCalled();
	});

	it("rejects over-long fields without calling the RPC", async () => {
		const result = await createBooking({ ...payload, firstName: "a".repeat(101) });

		expect(result).toEqual({ success: false, error: "INVALID_DATA" });
		expect(mockRpc).not.toHaveBeenCalled();
	});

	it("deduplicates selectedServiceIds before calling the RPC", async () => {
		await createBooking({ ...payload, selectedServiceIds: [VALID_UUID, VALID_UUID, VALID_UUID] });

		expect(mockRpc).toHaveBeenCalledWith(
			"create_booking",
			expect.objectContaining({ p_service_ids: [VALID_UUID] }),
		);
	});

	it("maps PAST_DATE and INVALID_SERVICES RPC errors to INVALID_DATA", async () => {
		mockRpc.mockResolvedValueOnce({ data: null, error: { message: "PAST_DATE" } });
		await expect(createBooking(payload)).resolves.toEqual({
			success: false,
			error: "INVALID_DATA",
		});

		mockRpc.mockResolvedValueOnce({ data: null, error: { message: "INVALID_SERVICES" } });
		await expect(createBooking(payload)).resolves.toEqual({
			success: false,
			error: "INVALID_DATA",
		});
	});

	it("returns TOO_MANY_REQUESTS on the 6th attempt from the same IP", async () => {
		mockIpHolder.value = "203.0.113.77";

		for (let attempt = 0; attempt < 5; attempt += 1) {
			await expect(createBooking(payload)).resolves.toEqual({
				success: true,
				appointmentId: "appointment-uuid-123",
			});
		}

		await expect(createBooking(payload)).resolves.toEqual({
			success: false,
			error: "TOO_MANY_REQUESTS",
		});
	});
});
