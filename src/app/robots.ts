import { getBaseUrl } from "@/constants/site";
import { routing } from "@/i18n/routing";

import type { MetadataRoute } from "next";

const robots = (): MetadataRoute.Robots => {
	const baseUrl = getBaseUrl();
	const adminDisallow = routing.locales.flatMap((locale) => [
		`/${locale}/admin`,
		`/${locale}/admin/*`,
	]);

	return {
		rules: [
			{
				userAgent: "*",
				allow: "/",
				disallow: ["/admin/", "/admin/*", "/api/", ...adminDisallow],
			},
		],
		sitemap: `${baseUrl}/sitemap.xml`,
	};
};

export default robots;
