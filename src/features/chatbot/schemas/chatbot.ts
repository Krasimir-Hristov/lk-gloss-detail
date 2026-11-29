import { z } from "zod";

import { AppLocaleSchema, DEFAULT_LOCALE } from "@/i18n/locales";

export const CHATBOT_LEGACY_STORAGE_KEY = "lk_chatbot_history_v1";
export const MAX_CHATBOT_HISTORY_ITEMS = 8;
export const MAX_CHATBOT_MESSAGE_LENGTH = 2000;
export const MAX_CHATBOT_HISTORY_CONTENT_LENGTH = 4000;
export const MAX_CHATBOT_BODY_BYTES = 32 * 1024;

export const ChatMessageSchema = z.object({
	id: z.string(),
	role: z.enum(["user", "assistant"]),
	content: z.string(),
	timestamp: z.number(),
	isGreeting: z.boolean().optional(),
});

export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const ChatbotHistoryItemSchema = z.object({
	role: z.enum(["user", "assistant"]),
	content: z.string().trim().min(1).max(MAX_CHATBOT_HISTORY_CONTENT_LENGTH),
});

export type ChatbotHistoryItem = z.infer<typeof ChatbotHistoryItemSchema>;

export const ChatbotRequestSchema = z.object({
	message: z
		.string()
		.trim()
		.min(1, "Message is required")
		.max(MAX_CHATBOT_MESSAGE_LENGTH, "Message too long"),
	locale: AppLocaleSchema.default(DEFAULT_LOCALE),
	history: z.array(ChatbotHistoryItemSchema).max(MAX_CHATBOT_HISTORY_ITEMS).default([]),
});

export type ChatbotRequest = z.infer<typeof ChatbotRequestSchema>;

export const ChatbotSseChunkSchema = z.object({
	content: z.string().optional(),
	error: z.string().optional(),
});

export type ChatbotSseChunk = z.infer<typeof ChatbotSseChunkSchema>;

export function createMessage(
	role: ChatMessage["role"],
	content: string,
	opts?: { isGreeting?: boolean },
): ChatMessage {
	return ChatMessageSchema.parse({
		id: crypto.randomUUID(),
		role,
		content,
		timestamp: Date.now(),
		...(opts?.isGreeting !== undefined ? { isGreeting: opts.isGreeting } : {}),
	});
}
