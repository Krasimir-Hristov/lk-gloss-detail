"use client";

import { Home, Wrench } from "lucide-react";
import { useTranslations } from "next-intl";
import React from "react";

import { Link } from "@/i18n/routing";

export const ServiceUnavailableCard: React.FC = () => {
	const t = useTranslations("Errors.servicesUnavailable");

	return (
		<div
			role="status"
			aria-live="polite"
			className="obsidian-card relative mx-auto flex w-full max-w-2xl flex-col items-center overflow-hidden rounded-3xl p-6 text-center sm:p-10"
		>
			<div className="pointer-events-none absolute top-0 right-10 left-10 h-px bg-linear-to-r from-transparent via-[#c026ff]/65 to-transparent" />
			<div className="pointer-events-none absolute -top-24 -right-24 h-56 w-56 rounded-full bg-[#7b2dff]/12 blur-[90px]" />

			<div className="relative mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#a855f7]/40 bg-[#7b2dff]/15 text-[#d8b4fe] shadow-[0_0_28px_rgba(123,45,255,0.28)]">
				<Wrench className="h-8 w-8" aria-hidden="true" />
			</div>

			<h2 className="font-display relative text-xl font-extrabold tracking-tight text-white sm:text-3xl">
				{t("title")}
			</h2>
			<p className="relative mx-auto mt-3 max-w-md text-sm leading-relaxed text-[#b8b2c7] sm:text-base">
				{t("description")}
			</p>

			<div className="relative mt-7 flex flex-col justify-center gap-3 sm:flex-row">
				<Link
					href="/"
					aria-label={t("backHome")}
					className="group inline-flex items-center justify-center gap-2 rounded-xl bg-linear-to-r from-[#7b2dff] via-[#9c2bff] to-[#c026ff] px-6 py-3.5 text-sm font-bold text-white shadow-[0_12px_32px_-6px_rgba(123,45,255,0.55)] transition-all hover:scale-[1.01] hover:brightness-110 active:scale-[0.99]"
				>
					<Home className="h-4 w-4" aria-hidden="true" />
					<span>{t("backHome")}</span>
				</Link>
			</div>
		</div>
	);
};
