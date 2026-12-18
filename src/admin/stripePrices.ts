/** Prezzi Stripe esportati dal Dashboard (prices CSV). Solo anagrafica Checkout. */
export type StripePriceOption = {
  priceId: string;
  productId: string;
  name: string;
  amountEuros: number;
};

export const STRIPE_PRICE_OPTIONS: StripePriceOption[] = [
  {
    priceId: "price_1UnzFI25lRHCcm9rudxo66hk",
    productId: "prod_VpdnZKzfHRi9zo",
    name: "Corso robotica 4 incontri",
    amountEuros: 60,
  },
  {
    priceId: "price_1UnzFE25lRHCcm9re2zFGnbX",
    productId: "prod_VpdooUwxi5Zsw7",
    name: "Corso 8 incontri",
    amountEuros: 120,
  },
  {
    priceId: "price_1UnzFE25lRHCcm9rQNee4gos",
    productId: "prod_Vpdr4kAXAuiC3v",
    name: "Corso 3 mesi",
    amountEuros: 180,
  },
  {
    priceId: "price_1UnzFI25lRHCcm9rTUpJ2n8D",
    productId: "prod_VpdlhRdcZY5mlK",
    name: "4 ingressi 50",
    amountEuros: 50,
  },
  {
    priceId: "price_1UnzFI25lRHCcm9rOfD1zUkR",
    productId: "prod_VpdmDXhZB4wxPc",
    name: "8 ingressi 90",
    amountEuros: 90,
  },
  {
    priceId: "price_1UnzFF25lRHCcm9rTydoxvud",
    productId: "prod_VpdkIR8vuHrOXU",
    name: "Quota mensile 35",
    amountEuros: 35,
  },
  {
    priceId: "price_1UnzFG25lRHCcm9rYmHlWh1i",
    productId: "prod_Vpdc5lKfxaHZmJ",
    name: "Quota mensile 45",
    amountEuros: 45,
  },
  {
    priceId: "price_1UnzFE25lRHCcm9rsfUsMbdW",
    productId: "prod_Vpe6KU8YQ6FZs9",
    name: "Vario 1",
    amountEuros: 350,
  },
  {
    priceId: "price_1UnzFG25lRHCcm9rxMVRTYSb",
    productId: "prod_Vpe6YXPWrKHU5T",
    name: "Vario 2",
    amountEuros: 200,
  },
  {
    priceId: "price_1UnzFF25lRHCcm9rrBvi5ay5",
    productId: "prod_Vpe7DiQrI2Felf",
    name: "Vario 3",
    amountEuros: 100,
  },
  {
    priceId: "price_1UnzFE25lRHCcm9rar7BgA1R",
    productId: "prod_Vpe74wscGS30Iq",
    name: "Vario 4",
    amountEuros: 150,
  },
  {
    priceId: "price_1UnzFE25lRHCcm9rHtgMt5H6",
    productId: "prod_Vpe9SwrfRpCUPe",
    name: "Vario 5",
    amountEuros: 250,
  },
  {
    priceId: "price_1UnzFF25lRHCcm9rqVQLpXU9",
    productId: "prod_Vpe9qTO2qdDqY5",
    name: "Vario 6",
    amountEuros: 25,
  },
  {
    priceId: "price_1UnzFD25lRHCcm9rENDwvxRv",
    productId: "prod_VpeA6OL4X2oH4i",
    name: "Vario 7",
    amountEuros: 75,
  },
];

export function formatStripePriceLabel(option: StripePriceOption) {
  return `${option.name} — €${option.amountEuros}`;
}

export function amountForStripePriceId(priceId: string | undefined) {
  if (!priceId) return undefined;
  return STRIPE_PRICE_OPTIONS.find((option) => option.priceId === priceId)?.amountEuros;
}

export function formatEuroAmount(value: number) {
  return new Intl.NumberFormat("it-IT", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(value);
}

export type StripeOfferFilter = "pack4" | "pack8" | "monthly" | "course" | "all";

/** Suggerisce i prezzi Stripe più adatti all’offerta (il resto resta in coda). */
export function stripeOptionsForOffer(filter: StripeOfferFilter): StripePriceOption[] {
  if (filter === "all") return STRIPE_PRICE_OPTIONS;

  const match = (option: StripePriceOption) => {
    const name = option.name.toLowerCase();
    if (filter === "pack4") return name.includes("4 ingressi") || name.includes("4 incontri");
    if (filter === "pack8") return name.includes("8 ingressi") || name.includes("8 incontri");
    if (filter === "monthly") return name.includes("mensile");
    // course: corsi espliciti + vario
    return name.includes("corso") || name.startsWith("vario");
  };

  const preferred = STRIPE_PRICE_OPTIONS.filter(match);
  const rest = STRIPE_PRICE_OPTIONS.filter((option) => !match(option));
  return [...preferred, ...rest];
}

/** Price ID Stripe di default per offerta / importo (€) dal CSV Dashboard. */
export function stripePriceIdForOffer(
  filter: StripeOfferFilter,
  amountEuros?: number,
): string | undefined {
  if (typeof amountEuros === "number") {
    const byAmount = stripeOptionsForOffer(filter).find(
      (option) => option.amountEuros === amountEuros,
    );
    if (byAmount) return byAmount.priceId;
    const anyAmount = STRIPE_PRICE_OPTIONS.find((option) => option.amountEuros === amountEuros);
    if (anyAmount) return anyAmount.priceId;
  }
  return stripeOptionsForOffer(filter)[0]?.priceId;
}
