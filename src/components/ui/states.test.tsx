// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EmptyState } from './states';

afterEach(cleanup);

describe('EmptyState', () => {
  it('is the page h1 when it replaces the page', () => {
    render(<EmptyState variant="page" title="Kurven er tom" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Kurven er tom' })).toBeTruthy();
  });

  it('is a section h2 inside a page', () => {
    render(<EmptyState title="Ingen ordrer" />);
    expect(screen.getByRole('heading', { level: 2, name: 'Ingen ordrer' })).toBeTruthy();
  });
});
