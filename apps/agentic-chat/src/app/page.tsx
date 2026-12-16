import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { auth } from "@/lib/auth/server";
import { NEON_AI_GATEWAY_MODELS } from "@/lib/models";
import { Logo } from "@/components/app/logo";
import { ShaderBackground } from "@/components/motion/shader-background";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const primary =
  "inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-[15px] font-medium text-primary-foreground transition-[transform,filter] duration-200 hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none motion-reduce:transition-none motion-reduce:hover:translate-y-0";
const secondary =
  "inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-border px-5 text-[15px] font-medium transition-[transform,background-color,border-color] duration-200 hover:-translate-y-0.5 hover:border-foreground/30 hover:bg-accent active:translate-y-0 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none motion-reduce:hover:translate-y-0";
const navLink =
  "inline-flex h-11 items-center rounded-md px-3 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

const EVENTS = [
  ["RUN_STARTED", "bg-primary"],
  ["TOOL_CALL_START", "bg-warning"],
  ["TOOL_CALL_ARGS", "bg-warning"],
  ["TOOL_CALL_RESULT", "bg-warning"],
  ["TEXT_MESSAGE_START", "bg-muted-foreground"],
  ["TEXT_MESSAGE_CONTENT", "bg-muted-foreground"],
  ["TEXT_MESSAGE_END", "bg-muted-foreground"],
  ["RUN_FINISHED", "bg-primary"],
] as const;

/** A still of the workspace, drawn in HTML, with the demo agent's real calculator exchange. */
function ProductFrame() {
  return (
    <div
      aria-hidden
      className="overflow-hidden rounded-xl border border-border bg-background shadow-2xl shadow-black/40"
    >
      <div className="flex h-10 items-center gap-2 border-b border-border bg-sidebar px-4">
        <span className="size-2.5 rounded-full bg-border" />
        <span className="size-2.5 rounded-full bg-border" />
        <span className="size-2.5 rounded-full bg-border" />
        <span className="ml-3 font-mono text-[13px] text-muted-foreground">Growth, quarter on quarter</span>
      </div>
      <div className="grid md:grid-cols-[11rem_1fr] lg:grid-cols-[11rem_1fr_15rem]">
        <div className="hidden border-r border-border bg-sidebar p-3 md:block">
          <div className="mb-4 flex items-center gap-2 px-1">
            <Logo className="size-5" />
            <span className="text-sm font-semibold">Agentic Chat</span>
          </div>
          <p className="px-1 pb-1.5 text-[13px] text-muted-foreground">Your chats</p>
          {["Growth, quarter on quarter", "Schema review for orders", "Release notes, v2.4"].map((t, i) => (
            <p
              key={t}
              className={cn("truncate rounded-md px-2 py-1.5 text-[13px]", i === 0 ? "bg-accent" : "text-muted-foreground")}
            >
              {t}
            </p>
          ))}
        </div>
        <div className="flex min-h-[19rem] flex-col gap-4 p-5">
          <p className="ml-auto max-w-[85%] rounded-2xl bg-muted px-3.5 py-2 text-sm">
            Calculate (15850 - 12400) / 12400 * 100
          </p>
          <div className="grid gap-2.5">
            <p className="flex items-center gap-1.5 text-[13px] font-medium">
              <Logo className="size-4" /> Agent
            </p>
            <p className="w-fit rounded-lg border border-border px-3 py-1.5 font-mono text-[13px] text-muted-foreground">
              Called calculator → 27.82
            </p>
            <p className="text-sm leading-6">
              The result is <strong className="font-semibold">27.82%</strong>. That is the change from 12,400 to
              15,850.
            </p>
          </div>
          <div className="mt-auto flex h-11 items-center justify-between rounded-xl border border-border px-3.5 text-sm text-muted-foreground">
            Ask the agent anything
            <span className="grid size-7 place-items-center rounded-md bg-primary text-primary-foreground">
              <ArrowRight className="size-4 -rotate-90" />
            </span>
          </div>
        </div>
        <div className="hidden border-l border-border bg-sidebar lg:block">
          <p className="border-b border-border px-4 py-2.5 text-[13px] font-semibold">Protocol events</p>
          {EVENTS.map(([name, dot]) => (
            <p key={name} className="flex items-center gap-2 border-b border-border/60 px-4 py-1.5 font-mono text-[13px]">
              <span className={cn("size-1.5 rounded-full", dot)} />
              {name}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}

const FEATURES = [
  {
    title: "Every chat is saved to your account",
    body: "Sign in and your conversations are stored in Neon Postgres under your user. Open them again from any browser.",
  },
  {
    title: "Watch the agent work",
    body: "Tool calls show their arguments and results in the thread. A side panel lists each AG-UI event as it streams.",
  },
  {
    title: "Companions with their own knowledge",
    body: "Save an agent with instructions, a model and reference files. Start a chat with it in one click.",
  },
];

export default async function LandingPage() {
  const { data: session } = await auth.getSession().catch(() => ({ data: null }));
  const signedIn = Boolean(session?.user);
  const cta = signedIn
    ? { href: "/chat", label: "Open your chats" }
    : { href: "/auth/sign-up", label: "Create an account" };
  const labs = Array.from(new Set(NEON_AI_GATEWAY_MODELS.map((m) => m.lab)));

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/80 backdrop-blur">
        <nav aria-label="Main" className="mx-auto flex h-16 w-full max-w-6xl items-center gap-2 px-5">
          <Link href="/" className="mr-auto flex h-11 items-center gap-2.5 rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            <Logo className="size-6" />
            <span className="text-[15px] font-semibold tracking-tight">Agentic Chat</span>
          </Link>
          <a href="#features" className={cn(navLink, "hidden sm:inline-flex")}>
            Features
          </a>
          <a href="#models" className={cn(navLink, "hidden sm:inline-flex")}>
            Models
          </a>
          {!signedIn && (
            <Link href="/auth/sign-in" className={navLink}>
              Sign in
            </Link>
          )}
          <Link href={cta.href} className={cn(primary, "h-11 px-4 text-sm")}>
            {signedIn ? "Open chats" : "Get started"}
          </Link>
        </nav>
      </header>

      <main id="main">
        <section className="relative overflow-hidden">
          <div aria-hidden className="absolute inset-x-0 top-0 h-[36rem] opacity-40 [mask-image:linear-gradient(to_bottom,black,transparent)]">
            <ShaderBackground
              variant="grain-gradient"
              colors={["#dafa9c", "#3b6d11", "#12160c"]}
              colorBack="#0f0f0f"
              speed={0.3}
              className="absolute inset-0 size-full"
            />
          </div>
          <div className="relative mx-auto w-full max-w-6xl px-5 pt-16 pb-20 sm:pt-24">
            <p className="font-mono text-[13px] text-muted-foreground">AG-UI protocol · Neon Postgres · Neon Auth</p>
            <h1 className="mt-5 max-w-4xl text-4xl leading-[1.05] font-semibold tracking-tight text-balance sm:text-6xl">
              An agent workspace that shows its work
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-muted-foreground">
              Chat with an AI agent, see each tool call and protocol event as it streams, and keep every
              conversation in your own account.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href={cta.href} className={primary}>
                {cta.label}
                <ArrowRight className="size-4" aria-hidden />
              </Link>
              {!signedIn && (
                <Link href="/auth/sign-in" className={secondary}>
                  Sign in
                </Link>
              )}
            </div>
            <div className="mt-14">
              <ProductFrame />
            </div>
          </div>
        </section>

        <section id="features" className="scroll-mt-16 border-t border-border">
          <div className="mx-auto w-full max-w-6xl px-5 py-20 sm:py-28">
            <h2 className="max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              Built for people who want to see what the agent did
            </h2>
            <ul className="mt-12 grid gap-4 md:grid-cols-3">
              {FEATURES.map((f) => (
                <li key={f.title} className="rounded-xl border border-border bg-card p-6">
                  <h3 className="text-lg font-semibold tracking-tight">{f.title}</h3>
                  <p className="mt-3 text-[15px] leading-7 text-muted-foreground">{f.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="models" className="scroll-mt-16 border-t border-border bg-sidebar">
          <div className="mx-auto grid w-full max-w-6xl gap-12 px-5 py-20 sm:py-28 lg:grid-cols-2">
            <div>
              <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
                {NEON_AI_GATEWAY_MODELS.length} models from {labs.length} labs, one picker
              </h2>
              <p className="mt-5 max-w-lg text-base leading-7 text-muted-foreground">
                Switch model per chat from the composer. Bring your own gateway key, or try the app first with the
                built-in demo agent, which needs no key.
              </p>
              <ul className="mt-8 grid gap-3 text-[15px]">
                {[
                  "A context meter estimates how full the window is",
                  "A system prompt you can edit for each chat",
                  "Search chats, companions and models with one shortcut",
                ].map((line) => (
                  <li key={line} className="flex items-start gap-3">
                    <Check className="mt-1 size-4 shrink-0 text-neon" aria-hidden />
                    {line}
                  </li>
                ))}
              </ul>
            </div>
            <ul className="grid content-start gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2">
              {NEON_AI_GATEWAY_MODELS.slice(0, 10).map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 bg-background px-4 py-3">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{m.name}</span>
                    <span className="block text-[13px] text-muted-foreground">{m.lab}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[13px] text-muted-foreground">{m.context}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="border-t border-border">
          <div className="mx-auto w-full max-w-6xl px-5 py-24 sm:py-32">
            <h2 className="max-w-3xl text-4xl leading-[1.05] font-semibold tracking-tight text-balance sm:text-5xl">
              Start a chat and read the event stream yourself
            </h2>
            <div className="mt-8">
              <Link href={cta.href} className={primary}>
                {cta.label}
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-5 py-8 text-[13px] text-muted-foreground sm:flex-row sm:items-center sm:gap-6">
          <p className="flex items-center gap-2">
            <Logo className="size-5" /> Agentic Chat, an example app for the AG-UI protocol
          </p>
          <Link
            href="/privacy"
            className="inline-flex h-11 items-center underline-offset-4 hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:ml-auto"
          >
            Privacy policy
          </Link>
          <a
            href="https://docs.ag-ui.com"
            className="inline-flex h-11 items-center underline-offset-4 hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            AG-UI documentation
          </a>
        </div>
      </footer>
    </div>
  );
}
