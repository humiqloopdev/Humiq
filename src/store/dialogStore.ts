// src/store/dialogStore.ts
// In-app replacement for window.confirm / window.prompt. Call confirmDialog() or promptDialog() from anywhere;
// <AppDialogHost /> (mounted once in main.tsx) shows the dialog and resolves the promise.
import { create } from 'zustand';

export interface DialogOptions {
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Styles the confirm button as destructive (delete, remove, withdraw). */
  danger?: boolean;
  /** Placeholder for the prompt text box. */
  placeholder?: string;
}

type PendingDialog =
  | { mode: 'confirm'; message: string; options: DialogOptions; resolve: (ok: boolean) => void }
  | { mode: 'prompt'; message: string; options: DialogOptions; resolve: (value: string | null) => void };

interface DialogState {
  pending: PendingDialog | null;
  open: (dialog: PendingDialog) => void;
  close: () => void;
}

export const useDialogStore = create<DialogState>((set, get) => ({
  pending: null,
  open: (dialog) => {
    // Only one dialog at a time: a dialog that is still open is cancelled so its caller is not left waiting forever.
    const previous = get().pending;
    if (previous) previous.mode === 'confirm' ? previous.resolve(false) : previous.resolve(null);
    set({ pending: dialog });
  },
  close: () => set({ pending: null }),
}));

/** Resolves true when the user confirms, false when they cancel or dismiss. */
export function confirmDialog(message: string, options: DialogOptions = {}): Promise<boolean> {
  return new Promise((resolve) => useDialogStore.getState().open({ mode: 'confirm', message, options, resolve }));
}

/** Resolves with the typed text when the user confirms, or null when they cancel or dismiss. */
export function promptDialog(message: string, options: DialogOptions = {}): Promise<string | null> {
  return new Promise((resolve) => useDialogStore.getState().open({ mode: 'prompt', message, options, resolve }));
}
