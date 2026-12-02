"use client";

import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { AlertCircle, Check, RotateCcw, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ServiceUnavailableCard } from "@/components/shared/ServiceUnavailableCard";
import { ServiceSwipeCard } from "@/features/assessment/components/ServiceSwipeCard";
import { useAssessmentStore } from "@/features/assessment/stores/assessmentStore";
import {
	fetchAssessmentServices,
	type AssessmentService,
} from "@/features/assessment/types/assessmentService";

import type { ServiceSelection } from "@/features/assessment/schemas/assessmentSchema";

type ServiceSwipeDeckProps = {
	onCompleteAction: () => void;
};

export const ServiceSwipeDeck: React.FC<ServiceSwipeDeckProps> = ({ onCompleteAction }) => {
	const t = useTranslations("Assessment.services");
	const tSwipe = useTranslations("Assessment.swipe");
	const tErrors = useTranslations("Errors");

	const acceptService = useAssessmentStore((s) => s.acceptService);
	const rejectService = useAssessmentStore((s) => s.rejectService);
	const setServices = useAssessmentStore((s) => s.setServices);
	const storeServices = useAssessmentStore((s) => s.services);

	const [reviewedIds, setReviewedIds] = useState<string[]>([]);
	const hasCompletedRef = useRef(false);

	const {
		data: dbServices = [],
		isLoading,
		isError,
		isSuccess,
		refetch,
	} = useQuery<AssessmentService[]>({
		queryKey: ["services"],
		queryFn: fetchAssessmentServices,
	});

	const reviewedSet = useMemo(() => new Set(reviewedIds), [reviewedIds]);
	const unreviewedServices = useMemo(
		() => dbServices.filter((s) => !reviewedSet.has(s.id)),
		[dbServices, reviewedSet],
	);
	const activeService = unreviewedServices[0] ?? null;

	const totalCards = dbServices.length;
	const reviewedInCatalogCount = totalCards - unreviewedServices.length;
	const acceptedCount = storeServices.filter((s) => s.accepted).length;
	const allReviewed = isSuccess && unreviewedServices.length === 0;

	// Reconcile store selections against current catalog before any completion check runs
	useEffect(() => {
		if (!isSuccess) return;

		if (dbServices.length === 0) {
			if (storeServices.length > 0) {
				setServices([]);
			}
			return;
		}

		const existingMap = new Map(storeServices.map((s) => [s.serviceId, s.accepted]));
		const hasMatchingServices =
			storeServices.length === dbServices.length && dbServices.every((s) => existingMap.has(s.id));

		if (hasMatchingServices) return;

		const selections: ServiceSelection[] = dbServices.map((s) => ({
			serviceId: s.id,
			accepted: existingMap.get(s.id) ?? false,
		}));
		setServices(selections);
	}, [dbServices, isSuccess, storeServices, setServices]);

	// Notify parent once when all catalog services (including an empty catalog) are reviewed
	useEffect(() => {
		if (allReviewed && dbServices.length > 0 && !hasCompletedRef.current) {
			hasCompletedRef.current = true;
			onCompleteAction();
		}
	}, [allReviewed, dbServices.length, onCompleteAction]);

	const handleRetry = () => {
		hasCompletedRef.current = false;
		setReviewedIds([]);
		void refetch();
	};

	const markReviewed = useCallback((serviceId: string) => {
		setReviewedIds((prev) => (prev.includes(serviceId) ? prev : [...prev, serviceId]));
	}, []);

	const handleAccept = useCallback(
		(serviceId: string) => {
			acceptService(serviceId);
			markReviewed(serviceId);
		},
		[acceptService, markReviewed],
	);

	const handleReject = useCallback(
		(serviceId: string) => {
			rejectService(serviceId);
			markReviewed(serviceId);
		},
		[rejectService, markReviewed],
	);

	// ── Error state ───────────────────────────────────────────────────────
	if (isError) {
		return (
			<div
				role="alert"
				aria-live="assertive"
				className="flex flex-col items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-500/6 p-8 text-center"
			>
				<div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-500/15 text-amber-300">
					<AlertCircle className="h-6 w-6" aria-hidden="true" />
				</div>
				<p className="font-display mb-2 text-lg font-bold text-white">
					{tErrors("servicesUnavailable.title")}
				</p>
				<p className="mb-6 max-w-md text-sm text-[#b8b2c7]">
					{tErrors("servicesUnavailable.description")}
				</p>
				<button
					type="button"
					onClick={handleRetry}
					aria-label={t("retry")}
					className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-linear-to-r from-[#7b2dff] to-[#c026ff] px-6 py-3 text-sm font-bold text-white shadow-[0_10px_28px_-6px_rgba(123,45,255,0.5)] transition-all hover:brightness-110 active:scale-95"
				>
					<RotateCcw className="h-4 w-4" aria-hidden="true" />
					<span>{t("retry")}</span>
				</button>
			</div>
		);
	}

	// ── Loading state ───────────────────────────────────────────────────────
	if (isLoading) {
		return (
			<div className="flex flex-col items-center justify-center py-12">
				<div className="h-115 w-full max-w-97.5 animate-pulse rounded-3xl border border-white/8 bg-white/4" />
				<p className="mt-5 font-mono text-xs tracking-wider text-[#9b93ad] uppercase">
					{t("loading")}
				</p>
			</div>
		);
	}

	// ── Empty catalog: service temporarily unavailable ─────────────────────
	if (isSuccess && dbServices.length === 0) {
		return <ServiceUnavailableCard />;
	}

	const showComplete = allReviewed || totalCards === 0;

	return (
		<div className="flex flex-col items-center">
			{/* Sub-header & Live Selection Pill */}
			<div className="mb-6 flex w-full flex-col items-center gap-3 text-center">
				<div className="flex flex-wrap items-center justify-center gap-2">
					<span className="inline-flex items-center gap-1.5 rounded-full border border-[#a855f7]/40 bg-[#7b2dff]/15 px-3 py-1 font-mono text-[10px] font-bold tracking-[0.16em] text-[#e9d5ff] uppercase">
						<Sparkles className="h-3 w-3" aria-hidden="true" />
						{t("headingTag")}
					</span>
					<span className="inline-flex items-center rounded-full border border-white/10 bg-white/4 px-3 py-1 font-mono text-[11px] font-semibold text-[#d1bcff]">
						{tSwipe("selectedCount", { count: acceptedCount })}
					</span>
				</div>
				<p className="max-w-md text-sm leading-relaxed text-[#b8b2c7]">{t("headingDescription")}</p>
			</div>

			{/* Card stack container */}
			{!showComplete ? (
				<>
					<div className="relative mx-auto mb-26 h-107.5 w-full max-w-97.5 min-[390px]:h-112.5 sm:mb-28 sm:h-122.5">
						{unreviewedServices.map((service, stackIndex) => (
							<ServiceSwipeCard
								key={service.id}
								service={service}
								onAcceptAction={handleAccept}
								onRejectAction={handleReject}
								isTop={stackIndex === 0}
								stackIndex={stackIndex}
							/>
						))}
					</div>

					{/* Progress Dots & Hint */}
					<div className="flex flex-col items-center gap-2.5 text-center">
						<div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
							{dbServices.map((service) => {
								const isReviewed = reviewedSet.has(service.id);
								const isCurrent = service.id === activeService?.id;
								return (
									<div
										key={service.id}
										className={`h-1.5 rounded-full transition-all duration-300 ${
											isReviewed
												? "w-5 bg-[#7b2dff]"
												: isCurrent
													? "w-8 bg-linear-to-r from-[#7b2dff] to-[#c026ff] shadow-[0_0_10px_rgba(192,38,255,0.7)]"
													: "w-1.5 bg-white/15"
										}`}
									/>
								);
							})}
							<span className="ml-2.5 font-mono text-xs font-semibold text-[#9b93ad]">
								{Math.min(reviewedInCatalogCount + 1, totalCards)} / {totalCards}
							</span>
						</div>
						<p className="text-xs text-[#7a738c]">{tSwipe("hint")}</p>
					</div>
				</>
			) : (
				/* Completion transition card */
				<motion.div
					initial={{ opacity: 0, y: 16 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ duration: 0.4 }}
					className="w-full rounded-2xl border border-[#7b2dff]/35 bg-[#7b2dff]/10 p-8 text-center"
				>
					<div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-linear-to-br from-[#7b2dff] to-[#c026ff] shadow-[0_0_32px_rgba(192,38,255,0.45)]">
						<Check className="h-8 w-8 stroke-[2.5] text-white" aria-hidden="true" />
					</div>
					<h3 className="font-display mb-2 text-xl font-extrabold text-white">
						{t("completeTitle")}
					</h3>
					<p className="text-sm text-[#b8b2c7]">{t("completeDescription")}</p>
				</motion.div>
			)}
		</div>
	);
};
