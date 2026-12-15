import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { Workspace } from "@/components/app/workspace";

export const metadata: Metadata = { title: "Chats · Agentic Chat" };
export const dynamic = "force-dynamic";

export default async function ChatPage() {
  const { data: session } = await auth.getSession();
  if (!session?.user) redirect("/auth/sign-in");

  return (
    <Workspace
      user={{
        name: session.user.name || session.user.email.split("@")[0],
        email: session.user.email,
        image: session.user.image ?? null,
      }}
    />
  );
}
