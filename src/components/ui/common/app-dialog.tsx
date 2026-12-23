// src/components/ui/common/app-dialog.tsx
import { useEffect, useRef, useState } from 'react';
import { useDialogStore } from '@/store/dialogStore';
import { Modal } from './modal';
import { Btn } from './button';

/** Mount once near the root; shows the dialogs requested by confirmDialog() and promptDialog(). */
export function AppDialogHost() {
  const pending = useDialogStore((s) => s.pending);
  const close = useDialogStore((s) => s.close);
  const [text, setText] = useState('');
  const textRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setText('');
    if (pending?.mode === 'prompt') textRef.current?.focus();
  }, [pending]);

  if (!pending) return null;

  const { options, message } = pending;
  const isPrompt = pending.mode === 'prompt';

  const cancel = () => {
    if (pending.mode === 'confirm') pending.resolve(false);
    else pending.resolve(null);
    close();
  };
  const accept = () => {
    if (pending.mode === 'confirm') pending.resolve(true);
    else pending.resolve(text.trim());
    close();
  };

  return (
    <Modal
      open
      onClose={cancel}
      title={options.title ?? (isPrompt ? 'Add a note' : 'Please confirm')}
      footer={
        <>
          <Btn v="outline" onClick={cancel}>
            {options.cancelLabel ?? 'Cancel'}
          </Btn>
          <Btn
            v="primary"
            onClick={accept}
            className={options.danger ? '!bg-red hover:!bg-red/90 shadow-none' : undefined}
          >
            {options.confirmLabel ?? (isPrompt ? 'Save' : 'OK')}
          </Btn>
        </>
      }
    >
      <p className="text-sm text-gray-600 whitespace-pre-line leading-relaxed">{message}</p>
      {isPrompt && (
        <textarea
          ref={textRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={options.placeholder}
          rows={3}
          className="mt-4 w-full rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-800 focus:border-green focus:outline-none focus:ring-2 focus:ring-green/20"
        />
      )}
    </Modal>
  );
}
