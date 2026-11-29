import { type Place, inBay, searchPlaces } from "../game/address";

/**
 * Address search box: type an address, place name or "lat, lon", press Enter (or Search), and pick
 * one of the results. Used on the launch screen and in the in-flight travel menu.
 */
export class AddressSearch {
  private readonly input: HTMLInputElement;
  private readonly results: HTMLElement;
  private seq = 0;
  /** The picked place, until the box is cleared or edited. */
  picked: Place | undefined;

  constructor(
    private readonly form: HTMLFormElement,
    private readonly onPick: (place: Place) => void,
    /** Called when a picked place is cleared (the box emptied or edited). */
    private readonly onClear?: () => void,
  ) {
    this.input = form.querySelector("input")!;
    this.results = form.querySelector(".address-results")!;
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      void this.search();
    });
    this.input.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !this.results.hidden) {
        e.stopPropagation();
        this.hide();
      }
    });
    this.input.addEventListener("input", () => {
      if (!this.input.value.trim()) this.hide();
      if (this.picked && this.input.value !== this.picked.label) this.unpick();
    });
  }

  private hide() {
    this.results.hidden = true;
    this.results.replaceChildren();
  }

  private message(text: string) {
    this.results.hidden = false;
    const p = document.createElement("p");
    p.className = "address-msg";
    p.textContent = text;
    this.results.replaceChildren(p);
  }

  async search(query = this.input.value): Promise<Place[]> {
    const q = query.trim();
    if (!q) return [];
    this.input.value = q;
    const mine = ++this.seq;
    this.message("Searching…");
    let places: Place[];
    try {
      places = await searchPlaces(q);
    } catch (e) {
      if (mine === this.seq) this.message((e as Error).message);
      return [];
    }
    if (mine !== this.seq) return places;
    if (!places.length) {
      this.message("No match. Try a street address with the city, or a place name.");
      return places;
    }
    this.results.replaceChildren(
      ...places.map((p) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "address-result";
        const [first, ...rest] = p.label.split(",");
        b.innerHTML = `<span></span><small></small>`;
        b.querySelector("span")!.textContent = first.trim();
        b.querySelector("small")!.textContent = rest.join(",").trim() + (inBay(p) ? "" : " · outside the Bay Area");
        b.addEventListener("click", () => this.pick(p));
        return b;
      }),
    );
    this.results.hidden = false;
    return places;
  }

  private unpick() {
    this.picked = undefined;
    this.form.classList.remove("chosen");
    this.onClear?.();
  }

  /** Empties the box (without calling onClear). */
  clear() {
    this.picked = undefined;
    this.form.classList.remove("chosen");
    this.input.value = "";
    this.hide();
  }

  pick(place: Place) {
    this.picked = place;
    this.form.classList.add("chosen");
    this.input.value = place.label;
    this.input.blur();
    this.hide();
    this.onPick(place);
  }
}
