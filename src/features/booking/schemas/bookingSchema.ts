import { z } from "zod";

import { isValidIsoCalendarDate } from "@/lib/date/berlinDate";

export const BookingClientInfoSchema = z.object({
	firstName: z.string().trim().min(1, "firstNameRequired").max(100, "firstNameRequired"),
	lastName: z.string().trim().min(1, "lastNameRequired").max(100, "lastNameRequired"),
	email: z.string().trim().email("invalidEmail").max(320, "invalidEmail"),
	phone: z.string().trim().min(6, "invalidPhone").max(30, "invalidPhone"),
	carDescription: z.string().trim().max(1000, "carDescriptionTooLong").optional(),
	gdprAccepted: z.boolean().refine((value) => value === true, {
		message: "gdprRequired",
	}),
});

export const BookingServicesSchema = z.object({
	selectedServiceIds: z
		.array(z.string().uuid())
		.min(1, "selectMinServices")
		.max(20, "selectMinServices"),
});

export const PreselectedServicesSchema = z.object({
	selectedServiceIds: z.array(z.string().uuid()).max(20, "selectMinServices"),
});

export const BookingDateSchema = z.object({
	bookingDate: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/, "invalidDate")
		.refine(isValidIsoCalendarDate, { message: "invalidDate" }),
});

export const BookingFormSchema =
	BookingClientInfoSchema.merge(BookingServicesSchema).merge(BookingDateSchema);

export const CreateBookingActionSchema = BookingFormSchema.omit({ gdprAccepted: true });

export type BookingClientInfo = z.infer<typeof BookingClientInfoSchema>;
export type BookingServices = z.infer<typeof BookingServicesSchema>;
export type BookingDate = z.infer<typeof BookingDateSchema>;
export type BookingFormData = z.infer<typeof BookingFormSchema>;
export type CreateBookingActionInput = z.infer<typeof CreateBookingActionSchema>;

export type BookingErrorCode =
	| "DATE_TAKEN"
	| "DATE_BLOCKED"
	| "INVALID_DATA"
	| "TOO_MANY_REQUESTS"
	| "INTERNAL_ERROR";
