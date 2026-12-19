"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

const STORAGE_KEY = "hojohborolo-theme";

export function ThemeToggle() {
  const [isDark, setIsDark] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
    setMounted(true);
  }, []);

  function toggleTheme() {
    const nextDark = !isDark;
    setIsDark(nextDark);
    document.documentElement.classList.toggle("dark", nextDark);
    try {
      localStorage.setItem(STORAGE_KEY, nextDark ? "dark" : "light");
    } catch {
      // Ignore storage failures
    }
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={
        mounted
          ? isDark
            ? "Switch To Light Mode"
            : "Switch To Dark Mode"
          : "Toggle Theme"
      }
      title={mounted ? (isDark ? "Light Mode" : "Dark Mode") : "Toggle Theme"}
      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DFDCD2] bg-white text-[#4A4C50] transition-colors hover:bg-[#F4F2EC] hover:text-[#17181A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B5E37]/30 dark:border-[#313A34] dark:bg-[#1C221E] dark:text-[#A5ABA6] dark:hover:bg-[#242B27] dark:hover:text-[#F3F3EE]"
    >
      <Sun className="hidden h-4 w-4 text-[#E9C53A] dark:block" />
      <Moon className="block h-4 w-4 dark:hidden" />
    </button>
  );
}
