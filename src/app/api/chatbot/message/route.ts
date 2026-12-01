import { AIMessage, HumanMessage, SystemMessage } from "@langchain/core/messages";
import { ChatOpenAI } from "@langchain/openai";
import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { ZodError } from "zod";

import { getAiModelsConfig, type AiModelsConfig } from "@/config/aiModelsConfig";
import { ChatbotRequestSchema, MAX_CHATBOT_BODY_BYTES } from "@/features/chatbot/schemas/chatbot";
import {
	getPublicServices,
	type PublicService,
} from "@/features/services/actions/getPublicServices";
import {
	buildChatbotSystemPrompt,
	buildKnowledgeSearchQuery,
	loadKnowledgeChunks,
	type ChatbotLinkLabels,
} from "@/lib/chatbot/promptBuilder";
import {
	InvalidJsonError,
	PayloadTooLargeError,
	readBoundedJson,
} from "@/lib/http/readBoundedJson";

import type { NextRequest } from "next/server";

export const maxDuration = 60;

const createChatbotModel = (modelName: string, config: AiModelsConfig) =>
	new ChatOpenAI({
		apiKey: process.env.OPENROUTER_API_KEY,
		modelName,
		streaming: true,
		temperature: config.chatbot.temperature,
		timeout: config.chatbot.timeoutMs,
		...(config.chatbot.maxTokens !== undefined ? { maxTokens: config.chatbot.maxTokens } : {}),
		configuration: {
			baseURL: config.openRouterBaseUrl,
		},
	});

const streamLLMResponse = (
	messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
	requestSignal?: AbortSignal,
): ReadableStream<Uint8Array> => {
	const config = getAiModelsConfig();
	const langchainMessages = messages.map((m) => {
		if (m.role === "system") return new SystemMessage(m.content);
		if (m.role === "user") return new HumanMessage(m.content);
		return new AIMessage(m.content);
	});

	const encoder = new TextEncoder();
	const abortController = new AbortController();
	const { signal } = abortController;

	if (requestSignal) {
		if (requestSignal.aborted) {
			abortController.abort();
		} else {
			requestSignal.addEventListener("abort", () => abortController.abort(), { once: true });
		}
	}

	return new ReadableStream<Uint8Array>({
		async start(controller) {
			let hasEmittedChunk = false;

			const pipeStream = async (modelName: string): Promise<void> => {
				if (signal.aborted) return;
				const model = createChatbotModel(modelName, config);
				const stream = await model.stream(langchainMessages, { signal });
				for await (const chunk of stream) {
					if (signal.aborted) return;
					if (typeof chunk.content === "string" && chunk.content.length > 0) {
						hasEmittedChunk = true;
						controller.enqueue(
							encoder.encode(`data: ${JSON.stringify({ content: chunk.content })}\n\n`),
						);
					}
				}
			};

			try {
				try {
					await pipeStream(config.chatbot.primaryModel);
				} catch (primaryErr: unknown) {
					if (signal.aborted || hasEmittedChunk) throw primaryErr;
					const errMsg = primaryErr instanceof Error ? primaryErr.message : "Unknown error";
					console.warn(
						`[chatbot] Primary model (${config.chatbot.primaryModel}) failed: ${errMsg}. Retrying with fallback (${config.chatbot.fallbackModel}).`,
					);
					await pipeStream(config.chatbot.fallbackModel);
				}

				if (!signal.aborted) {
					controller.enqueue(encoder.encode("data: [DONE]\n\n"));
					controller.close();
				}
			} catch (err: unknown) {
				if (signal.aborted) {
					// Stream cancelled by the client; stop silently without a false error log.
					return;
				}
				const msg = err instanceof Error ? err.message : "Stream error";
				console.error("[chatbot] Stream error:", msg);
				controller.enqueue(
					encoder.encode(`data: ${JSON.stringify({ error: "Assistant unavailable" })}\n\n`),
				);
				controller.close();
			}
		},
		cancel() {
			abortController.abort();
		},
	});
};

export async function POST(request: NextRequest): Promise<Response> {
	try {
		const rawBody = await readBoundedJson(request, MAX_CHATBOT_BODY_BYTES);
		const parsed = ChatbotRequestSchema.parse(rawBody);
		const { message, locale, history } = parsed;

		const searchQuery = buildKnowledgeSearchQuery(message, history);

		const [services, knowledgeChunks, tLinks] = await Promise.all([
			getPublicServices().catch((err: unknown) => {
				console.error("[chatbot] Failed to load public services:", err);
				return [] as PublicService[];
			}),
			loadKnowledgeChunks(searchQuery).catch((err: unknown) => {
				console.error("[chatbot] Failed to load knowledge chunks:", err);
				return [] as string[];
			}),
			getTranslations({ locale, namespace: "Chatbot.links" }),
		]);

		const linkLabels: ChatbotLinkLabels = {
			services: tLinks("services"),
			booking: tLinks("booking"),
			assessment: tLinks("assessment"),
			contact: tLinks("contact"),
		};

		const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
			{
				role: "system",
				content: buildChatbotSystemPrompt(locale, services, knowledgeChunks, linkLabels),
			},
			...history.map((h) => ({ role: h.role, content: h.content })),
			{ role: "user", content: message },
		];

		const stream = streamLLMResponse(messages, request.signal);

		return new Response(stream, {
			headers: {
				"Content-Type": "text/event-stream",
				"Cache-Control": "no-store, no-cache, must-revalidate",
				Connection: "keep-alive",
				"X-Content-Type-Options": "nosniff",
			},
		});
	} catch (err: unknown) {
		if (err instanceof PayloadTooLargeError) {
			return NextResponse.json({ error: "Payload too large" }, { status: 413 });
		}
		if (err instanceof InvalidJsonError) {
			return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
		}
		if (err instanceof ZodError) {
			return NextResponse.json(
				{ error: "Invalid request", details: err.flatten() },
				{ status: 400 },
			);
		}
		console.error("[chatbot] POST handler error:", err);
		return NextResponse.json({ error: "Internal server error" }, { status: 500 });
	}
}
