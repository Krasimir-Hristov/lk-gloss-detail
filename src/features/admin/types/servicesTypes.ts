import { DEFAULT_LOCALE } from "@/i18n/locales";

export interface MultilingualText {
	de?: string;
	en?: string;
	el?: string;
	sq?: string;
	tr?: string;
	[key: string]: string | undefined;
}

export interface AdminServiceItem {
	id: string;
	name: Record<string, string> | string;
	short_description: Record<string, string> | string | null;
	icon: string;
	image_url: string | null;
	category: string;
	price_small: number;
	price_medium: number;
	price_large: number;
	price_suv: number;
	duration_hours: number;
	active: boolean;
	sort_order: number;
	created_at: string;
}

const unwrapLocalizedField = (
	field: Record<string, string> | string | null | undefined,
): Record<string, string> | string | null => {
	if (!field) return null;

	let parsedField: Record<string, string> | string = field;

	// Recursively parse if double-stringified
	while (typeof parsedField === "string") {
		try {
			const attempt: unknown = JSON.parse(parsedField);
			if (typeof attempt === "object" && attempt !== null && !Array.isArray(attempt)) {
				parsedField = attempt as Record<string, string>;
			} else if (typeof attempt === "string" && attempt !== parsedField) {
				parsedField = attempt;
			} else {
				break;
			}
		} catch {
			break;
		}
	}

	return parsedField;
};

const isSafeKey = (key: string): boolean =>
	key !== "__proto__" && key !== "constructor" && key !== "prototype";

const flattenLocalizedObject = (obj: Record<string, string>): Record<string, string> => {
	const flattened: Record<string, string> = {};

	// Pass 1: preserve explicitly stored translations from nested locale JSON strings
	for (const [, rawValue] of Object.entries(obj)) {
		if (typeof rawValue !== "string") continue;
		const unwrapped = unwrapLocalizedField(rawValue);
		if (unwrapped && typeof unwrapped === "object") {
			for (const [innerKey, innerVal] of Object.entries(unwrapped)) {
				if (
					isSafeKey(innerKey) &&
					typeof innerVal === "string" &&
					innerVal.length > 0 &&
					!flattened[innerKey]
				) {
					flattened[innerKey] = innerVal;
				}
			}
		}
	}

	// Pass 2: explicit direct outer strings take precedence over nested values
	for (const [key, rawValue] of Object.entries(obj)) {
		if (!isSafeKey(key) || typeof rawValue !== "string") continue;
		const unwrapped = unwrapLocalizedField(rawValue);
		if (typeof unwrapped === "string" && unwrapped.length > 0) {
			flattened[key] = unwrapped;
		}
	}

	return flattened;
};

const pickLocaleFromObject = (
	obj: Record<string, string>,
	locale: string,
	allowFallback: boolean,
): string => {
	if (!allowFallback) {
		const exact = obj[locale];
		return typeof exact === "string" ? exact : "";
	}
	return (
		obj[locale] || obj.de || obj.en || obj.el || obj.sq || obj.tr || Object.values(obj)[0] || ""
	);
};

/** Returns only the value explicitly stored for `locale`, without falling back to `de`. */
export const getExactLocalizedText = (
	field: Record<string, string> | string | null | undefined,
	locale: string = DEFAULT_LOCALE,
): string => {
	const parsedField = unwrapLocalizedField(field);
	if (!parsedField) return "";

	if (typeof parsedField === "object") {
		return flattenLocalizedObject(parsedField)[locale] ?? "";
	}

	return locale === DEFAULT_LOCALE ? String(parsedField) : "";
};

export function getLocalizedText(
	field: Record<string, string> | string | null | undefined,
	locale: string = "de",
): string {
	const parsedField = unwrapLocalizedField(field);
	if (!parsedField) return "";

	if (typeof parsedField === "object") {
		return pickLocaleFromObject(flattenLocalizedObject(parsedField), locale, true);
	}

	return String(parsedField);
}
