import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Icon, ICON_NAMES, ICON_STATE_PAIRS } from '../components/ui/Icon';

describe('Icon (fonte unica)', () => {
  it('ogni icona renderizza su griglia 24, decorativa di default', () => {
    for (const name of ICON_NAMES) {
      const { container, unmount } = render(<Icon name={name} />);
      const svg = container.querySelector('svg');
      expect(svg, name).not.toBeNull();
      expect(svg).toHaveAttribute('viewBox', '0 0 24 24');
      expect(svg).toHaveAttribute('aria-hidden', 'true');
      expect(svg).toHaveAttribute('stroke', 'currentColor');
      unmount();
    }
    expect(ICON_NAMES.length).toBeGreaterThanOrEqual(40);
  });

  it('con titolo espone un nome accessibile', () => {
    render(<Icon name="settings" title="Impostazioni" />);
    expect(screen.getByRole('img', { name: 'Impostazioni' })).toBeInTheDocument();
  });

  it('le coppie di stato puntano a icone esistenti', () => {
    for (const [from, to] of ICON_STATE_PAIRS) {
      expect(ICON_NAMES).toContain(from);
      expect(ICON_NAMES).toContain(to);
    }
  });
});
