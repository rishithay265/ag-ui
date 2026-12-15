"use client";

import { ThemeProvider } from "next-themes";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import {
  AnimatedToastStack,
  useAnimatedToastStack,
  type ToastInput,
} from "@/components/motion/animated-toast-stack";
import { TooltipProvider } from "@/components/motion/tooltip";

type ToastApi = { toast: (input: ToastInput) => string };

const ToastContext = createContext<ToastApi>({ toast: () => "" });

export function useToast() {
  return useContext(ToastContext);
}

export function Providers({ children }: { children: ReactNode }) {
  const { toasts, showToast, dismissToast } = useAnimatedToastStack({ defaultDuration: 5000, limit: 4 });
  const api = useMemo(() => ({ toast: showToast }), [showToast]);

  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
      <TooltipProvider>
        <ToastContext.Provider value={api}>
          {children}
          <AnimatedToastStack toasts={toasts} onDismiss={dismissToast} position="bottom-right" fixed />
        </ToastContext.Provider>
      </TooltipProvider>
    </ThemeProvider>
  );
}
