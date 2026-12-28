// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OtpInput } from './otp-input';

vi.mock('@/i18n/client', () => ({ useT: () => (_key: string, p?: { n?: number }) => `digit ${p?.n}` }));

afterEach(cleanup);

function Code({ onComplete }: { onComplete: (code: string) => void }) {
  const [value, setValue] = useState('');
  return <OtpInput value={value} onChange={setValue} onComplete={onComplete} />;
}
const boxes = () => screen.getAllByRole<HTMLInputElement>('textbox');
/** One keystroke in the box that has the focus, like a person typing. */
const type = (digit: string) => fireEvent.change(document.activeElement!, { target: { value: digit } });

describe('OtpInput', () => {
  it('keeps every typed digit and moves on by itself', () => {
    const done = vi.fn();
    render(<Code onComplete={done} />);
    boxes()[0]!.focus();
    [...'806792'].forEach(type);
    expect(boxes().map((b) => b.value)).toEqual([...'806792']);
    expect(done).toHaveBeenCalledExactlyOnceWith('806792');
  });

  it('sends a click on a later box to the first empty one', () => {
    render(<Code onComplete={() => {}} />);
    boxes()[0]!.focus();
    type('8');
    boxes()[4]!.focus();
    expect(document.activeElement).toBe(boxes()[1]);
  });
});
