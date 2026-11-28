import { Geist, JetBrains_Mono, Montserrat } from "next/font/google";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";

import Footer from "@/components/layout/Footer";
import Navbar from "@/components/layout/Navbar";
import { Providers } from "@/components/Providers";
import { CookieConsentBanner } from "@/components/shared/CookieConsentBanner";
import ScrollToTop from "@/components/shared/ScrollToTop";
import { WhatsAppFloatingButton } from "@/components/shared/WhatsAppFloatingButton";
import { getBaseUrl } from "@/constants/site";
import { ChatbotWidget } from "@/features/chatbot";
import { routing } from "@/i18n/routing";

import type { Metadata } from "next";

import "../globals.css";

const montserrat = Montserrat({
	variable: "--font-montserrat",
	subsets: ["latin", "latin-ext"],
	weight: ["600", "700", "800", "900"],
	display: "swap",
});

const geistSans = Geist({
	variable: "--font-geist-sans",
	subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
	variable: "--font-geist-mono",
	subsets: ["latin", "latin-ext", "greek"],
});

type Props = {
	children: React.ReactNode;
	params: Promise<{ locale: string }>;
};

export function generateStaticParams() {
	return routing.locales.map((locale) => ({ locale }));
}

export const generateMetadata = async ({ params }: Omit<Props, "children">): Promise<Metadata> => {
	const { locale } = await params;
	const t = await getTranslations({ locale, namespace: "Metadata" });
	const baseUrl = getBaseUrl();

	const alternateLanguages: Record<string, string> = {
		...Object.fromEntries(routing.locales.map((loc) => [loc, `${baseUrl}/${loc}`])),
		"x-default": `${baseUrl}/${routing.defaultLocale}`,
	};

	return {
		metadataBase: new URL(baseUrl),
		title: {
			default: t("title"),
			template: t("template"),
		},
		description: t("description"),
		alternates: {
			languages: alternateLanguages,
		},
	};
};

const LocaleLayout = async ({ children, params }: Props) => {
	const { locale } = await params;

	if (!hasLocale(routing.locales, locale)) {
		notFound();
	}

	setRequestLocale(locale);
	const messages = await getMessages();

	const headersList = await headers();
	const pathname = headersList.get("x-pathname") || "";
	const isAdminRoute =
		hasLocale(routing.locales, pathname.split("/")[1]) && /^\/[^/]+\/admin(\/|$)/.test(pathname);

	return (
		<html
			lang={locale}
			data-scroll-behavior="smooth"
			className={`${montserrat.variable} ${geistSans.variable} ${jetbrainsMono.variable} h-full antialiased`}
		>
			<head>
				<link rel="preconnect" href="https://fonts.googleapis.com" />
				<link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
				<link rel="preconnect" href="https://openrouter.ai" />
				{process.env.NEXT_PUBLIC_SUPABASE_URL ? (
					<link rel="preconnect" href={process.env.NEXT_PUBLIC_SUPABASE_URL} />
				) : null}
				<link
					rel="stylesheet"
					href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=swap"
				/>
			</head>
			<body className="flex min-h-full flex-col overflow-x-clip bg-[#07070a] font-sans text-[#e5e2e1] selection:bg-[#7b2dff] selection:text-white">
				<Providers>
					<NextIntlClientProvider messages={messages} locale={locale}>
						{isAdminRoute ? (
							<main className="flex min-h-screen flex-1 flex-col">{children}</main>
						) : (
							<>
								<Navbar />
								<main className="flex-1 pt-18 sm:pt-20">{children}</main>
								<Footer />
								<ScrollToTop />
								<ChatbotWidget />
								<WhatsAppFloatingButton />
								<CookieConsentBanner />
							</>
						)}
					</NextIntlClientProvider>
				</Providers>
			</body>
		</html>
	);
};

export default LocaleLayout;
