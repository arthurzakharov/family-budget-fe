import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

export const themes = ["light", "dark"] as const;

export type Theme = (typeof themes)[number];

type ThemeContextValue = {
  theme: Theme;
  setTheme: (theme: Theme) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

const STORAGE_KEY = "theme";

// How long switching the theme takes: every colour eases from the old look to the new one.
const SWITCH_MS = 500;

function initialTheme(): Theme {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (themes.includes(saved as Theme)) return saved as Theme;
  } catch {}
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

// Puts the theme on <html>. HeroUI reads either the data-theme attribute or the class, so set both.
function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.toggle("dark", theme === "dark");
  root.classList.toggle("light", theme === "light");
}

// Applies the theme to <html data-theme="..."> and remembers the choice.
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState(initialTheme);

  useEffect(() => {
    applyTheme(theme);
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {}
  }, [theme]);

  // Switching eases every colour (backgrounds, text, borders, icons) to the new theme's: while
  // `theme-switching` is on <html>, index.css gives them all a transition of `--theme-switch`.
  // People who asked for less motion get the switch at once.
  const switching = useRef<ReturnType<typeof setTimeout>>(undefined);
  const setTheme = (next: Theme) => {
    if (next === theme) return;
    const root = document.documentElement;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      clearTimeout(switching.current);
      root.style.setProperty("--theme-switch", `${SWITCH_MS}ms`);
      root.classList.add("theme-switching");
      switching.current = setTimeout(
        () => root.classList.remove("theme-switching"),
        SWITCH_MS,
      );
    }
    // Right away, in the same frame as the class, so the colours change under the transition.
    applyTheme(next);
    setThemeState(next);
  };

  return <ThemeContext value={{ theme, setTheme }}>{children}</ThemeContext>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used inside ThemeProvider");
  return context;
}
