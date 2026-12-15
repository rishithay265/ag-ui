import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { AuthScreen } from "@/components/app/auth-screen";

const MODES = ["sign-in", "sign-up"] as const;
type Mode = (typeof MODES)[number];

export function generateMetadata() {
  return { title: "Sign in to Agentic Chat" };
}

export default async function AuthPage({ params }: { params: Promise<{ mode: string }> }) {
  const { mode } = await params;
  if (!MODES.includes(mode as Mode)) notFound();
  const { data: session } = await auth.getSession();
  if (session?.user) redirect("/chat");
  return <AuthScreen mode={mode as Mode} />;
}
