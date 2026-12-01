import { createHmac, timingSafeEqual } from "node:crypto";

export const BOOKING_RECEIPT_COOKIE = "lk_booking_receipt";
export const BOOKING_RECEIPT_TTL_SECONDS = 900;

const RECEIPT_DOMAIN_SEPARATOR = "lk-booking-receipt-v1";
const VALID_APPOINTMENT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/i;

const getRawReceiptSecret = (): string | null => {
	const raw =
		process.env.BOOKING_RECEIPT_SECRET ||
		process.env.SUPABASE_SECRET_KEY ||
		process.env.SUPABASE_SERVICE_ROLE_KEY;

	if (typeof raw !== "string" || raw.trim().length === 0) {
		return null;
	}

	return raw;
};

const deriveSigningKey = (): Buffer | null => {
	const rawSecret = getRawReceiptSecret();
	if (!rawSecret) {
		return null;
	}

	return createHmac("sha256", rawSecret).update(RECEIPT_DOMAIN_SEPARATOR).digest();
};

const isValidAppointmentId = (appointmentId: string): boolean =>
	typeof appointmentId === "string" &&
	appointmentId.length > 0 &&
	!appointmentId.includes(".") &&
	VALID_APPOINTMENT_ID_PATTERN.test(appointmentId);

export const createBookingReceiptToken = (appointmentId: string): string | null => {
	if (!isValidAppointmentId(appointmentId)) {
		return null;
	}

	const key = deriveSigningKey();
	if (!key) {
		return null;
	}

	const expEpochSec = Math.floor(Date.now() / 1000) + BOOKING_RECEIPT_TTL_SECONDS;
	const payload = `${appointmentId}.${expEpochSec}`;
	const hmacHex = createHmac("sha256", key).update(payload).digest("hex");

	return `${payload}.${hmacHex}`;
};

export const verifyBookingReceiptToken = (
	token: string | undefined | null,
	expectedAppointmentId: string,
): boolean => {
	if (typeof token !== "string" || token.length === 0) {
		return false;
	}

	if (!isValidAppointmentId(expectedAppointmentId)) {
		return false;
	}

	const parts = token.split(".");
	if (parts.length !== 3) {
		return false;
	}

	const [appointmentId, expStr, providedHmacHex] = parts;
	if (!appointmentId || !expStr || !providedHmacHex) {
		return false;
	}

	if (!/^\d+$/.test(expStr) || !SHA256_HEX_PATTERN.test(providedHmacHex)) {
		return false;
	}

	const expEpochSec = Number.parseInt(expStr, 10);
	if (!Number.isSafeInteger(expEpochSec)) {
		return false;
	}

	const key = deriveSigningKey();
	if (!key) {
		return false;
	}

	const payload = `${appointmentId}.${expStr}`;
	const expectedHmac = createHmac("sha256", key).update(payload).digest();
	const providedHmac = Buffer.from(providedHmacHex, "hex");

	if (providedHmac.length !== expectedHmac.length) {
		return false;
	}

	if (!timingSafeEqual(providedHmac, expectedHmac)) {
		return false;
	}

	if (appointmentId !== expectedAppointmentId) {
		return false;
	}

	const nowEpochSec = Math.floor(Date.now() / 1000);
	return expEpochSec > nowEpochSec;
};
