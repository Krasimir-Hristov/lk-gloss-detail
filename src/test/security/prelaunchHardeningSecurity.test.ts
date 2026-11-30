import fs from "node:fs";
import path from "node:path";

import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as analyzePost } from "@/app/api/assessment/analyze/route";
import proxy from "@/proxy";

const ROOT_DIR = process.cwd();

const { mockIntlMiddleware, mockAnalysisInvoke } = vi.hoisted(() => ({
	mockIntlMiddleware: vi.fn((_request: NextRequest) => NextResponse.next()),
	mockAnalysisInvoke: vi.fn(),
}));

vi.mock("next-intl/middleware", () => ({
	default: vi.fn(() => mockIntlMiddleware),
}));

vi.mock("@/i18n/routing", () => ({
	routing: {
		locales: ["de", "en", "el", "sq", "tr"],
		defaultLocale: "de",
		localePrefix: "always",
		localeDetection: false,
	},
}));

vi.mock("@supabase/ssr", () => ({
	createServerClient: vi.fn(() => ({
		auth: {
			getUser: vi.fn(async () => ({ data: { user: null }, error: null })),
		},
	})),
}));

vi.mock("@/features/admin/utils/auth", () => ({
	isAdminUser: vi.fn(async () => false),
}));

vi.mock("@/lib/ai/assessmentAnalysisGraph", () => ({
	assessmentAnalysisGraph: {
		invoke: mockAnalysisInvoke,
	},
}));

const readProjectFile = (relativePath: string): string =>
	fs.readFileSync(path.join(ROOT_DIR, relativePath), "utf8");

describe("Phase G Pre-Launch Hardening Security Checks", () => {
	beforeEach(() => {
		mockIntlMiddleware.mockClear();
		mockAnalysisInvoke.mockReset();
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllEnvs();
	});

	describe("SQL migration hardening", () => {
		const sql = readProjectFile(
			"supabase/migrations/20261130000001_prelaunch_rls_and_booking_hardening.sql",
		);

		it("drops the 5 permissive anon policies and keeps the public services catalog readable", () => {
			for (const policy of [
				"Anyone can create an appointment",
				"Anyone can create appointment services",
				"Anyone can submit contact",
				"Anyone can read blocked dates",
				"Anyone can read chatbot knowledge",
			]) {
				expect(sql).toContain(`DROP POLICY IF EXISTS "${policy}"`);
			}
			expect(sql).not.toContain('DROP POLICY IF EXISTS "Anyone can read active services"');
		});

		it("locks down RPC execution privileges to service_role / authenticated only", () => {
			expect(sql).toMatch(
				/REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.create_booking[\s\S]*?FROM\s+PUBLIC,\s*anon,\s*authenticated/i,
			);
			expect(sql).toMatch(
				/GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.create_booking[^;]*TO\s+service_role/i,
			);
			expect(sql).toMatch(
				/GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.update_appointment_with_services[^;]*TO\s+authenticated,\s*service_role/i,
			);
			expect(sql).toMatch(
				/GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.match_chatbot_docs[^;]*TO\s+authenticated,\s*service_role/i,
			);
		});

		it("enforces Berlin past-date rejection, DISTINCT dedup, and active=true validation", () => {
			const createBooking = sql.match(
				/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.create_booking[\s\S]*?\$\$\s*;/i,
			);
			expect(createBooking).not.toBeNull();
			const body = createBooking?.[0] ?? "";

			expect(body).toMatch(/Europe\/Berlin/i);
			expect(body).toMatch(/DISTINCT\s+unnest\(p_service_ids\)/i);
			expect(body).toMatch(/active\s*=\s*true/i);
			expect(body).not.toMatch(/INSERT\s+INTO\s+(?:public\.)?blocked_dates/i);
		});
	});

	describe("Runtime security checks", () => {
		it("fixes the logoutAdmin Open Redirect by resolving the locale through resolveAppLocale", () => {
			const source = readProjectFile("src/features/admin/actions/auth.ts");
			expect(source).toContain("resolveAppLocale(locale)");
			expect(source).not.toMatch(/redirect\(\s*`\/\$\{locale\}/);
		});

		it("returns 413 for declared and chunked oversize POST /api/assessment/analyze bodies", async () => {
			const oversizedJson = JSON.stringify({
				acceptedServiceIds: ["123e4567-e89b-12d3-a456-426614174000"],
				carSize: "medium",
				locale: "de",
				brand: "A".repeat(18_000),
			});

			const declaredRequest = new NextRequest("http://localhost:3000/api/assessment/analyze", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: oversizedJson,
			});
			const declaredResponse = await analyzePost(declaredRequest);
			expect(declaredResponse.status).toBe(413);
			expect(mockAnalysisInvoke).not.toHaveBeenCalled();

			const encoded = new TextEncoder().encode(oversizedJson);
			const midpoint = Math.floor(encoded.byteLength / 2);
			const chunkedStream = new ReadableStream<Uint8Array>({
				start(controller) {
					controller.enqueue(encoded.subarray(0, midpoint));
					controller.enqueue(encoded.subarray(midpoint));
					controller.close();
				},
			});
			const streamedInit: NonNullable<ConstructorParameters<typeof NextRequest>[1]> & {
				duplex: "half";
			} = {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: chunkedStream,
				duplex: "half",
			};
			const streamedRequest = new NextRequest(
				"http://localhost:3000/api/assessment/analyze",
				streamedInit,
			);
			expect(streamedRequest.headers.get("content-length")).toBeNull();

			const streamedResponse = await analyzePost(streamedRequest);
			expect(streamedResponse.status).toBe(413);
			expect(mockAnalysisInvoke).not.toHaveBeenCalled();
		});

		it("enforces the 60/hour chatbot rate limit in src/proxy.ts", async () => {
			vi.useFakeTimers();
			vi.setSystemTime(new Date("2026-11-22T12:00:00Z"));
			vi.stubEnv("VERCEL", "1");

			const ip = "198.51.100.99";
			const send = () =>
				proxy(
					new NextRequest("http://localhost:3000/api/chatbot/message", {
						method: "POST",
						headers: { "x-vercel-forwarded-for": ip },
					}),
				);

			for (let batch = 0; batch < 4; batch += 1) {
				for (let attempt = 0; attempt < 15; attempt += 1) {
					const response = await send();
					expect(response.status).toBe(200);
				}
				// Advance past the per-minute window (15/min) while staying inside the hour.
				vi.setSystemTime(new Date(Date.now() + 61_000));
			}

			const blockedResponse = await send();
			expect(blockedResponse.status).toBe(429);
			expect(blockedResponse.headers.get("Retry-After")).toBeTruthy();
		});

		it("rejects rate-limited API requests in production when the client IP cannot be resolved", async () => {
			vi.stubEnv("NODE_ENV", "production");
			vi.stubEnv("VERCEL", "");
			vi.stubEnv("TRUSTED_PROXY_COUNT", "");

			const response = await proxy(
				new NextRequest("http://localhost:3000/api/chatbot/message", {
					method: "POST",
					headers: { "x-forwarded-for": "203.0.113.1" },
				}),
			);

			expect(response.status).toBe(429);
			expect(await response.text()).toContain("IP_UNRESOLVED");
		});
	});

	describe("Static security checks", () => {
		it("configures all 6 security headers on /(.*) in next.config.ts", () => {
			const config = readProjectFile("next.config.ts");
			expect(config).toContain('source: "/(.*)"');
			for (const header of [
				"X-Frame-Options",
				"X-Content-Type-Options",
				"Referrer-Policy",
				"Permissions-Policy",
				"Strict-Transport-Security",
				"Content-Security-Policy",
			]) {
				expect(config).toContain(header);
			}
			expect(config).toContain("frame-ancestors 'none'");
		});

		it("removes Material Symbols CDN and external Google Fonts/OpenRouter preconnects from the root layout", () => {
			const layout = readProjectFile("src/app/[locale]/layout.tsx");
			expect(layout).not.toContain("fonts.googleapis.com");
			expect(layout).not.toContain("openrouter.ai");
			expect(layout).not.toContain("Material+Symbols");
		});

		it("adds localized admin and /api disallow rules to robots.ts", () => {
			const robots = readProjectFile("src/app/robots.ts");
			expect(robots).toContain('"/api/"');
			expect(robots).toContain("routing.locales.flatMap");
			expect(robots).toContain("`/${locale}/admin`");
			expect(robots).toContain("`/${locale}/admin/*`");
		});
	});
});
