"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Controller, useForm } from "react-hook-form";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { ContactFormSchema } from "@/features/contact/schemas/contactSchema";

import type { ContactFormData } from "@/features/contact/schemas/contactSchema";

export const ContactForm: React.FC = () => {
	const t = useTranslations("Contact.form");
	const [status, setStatus] = React.useState<"idle" | "loading" | "success" | "error">("idle");
	const [errorKey, setErrorKey] = React.useState<
		"rateLimited" | "invalidData" | "submitError" | null
	>(null);

	const {
		control,
		handleSubmit,
		reset,
		formState: { errors },
	} = useForm<ContactFormData>({
		resolver: zodResolver(ContactFormSchema),
		defaultValues: { name: "", email: "", phone: "", message: "" },
	});

	const onSubmit = async (data: ContactFormData) => {
		setStatus("loading");
		setErrorKey(null);
		try {
			const response = await fetch("/api/contact", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify(data),
			});
			const result = (await response.json().catch(() => null)) as {
				success: boolean;
				error?: string;
			} | null;

			if (result?.success) {
				setStatus("success");
				reset();
				return;
			}

			setStatus("error");
			const rawError = result?.error;
			if (!response.ok && (response.status === 429 || rawError === "TOO_MANY_REQUESTS")) {
				setErrorKey("rateLimited");
			} else if (rawError === "INVALID_DATA") {
				setErrorKey("invalidData");
			} else {
				setErrorKey("submitError");
			}
		} catch {
			setStatus("error");
			setErrorKey("submitError");
		}
	};

	if (status === "success") {
		return (
			<div className="flex flex-col items-center gap-4 rounded-2xl border border-[#7b2dff]/30 bg-[#1a1a2e] p-8 text-center">
				<div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#7b2dff]/20">
					<Check className="h-7 w-7 text-[#7b2dff]" />
				</div>
				<p className="text-lg font-semibold text-white">{t("submitSuccess")}</p>
			</div>
		);
	}

	return (
		<form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5">
			<div className="space-y-2">
				<Label htmlFor="contact-name">{t("name")}</Label>
				<Controller
					name="name"
					control={control}
					render={({ field }) => (
						<Input
							id="contact-name"
							placeholder={t("namePlaceholder")}
							disabled={status === "loading"}
							className="h-11 border-[#4a4456] bg-[#1a1a2e] text-base text-white placeholder:text-[#888] sm:text-sm"
							{...field}
						/>
					)}
				/>
				{errors.name ? (
					<p className="text-sm text-red-400">{t(errors.name.message as string)}</p>
				) : null}
			</div>

			<div className="space-y-2">
				<Label htmlFor="contact-email">{t("email")}</Label>
				<Controller
					name="email"
					control={control}
					render={({ field }) => (
						<Input
							id="contact-email"
							type="email"
							placeholder="name@example.com"
							disabled={status === "loading"}
							className="h-11 border-[#4a4456] bg-[#1a1a2e] text-base text-white placeholder:text-[#888] sm:text-sm"
							{...field}
						/>
					)}
				/>
				{errors.email ? (
					<p className="text-sm text-red-400">{t(errors.email.message as string)}</p>
				) : null}
			</div>

			<div className="space-y-2">
				<Label htmlFor="contact-phone">{t("phone")}</Label>
				<Controller
					name="phone"
					control={control}
					render={({ field }) => (
						<Input
							id="contact-phone"
							type="tel"
							placeholder="+49 151 12345678"
							disabled={status === "loading"}
							className="h-11 border-[#4a4456] bg-[#1a1a2e] text-base text-white placeholder:text-[#888] sm:text-sm"
							{...field}
						/>
					)}
				/>
				{errors.phone ? (
					<p className="text-sm text-red-400">{t(errors.phone.message as string)}</p>
				) : null}
			</div>

			<div className="space-y-2">
				<Label htmlFor="contact-message">{t("message")}</Label>
				<Controller
					name="message"
					control={control}
					render={({ field }) => (
						<textarea
							id="contact-message"
							rows={4}
							placeholder={t("messagePlaceholder")}
							disabled={status === "loading"}
							className="w-full rounded-lg border border-[#4a4456] bg-[#1a1a2e] px-3 py-2.5 text-base text-white outline-none placeholder:text-[#888] focus:border-[#7b2dff]/50 sm:text-sm"
							{...field}
						/>
					)}
				/>
				{errors.message ? (
					<p className="text-sm text-red-400">{t(errors.message.message as string)}</p>
				) : null}
			</div>

			{status === "error" && errorKey ? (
				<p className="text-sm text-red-400">{t(errorKey)}</p>
			) : null}

			<Button
				type="submit"
				disabled={status === "loading"}
				aria-label={status === "loading" ? t("submitting") : t("submit")}
				className="mt-2 h-13 w-full cursor-pointer rounded-xl bg-linear-to-r from-[#7b2dff] to-[#b303f2] text-base font-bold text-white hover:shadow-[0_0_30px_rgba(123,45,255,0.5)] sm:text-lg"
			>
				{status === "loading" ? t("submitting") : t("submit")}
			</Button>
		</form>
	);
};
