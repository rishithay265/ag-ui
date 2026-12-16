import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/app/logo";

export const metadata: Metadata = {
  title: "Privacy policy · Agentic Chat",
  description: "What Agentic Chat stores about you, where it is kept and how to remove it.",
};

const UPDATED = "16 December 2026";

const SECTIONS: { title: string; body: (string | string[])[] }[] = [
  {
    title: "What we collect",
    body: [
      "Agentic Chat stores only what it needs to sign you in and keep your conversations.",
      [
        "Account details: your name, email address and, if you sign in with Google, your Google profile picture. If you sign up with email, a hashed password.",
        "Chats: the messages you send, the agent's replies, tool calls made during a run, suggested follow-ups, and each chat's title, model and system prompt.",
        "Attachments: images, PDFs and text files you attach to a message are stored with that message.",
        "Companions: the name, instructions, model and knowledge base text of companions you create.",
      ],
    ],
  },
  {
    title: "What stays in your browser",
    body: [
      "Gateway settings (your API key, base URL and the demo agent switch), your theme and your recent searches are kept in your browser's local storage. They are not saved to your account.",
      "If you enter an API key, it is sent with each message so the server can call the model gateway for you. It is used for that request and not stored on the server.",
    ],
  },
  {
    title: "How we use it",
    body: [
      "Your data is used to sign you in, show you your own chats and companions, and send your messages to the AI model you chose. It is not sold and not used for advertising.",
    ],
  },
  {
    title: "Who else receives it",
    body: [
      [
        "Neon: accounts are handled by Neon Auth, and chats, attachments and companions are stored in a Neon Postgres database.",
        "The model gateway and model provider: when the demo agent is off, your messages, attachments, system prompt and relevant knowledge base text are sent through the configured AI gateway to the provider of the model you selected, to produce a reply.",
        "Google: if you choose Continue with Google, Google tells us your name, email address and profile picture. We do not receive your Google password.",
        "The hosting provider that runs this site processes requests in order to serve it.",
      ],
    ],
  },
  {
    title: "Cookies",
    body: [
      "The site sets a session cookie to keep you signed in. It does not use advertising or cross-site tracking cookies.",
    ],
  },
  {
    title: "Keeping and deleting your data",
    body: [
      "Chats and companions are kept until you delete them. You can delete a chat from the chat menu and a companion from its edit dialog; this removes it and its messages and attachments from the database.",
      "To delete your account and everything stored with it, contact the operator of this site.",
    ],
  },
  {
    title: "Changes",
    body: ["If this policy changes, the new version is posted on this page with a new date."],
  },
];

export default function PrivacyPage() {
  const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL;

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="border-b border-border">
        <nav aria-label="Main" className="mx-auto flex h-16 w-full max-w-3xl items-center px-5">
          <Link
            href="/"
            className="flex h-11 items-center gap-2.5 rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <Logo className="size-6" />
            <span className="text-[15px] font-semibold tracking-tight">Agentic Chat</span>
          </Link>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-3xl px-5 py-14 sm:py-20">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Privacy policy</h1>
        <p className="mt-4 text-[15px] text-muted-foreground">Last updated {UPDATED}</p>
        <p className="mt-8 text-base leading-7 text-muted-foreground">
          This page explains what Agentic Chat stores about you, where it is kept and how to remove it.
        </p>
        {SECTIONS.map((section) => (
          <section key={section.title} className="mt-12">
            <h2 className="text-xl font-semibold tracking-tight">{section.title}</h2>
            {section.body.map((block, index) =>
              Array.isArray(block) ? (
                <ul key={index} className="mt-4 grid list-disc gap-2.5 pl-5 text-base leading-7 text-muted-foreground">
                  {block.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p key={index} className="mt-4 text-base leading-7 text-muted-foreground">
                  {block}
                </p>
              )
            )}
          </section>
        ))}
        {contact ? (
          <section className="mt-12">
            <h2 className="text-xl font-semibold tracking-tight">Contact</h2>
            <p className="mt-4 text-base leading-7 text-muted-foreground">
              Questions about this policy or requests to delete your account:{" "}
              <a
                href={`mailto:${contact}`}
                className="font-medium text-foreground underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {contact}
              </a>
            </p>
          </section>
        ) : null}
      </main>
    </div>
  );
}
