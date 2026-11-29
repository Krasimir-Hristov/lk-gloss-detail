import fs from "node:fs";
import path from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT_DIR = process.cwd();
const SRC_DIR = path.join(ROOT_DIR, "src");
const SKIP_DIRS = new Set(["node_modules", ".next", "__tests__", "test"]);

type RouterBindingKind = "next-router" | "next-nav-fn" | "other";
type LexicalScope = Map<string, RouterBindingKind>;

const walkNonTestSourceFiles = (dir: string, collected: string[] = []): string[] => {
	if (!fs.existsSync(dir)) return collected;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (SKIP_DIRS.has(entry.name)) continue;
		const fullPath = path.join(dir, entry.name);
		if (entry.isDirectory()) walkNonTestSourceFiles(fullPath, collected);
		else if (
			/\.(ts|tsx)$/.test(entry.name) &&
			!/(\.d\.ts|\.(test|spec)\.(ts|tsx))$/.test(entry.name)
		) {
			collected.push(fullPath);
		}
	}
	return collected;
};

const parseTsx = (source: string, fileName = "fixture.tsx"): ts.SourceFile =>
	ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

const collectRouterImports = (sf: ts.SourceFile) => {
	const nextNamedHooks = new Set<string>();
	const nextNamespaces = new Set<string>();
	const localizedHooks = new Set<string>();

	for (const stmt of sf.statements) {
		if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
		const mod = stmt.moduleSpecifier.text;
		const clause = stmt.importClause;
		if (!clause || clause.isTypeOnly || !clause.namedBindings) continue;

		if (ts.isNamedImports(clause.namedBindings)) {
			for (const spec of clause.namedBindings.elements) {
				if (spec.isTypeOnly) continue;
				const imported = (spec.propertyName ?? spec.name).text;
				if (imported !== "useRouter") continue;
				if (mod === "next/navigation") nextNamedHooks.add(spec.name.text);
				if (mod === "@/i18n/routing") localizedHooks.add(spec.name.text);
			}
		} else if (ts.isNamespaceImport(clause.namedBindings) && mod === "next/navigation") {
			nextNamespaces.add(clause.namedBindings.name.text);
		}
	}
	return { nextNamedHooks, nextNamespaces, localizedHooks };
};

const isCallToNextRouterHook = (
	expr: ts.Expression,
	nextNamedHooks: Set<string>,
	nextNamespaces: Set<string>,
): boolean => {
	if (!ts.isCallExpression(expr)) return false;
	const callee = expr.expression;
	if (ts.isIdentifier(callee)) return nextNamedHooks.has(callee.text);
	return (
		ts.isPropertyAccessExpression(callee) &&
		ts.isIdentifier(callee.expression) &&
		callee.name.text === "useRouter" &&
		nextNamespaces.has(callee.expression.text)
	);
};

const isHardcodedAbsolutePathArg = (arg: ts.Expression | undefined): boolean => {
	if (!arg) return false;
	if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))
		return arg.text.startsWith("/");
	return ts.isTemplateExpression(arg) && arg.head.text.startsWith("/");
};

const bindPatternNames = (
	pattern: ts.BindingName,
	scope: LexicalScope,
	kind: RouterBindingKind,
): void => {
	if (ts.isIdentifier(pattern)) {
		scope.set(pattern.text, kind);
		return;
	}
	for (const elem of pattern.elements) {
		if (!ts.isOmittedExpression(elem)) bindPatternNames(elem.name, scope, kind);
	}
};

const lookupBinding = (scopes: LexicalScope[], name: string): RouterBindingKind | undefined => {
	for (let i = scopes.length - 1; i >= 0; i--) {
		const found = scopes[i]?.get(name);
		if (found !== undefined) return found;
	}
	return undefined;
};

const createsLexicalScope = (node: ts.Node): boolean =>
	ts.isSourceFile(node) ||
	ts.isBlock(node) ||
	ts.isFunctionLike(node) ||
	ts.isForStatement(node) ||
	ts.isForInStatement(node) ||
	ts.isForOfStatement(node) ||
	ts.isCatchClause(node) ||
	ts.isCaseClause(node);

const bindNextRouterDecl = (decl: ts.VariableDeclaration, scope: LexicalScope): void => {
	if (ts.isIdentifier(decl.name)) {
		scope.set(decl.name.text, "next-router");
		return;
	}
	if (!ts.isObjectBindingPattern(decl.name)) {
		bindPatternNames(decl.name, scope, "other");
		return;
	}
	for (const elem of decl.name.elements) {
		if (!ts.isIdentifier(elem.name)) {
			bindPatternNames(elem.name, scope, "other");
			continue;
		}
		const prop =
			elem.propertyName && ts.isIdentifier(elem.propertyName)
				? elem.propertyName.text
				: elem.name.text;
		scope.set(elem.name.text, prop === "push" || prop === "replace" ? "next-nav-fn" : "other");
	}
};

const findNextNavHardcodedAbsoluteCalls = (source: string, fileName = "fixture.tsx"): string[] => {
	const sf = parseTsx(source, fileName);
	const { nextNamedHooks, nextNamespaces } = collectRouterImports(sf);
	if (nextNamedHooks.size === 0 && nextNamespaces.size === 0) return [];

	const scopes: LexicalScope[] = [];
	const matches: string[] = [];

	const visit = (node: ts.Node): void => {
		const pushed = createsLexicalScope(node);
		const currentScope: LexicalScope = pushed
			? new Map()
			: (scopes[scopes.length - 1] ?? new Map());
		if (pushed) scopes.push(currentScope);

		if (ts.isParameter(node)) {
			bindPatternNames(node.name, currentScope, "other");
		} else if (ts.isVariableDeclaration(node)) {
			if (
				node.initializer &&
				isCallToNextRouterHook(node.initializer, nextNamedHooks, nextNamespaces)
			) {
				bindNextRouterDecl(node, currentScope);
			} else {
				bindPatternNames(node.name, currentScope, "other");
			}
		} else if (
			ts.isBinaryExpression(node) &&
			node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
			ts.isIdentifier(node.left) &&
			isCallToNextRouterHook(node.right, nextNamedHooks, nextNamespaces)
		) {
			currentScope.set(node.left.text, "next-router");
		} else if (ts.isCallExpression(node) && isHardcodedAbsolutePathArg(node.arguments[0])) {
			const callee = node.expression;
			const isNavMethod =
				ts.isPropertyAccessExpression(callee) &&
				(callee.name.text === "push" || callee.name.text === "replace");
			const hitsDirect =
				isNavMethod && isCallToNextRouterHook(callee.expression, nextNamedHooks, nextNamespaces);
			const hitsBound =
				isNavMethod &&
				ts.isIdentifier(callee.expression) &&
				lookupBinding(scopes, callee.expression.text) === "next-router";
			const hitsDestructured =
				ts.isIdentifier(callee) && lookupBinding(scopes, callee.text) === "next-nav-fn";
			if (hitsDirect || hitsBound || hitsDestructured) {
				matches.push(node.getText(sf).replace(/\s+/g, " ").trim());
			}
		}

		ts.forEachChild(node, visit);
		if (pushed) scopes.pop();
	};

	visit(sf);
	return matches;
};

const findFunctionBodyText = (source: string, fnName: string): string | null => {
	const sf = parseTsx(source);
	let bodyText: string | null = null;
	const walk = (node: ts.Node): void => {
		if (bodyText !== null) return;
		if (
			ts.isVariableDeclaration(node) &&
			ts.isIdentifier(node.name) &&
			node.name.text === fnName &&
			node.initializer
		) {
			bodyText = node.initializer.getText(sf);
			return;
		}
		if (ts.isFunctionDeclaration(node) && node.name?.text === fnName && node.body) {
			bodyText = node.body.getText(sf);
			return;
		}
		ts.forEachChild(node, walk);
	};
	walk(sf);
	return bodyText;
};

describe("Phase F Locale-Preserving Client Navigation Security", () => {
	it("resolves router bindings lexically so localized components pass while raw absolute calls fail", () => {
		const multiComponentFixture = `
			import { useRouter as useNextRouter } from "next/navigation";
			import { useRouter as useLocalizedRouter } from "@/i18n/routing";
			const AdminRefreshPanel = () => { const router = useNextRouter(); router.refresh(); return null; };
			const LocalizedAdminAction = () => { const router = useLocalizedRouter(); router.replace("/admin"); return null; };
		`;
		expect(findNextNavHardcodedAbsoluteCalls(multiComponentFixture)).toEqual([]);

		const mixedUnsafeFixture = `
			import { useRouter as useNextRouter } from "next/navigation";
			import { useRouter as useLocalizedRouter } from "@/i18n/routing";
			const RawUnsafePanel = () => { const router = useNextRouter(); router.replace("/admin"); return null; };
			const SafeLocalizedPanel = () => { const router = useLocalizedRouter(); router.replace("/booking/success"); return null; };
		`;
		expect(findNextNavHardcodedAbsoluteCalls(mixedUnsafeFixture)).toEqual([
			'router.replace("/admin")',
		]);
	});

	it("detects direct, variable, destructured, and template-literal non-localized calls while ignoring non-router .push()", () => {
		const source = `
			import { useRouter } from "next/navigation";
			const Comp = (id: string) => {
				const items: string[] = [];
				items.push("/not-a-router-call");
				const router = useRouter();
				const { push: navPush } = useRouter();
				router.push("/admin");
				navPush('/booking');
				useRouter().replace(\`/booking/success?id=\${id}\`);
			};
		`;
		expect(findNextNavHardcodedAbsoluteCalls(source)).toHaveLength(3);
	});

	it("ensures no non-test src/ file uses next/navigation useRouter with hardcoded absolute .push()/.replace() paths", () => {
		const violations: string[] = [];
		for (const filePath of walkNonTestSourceFiles(SRC_DIR)) {
			const relPath = path.relative(ROOT_DIR, filePath).replace(/\\/g, "/");
			for (const call of findNextNavHardcodedAbsoluteCalls(
				fs.readFileSync(filePath, "utf8"),
				relPath,
			)) {
				violations.push(`${relPath}: ${call}`);
			}
		}
		expect(violations).toEqual([]);
	});

	it("enforces StepSummary.tsx uses @/i18n/routing useRouter, markCompleted, and completedAppointmentId guards", () => {
		const relPath = "src/features/booking/components/StepSummary.tsx";
		const content = fs.readFileSync(path.join(ROOT_DIR, relPath), "utf8");
		const imports = collectRouterImports(parseTsx(content, relPath));

		expect(imports.localizedHooks.has("useRouter")).toBe(true);
		expect(imports.nextNamedHooks.size).toBe(0);
		expect(imports.nextNamespaces.size).toBe(0);

		const handleSubmitBody = findFunctionBodyText(content, "handleSubmit");
		expect(handleSubmitBody).not.toBeNull();
		expect(handleSubmitBody ?? "").toMatch(/\bcompletedAppointmentId\s*!==\s*null\b/);
		expect(handleSubmitBody ?? "").toMatch(/\bmarkCompleted\s*\(/);
		expect(handleSubmitBody ?? "").not.toMatch(/\breset\s*\(/);
	});

	it("enforces admin login page uses locale-aware @/i18n/routing useRouter instead of next/navigation", () => {
		const relPath = "src/app/[locale]/admin/login/page.tsx";
		const content = fs.readFileSync(path.join(ROOT_DIR, relPath), "utf8");
		const imports = collectRouterImports(parseTsx(content, relPath));

		expect(imports.localizedHooks.has("useRouter")).toBe(true);
		expect(imports.nextNamedHooks.size).toBe(0);
		expect(imports.nextNamespaces.size).toBe(0);
	});
});
