import { REGIONS, SPAWN_POINTS } from "../geo";

/** In-flight destination picker (M). Calls onSelect with an index into SPAWN_POINTS. */
export class TravelMenu {
  private readonly el: HTMLElement;
  open = false;

  constructor(
    el: HTMLElement,
    private readonly onSelect: (index: number) => void,
    private readonly onToggle: (open: boolean) => void,
  ) {
    this.el = el;
    const list = el.querySelector(".travel-regions")!;
    for (const region of REGIONS) {
      const col = document.createElement("section");
      const h = document.createElement("h3");
      h.textContent = region;
      col.append(h);
      SPAWN_POINTS.forEach((sp, i) => {
        if (sp.region !== region) return;
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = sp.name;
        b.addEventListener("click", () => {
          this.onSelect(i);
          this.setOpen(false);
        });
        col.append(b);
      });
      list.append(col);
    }
    el.addEventListener("click", (e) => {
      if (e.target === el) this.setOpen(false);
    });
  }

  setOpen(open: boolean) {
    this.open = open;
    this.el.hidden = !open;
    if (open && document.pointerLockElement) document.exitPointerLock();
    this.onToggle(open);
  }

  toggle() {
    this.setOpen(!this.open);
  }
}

/** Fills a <select> with destinations grouped by region. */
export function fillDestinationSelect(select: HTMLSelectElement) {
  for (const region of REGIONS) {
    const group = document.createElement("optgroup");
    group.label = region;
    SPAWN_POINTS.forEach((sp, i) => {
      if (sp.region === region) group.append(new Option(sp.name, String(i)));
    });
    select.append(group);
  }
}
