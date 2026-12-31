import { useTheme, registerLabel } from '../../hooks/useTheme';
import { IconSwap } from '../ui/Icon';

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const next = theme === 'light' ? 'Scuro' : 'Chiaro';
  const label = `Passa al tema ${next}`;

  return (
    <button
      type="button"
      className="band__btn"
      onClick={(event) => toggle(event.clientX, event.clientY)}
      aria-label={label}
      title={label}
    >
      <IconSwap name={theme === 'light' ? 'moon' : 'sun'} size={15} />
      <span className="band__register">{registerLabel(theme)}</span>
    </button>
  );
}
