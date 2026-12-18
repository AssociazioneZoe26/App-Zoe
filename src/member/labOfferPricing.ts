import { getProduct, getProductBySlug } from "../admin/catalogStore";
import type { CatalogProduct } from "../admin/catalogTypes";
import {
  amountForStripePriceId,
  stripePriceIdForOffer,
} from "../admin/stripePrices";
import { resolveActivity } from "../admin/productToActivity";
import type { LabPurchaseChoice } from "./labPurchaseRequest";

export type LabOfferPrice = {
  choice: LabPurchaseChoice;
  amountEuros: number;
  stripePriceId: string;
  /** Opzione ordine commerce (pack5 = 4 ingressi, pack10 = 8). */
  priceOption: "pack5" | "pack10" | "monthly";
};

function productForSlug(slug: string, productId?: string): CatalogProduct | undefined {
  if (productId) {
    const byId = getProduct(productId);
    if (byId) return byId;
  }
  return getProductBySlug(slug);
}

function withStripeId(
  choice: LabPurchaseChoice,
  amount: number,
  stored?: string,
): LabOfferPrice {
  const filter = choice === "pack4" ? "pack4" : choice === "pack8" ? "pack8" : "monthly";
  const stripePriceId =
    stored?.trim() ||
    stripePriceIdForOffer(filter, amount) ||
    "";
  return {
    choice,
    amountEuros: amount,
    stripePriceId,
    priceOption: choice === "pack4" ? "pack5" : choice === "pack8" ? "pack10" : "monthly",
  };
}

/** Prezzo € + Stripe Price ID per pack4 / pack8 / mensile della scheda. */
export function resolveLabOfferPrice(
  choice: LabPurchaseChoice,
  activitySlug: string,
  productId?: string,
): LabOfferPrice | null {
  const product = productForSlug(activitySlug, productId);
  const activity = resolveActivity(activitySlug);

  if (choice === "pack4") {
    const stored = product?.stripePriceIdPack4?.trim() || undefined;
    const amount =
      product?.pricePack5 ??
      activity?.pricePack5 ??
      amountForStripePriceId(stored);
    if (typeof amount !== "number") return null;
    const offer = withStripeId(choice, amount, stored);
    return offer.stripePriceId ? offer : null;
  }

  if (choice === "pack8") {
    const stored = product?.stripePriceIdPack8?.trim() || undefined;
    const amount =
      product?.pricePack10 ??
      activity?.pricePack10 ??
      amountForStripePriceId(stored);
    if (typeof amount !== "number") return null;
    const offer = withStripeId(choice, amount, stored);
    return offer.stripePriceId ? offer : null;
  }

  const stored = product?.stripePriceIdMonthly?.trim() || undefined;
  const amount =
    product?.priceMonthly ??
    activity?.priceMonthly ??
    amountForStripePriceId(stored);
  if (typeof amount !== "number") return null;
  const offer = withStripeId(choice, amount, stored);
  return offer.stripePriceId ? offer : null;
}

export function listLabOfferPrices(
  activitySlug: string,
  productId?: string,
  flags?: { pack4?: boolean; pack8?: boolean; monthly?: boolean },
): LabOfferPrice[] {
  const choices: LabPurchaseChoice[] = [];
  if (flags?.pack4 !== false) choices.push("pack4");
  if (flags?.pack8 !== false) choices.push("pack8");
  if (flags?.monthly !== false) choices.push("monthly");
  return choices
    .map((choice) => resolveLabOfferPrice(choice, activitySlug, productId))
    .filter((row): row is LabOfferPrice => Boolean(row));
}
