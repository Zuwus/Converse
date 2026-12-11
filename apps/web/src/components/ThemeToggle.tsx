import { MoonIcon, SunIcon } from './Icons'
import { Button } from './ui/button'

interface ThemeToggleProps {
  theme: 'light' | 'dark'
  onToggle: () => void
}

export function ThemeToggle({ theme, onToggle }: ThemeToggleProps) {
  const targetTheme = theme === 'light' ? 'dark' : 'light'

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-lg"
      className="theme-toggle"
      onClick={onToggle}
      aria-label={`Switch to ${targetTheme} theme`}
      title={`Switch to ${targetTheme} theme`}
      aria-pressed={theme === 'dark'}
    >
      {theme === 'light' ? <MoonIcon /> : <SunIcon />}
    </Button>
  )
}
