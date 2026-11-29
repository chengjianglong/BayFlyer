import { Capacitor, registerPlugin } from "@capacitor/core";

/**
 * "Support BayFlyer": optional one-time tips. BayFlyer is free with no ads; tips unlock nothing.
 * On the installed iPhone/iPad app they are consumable in-app purchases (native TipJar plugin,
 * ios/App/App/TipJar.swift); elsewhere the option isn't shown. ?tips=demo simulates the store,
 * for testing and screenshots.
 */
export interface Tip {
  id: string;
  title: string;
  description: string;
  price: string;
}
type PurchaseStatus = "success" | "cancelled" | "pending" | "unverified";

interface TipJarPlugin {
  getProducts(options: { ids: string[] }): Promise<{ products: Tip[] }>;
  purchase(options: { id: string }): Promise<{ status: PurchaseStatus }>;
}
const TipJar = registerPlugin<TipJarPlugin>("TipJar");

export const TIP_IDS = [
  "com.chengjianglong.bayflyer.tip.small",
  "com.chengjianglong.bayflyer.tip.medium",
  "com.chengjianglong.bayflyer.tip.large",
];
const THANKS_KEY = "bayflyer.tips";

const DEMO: Tip[] = [
  { id: TIP_IDS[0], title: "Coffee for the pilot", description: "A small thank-you for BayFlyer.", price: "$1.99" },
  { id: TIP_IDS[1], title: "Fuel for a flight", description: "Helps keep the Bay Area in the air.", price: "$4.99" },
  { id: TIP_IDS[2], title: "Hangar sponsor", description: "A generous boost for new features.", price: "$9.99" },
];

const demo = () => new URLSearchParams(location.search).get("tips") === "demo";

/** Tips are offered in the installed iOS/iPadOS app (and in the ?tips=demo simulation). */
export const tipsOffered = () => demo() || Capacitor.getPlatform() === "ios";

function tipsGiven(): number {
  try {
    return Number(localStorage.getItem(THANKS_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
}

/** The support dialog: opened from the launch screen and the pause menu. */
export class SupportDialog {
  private readonly el = document.getElementById("support")!;
  private readonly list = document.getElementById("support-tips")!;
  private readonly status = document.getElementById("support-status")!;
  private busy = false;
  onToggle?: (open: boolean) => void;

  constructor() {
    document.getElementById("support-close")!.addEventListener("click", () => this.close());
    this.el.addEventListener("click", (e) => e.target === this.el && this.close());
    for (const b of document.querySelectorAll<HTMLElement>("[data-support]")) {
      b.hidden = !tipsOffered();
      b.addEventListener("click", () => void this.open());
    }
  }

  get isOpen() {
    return !this.el.hidden;
  }

  close() {
    if (this.busy) return;
    this.el.hidden = true;
    this.onToggle?.(false);
  }

  async open() {
    this.el.hidden = false;
    this.onToggle?.(true);
    if (document.pointerLockElement) document.exitPointerLock();
    this.showThanks();
    this.setStatus("Loading…");
    this.list.replaceChildren();
    let tips: Tip[];
    try {
      tips = demo() ? DEMO : (await TipJar.getProducts({ ids: TIP_IDS })).products;
    } catch (e) {
      this.setStatus(`Tips aren't available right now. ${(e as Error).message ?? ""}`.trim());
      return;
    }
    if (!tips.length) {
      this.setStatus("Tips aren't available right now. Please try again later.");
      return;
    }
    this.setStatus("");
    for (const tip of tips) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "support-tip";
      b.innerHTML = `<span class="support-tip-text"><b></b><small></small></span><span class="support-price"></span>`;
      b.querySelector("b")!.textContent = tip.title;
      b.querySelector("small")!.textContent = tip.description;
      b.querySelector(".support-price")!.textContent = tip.price;
      b.addEventListener("click", () => void this.buy(tip));
      this.list.append(b);
    }
  }

  private async buy(tip: Tip) {
    if (this.busy) return;
    this.busy = true;
    this.list.classList.add("busy");
    this.setStatus("Opening the App Store…");
    try {
      const { status } = demo() ? await new Promise<{ status: PurchaseStatus }>((r) => setTimeout(() => r({ status: "success" }), 600)) : await TipJar.purchase({ id: tip.id });
      if (status === "success" || status === "unverified") {
        try {
          localStorage.setItem(THANKS_KEY, String(tipsGiven() + 1));
        } catch {
          /* ignore */
        }
        this.setStatus(`Thank you! Your ${tip.title.toLowerCase()} keeps BayFlyer flying. 💛`);
        this.showThanks();
      } else if (status === "pending") {
        this.setStatus("Your tip is waiting for approval. Thank you!");
      } else {
        this.setStatus("");
      }
    } catch (e) {
      this.setStatus(`The tip didn't go through. ${(e as Error).message ?? ""}`.trim());
    } finally {
      this.busy = false;
      this.list.classList.remove("busy");
    }
  }

  private showThanks() {
    const n = tipsGiven();
    const el = document.getElementById("support-thanks")!;
    el.hidden = n === 0;
    el.textContent = n === 1 ? "You've supported BayFlyer. Thank you!" : `You've supported BayFlyer ${n} times. Thank you!`;
  }

  private setStatus(text: string) {
    this.status.textContent = text;
    this.status.hidden = !text;
  }
}
