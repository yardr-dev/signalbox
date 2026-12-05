// The sandbox's cursor for a mouse over the yard: a stage the press would
// take has the open hand, and what the page lights keeps the pointer.
export function setHoverCursor(host: Pick<HTMLElement, "style">, grabbing: boolean, lit: boolean) {
  host.style.cursor = grabbing ? "grab" : lit ? "pointer" : "";
}

// Leaving ends a hover, but not the closed hand of a drag still in progress.
export function clearHoverCursor(host: Pick<HTMLElement, "style">, dragging: boolean) {
  if (!dragging) host.style.cursor = "";
}
