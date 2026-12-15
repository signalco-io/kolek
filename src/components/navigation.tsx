import { useSearchParams } from "next/navigation";
import type { ComponentProps } from "react";
import type { Project } from "../lib/catalog";

export function projectUrl(p: Project) {
  return `/?project=${encodeURIComponent(p.id)}`;
}
export function appUrl(p: Project, id: string) {
  return `${projectUrl(p)}&app=${id}`;
}
export function visit(href: string, replace = false, scroll = true) {
  if (location.pathname + location.search !== href) {
    if (replace) history.replaceState(null, "", href);
    else history.pushState(/[?&]entry=/.test(href) ? { kolekDetail: true } : null, "", href);
  }
  if (scroll) window.scrollTo(0, 0);
}
export function Route({
  href,
  onClick,
  scroll = true,
  ...props
}: ComponentProps<"a"> & { href: string; scroll?: boolean }) {
  return (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
          return;
        onClick?.(event);
        if (event.defaultPrevented) return;
        event.preventDefault();
        visit(href, false, scroll);
      }}
    />
  );
}
export function useQuery(key: string, options: string[]) {
  const params = useSearchParams();
  const value = params.get(key) ?? "";
  return [
    options.includes(value) ? value : options[0],
    (next: string) => {
      const search = new URLSearchParams(location.search);
      if (next === options[0]) search.delete(key);
      else search.set(key, next);
      visit(search.size ? `/?${search.toString()}` : "/", false, false);
    },
  ] as const;
}
