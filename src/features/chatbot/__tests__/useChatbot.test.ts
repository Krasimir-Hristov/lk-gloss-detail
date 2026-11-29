import { beforeEach, describe, expect, it } from "vitest";

import { useChatbot } from "@/features/chatbot/hooks/useChatbot";
import {
	ChatbotRequestSchema,
	MAX_CHATBOT_HISTORY_ITEMS,
	MAX_CHATBOT_MESSAGE_LENGTH,
	createMessage,
} from "@/features/chatbot/schemas/chatbot";

describe("useChatbot store", () => {
	beforeEach(() => {
		useChatbot.setState({
			isOpen: false,
			messages: [],
			isLoading: false,
		});
	});

	it("starts empty and has no .persist property", () => {
		const state = useChatbot.getState();

		expect(state.isOpen).toBe(false);
		expect(state.messages).toEqual([]);
		expect(state.isLoading).toBe(false);
		expect("persist" in useChatbot).toBe(false);
	});

	it("adds greeting on first toggleOpen and clears messages via clearMessages", () => {
		useChatbot.getState().toggleOpen();

		let state = useChatbot.getState();
		expect(state.isOpen).toBe(true);
		expect(state.messages).toHaveLength(1);
		expect(state.messages[0]?.role).toBe("assistant");
		expect(state.messages[0]?.isGreeting).toBe(true);

		useChatbot.getState().addMessage(createMessage("user", "Hello there"));
		expect(useChatbot.getState().messages).toHaveLength(2);

		useChatbot.getState().clearMessages();

		state = useChatbot.getState();
		expect(state.messages).toEqual([]);
	});

	it("replaces an empty or whitespace-only non-greeting assistant bubble in-place via replaceLastAssistantIfEmpty", () => {
		useChatbot.getState().addMessage(createMessage("user", "Question"));
		useChatbot.getState().addMessage(createMessage("assistant", ""));

		useChatbot.getState().replaceLastAssistantIfEmpty("Fallback response");

		let { messages } = useChatbot.getState();
		expect(messages).toHaveLength(2);
		expect(messages[1]?.role).toBe("assistant");
		expect(messages[1]?.content).toBe("Fallback response");

		useChatbot.getState().addMessage(createMessage("user", "Follow-up"));
		useChatbot.getState().addMessage(createMessage("assistant", " \n\t "));

		useChatbot.getState().replaceLastAssistantIfEmpty("Fallback for whitespace");

		messages = useChatbot.getState().messages;
		expect(messages).toHaveLength(4);
		expect(messages[3]?.role).toBe("assistant");
		expect(messages[3]?.content).toBe("Fallback for whitespace");
	});

	it("appends a new assistant bubble in replaceLastAssistantIfEmpty when last message has content or is user", () => {
		useChatbot.getState().addMessage(createMessage("user", "Question"));
		useChatbot.getState().replaceLastAssistantIfEmpty("Answer 1");

		let messages = useChatbot.getState().messages;
		expect(messages).toHaveLength(2);
		expect(messages[1]?.role).toBe("assistant");
		expect(messages[1]?.content).toBe("Answer 1");

		useChatbot.getState().replaceLastAssistantIfEmpty("Answer 2");

		messages = useChatbot.getState().messages;
		expect(messages).toHaveLength(3);
		expect(messages[2]?.role).toBe("assistant");
		expect(messages[2]?.content).toBe("Answer 2");
	});

	it("appends streamed chunks cleanly with appendToLastMessage", () => {
		useChatbot.getState().addMessage(createMessage("assistant", ""));
		useChatbot.getState().appendToLastMessage("Hello");
		useChatbot.getState().appendToLastMessage(", world!");

		const { messages } = useChatbot.getState();
		expect(messages).toHaveLength(1);
		expect(messages[0]?.content).toBe("Hello, world!");
	});
});

describe("ChatbotRequestSchema", () => {
	it("rejects empty or whitespace-only history items", () => {
		const emptyResult = ChatbotRequestSchema.safeParse({
			message: "Valid question",
			history: [{ role: "user", content: "" }],
		});
		expect(emptyResult.success).toBe(false);

		const whitespaceResult = ChatbotRequestSchema.safeParse({
			message: "Valid question",
			history: [{ role: "assistant", content: "   \n\t  " }],
		});
		expect(whitespaceResult.success).toBe(false);
	});

	it("rejects history longer than MAX_CHATBOT_HISTORY_ITEMS (8)", () => {
		const tooLongHistory = Array.from({ length: MAX_CHATBOT_HISTORY_ITEMS + 1 }, (_, i) => ({
			role: i % 2 === 0 ? ("user" as const) : ("assistant" as const),
			content: `Message ${i + 1}`,
		}));

		const result = ChatbotRequestSchema.safeParse({
			message: "Valid question",
			history: tooLongHistory,
		});
		expect(result.success).toBe(false);
	});

	it("rejects message longer than MAX_CHATBOT_MESSAGE_LENGTH (2000)", () => {
		const result = ChatbotRequestSchema.safeParse({
			message: "a".repeat(MAX_CHATBOT_MESSAGE_LENGTH + 1),
			history: [],
		});
		expect(result.success).toBe(false);
	});
});
