// The checkout agreement every buyer must tick before paying. Shared by the checkout screen (browser) and the
// create-checkout function (server), so the text that is shown is exactly the text that is stored as evidence.
// Change the wording only by bumping CHECKOUT_POLICY_VERSION: older consent records keep the text they were given.

export const CHECKOUT_POLICY_VERSION = '2026-12-15'

export type CheckoutKind = 'tickets' | 'season_pass' | 'membership' | 'donation'

export function checkoutTermsText(kind: CheckoutKind): string {
  const role =
    'Bandwagon is a ticketing platform, not the seller. My purchase is with the Club, which is responsible for the event, its date, venue and admission rules, and for refunds.'
  if (kind === 'donation') {
    return `I agree to Bandwagon's Terms of Service and Refunds and cancellations policy. ${role} Donations are not refundable except where the law requires.`
  }
  if (kind === 'membership') {
    return `I agree to Bandwagon's Terms of Service and Refunds and cancellations policy. ${role} My membership renews every year until I cancel it, and payments already made are not refundable except as set out in the Refunds and cancellations policy. If a game is postponed or rescheduled, any included tickets stay valid for the new date.`
  }
  return `I agree to Bandwagon's Terms of Service and Refunds and cancellations policy. ${role} Tickets are non-refundable except as set out in the Refunds and cancellations policy or the Club's own policy. If an event is postponed or rescheduled, my tickets stay valid for the new date and are not refunded automatically.`
}
