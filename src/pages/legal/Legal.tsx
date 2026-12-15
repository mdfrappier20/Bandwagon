import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

const COMPANY = 'Matthew D Frappier LLC'
const BRAND = 'Bandwagon Tickets'
const SITE = 'bandwagontickets.com'
const EMAIL = 'support@bandwagontickets.com'
const UPDATED = 'December 14, 2026'

function Doc({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="page max-w-3xl pb-12">
      <h1 className="h1">{title}</h1>
      <p className="mt-1 text-sm text-slate-500">Last updated {UPDATED}</p>
      <div className="mt-5 space-y-5">{children}</div>
      <p className="mt-8 text-sm text-slate-500">
        <Link to="/terms" className="underline">Terms of Service</Link> · <Link to="/privacy" className="underline">Privacy Policy</Link> ·{' '}
        <Link to="/refunds" className="underline">Refunds and cancellations</Link>
      </p>
    </div>
  )
}

function S({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="h2 mb-1.5">{title}</h2>
      <div className="space-y-2 text-[15px] leading-relaxed text-slate-700">{children}</div>
    </section>
  )
}

const UL = ({ items }: { items: ReactNode[] }) => (
  <ul className="list-disc space-y-1 pl-5">
    {items.map((x, i) => (
      <li key={i}>{x}</li>
    ))}
  </ul>
)

const Mail = () => <a className="font-semibold text-brand underline" href={`mailto:${EMAIL}`}>{EMAIL}</a>

/* ---------------- Terms of Service ---------------- */

export function Terms() {
  return (
    <Doc title="Terms of Service">
      <S title="1. Who we are and what this is">
        <p>
          {BRAND} ({SITE}) is a ticketing service run by {COMPANY}, a Missouri limited liability company ("Bandwagon", "we", "us"). Clubs, teams and
          other organizers ("Clubs") use Bandwagon to sell tickets to their games and events. Fans and other buyers ("Fans") use it to find events and
          buy tickets.
        </p>
        <p>
          <strong>Bandwagon is a technology platform. It is not the organizer of any event.</strong> Each Club is responsible for its own events,
          including the date, venue, safety, prices, admission rules and refund policy. When you buy a ticket, your purchase is with the Club.
        </p>
        <p>By using Bandwagon you agree to these Terms and our <Link to="/privacy" className="font-semibold text-brand underline">Privacy Policy</Link>. If you do not agree, please do not use the service.</p>
      </S>

      <S title="2. Accounts">
        <UL
          items={[
            'You must be at least 18 to create an account or buy tickets. Parents and guardians can buy tickets for children.',
            'Give accurate information and keep your password private. You are responsible for activity under your account.',
            'Tell us at the address below if you think your account has been misused.',
          ]}
        />
      </S>

      <S title="3. Buying tickets (Fans)">
        <UL
          items={[
            'The price, any booking fee and the total are shown before you pay. Prices are in US dollars.',
            'Payments are processed by Stripe. We do not see or store your full card number.',
            'A ticket is a limited, revocable license to attend one event, subject to the Club\'s and venue\'s rules. It is not property you can use outside that purpose.',
            'Each ticket has its own QR code and can be scanned once. Keep it private: if a code is copied and scanned first, the Club may refuse entry to the second person. We cannot guarantee entry if a ticket was shared or posted publicly.',
            'Clubs and venues may set conditions of entry, such as bag checks, age limits or conduct rules, and may refuse or remove anyone who breaks them.',
            'You may not resell tickets above face value or use automated tools to buy tickets in bulk. Clubs may cancel tickets obtained this way.',
          ]}
        />
        <p>Refunds and cancellations are covered in our <Link to="/refunds" className="font-semibold text-brand underline">Refunds and cancellations</Link> page.</p>
      </S>

      <S title="4. Selling tickets (Clubs)">
        <p>If you create or administer a Club on Bandwagon, you also agree to the following.</p>
        <UL
          items={[
            'You are authorized to act for the Club and to bind it to these Terms.',
            'You are responsible for your events: the accuracy of what you publish, your pricing, the safety of attendees, required permits and insurance, youth-safeguarding rules that apply to you, and compliance with all laws.',
            'You are responsible for any sales tax, admissions tax or other taxes that apply to your ticket sales, and for your own accounting and reporting.',
            'Payments go to your Club\'s own Stripe account. You must complete Stripe\'s onboarding and accept Stripe\'s Connected Account Agreement and terms. Stripe may hold, limit or close an account under its own rules, and we are not responsible for Stripe\'s decisions.',
            'Fees: Bandwagon charges a platform fee of 3% of ticket sales unless we have agreed otherwise in writing. Stripe also charges its own processing fees. You choose whether the Club absorbs our fee or passes it to Fans as a booking fee, and Fans see any booking fee before they pay. We may change our fees with advance notice, and the change will not affect sales that have already been made.',
            'You are responsible for refunds, chargebacks and disputes on your events, including the cost of any refunds you issue and any Stripe dispute fees. If an event is cancelled, you must make Fans whole under our Refunds and cancellations page.',
            'You decide who may scan tickets. Keep your admin access limited to people you trust, and remove people who should no longer have it.',
            'Fan information you receive through Bandwagon (such as names, emails and order details) may be used only to run your events, serve your customers and as allowed by law. Do not sell it or use it to send unrelated or unlawful messages.',
          ]}
        />
      </S>

      <S title="5. Acceptable use">
        <p>Do not use Bandwagon to:</p>
        <UL
          items={[
            'break the law, defraud anyone or sell tickets to events that do not exist or that you do not control;',
            'upload content you do not have the right to use, or content that is unlawful, hateful, or infringes someone else\'s rights;',
            'probe, scrape, overload or interfere with the service, or try to get around security or access limits;',
            'create fake accounts or misuse another person\'s account or ticket.',
          ]}
        />
        <p>We may suspend or remove accounts, events or content that break these rules or put people or the service at risk.</p>
      </S>

      <S title="6. Content you provide">
        <p>
          Club names, logos, photos and event details remain yours. You give us permission to host and display them as needed to run the service,
          including on event pages, tickets and emails. You promise you have the right to use what you upload.
        </p>
      </S>

      <S title="7. Our service and changes">
        <p>
          We work to keep Bandwagon available and accurate, but we do not promise it will be uninterrupted or error-free. We may change, add or
          remove features. If we make a material change to these Terms, we will post the new version here and update the date above. Continuing to use
          Bandwagon after that means you accept the changes.
        </p>
      </S>

      <S title="8. Disclaimers">
        <p>
          The service is provided "as is" and "as available". To the fullest extent the law allows, we disclaim all warranties, including implied
          warranties of merchantability, fitness for a particular purpose and non-infringement. We do not control, and are not responsible for, the
          events themselves or what happens at them.
        </p>
      </S>

      <S title="9. Limitation of liability">
        <p>
          To the fullest extent the law allows, {COMPANY} and its owners, employees and contractors will not be liable for indirect, incidental,
          special, consequential or punitive damages, or for lost profits, revenue or data. Our total liability for any claim relating to the service
          is limited to the greater of (a) the fees we received from you in the 12 months before the claim, or (b) $100. Some places do not allow
          certain limits, so parts of this section may not apply to you.
        </p>
      </S>

      <S title="10. Indemnity">
        <p>
          Clubs agree to defend and reimburse {COMPANY} for claims, losses and costs arising from the Club's events, content, tickets sold or
          breach of these Terms. We will tell you promptly about any claim and reasonably cooperate with you.
        </p>
      </S>

      <S title="11. Ending your account">
        <p>
          You can delete your own account at any time: Fans from the Account page, and Club team members from Settings, under My account. Deleting
          your account signs you out for good and cannot be undone. It stops any membership from renewing, and tickets you hold for upcoming events
          stop working, so ask the Club for a refund first if you want one. We do not refund automatically when an account is deleted. A Club cannot be
          left without an owner, so if you are a Club's only owner, add another owner before you delete your account.
        </p>
        <p className="mt-2">
          Records of completed purchases are kept, without your account attached, because we and the Club need them for accounting, tax and dispute
          purposes. If you ask us to erase your personal data when you delete your account, we will also remove your name, email address and contact
          details as described in our <Link to="/privacy" className="font-semibold text-brand">Privacy Policy</Link>.
        </p>
        <p className="mt-2">
          We may suspend or end your access if you break these Terms or if we must do so by law. Tickets and orders already completed stay governed
          by these Terms and the Refunds page.
        </p>
      </S>

      <S title="12. Governing law and disputes">
        <p>
          These Terms are governed by the laws of the State of Missouri, without regard to its conflict-of-law rules. Before filing a claim, please
          contact us so we can try to resolve it informally. If that does not work, disputes will be brought in the state or federal courts located
          in Missouri, and you consent to those courts' jurisdiction.
        </p>
      </S>

      <S title="13. Contact">
        <p>{COMPANY}, Missouri, USA. Questions about these Terms: <Mail />.</p>
      </S>
    </Doc>
  )
}

/* ---------------- Privacy Policy ---------------- */

export function Privacy() {
  return (
    <Doc title="Privacy Policy">
      <S title="Summary">
        <p>
          We collect what we need to sell and deliver tickets, run the service and keep it secure. We do not sell your personal information, and we
          do not sell it. Advertising trackers load only if you opt in. This policy explains the details. It applies to {BRAND} ({SITE}), run by {COMPANY}, a Missouri limited
          liability company.
        </p>
      </S>

      <S title="What we collect">
        <UL
          items={[
            <><strong>Account details:</strong> your name, email address and password (stored in protected, hashed form).</>,
            <><strong>Orders and tickets:</strong> the events you buy, ticket types, order numbers, amounts, the name and email on each ticket, and when a ticket was scanned at the gate.</>,
            <><strong>Club information:</strong> for Club administrators, the Club's name, logo, colors, teams, games and settings, and which people have admin or scanner access.</>,
            <><strong>Payment information:</strong> handled by Stripe. We receive confirmation of payment, the amount and limited details such as the card brand and last four digits, but not your full card number. Clubs that connect Stripe give Stripe their business and identity information directly, and we do not receive it.</>,
            <><strong>Technical data:</strong> basic logs such as IP address, browser type and the pages or actions that caused errors, used for security and troubleshooting.</>,
            <><strong>Messages:</strong> emails you send us, and our records of the order and account emails we send you.</>,
          ]}
        />
      </S>

      <S title="How we use it">
        <UL
          items={[
            'To create your account, process orders, issue tickets with QR codes and email them to you.',
            'To let Clubs run their events, check tickets at the gate and see who has bought.',
            'To send service messages, such as order confirmations, ticket emails, sign-up confirmation and password resets.',
            'To prevent fraud and abuse, keep the service secure and fix problems.',
            'To meet legal, tax and accounting obligations and to enforce our Terms.',
          ]}
        />
        <p>
          We do not send marketing email. If we ever offer it, we will ask for your permission first and let you opt out. Clubs may contact their own
          customers about their own events, in line with the law and our Terms.
        </p>
      </S>

      <S title="Who we share it with">
        <p>We do not sell your personal information. We share it only as follows:</p>
        <UL
          items={[
            <><strong>The Club you buy from.</strong> Clubs can see the name, email and order details of people who buy tickets to their events, and scanned status. Clubs handle that information under their own privacy practices.</>,
            <><strong>Service providers</strong> that help us operate Bandwagon: Stripe (payments), Supabase (database, sign-in and file storage), Cloudflare (hosting and security) and Resend (sending email). They may process data only to provide their service to us.</>,
            <><strong>Advertising networks, only if you opt in.</strong> A club may use its own Google Ads, Meta, TikTok, Snapchat or OpenAI advertising accounts to measure its ads. If you accept advertising cookies, those companies receive what the club's pixels collect, such as your IP address, device details, the pages you view and your purchases. They use it for the club under their own terms.</>,
            <><strong>Legal and safety reasons,</strong> such as responding to valid legal requests, protecting people's safety or rights, or preventing fraud.</>,
            <><strong>A business transfer,</strong> if Bandwagon is merged, sold or reorganized, with notice to you if your information is affected.</>,
          ]}
        />
      </S>

      <S title="Cookies and local storage">
        <p>We use two kinds of storage on your device:</p>
        <UL
          items={[
            <><strong>Strictly necessary.</strong> Your sign-in session, your basket, saved preferences such as which view you last used, and a record of your cookie choice. The service cannot work without these, so they do not need your consent.</>,
            <><strong>Advertising (only if you accept).</strong> A club may add its own advertising pixels (Google Ads, Meta, TikTok, Snapchat and OpenAI Ads) to its pages to measure how its ads lead to ticket sales. If you accept, those companies load and may set cookies and receive your IP address, device details, the pages you view and your purchases. If you decline, none of them load. The club, not Bandwagon, controls its advertising accounts.</>,
            <><strong>Analytics (only if you accept).</strong> Bandwagon uses Google Analytics and Firebase Analytics to understand how our pages are used, and on a club's pages, a club may also measure visits and ticket sales in its own Google Analytics account. If you accept, Google loads and may set cookies and receive your IP address and device details. If you decline, nothing from Google or Firebase loads. The club, not Bandwagon, controls its own Google Analytics account.</>,
          ]}
        />
        <p>
          We do not sell personal information. We treat a Global
          Privacy Control signal from your browser as a choice to decline analytics and advertising. Stripe may use its own cookies on its payment page to prevent fraud.
        </p>
        <p>
          <strong>Your choice.</strong> We ask on your first visit and remember your answer for 12 months, or until you change it. If you are signed in, we link
          your choice to your account so you are not asked again on another device. Change it any time with "Cookie settings" at the bottom of the page. To prove
          what you chose and when, we keep a record of each choice (your answer, the date, and a random identifier, without your IP address) for as long as we
          need it for compliance.
        </p>
      </S>

      <S title="How long we keep it">
        <p>
          We keep account, order and ticket records for as long as your account is active and afterward as needed for tax, accounting, dispute and
          legal purposes, typically up to seven years for financial records. Technical logs are kept for a much shorter time. When you delete your
          account, your login and profile are removed right away and your purchase records stay, with your account no longer attached. If you also
          ask us to erase your personal data, we remove your name and email address from those records and from the Clubs' contact lists we hold, and
          we keep only what the law requires, such as the amount, date and tax details of a payment. We keep a short record that the request was made,
          with no personal details in it. Stripe and your bank keep their own payment records under their own legal duties, and our other providers
          delete data on their own schedules. Backups are overwritten on a regular cycle, usually within a few weeks.
        </p>
      </S>

      <S title="Security">
        <p>
          We use encryption in transit, access controls and reputable providers. No system is perfectly secure, so we cannot guarantee absolute
          security. If a breach affects your personal information, we will notify you and regulators as required by law.
        </p>
      </S>

      <S title="Your choices and rights">
        <p>
          You can update your name and email in Account settings. You can delete your account yourself from your account page (Fans) or from Settings,
          under My account (Club team members), and tick the box to also request erasure of your personal data. That box is your request under the
          GDPR and similar laws, and we act on it when you submit it. You can also email <Mail /> to ask us to access, correct, export or delete your
          information, or to close your account. We may need to verify who you are first. If you are in the European Economic Area, the United
          Kingdom or Switzerland, you may also have the right to object to or restrict our use of your data, to move it to another service, and to
          complain to your local data protection authority. Residents of states with privacy laws, including
          California, may have additional rights, such as knowing what we collect and asking us not to sell or share their information. We do not
          sell or share personal information, so there is nothing to opt out of. We will not treat you differently for asking.
        </p>
      </S>

      <S title="Children">
        <p>
          Bandwagon is for adults. You must be 18 or older to create an account or buy tickets. We do not knowingly collect personal information from
          children under 13. Adults may buy tickets for children and give a child's name for the ticket. If you believe a child has given us
          information, please contact us and we will delete it.
        </p>
      </S>

      <S title="Changes and contact">
        <p>
          If we make material changes to this policy, we will post the new version here and update the date. Questions or requests: <Mail />,{' '}
          {COMPANY}, Missouri, USA.
        </p>
      </S>
    </Doc>
  )
}

/* ---------------- Refunds and cancellations ---------------- */

export function Refunds() {
  return (
    <Doc title="Refunds and cancellations">
      <S title="How refunds work on Bandwagon">
        <p>
          Each Club sells its own tickets and sets its own refund policy. Unless a Club says otherwise on its event page, tickets are non-refundable
          once purchased, except in the cases below. To ask for a refund, contact the Club that sold the ticket, and include your order number from your
          confirmation email. If you cannot reach the Club, email <Mail /> and we will help.
        </p>
      </S>

      <S title="If an event is cancelled">
        <p>
          If a Club cancels an event, you are entitled to a full refund of the ticket price, including any booking fee you paid. The refund goes back
          to your original payment method. The Club is responsible for issuing it, and we will help where needed.
        </p>
      </S>

      <S title="If an event is postponed or rescheduled">
        <p>
          Tickets normally stay valid for the new date. If you cannot attend the new date, contact the Club. Clubs decide whether to offer a refund
          in that case, and we encourage them to be flexible.
        </p>
      </S>

      <S title="If the event changes significantly">
        <p>
          If the date, venue or opponent changes in a way that matters, and the Club has not offered a fair remedy, contact us and we will try to help
          you resolve it with the Club.
        </p>
      </S>

      <S title="Weather and delays">
        <p>
          A game that is delayed, shortened or moved because of weather is handled by the Club under its own rules. A game that has started and then
          ends early is generally not refundable, unless the Club says otherwise.
        </p>
      </S>

      <S title="Duplicate or mistaken charges">
        <p>
          If you were charged twice or the wrong amount, email <Mail /> as soon as you can with your order details. We will sort it out with the Club
          and Stripe, and correct confirmed mistakes.
        </p>
      </S>

      <S title="How long refunds take">
        <p>
          Once a refund is issued, most banks show it within 5 to 10 business days. We cannot speed up your bank. Please contact the Club or us before
          disputing a charge with your card issuer, because we can usually fix things faster.
        </p>
      </S>

      <S title="Lost or missing tickets">
        <p>
          Your tickets are in <Link to="/wallet" className="font-semibold text-brand underline">My tickets</Link> when you are signed in, and in the
          email we sent after your purchase. If you cannot find them, email <Mail /> and we will resend them.
        </p>
      </S>
    </Doc>
  )
}
