"use client";

import { ui } from "@/lib/ui";
import * as Dialog from "@radix-ui/react-dialog";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import type { ReactNode } from "react";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  maxWidthClass?: string;
  children: ReactNode;
};

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  maxWidthClass = "max-w-[460px]",
  children,
}: Props) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
                className="dim fixed inset-0 z-50"
              />
            </Dialog.Overlay>
            <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4 pointer-events-none">
              <Dialog.Content
                asChild
                forceMount
                onEscapeKeyDown={(e) => {
                  if (document.querySelector('[data-select-menu-open="true"]')) {
                    e.preventDefault();
                  }
                }}
                aria-describedby={description ? undefined : undefined}
              >
                <motion.div
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 16 }}
                  transition={{ type: "spring", stiffness: 380, damping: 32, mass: 0.85 }}
                  className={`pointer-events-auto flex max-h-[90dvh] w-full ${maxWidthClass} flex-col overflow-hidden rounded-t-2xl border border-line bg-sheet pb-[env(safe-area-inset-bottom)] text-ink shadow-[0_24px_60px_-20px_rgba(20,16,35,0.35)] outline-none sm:rounded-2xl sm:pb-0`}
                >
                  <div aria-hidden="true" className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-ink/15 sm:hidden" />
                  <div className="flex items-center justify-between gap-3 px-5 pb-1 pt-3 sm:px-6 sm:pt-5">
                    <div className="min-w-0">
                      <Dialog.Title className="text-[18px] font-semibold tracking-[-0.02em] text-ink">
                        {title}
                      </Dialog.Title>
                      {description ? (
                        <Dialog.Description className="mt-0.5 text-[12.5px] text-ink-3">
                          {description}
                        </Dialog.Description>
                      ) : (
                        <Dialog.Description className="sr-only">{title}</Dialog.Description>
                      )}
                    </div>
                    <Dialog.Close asChild>
                      <button
                        type="button"
                        aria-label={ui("Bağla")}
                        className="-mr-2 grid h-10 w-10 shrink-0 place-items-center rounded-xl text-ink-3 transition hover:bg-canvas hover:text-ink"
                      >
                        <X size={18} />
                      </button>
                    </Dialog.Close>
                  </div>
                  <div className="soft-scroll overflow-y-auto px-5 py-4 sm:px-6 sm:pb-6">
                    {children}
                  </div>
                </motion.div>
              </Dialog.Content>
            </div>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
