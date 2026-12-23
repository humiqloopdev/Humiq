import { beforeEach, describe, expect, it } from 'vitest';
import { confirmDialog, promptDialog, useDialogStore } from './dialogStore';

beforeEach(() => { useDialogStore.setState({ pending: null }); });

// Resolves whichever dialog is open, the way the host component does, then closes it.
const settle = (value: boolean | string | null) => {
  (useDialogStore.getState().pending!.resolve as (v: unknown) => void)(value);
  useDialogStore.getState().close();
};

describe('dialog store', () => {
  it('confirmDialog resolves true when the user confirms', async () => {
    const result = confirmDialog('Delete this question?');
    expect(useDialogStore.getState().pending).toMatchObject({ mode: 'confirm', message: 'Delete this question?' });
    settle(true);
    await expect(result).resolves.toBe(true);
  });

  it('promptDialog resolves null when the user cancels', async () => {
    const result = promptDialog('Why is this being rejected?');
    expect(useDialogStore.getState().pending).toMatchObject({ mode: 'prompt' });
    settle(null);
    await expect(result).resolves.toBeNull();
  });

  it('cancels a dialog that is still open when a new one opens, so its caller is never left waiting', async () => {
    const first = confirmDialog('First?');
    const second = promptDialog('Second?');
    await expect(first).resolves.toBe(false);
    expect(useDialogStore.getState().pending).toMatchObject({ mode: 'prompt', message: 'Second?' });
    settle('note');
    await expect(second).resolves.toBe('note');
  });
});
