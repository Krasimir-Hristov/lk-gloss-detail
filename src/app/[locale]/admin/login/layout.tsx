import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
	robots: {
		index: false,
		follow: false,
	},
};

type AdminLoginLayoutProps = {
	children: ReactNode;
};

const AdminLoginLayout: React.FC<AdminLoginLayoutProps> = ({ children }) => {
	return children;
};

export default AdminLoginLayout;
