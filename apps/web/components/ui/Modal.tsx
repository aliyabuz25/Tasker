"use client";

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
                className="fixed inset-0 z-50 bg-ink/45 backdrop-blur-md"
              />
            </Dialog.Overlay>
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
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
                  initial={{ opacity: 0, scale: 0.94, y: 22 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: 12 }}
                  transition={{ type: "spring", stiffness: 360, damping: 28, mass: 0.8 }}
                  className={`pointer-events-auto clay max-h-[90vh] w-full ${maxWidthClass} flex flex-col overflow-hidden rounded-[28px] border border-line-strong bg-sheet text-ink shadow-[0_32px_72px_-16px_rgba(20,16,35,0.45)] outline-none`}
                >
                  <div className="flex items-start justify-between gap-3 border-b border-line px-6 py-4">
                    <div className="min-w-0">
                      <Dialog.Title className="font-display text-[19px] font-bold tracking-[-0.02em] text-ink">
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
                        aria-label="Bağla"
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-line bg-canvas text-ink-2 transition hover:border-line-strong hover:text-ink"
                      >
                        <X size={16} />
                      </button>
                    </Dialog.Close>
                  </div>
                  <div className="soft-scroll overflow-y-auto px-6 py-5">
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
