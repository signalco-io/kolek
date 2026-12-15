"use client";
import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

export function Appearance() {
  const [choice, choose] = useState("system");
  useEffect(() => {
    function sync() {
      let theme = "system";
      try {
        theme = localStorage.getItem("kolek.appearance") ?? "system";
      } catch {}
      if (!["light", "dark"].includes(theme)) theme = "system";
      document.documentElement.dataset.theme = theme;
      choose(theme);
    }
    sync();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  const Icon = choice === "system" ? Monitor : choice === "light" ? Sun : Moon;
  return (
    <label className="theme-control icon" title={`Theme · ${choice}`}>
      <Icon aria-hidden="true" />
      <select
        value={choice}
        aria-label="Theme"
        onChange={(event) => {
          const value = event.currentTarget.value;
          document.documentElement.dataset.theme = value;
          choose(value);
          try {
            if (value === "system") localStorage.removeItem("kolek.appearance");
            else localStorage.setItem("kolek.appearance", value);
          } catch {}
        }}
      >
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
