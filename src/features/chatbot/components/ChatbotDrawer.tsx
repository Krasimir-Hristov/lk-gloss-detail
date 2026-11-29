"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Bot, RotateCcw, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef } from "react";

import { ChatInput } from "@/features/chatbot/components/ChatInput";
import { ChatMessageList } from "@/features/chatbot/components/ChatMessageList";
import { useChatbot } from "@/features/chatbot/hooks/useChatbot";
import {
	ChatbotSseChunkSchema,
	MAX_CHATBOT_HISTORY_ITEMS,
	createMessage,
} from "@/features/chatbot/schemas/chatbot";

interface ChatbotDrawerProps {
	onEscapeClose?: () => void;
}

export const ChatbotDrawer: React.FC<ChatbotDrawerProps> = ({ onEscapeClose }) => {
	const t = useTranslations("Chatbot");
	const locale = useLocale();
	const {
		isOpen,
		closeDrawer,
		addMessage,
		appendToLastMessage,
		replaceLastAssistantIfEmpty,
		isLoading,
		setLoading,
		resetConversation,
	} = useChatbot();
	const abortRef = useRef<AbortController | null>(null);

	const cancelRequest = useCallback(() => {
		if (abortRef.current) {
			abortRef.current.abort();
			abortRef.current = null;
		}
	}, []);

	useEffect(() => {
		return () => {
			cancelRequest();
		};
	}, [cancelRequest]);

	useEffect(() => {
		if (!isOpen) return;

		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			closeDrawer();
			onEscapeClose?.();
		};

		window.addEventListener("keydown", handleKeyDown);
		return () => {
			window.removeEventListener("keydown", handleKeyDown);
		};
	}, [isOpen, closeDrawer, onEscapeClose]);

	const handleReset = useCallback(() => {
		cancelRequest();
		resetConversation();
	}, [cancelRequest, resetConversation]);

	const handleSend = async (content: string) => {
		const history = useChatbot
			.getState()
			.messages.filter((m) => !m.isGreeting && m.content.trim().length > 0)
			.slice(-MAX_CHATBOT_HISTORY_ITEMS)
			.map((m) => ({
				role: m.role,
				content: m.content,
			}));

		addMessage(createMessage("user", content));
		setLoading(true);

		// Cancel any in-flight request before starting a new one
		cancelRequest();

		const controller = new AbortController();
		abortRef.current = controller;

		let receivedContent = false;
		let streamError: string | null = null;

		try {
			const response = await fetch("/api/chatbot/message", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					message: content,
					locale,
					history,
				}),
				signal: controller.signal,
			});

			if (!response.ok) {
				const err: unknown = await response.json().catch(() => ({ error: "Request failed" }));
				const errorMessage =
					typeof err === "object" &&
					err !== null &&
					"error" in err &&
					typeof (err as { error: unknown }).error === "string"
						? (err as { error: string }).error
						: `HTTP ${response.status}`;
				throw new Error(errorMessage);
			}

			// Add an empty assistant message that we'll stream into
			addMessage(createMessage("assistant", ""));

			const reader = response.body?.getReader();
			if (!reader) throw new Error("No response body");

			const decoder = new TextDecoder();
			let buffer = "";

			const processLine = (line: string) => {
				const trimmed = line.trim();
				if (!trimmed || !trimmed.startsWith("data: ")) return;

				const dataStr = trimmed.slice(6);
				if (dataStr === "[DONE]") return;

				try {
					const raw: unknown = JSON.parse(dataStr);
					const parsed = ChatbotSseChunkSchema.parse(raw);
					if (parsed.content) {
						receivedContent = true;
						appendToLastMessage(parsed.content);
					}
					if (parsed.error) {
						streamError = parsed.error;
						console.error("[chatbot] Stream error:", parsed.error);
					}
				} catch {
					// Skip unparseable or invalid lines
				}
			};

			while (true) {
				const { done, value } = await reader.read();
				if (done) break;

				buffer += decoder.decode(value, { stream: true });
				const lines = buffer.split("\n");
				buffer = lines.pop() ?? "";

				for (const line of lines) {
					processLine(line);
				}
			}

			buffer += decoder.decode();
			if (buffer.trim()) {
				processLine(buffer);
			}

			if ((streamError && !receivedContent) || !receivedContent) {
				replaceLastAssistantIfEmpty(t("errorFallback"));
			}
		} catch (err) {
			if (err instanceof Error && err.name === "AbortError") return;
			console.error("[chatbot] Send failed:", err);
			replaceLastAssistantIfEmpty(t("errorFallback"));
		} finally {
			if (abortRef.current === controller) {
				setLoading(false);
				abortRef.current = null;
			}
		}
	};

	return (
		<AnimatePresence>
			{isOpen ? (
				<motion.div
					initial={{ opacity: 0, y: 20, scale: 0.95 }}
					animate={{ opacity: 1, y: 0, scale: 1 }}
					exit={{ opacity: 0, y: 20, scale: 0.95 }}
					transition={{ duration: 0.25, ease: "easeOut" }}
					className="fixed right-3 bottom-19 left-3 z-55 flex flex-col overflow-hidden rounded-2xl border border-white/10 shadow-[0_0_30px_rgba(123,45,255,0.15)] sm:right-6 sm:bottom-24 sm:left-auto sm:w-95"
					style={{
						background: "rgba(16, 16, 22, 0.92)",
						backdropFilter: "blur(20px)",
						WebkitBackdropFilter: "blur(20px)",
						height: "500px",
						maxHeight: "calc(100dvh - 104px)",
					}}
				>
					{/* Header */}
					<div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
						{/* Avatar */}
						<div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-[#7B2DFF] to-[#C026FF] sm:h-12 sm:w-12">
							<Bot className="h-5 w-5 text-white sm:h-6 sm:w-6" />
						</div>

						{/* Name + status */}
						<div className="min-w-0 flex-1">
							<p className="truncate text-sm font-bold text-[#d1bcff]">{t("botName")}</p>
							<p className="text-xs text-[#958da2]">{t("online")}</p>
						</div>

						{/* Actions */}
						<div className="flex items-center gap-1">
							<button
								type="button"
								onClick={handleReset}
								className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#ccc3d9] transition-colors hover:bg-white/10 hover:text-white"
								aria-label={t("resetChat")}
								title={t("resetChat")}
							>
								<RotateCcw className="h-4 w-4" />
							</button>
							<button
								type="button"
								onClick={closeDrawer}
								className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#ccc3d9] transition-colors hover:bg-white/10 hover:text-white"
								aria-label={t("close")}
							>
								<X className="h-5 w-5" />
							</button>
						</div>
					</div>

					{/* Messages */}
					<ChatMessageList />

					{/* Input */}
					<ChatInput onSendAction={handleSend} isLoading={isLoading} />
				</motion.div>
			) : null}
		</AnimatePresence>
	);
};
