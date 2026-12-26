import { type RefObject, useLayoutEffect } from "react";

/** A name wider than this (10rem) is a long one. */
const LONG_NAME_PX = 160;

interface Box {
  offsetTop: number;
}

/**
 * Whether the name is too long for the first line of the bar, the one the brand is on: it has been
 * pushed off that line itself, or it is long and has pushed "Logga ut" off. A short name stays put.
 */
export function needsOwnLine(brand: Box & { offsetHeight: number }, name: Box & { offsetWidth: number }, logout: Box): boolean {
  const beneath = (box: Box) => box.offsetTop >= brand.offsetTop + brand.offsetHeight;
  return beneath(name) || (beneath(logout) && name.offsetWidth > LONG_NAME_PX);
}

/**
 * Gives a name too long for the first line of the bar a line of its own, with "Logga ut" beneath.
 * The stylesheet cannot tell that something has wrapped, so it is measured.
 */
export function useNameLine(bar: RefObject<HTMLElement | null>, name: string | undefined, isAdmin: boolean | undefined): void {
  useLayoutEffect(() => {
    const header = bar.current;
    if (!header) return;
    const measure = () => {
      const brand = header.querySelector<HTMLElement>(".brand");
      const who = header.querySelector<HTMLElement>(".who");
      const logout = header.querySelector<HTMLElement>("button");
      if (!brand || !who || !logout) return;
      // Measured as it would lie by itself.
      header.classList.remove("name-own-line");
      header.classList.toggle("name-own-line", needsOwnLine(brand, who, logout));
    };
    measure();
    // Only a new width can change the answer; the class itself changes the height.
    let width = header.offsetWidth;
    const observer = new ResizeObserver(() => {
      if (header.offsetWidth === width) return;
      width = header.offsetWidth;
      measure();
    });
    observer.observe(header);
    return () => observer.disconnect();
  }, [bar, name, isAdmin]);
}
