"use client";

import { ArrowRight, Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { isAuthError } from "@neon/auth/next";
import { authClient } from "@/lib/auth/client";
import { Button } from "@/components/motion/button";
import { Input } from "@/components/motion/input";
import { ShaderBackground } from "@/components/motion/shader-background";
import { Logo } from "./logo";

type Mode = "sign-in" | "sign-up";
type Errors = { name?: string; email?: string; password?: string; form?: string };

const COPY = {
  "sign-in": {
    title: "Sign in to your workspace",
    lead: "Your chats and companions are stored in your account.",
    submit: "Sign in",
    busy: "Signing in",
    switchText: "New here?",
    switchLink: "Create an account",
    switchHref: "/auth/sign-up",
  },
  "sign-up": {
    title: "Create your account",
    lead: "One account keeps every conversation, on any device.",
    submit: "Create account",
    busy: "Creating account",
    switchText: "Already have an account?",
    switchLink: "Sign in",
    switchHref: "/auth/sign-in",
  },
} as const;

function messageFor(err: unknown, mode: Mode): string {
  const code = isAuthError(err) ? String((err as { code?: string }).code ?? "") : "";
  const text = err instanceof Error ? err.message : "";
  if (/invalid_credentials|INVALID_EMAIL_OR_PASSWORD/i.test(code + text)) {
    return "That email and password don't match an account.";
  }
  if (/already|exists/i.test(code + text)) {
    return "An account with that email already exists. Sign in instead.";
  }
  if (/origin/i.test(text)) {
    return "This address isn't allowed to sign in yet. Add it under Domains in the Neon Auth settings.";
  }
  return text || (mode === "sign-in" ? "Sign-in failed. Try again." : "Sign-up failed. Try again.");
}

export function AuthScreen({ mode }: { mode: Mode }) {
  const router = useRouter();
  const copy = COPY[mode];
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next: Errors = {};
    if (mode === "sign-up" && !name.trim()) next.name = "Enter your name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = "Enter an email address with an @.";
    if (password.length < 8) next.password = "Use at least 8 characters.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setBusy(true);
    try {
      const result =
        mode === "sign-up"
          ? await authClient.signUp.email({ name: name.trim(), email: email.trim(), password })
          : await authClient.signIn.email({ email: email.trim(), password });
      const error = (result as { error?: { message?: string; code?: string } | null } | undefined)?.error;
      if (error) throw Object.assign(new Error(error.message || ""), { code: error.code });
      router.replace("/chat");
      router.refresh();
    } catch (err) {
      setErrors({ form: messageFor(err, mode) });
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-dvh bg-background lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="flex flex-col px-6 py-6 sm:px-10">
        <Link href="/" className="flex w-fit items-center gap-2.5 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Logo />
          <span className="text-base font-medium tracking-tight">Agentic Chat</span>
        </Link>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          <h1 className="text-3xl font-medium leading-tight">{copy.title}</h1>
          <p className="mt-2 text-base text-muted-foreground">{copy.lead}</p>

          <form onSubmit={submit} noValidate className="mt-8 flex flex-col gap-4">
            {mode === "sign-up" && (
              <Input
                label="Name"
                name="name"
                autoComplete="name"
                value={name}
                onChange={setName}
                error={errors.name}
                autoFocus
              />
            )}
            <Input
              label="Email"
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={setEmail}
              error={errors.email}
              autoFocus={mode === "sign-in"}
            />
            <Input
              label="Password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
              value={password}
              onChange={setPassword}
              error={errors.password}
              rightIcon={
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="pointer-events-auto flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                </button>
              }
            />

            <p role="alert" className="min-h-5 text-sm text-destructive">
              {errors.form}
            </p>

            <Button type="submit" size="lg" disabled={busy} className="w-full">
              {busy ? copy.busy : copy.submit}
              {!busy && <ArrowRight className="size-4" aria-hidden />}
            </Button>
          </form>

          <p className="mt-6 text-sm text-muted-foreground">
            {copy.switchText}{" "}
            <Link
              href={copy.switchHref}
              className="font-medium text-foreground underline decoration-border-strong underline-offset-4 outline-none transition-colors hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              {copy.switchLink}
            </Link>
          </p>
        </div>

        <p className="text-sm text-muted-foreground">Accounts by Neon Auth. Chats stored in Neon Postgres.</p>
      </section>

      <aside className="relative hidden overflow-hidden lg:block" aria-hidden>
        <div className="absolute inset-3 overflow-hidden rounded-2xl bg-[#0f0f0f]">
          <ShaderBackground
            variant="grain-gradient"
            colors={["#dafa9c", "#3b6d11", "#12160c"]}
            colorBack="#0f0f0f"
            speed={0.4}
            className="absolute inset-0 size-full"
          />
          <div className="absolute inset-0 flex flex-col justify-end p-10">
            <p className="max-w-md text-4xl font-medium leading-[1.1] tracking-tight text-white">
              Watch an agent work, event by event.
            </p>
            <p className="mt-4 max-w-sm text-base leading-relaxed text-white/75">
              Text, tool calls and results stream over the AG-UI protocol, and the inspector shows each one as it lands.
            </p>
          </div>
        </div>
      </aside>
    </main>
  );
}
