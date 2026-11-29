import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const ROOT_DIR = process.cwd();
const SRC_DIR = path.join(ROOT_DIR, "src");
const SKIP_DIRS = new Set(["node_modules", ".next", "__tests__", "test"]);

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const stripComments = (source: string): string =>
	source.replace(
		/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g,
		(_match, literal: string | undefined) => (literal !== undefined ? literal : ""),
	);

const walkNonTestSourceFiles = (dir: string, collected: string[] = []): string[] => {
	if (!fs.existsSync(dir)) return collected;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (SKIP_DIRS.has(entry.name)) continue;
		const fullPath = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			walkNonTestSourceFiles(fullPath, collected);
		} else if (
			/\.(ts|tsx)$/.test(entry.name) &&
			!/\.d\.ts$/.test(entry.name) &&
			!/\.(test|spec)\.(ts|tsx)$/.test(entry.name)
		) {
			collected.push(fullPath);
		}
	}
	return collected;
};

const findNamedImportLocals = (
	cleanSource: string,
	modulePath: string,
	exportedName: string,
): string[] => {
	const locals: string[] = [];
	const namedImportPattern = new RegExp(
		`\\bimport\\s+(?!type\\b)\\{([^}]*)\\}\\s+from\\s+["']${escapeRegex(modulePath)}["']`,
		"g",
	);

	let match = namedImportPattern.exec(cleanSource);
	while (match !== null) {
		const specifiers = (match[1] ?? "").split(",");
		for (const rawSpec of specifiers) {
			const spec = rawSpec.trim();
			if (!spec || spec.startsWith("type ")) continue;
			const parts = spec.split(/\s+as\s+/);
			const imported = parts[0]?.trim();
			const local = (parts[1] ?? parts[0])?.trim();
			if (imported === exportedName && local) {
				locals.push(local);
			}
		}
		match = namedImportPattern.exec(cleanSource);
	}

	return locals;
};

const findNamespaceImports = (cleanSource: string, modulePath: string): string[] => {
	const namespaces: string[] = [];
	const nsPattern = new RegExp(
		`\\bimport\\s+\\*\\s+as\\s+([A-Za-z_$][\\w$]*)\\s+from\\s+["']${escapeRegex(modulePath)}["']`,
		"g",
	);
	let match = nsPattern.exec(cleanSource);
	while (match !== null) {
		if (match[1]) namespaces.push(match[1]);
		match = nsPattern.exec(cleanSource);
	}
	return namespaces;
};

const findNextNavHardcodedAbsoluteCalls = (source: string): string[] => {
	const clean = stripComments(source);
	const hookExprs: string[] = [
		...findNamedImportLocals(clean, "next/navigation", "useRouter").map(
			(local) => `\\b${escapeRegex(local)}`,
		),
		...findNamespaceImports(clean, "next/navigation").map(
			(ns) => `\\b${escapeRegex(ns)}\\s*\\.\\s*useRouter`,
		),
	];

	if (hookExprs.length === 0) return [];

	const routerVars = new Set<string>();
	const destructuredNavFns = new Set<string>();
	const matches: string[] = [];

	for (const hookExpr of hookExprs) {
		// Direct chained call: useRouter().push("/...") or useRouter().replace(`/...`)
		const directPattern = new RegExp(
			`${hookExpr}\\s*\\(\\s*\\)\\s*\\.\\s*(?:push|replace)\\s*\\(\\s*(?:"\\/|'\\/|\`\\/)`,
			"g",
		);
		let directMatch = directPattern.exec(clean);
		while (directMatch !== null) {
			matches.push(directMatch[0].replace(/\s+/g, " ").trim());
			directMatch = directPattern.exec(clean);
		}

		// Variable binding: const router = useRouter() / router = useRouter()
		const varPattern = new RegExp(
			`(?:(?:const|let|var)\\s+)?([A-Za-z_$][\\w$]*)(?:\\s*:\\s*[^=\\n]+)?\\s*=\\s*${hookExpr}\\s*\\(`,
			"g",
		);
		let varMatch = varPattern.exec(clean);
		while (varMatch !== null) {
			if (varMatch[1]) routerVars.add(varMatch[1]);
			varMatch = varPattern.exec(clean);
		}

		// Destructured binding: const { push, replace: navReplace } = useRouter()
		const destructurePattern = new RegExp(
			`(?:const|let|var)\\s*\\{([^}]*)\\}(?:\\s*:\\s*[^=\\n]+)?\\s*=\\s*${hookExpr}\\s*\\(`,
			"g",
		);
		let destrMatch = destructurePattern.exec(clean);
		while (destrMatch !== null) {
			const entries = (destrMatch[1] ?? "").split(",");
			for (const entry of entries) {
				const trimmed = entry.trim();
				if (!trimmed) continue;
				const [propRaw, aliasRaw] = trimmed.split(":");
				const prop = propRaw?.trim();
				const local = (aliasRaw ?? propRaw)?.trim().split(/\s*=/)[0]?.trim();
				if ((prop === "push" || prop === "replace") && local) {
					destructuredNavFns.add(local);
				}
			}
			destrMatch = destructurePattern.exec(clean);
		}
	}

	for (const varName of routerVars) {
		const callPattern = new RegExp(
			`\\b${escapeRegex(varName)}\\s*\\.\\s*(?:push|replace)\\s*\\(\\s*(?:"\\/|'\\/|\`\\/)`,
			"g",
		);
		let callMatch = callPattern.exec(clean);
		while (callMatch !== null) {
			matches.push(callMatch[0].replace(/\s+/g, " ").trim());
			callMatch = callPattern.exec(clean);
		}
	}

	for (const fnName of destructuredNavFns) {
		const fnCallPattern = new RegExp(
			`\\b${escapeRegex(fnName)}\\s*\\(\\s*(?:"\\/|'\\/|\`\\/)`,
			"g",
		);
		let fnMatch = fnCallPattern.exec(clean);
		while (fnMatch !== null) {
			matches.push(fnMatch[0].replace(/\s+/g, " ").trim());
			fnMatch = fnCallPattern.exec(clean);
		}
	}

	return matches;
};

const extractFunctionBody = (cleanSource: string, fnName: string): string | null => {
	const arrowDecl = new RegExp(`\\b(?:const|let|var)\\s+${escapeRegex(fnName)}\\b[^=]*=`);
	const arrowMatch = arrowDecl.exec(cleanSource);

	let openBraceIdx = -1;
	if (arrowMatch !== null) {
		const arrowIdx = cleanSource.indexOf("=>", arrowMatch.index + arrowMatch[0].length);
		if (arrowIdx !== -1) {
			openBraceIdx = cleanSource.indexOf("{", arrowIdx + 2);
		}
	} else {
		const funcDecl = new RegExp(`\\bfunction\\s+${escapeRegex(fnName)}\\s*\\(`);
		const funcMatch = funcDecl.exec(cleanSource);
		if (funcMatch !== null) {
			const closeParenIdx = cleanSource.indexOf(")", funcMatch.index + funcMatch[0].length);
			if (closeParenIdx !== -1) {
				openBraceIdx = cleanSource.indexOf("{", closeParenIdx + 1);
			}
		}
	}

	if (openBraceIdx === -1) return null;

	let depth = 0;
	let quote: string | null = null;
	for (let i = openBraceIdx; i < cleanSource.length; i++) {
		const ch = cleanSource[i];
		if (quote !== null) {
			if (ch === "\\") {
				i++;
				continue;
			}
			if (ch === quote) quote = null;
			continue;
		}
		if (ch === '"' || ch === "'" || ch === "`") {
			quote = ch;
			continue;
		}
		if (ch === "{") {
			depth++;
		} else if (ch === "}") {
			depth--;
			if (depth === 0) {
				return cleanSource.slice(openBraceIdx + 1, i);
			}
		}
	}

	return null;
};

describe("Phase F Locale-Preserving Client Navigation Security", () => {
	it("verifies static scanner detects non-localized next/navigation push/replace and permits router.refresh()", () => {
		const safeAdminSource = `
			import { useRouter } from "next/navigation";
			const Panel = () => {
				const router = useRouter();
				const items: string[] = [];
				items.push("/not-a-router-call");
				router.refresh();
			};
		`;
		expect(findNextNavHardcodedAbsoluteCalls(safeAdminSource)).toEqual([]);

		const unsafePushSource = `
			import { useRouter } from "next/navigation";
			const Comp = () => {
				const router = useRouter();
				router.push("/admin");
				router.replace('/booking');
				router.push(\`/booking/success?id=\${id}\`);
			};
		`;
		expect(findNextNavHardcodedAbsoluteCalls(unsafePushSource)).toHaveLength(3);
	});

	it("ensures no non-test src/ file uses next/navigation useRouter with hardcoded absolute .push()/.replace() paths", () => {
		const files = walkNonTestSourceFiles(SRC_DIR);
		const violations: string[] = [];

		for (const filePath of files) {
			const relPath = path.relative(ROOT_DIR, filePath).replace(/\\/g, "/");
			const content = fs.readFileSync(filePath, "utf8");
			const calls = findNextNavHardcodedAbsoluteCalls(content);
			for (const call of calls) {
				violations.push(`${relPath}: ${call}`);
			}
		}

		expect(violations).toEqual([]);
	});

	it("enforces StepSummary.tsx uses locale-aware @/i18n/routing useRouter and markCompleted instead of reset() in handleSubmit", () => {
		const relPath = "src/features/booking/components/StepSummary.tsx";
		const content = fs.readFileSync(path.join(ROOT_DIR, relPath), "utf8");
		const clean = stripComments(content);

		expect(findNamedImportLocals(clean, "@/i18n/routing", "useRouter")).toContain("useRouter");
		expect(findNamedImportLocals(clean, "next/navigation", "useRouter")).toEqual([]);
		expect(findNamespaceImports(clean, "next/navigation")).toEqual([]);

		const handleSubmitBody = extractFunctionBody(clean, "handleSubmit");
		expect(handleSubmitBody).not.toBeNull();
		expect(handleSubmitBody ?? "").toMatch(/\bmarkCompleted\s*\(/);
		expect(handleSubmitBody ?? "").not.toMatch(/\breset\s*\(/);
	});

	it("enforces admin login page uses locale-aware @/i18n/routing useRouter instead of next/navigation", () => {
		const relPath = "src/app/[locale]/admin/login/page.tsx";
		const content = fs.readFileSync(path.join(ROOT_DIR, relPath), "utf8");
		const clean = stripComments(content);

		expect(findNamedImportLocals(clean, "@/i18n/routing", "useRouter")).toContain("useRouter");
		expect(findNamedImportLocals(clean, "next/navigation", "useRouter")).toEqual([]);
		expect(findNamespaceImports(clean, "next/navigation")).toEqual([]);
	});
});
