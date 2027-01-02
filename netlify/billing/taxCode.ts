/**
 * Stripe Tax code on everything we sell: software as a service, personal use (Hoops Vault uses the same). Stripe's docs say
 * not to sell in the US on its general code for electronic services (txcd_10000000), because states tax the two differently.
 * txcd_10103001 is the business-use code, if the accountant prefers it.
 */
export const TAX_CODE = "txcd_10103000";
