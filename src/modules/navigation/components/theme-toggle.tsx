"use client";

import { useEffect } from "react";
import { Moon, Sun } from "lucide-react";
import { applyThemeAttribute, toggleTheme, useTheme } from "../theme-store";

/** Botão de alternância claro/escuro no cabeçalho. O tema persiste em localStorage. */
export function ThemeToggle() {
  const theme = useTheme();

  // Em dev, o Strict Mode remonta os componentes; reaplica o atributo no <html> para o
  // estado do store e o DOM não divergirem (mesmo padrão da sidebar).
  useEffect(() => {
    applyThemeAttribute(theme);
  }, [theme]);

  const isDark = theme === "dark";
  const label = isDark ? "Mudar para tema claro" : "Mudar para tema escuro";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={label}
      aria-label={label}
      className="rounded-md p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
    >
      {isDark ? <Sun className="size-5" aria-hidden /> : <Moon className="size-5" aria-hidden />}
    </button>
  );
}
