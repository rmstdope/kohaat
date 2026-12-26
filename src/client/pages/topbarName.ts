import { type RefObject, useLayoutEffect } from "react";

/** Whether the name has been pushed off the first line, the one the brand is on. */
export function nameHasWrapped(brand: { offsetTop: number; offsetHeight: number }, name: { offsetTop: number }): boolean {
  return name.offsetTop >= brand.offsetTop + brand.offsetHeight;
}

/**
 * Gives a name too long for the first line of the bar a line of its own, with "Logga ut" beneath.
 * The stylesheet cannot tell that something has wrapped, so it is measured.
 */
export function useNameLine(bar: RefObject<HTMLElement | null>, name: string | undefined, isAdmin: boolean | undefined): void {
  useLayoutEffect(() => {
    const measure = () => {
      const brand = bar.current?.querySelector<HTMLElement>(".brand");
      const who = bar.current?.querySelector<HTMLElement>(".who");
      if (!bar.current || !brand || !who) return;
      // Measured as it would lie by itself.
      bar.current.classList.remove("name-own-line");
      bar.current.classList.toggle("name-own-line", nameHasWrapped(brand, who));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [bar, name, isAdmin]);
}
