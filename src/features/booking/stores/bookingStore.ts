"use client";

import { create } from "zustand";

import {
	BookingClientInfoSchema,
	BookingDateSchema,
	BookingServicesSchema,
	PreselectedServicesSchema,
} from "@/features/booking/schemas/bookingSchema";

import type {
	BookingClientInfo,
	BookingDate,
	BookingServices,
} from "@/features/booking/schemas/bookingSchema";

type BookingStep = 1 | 2 | 3 | 4;

type BookingState = BookingClientInfo &
	BookingServices &
	BookingDate & {
		step: BookingStep;
		isSubmitting: boolean;
		submitError: string | null;
		completedAppointmentId: string | null;
	};

type BookingActions = {
	setStep: (step: BookingStep) => void;
	nextStep: () => void;
	prevStep: () => void;
	setClientInfo: (data: BookingClientInfo) => void;
	setServices: (data: BookingServices) => void;
	setDate: (data: BookingDate) => void;
	setPreselectedServices: (serviceIds: string[]) => void;
	setIsSubmitting: (isSubmitting: boolean) => void;
	setSubmitError: (error: string | null) => void;
	markCompleted: (appointmentId: string) => void;
	reset: () => void;
};

const initialState: BookingState = {
	step: 1,
	firstName: "",
	lastName: "",
	email: "",
	phone: "",
	carDescription: "",
	gdprAccepted: false,
	selectedServiceIds: [],
	bookingDate: "",
	isSubmitting: false,
	submitError: null,
	completedAppointmentId: null,
};

export const useBookingStore = create<BookingState & BookingActions>()((set, get) => ({
	...initialState,

	setStep: (step) => set({ step }),

	nextStep: () => {
		const { step } = get();
		if (step < 4) set({ step: (step + 1) as BookingStep });
	},

	prevStep: () => {
		const { step } = get();
		if (step > 1) set({ step: (step - 1) as BookingStep });
	},

	setClientInfo: (data) => {
		const parsed = BookingClientInfoSchema.safeParse(data);
		if (parsed.success) {
			set({ ...parsed.data });
		} else {
			console.error("[booking-store] setClientInfo validation failed:", parsed.error.issues);
		}
	},

	setServices: (data) => {
		const parsed = BookingServicesSchema.safeParse(data);
		if (parsed.success) {
			set({ ...parsed.data });
		} else {
			console.error("[booking-store] setServices validation failed:", parsed.error.issues);
		}
	},

	setDate: (data) => {
		const parsed = BookingDateSchema.safeParse(data);
		if (parsed.success) {
			set({ ...parsed.data });
		} else {
			console.error("[booking-store] setDate validation failed:", parsed.error.issues);
		}
	},

	setPreselectedServices: (serviceIds) => {
		const parsed = PreselectedServicesSchema.safeParse({
			selectedServiceIds: serviceIds,
		});
		if (parsed.success) {
			set({ selectedServiceIds: parsed.data.selectedServiceIds });
		} else {
			console.error(
				"[booking-store] setPreselectedServices validation failed:",
				parsed.error.issues,
			);
		}
	},

	setIsSubmitting: (isSubmitting) => set({ isSubmitting }),

	setSubmitError: (submitError) => set({ submitError }),

	markCompleted: (appointmentId) => {
		const trimmedId = appointmentId.trim();
		if (!trimmedId) return;
		set({
			completedAppointmentId: trimmedId,
			isSubmitting: false,
			submitError: null,
		});
	},

	reset: () => set(initialState),
}));
