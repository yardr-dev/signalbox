// The page's first step: which of its views the address asks for. Without
// ?view= it is the yard's picture, as it was (main.ts); ?view=plan and
// ?view=graph are the drawings (flat.ts), which ask the browser for no 3D
// picture and load none of its code. What the address names that is no view
// is the picture too.

export const VIEWS = ["plan", "graph"] as const;
export type ViewName = (typeof VIEWS)[number];

// The view the address asks for, if it names one the page knows.
export function viewed(search: string): ViewName | undefined {
  const name = new URLSearchParams(search).get("view");
  return name !== null && (VIEWS as readonly string[]).includes(name) ? (name as ViewName) : undefined;
}

// The bar's links: the one of the view that is shown says so.
function mark(view: ViewName | undefined) {
  for (const a of document.querySelectorAll<HTMLAnchorElement>("#views a")) {
    if ((a.dataset.view ?? "") === (view ?? "")) a.setAttribute("aria-current", "page");
  }
}

// Each view is asked for in a function of its own: the build then keeps,
// with each, the stylesheet that view needs.
const picture = () => import("./main");
const drawing = async (view: ViewName) => (await import("./flat")).open(view);

if (typeof document !== "undefined") {
  const view = viewed(window.location.search);
  mark(view);
  if (view === undefined) void picture();
  else void drawing(view);
}
