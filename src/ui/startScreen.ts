import { REGIONS, SPAWN_POINTS, type Region } from "../geo";
import { formatClock, lightingPresets } from "../env/timeOfDay";
import { WEATHER, type WeatherId } from "../env/weather";
import { COURSES, bestTime, formatRaceTime } from "../game/courses";
import { type Place, shortLabel } from "../game/address";
import { AddressSearch } from "./addressSearch";

export interface StartScreenOptions {
  initialSpawn: number;
  initialHours: number;
  touch: boolean;
  onDestination: (index: number) => void;
  /** Start from an address (or back to the general location when undefined). */
  onStartPlace: (place: Place | undefined) => void;
  /** An address to fly to after takeoff (or none). */
  onGoal: (place: Place | undefined) => void;
  onTime: (hours: number) => void;
  initialWeather: WeatherId;
  onWeather: (id: WeatherId) => void;
  onTakeoff: () => void;
}

const QUALITY_KEY = "bayflyer.quality";
const TOKEN_KEY = "bayflyer.ionToken";

/** Small inline icons (currentColor), so the UI needs no icon font or image requests. */
const ICONS: Record<string, string> = {
  sunrise:
    '<svg viewBox="0 0 24 24"><path d="M3 18h18M6.3 13.5a6 6 0 0 1 11.4 0M12 3v4M4.2 8.2l2 2M19.8 8.2l-2 2M8 21h8"/></svg>',
  midday:
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  golden:
    '<svg viewBox="0 0 24 24"><path d="M3 17h18M7 17a5 5 0 0 1 10 0M12 7V4M5.6 10.6 4 9M18.4 10.6 20 9M7 21h10"/></svg>',
  night: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/></svg>',
  plane:
    '<svg viewBox="0 0 24 24"><path d="M2.5 13.5 21 6.5c.8-.3 1.4.6.8 1.2L16 13l1 7-2.5 1-3-6-4.5 3.5V21l-2 .5-.5-4-3.5-1.5 1-1.5Z"/></svg>',
};

/**
 * The launch screen: brand, destination picker by region, lighting presets, Take off, settings.
 * The live 3D preview behind it is driven through the callbacks.
 */
export class StartScreen {
  private spawn: number;
  private hours: number;
  private region: Region;
  private weather: WeatherId;
  private course: string | undefined;
  private startMode: "general" | "address" = "general";
  private place: Place | undefined;
  private goal: Place | undefined;
  readonly addressSearch: AddressSearch;
  readonly goalSearch: AddressSearch;
  private readonly button: HTMLButtonElement;
  private readonly status: HTMLElement;

  constructor(private readonly opts: StartScreenOptions) {
    this.spawn = opts.initialSpawn;
    this.hours = opts.initialHours;
    this.region = SPAWN_POINTS[this.spawn].region ?? "San Francisco";
    this.weather = opts.initialWeather;
    this.button = document.getElementById("start-button") as HTMLButtonElement;
    this.status = document.getElementById("start-status")!;

    this.button.insertAdjacentHTML("afterbegin", `<span class="takeoff-icon">${ICONS.plane}</span>`);
    this.button.addEventListener("click", () => opts.onTakeoff());

    this.addressSearch = new AddressSearch(
      document.getElementById("start-address") as HTMLFormElement,
      (p) => this.selectPlace(p),
      () => {
        this.place = undefined;
        this.updateCaption();
        this.opts.onStartPlace(undefined);
      },
    );
    this.goalSearch = new AddressSearch(
      document.getElementById("goal-address") as HTMLFormElement,
      (p) => {
        this.goal = p;
        this.updateCaption();
        this.opts.onGoal(p);
      },
      () => {
        this.goal = undefined;
        this.updateCaption();
        this.opts.onGoal(undefined);
      },
    );
    for (const b of document.querySelectorAll<HTMLButtonElement>("#start-mode button")) {
      b.addEventListener("click", () => this.setStartMode(b.dataset.mode as "general" | "address"));
    }
    this.buildRegions();
    this.buildTimeOfDay();
    this.buildWeather();
    this.buildChallenges();
    this.buildSettings();
    document.getElementById("controls-hint")!.innerHTML = opts.touch
      ? "<b>Touch</b> &nbsp;Left thumb steers &middot; right thumb sets throttle &middot; <b>❚❚</b> pauses"
      : "<b>Keyboard</b> &nbsp;W/S throttle &middot; arrows or mouse steer &middot; A/D yaw &middot; Esc pauses";
    this.renderDestinations();
    this.updateCaption();
  }

  get selectedSpawn() {
    return this.spawn;
  }

  /** The start address, when starting from an address (instead of a general location). */
  get selectedStartPlace() {
    return this.startMode === "address" ? this.place : undefined;
  }

  /** The address to fly to after takeoff, if any. */
  get selectedGoal() {
    return this.goal;
  }

  /** Start from a general location (the cards) or from an address. */
  setStartMode(mode: "general" | "address") {
    if (mode === this.startMode) return;
    this.startMode = mode;
    for (const b of document.querySelectorAll<HTMLButtonElement>("#start-mode button")) {
      const on = b.dataset.mode === mode;
      b.classList.toggle("active", on);
      b.ariaSelected = String(on);
    }
    document.getElementById("start-general")!.hidden = mode !== "general";
    document.getElementById("start-address-box")!.hidden = mode !== "address";
    this.updateCaption();
    if (mode === "general") this.opts.onDestination(this.spawn);
    else if (this.place) this.opts.onStartPlace(this.place);
    else (document.querySelector("#start-address input") as HTMLInputElement).focus();
  }

  private selectPlace(p: Place) {
    this.place = p;
    this.setStartMode("address");
    this.updateCaption();
    this.opts.onStartPlace(p);
  }

  get selectedHours() {
    return this.hours;
  }

  get selectedWeather() {
    return this.weather;
  }

  /** A ring course to start at takeoff, or undefined for free flight. */
  get selectedCourse() {
    return this.course;
  }

  private buildChallenges() {
    const group = document.getElementById("mode")!;
    const options: [string | undefined, string, string][] = [
      [undefined, "Free flight", "Fly anywhere"],
      ...COURSES.map((c): [string, string, string] => {
        const best = bestTime(c.id);
        return [c.id, c.name, best ? `Best ${formatRaceTime(best)}` : `${c.gates.length} gates`];
      }),
    ];
    for (const [id, name, sub] of options) {
      const b = document.createElement("button");
      b.type = "button";
      b.role = "radio";
      b.dataset.course = id ?? "";
      b.innerHTML = `<span></span><small></small>`;
      b.querySelector("span")!.textContent = name;
      b.querySelector("small")!.textContent = sub;
      b.classList.toggle("active", id === this.course);
      b.addEventListener("click", () => {
        this.course = id;
        for (const o of group.querySelectorAll("button")) o.classList.toggle("active", o === b);
        const label = this.button.querySelector("span:last-child");
        if (label) label.textContent = id ? "Start challenge" : this.goal ? "Take off and fly there" : "Take off";
      });
      group.append(b);
    }
  }

  private buildWeather() {
    const group = document.getElementById("wx")!;
    for (const w of WEATHER) {
      const b = document.createElement("button");
      b.type = "button";
      b.role = "radio";
      b.dataset.wx = w.id;
      b.textContent = w.label;
      b.classList.toggle("active", w.id === this.weather);
      b.addEventListener("click", () => {
        this.weather = w.id;
        for (const o of group.querySelectorAll("button")) o.classList.toggle("active", o === b);
        this.opts.onWeather(w.id);
      });
      group.append(b);
    }
  }

  /** Status line under the button; `canTakeOff` enables the button. */
  setStatus(text: string, canTakeOff: boolean) {
    this.status.textContent = text;
    this.button.disabled = !canTakeOff;
  }

  private buildRegions() {
    const tabs = document.getElementById("region-tabs")!;
    for (const region of REGIONS) {
      const b = document.createElement("button");
      b.type = "button";
      b.role = "tab";
      b.textContent = region;
      b.dataset.region = region;
      b.addEventListener("click", () => {
        this.region = region;
        this.renderDestinations();
      });
      tabs.append(b);
    }
  }

  private renderDestinations() {
    for (const tab of document.querySelectorAll<HTMLButtonElement>("#region-tabs button")) {
      const on = tab.dataset.region === this.region;
      tab.classList.toggle("active", on);
      tab.ariaSelected = String(on);
    }
    const list = document.getElementById("dest-list")!;
    list.replaceChildren();
    SPAWN_POINTS.forEach((sp, i) => {
      if (sp.region !== this.region) return;
      const card = document.createElement("button");
      card.type = "button";
      card.className = "dest-card";
      card.dataset.spawn = String(i);
      card.classList.toggle("selected", i === this.spawn);
      card.innerHTML = `<span class="dest-name"></span><span class="dest-blurb"></span>`;
      card.querySelector(".dest-name")!.textContent = sp.name;
      card.querySelector(".dest-blurb")!.textContent = sp.blurb ?? "";
      card.addEventListener("click", () => {
        this.spawn = i;
        for (const c of list.querySelectorAll(".dest-card")) c.classList.toggle("selected", c === card);
        this.updateCaption();
        this.opts.onDestination(i);
      });
      list.append(card);
    });
  }

  private buildTimeOfDay() {
    const presets = lightingPresets();
    const labels: [keyof typeof presets, string][] = [
      ["sunrise", "Sunrise"],
      ["midday", "Midday"],
      ["golden", "Golden hour"],
      ["night", "Night"],
    ];
    const group = document.getElementById("tod")!;
    // Start on whichever preset is closest to the initial time.
    const closest = labels.reduce((a, b) => (Math.abs(presets[b[0]] - this.hours) < Math.abs(presets[a[0]] - this.hours) ? b : a))[0];
    for (const [key, label] of labels) {
      const b = document.createElement("button");
      b.type = "button";
      b.role = "radio";
      b.dataset.tod = key;
      b.innerHTML = `${ICONS[key]}<span>${label}</span><small>${formatClock(presets[key])}</small>`;
      b.classList.toggle("active", key === closest);
      b.addEventListener("click", () => {
        this.hours = presets[key];
        for (const o of group.querySelectorAll("button")) o.classList.toggle("active", o === b);
        this.updateCaption();
        this.opts.onTime(this.hours);
      });
      group.append(b);
    }
  }

  private buildSettings() {
    const read = (k: string) => {
      try {
        return localStorage.getItem(k) ?? "";
      } catch {
        return "";
      }
    };
    const token = document.getElementById("token-input") as HTMLInputElement;
    const quality = document.getElementById("quality-select") as HTMLSelectElement;
    const traffic = document.getElementById("traffic-toggle") as HTMLInputElement;
    const ships = document.getElementById("ships-toggle") as HTMLInputElement;
    traffic.checked = read("bayflyer.traffic") !== "off";
    ships.checked = read("bayflyer.ships") !== "off";
    // These two apply at the next flight, without a reload.
    for (const [el, key] of [[traffic, "bayflyer.traffic"], [ships, "bayflyer.ships"]] as const) {
      el.addEventListener("change", () => {
        try {
          localStorage.setItem(key, el.checked ? "on" : "off");
        } catch {
          /* ignore */
        }
      });
    }
    token.value = read(TOKEN_KEY);
    quality.value = read(QUALITY_KEY);
    document.getElementById("settings-apply")!.addEventListener("click", () => {
      try {
        localStorage.setItem(TOKEN_KEY, token.value.trim());
        if (quality.value) localStorage.setItem(QUALITY_KEY, quality.value);
        else localStorage.removeItem(QUALITY_KEY);
      } catch {
        /* ignore */
      }
      location.reload(); // the 3D world is created with these settings
    });
  }

  private updateCaption() {
    const start = this.selectedStartPlace;
    const sp = SPAWN_POINTS[this.spawn];
    document.getElementById("preview-name")!.textContent = start ? shortLabel(start.label) : sp.name;
    const where = start ? "Start address" : (sp.region ?? "");
    const to = this.goal ? ` → ${shortLabel(this.goal.label)}` : "";
    document.getElementById("preview-meta")!.textContent = `${where}${to} · ${formatClock(this.hours)} · live preview`;
    const label = this.button.querySelector("span:last-child");
    if (label && !this.course) label.textContent = this.goal ? "Take off and fly there" : "Take off";
  }
}
