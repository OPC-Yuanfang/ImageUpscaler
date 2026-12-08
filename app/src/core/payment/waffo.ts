import { WaffoPancake, type WebhookEventData } from '@waffo/pancake-ts';

import {
  CheckoutSession,
  PaymentConfigs,
  PaymentEvent,
  PaymentEventType,
  PaymentInterval,
  PaymentOrder,
  PaymentProvider,
  PaymentSession,
  PaymentStatus,
  SubscriptionCycleType,
  SubscriptionInfo,
  SubscriptionStatus,
  WebhookIgnoredError,
} from './types';

/**
 * Waffo Pancake payment provider configs
 * @docs https://docs.waffo.ai/
 */
export interface WaffoConfigs extends PaymentConfigs {
  /** Merchant ID in MER_xxx format (Dashboard → API & Development) */
  merchantId: string;
  /** RSA private key (PEM / base64 / raw — auto-normalized by the SDK) */
  privateKey: string;
  /** Only affects webhook key selection; API calls derive env from the key itself */
  environment?: 'test' | 'prod';
  /** Override the SDK built-in webhook public keys if Waffo rotates them */
  webhookPublicKey?: string | { test?: string; prod?: string };
  /** Store ID used to narrow GraphQL order queries (optional) */
  storeId?: string;
}

/**
 * Waffo Pancake payment provider implementation.
 *
 * Architecture notes (vs Stripe/Creem):
 * - Hosted checkout: createSession returns {sessionId(cs_xxx), checkoutUrl};
 *   the template's orderNo is passed as `orderMerchantExternalId` and comes
 *   back on orders, payments, refunds and webhook events — it is THE join key.
 * - We deliberately return our orderNo (not Waffo's cs_xxx) as the checkout
 *   sessionId so webhook handlers find the order row, and getPaymentSession
 *   queries GraphQL by the same reference.
 * - Waffo has no REST read endpoints: all queries go through GraphQL
 *   (`/v1/graphql`). Field sets below are limited to documented fields.
 * - Webhook signature verification uses Waffo's public keys (built into the
 *   SDK); there is no signing-secret style config like Stripe/Creem.
 * - Amounts in webhook payloads are display strings in major units
 *   ("29.00" USD, "4500" JPY) — converted to minor units for the template.
 *
 * @website https://waffo.ai/
 */
export class WaffoProvider implements PaymentProvider {
  readonly name = 'waffo';
  configs: WaffoConfigs;

  private client: WaffoPancake;

  constructor(configs: WaffoConfigs) {
    this.configs = configs;
    this.client = new WaffoPancake({
      merchantId: configs.merchantId,
      privateKey: configs.privateKey,
      environment: configs.environment,
      webhookPublicKey: configs.webhookPublicKey,
    });
  }

  // create payment
  async createPayment({
    order,
  }: {
    order: PaymentOrder;
  }): Promise<CheckoutSession> {
    if (!order.productId) {
      throw new Error('productId is required');
    }
    if (!order.orderNo) {
      throw new Error('orderNo is required');
    }

    const metadata =
      order.metadata && Object.keys(order.metadata).length > 0
        ? Object.fromEntries(
            Object.entries(order.metadata).map(([k, v]) => [k, String(v)])
          )
        : undefined;

    const payload = {
      productId: order.productId,
      currency: (order.price?.currency || 'usd').toUpperCase(),
      buyerEmail: order.customer?.email || undefined,
      successUrl: order.successUrl,
      // billing plan lives on the Waffo product; only the trial flag is ours
      withTrial:
        order.plan?.trialPeriodDays && order.plan.trialPeriodDays > 0
          ? true
          : undefined,
      metadata,
      // our business order no — inherited by orders/payments/refunds,
      // readable back via GraphQL filters and present on webhook events
      orderMerchantExternalId: order.orderNo,
    };

    // safe-retry checkout creation; orderNo is unique per attempt by design
    const idempotencyKey = /^[A-Za-z0-9_-]{1,256}$/.test(order.orderNo)
      ? order.orderNo
      : undefined;

    const result = await this.client.checkout.createSession(payload, {
      idempotencyKey,
    });

    return {
      provider: this.name,
      checkoutParams: payload,
      checkoutInfo: {
        // orderNo, not Waffo's cs_xxx — see class docs
        sessionId: order.orderNo,
        checkoutUrl: result.checkoutUrl,
      },
      checkoutResult: { ...result },
      metadata: order.metadata || {},
    };
  }

  // get payment session by our orderNo (synchronous return path)
  async getPaymentSession({
    sessionId,
  }: {
    sessionId: string;
  }): Promise<PaymentSession> {
    const data = await this.queryOrdersByExternalRef(sessionId);
    if (!data) {
      return {
        provider: this.name,
        paymentStatus: PaymentStatus.PROCESSING,
        paymentResult: { id: sessionId, source: 'graphql', notFound: true },
      };
    }

    const onetime = data.onetimeOrders?.[0];
    const subscription = data.subscriptionOrders?.[0];
    const payment = data.payments?.[0];

    if (onetime) {
      const status = this.mapOnetimeStatus(onetime.status);
      return {
        provider: this.name,
        paymentStatus: status,
        paymentInfo: this.buildPaymentInfo({
          transactionId: payment?.id || onetime.id,
          displayAmount: onetime.priceSnapshot?.total,
          currency: onetime.priceSnapshot?.currency || onetime.currency,
          buyerEmail: onetime.buyerEmail,
          paidAt: onetime.createdAt,
        }),
        paymentResult: {
          id: sessionId,
          source: 'graphql',
          onetimeOrder: onetime,
          payment,
        },
      };
    }

    if (subscription) {
      const subscriptionInfo =
        subscription.currentPeriodStart && subscription.currentPeriodEnd
          ? this.buildSubscriptionInfo({
              subscriptionId: subscription.id,
              status: subscription.status,
              billingPeriod: subscription.billingPeriod,
              currentPeriodStart: subscription.currentPeriodStart,
              currentPeriodEnd: subscription.currentPeriodEnd,
              buyerEmail: subscription.buyerEmail,
            })
          : undefined;

      return {
        provider: this.name,
        paymentStatus: this.mapSubscriptionToPaymentStatus(subscription.status),
        paymentInfo: this.buildPaymentInfo({
          transactionId: payment?.id || subscription.id,
          displayAmount: undefined,
          currency: undefined,
          buyerEmail: subscription.buyerEmail,
          paidAt: subscription.createdAt,
        }),
        subscriptionId: subscription.id,
        subscriptionInfo,
        subscriptionResult: subscription,
        paymentResult: {
          id: sessionId,
          source: 'graphql',
          subscriptionOrder: subscription,
          payment,
        },
      };
    }

    // order not visible yet (external id not propagated) — keep waiting
    return {
      provider: this.name,
      paymentStatus: PaymentStatus.PROCESSING,
      paymentResult: { id: sessionId, source: 'graphql', notFound: true },
    };
  }

  // get payment event from webhook notification
  async getPaymentEvent({ req }: { req: Request }): Promise<PaymentEvent> {
    const rawBody = await req.text();
    const signature = req.headers.get('x-waffo-signature');

    if (!rawBody || !signature) {
      throw new Error('Invalid webhook request');
    }

    // verifies RSA signature against built-in/config public keys
    // and rejects stale timestamps; throws on any mismatch
    const event = this.client.webhooks.verify<WebhookEventData>(
      rawBody,
      signature,
      this.configs.environment
        ? { environment: this.configs.environment }
        : undefined
    );

    const eventType = event.eventType;
    const data = event.data;

    // The template's order lookup reads paymentResult.id — that must be
    // our orderNo (orderMerchantExternalId), never Waffo's own ids.
    const paymentResult = {
      id: data.orderMerchantExternalId || '',
      waffoDeliveryId: event.id,
      waffoEventType: eventType,
      orderId: data.orderId,
      storeId: event.storeId,
      mode: event.mode,
      data,
    };

    switch (eventType) {
      // one-time order first payment succeeded
      case 'order.completed': {
        return {
          eventType: PaymentEventType.CHECKOUT_SUCCESS,
          eventResult: event,
          paymentSession: {
            provider: this.name,
            paymentStatus: PaymentStatus.SUCCESS,
            paymentInfo: this.buildPaymentInfo({
              transactionId: data.paymentId || event.eventId,
              displayAmount: data.chargedAmount || data.listPrice?.total,
              currency: data.currency,
              buyerEmail: data.buyerEmail,
              paidAt: data.paymentDate || event.timestamp,
            }),
            paymentResult,
            metadata: data.orderMetadata || {},
          },
        };
      }

      // subscription first payment succeeded (newly activated)
      case 'subscription.activated': {
        const session: PaymentSession = {
          provider: this.name,
          paymentStatus: PaymentStatus.SUCCESS,
          paymentInfo: this.buildPaymentInfo({
            transactionId: data.paymentId || event.eventId,
            displayAmount: data.chargedAmount || data.planPrice?.total,
            currency: data.currency,
            buyerEmail: data.buyerEmail,
            paidAt: data.paymentDate || event.timestamp,
          }),
          paymentResult,
          metadata: data.orderMetadata || {},
        };

        if (data.currentPeriodStart && data.currentPeriodEnd) {
          session.subscriptionId = data.orderId;
          session.subscriptionInfo = this.buildSubscriptionInfo({
            subscriptionId: data.orderId,
            status: data.orderStatus,
            billingPeriod: data.billingPeriod,
            currentPeriodStart: data.currentPeriodStart,
            currentPeriodEnd: data.currentPeriodEnd,
            displayAmount: data.planPrice?.total,
            currency: data.currency,
            description: data.productName,
          });
          session.subscriptionResult = data;
        }
        return {
          eventType: PaymentEventType.CHECKOUT_SUCCESS,
          eventResult: event,
          paymentSession: session,
        };
      }

      // a charge succeeded — first payment (period 1) or renewal (period >= 2).
      // Pure payment event: carries no period/status, so subscription info is
      // enriched from GraphQL when the period dates are required (renewal).
      case 'subscription.payment_succeeded': {
        const cycleType =
          (data.periodNumber ?? 1) >= 2
            ? SubscriptionCycleType.RENEWAL
            : SubscriptionCycleType.CREATE;

        const session: PaymentSession = {
          provider: this.name,
          paymentStatus: PaymentStatus.SUCCESS,
          paymentInfo: this.buildPaymentInfo({
            transactionId: data.paymentId || event.eventId,
            displayAmount: data.chargedAmount || data.listPrice?.total,
            currency: data.currency,
            buyerEmail: data.buyerEmail,
            paidAt: data.paymentDate || event.timestamp,
            subscriptionCycleType: cycleType,
          }),
          paymentResult,
          metadata: data.orderMetadata || {},
        };

        if (data.orderMerchantExternalId) {
          const subscription = await this.findSubscriptionByExternalRef(
            data.orderMerchantExternalId
          );
          if (
            subscription &&
            subscription.currentPeriodStart &&
            subscription.currentPeriodEnd
          ) {
            session.subscriptionId = subscription.id;
            session.subscriptionInfo = this.buildSubscriptionInfo({
              subscriptionId: subscription.id,
              status: subscription.status,
              billingPeriod: subscription.billingPeriod,
              currentPeriodStart: subscription.currentPeriodStart,
              currentPeriodEnd: subscription.currentPeriodEnd,
              buyerEmail: subscription.buyerEmail,
            });
            session.subscriptionResult = subscription;
          } else if (cycleType === SubscriptionCycleType.RENEWAL) {
            // renewal bookkeeping needs the new period dates; without them
            // the event would be lost — fail so Waffo redelivers
            throw new Error(
              `Failed to load subscription period for renewal ${data.orderId}`
            );
          }
        }

        return {
          eventType: PaymentEventType.PAYMENT_SUCCESS,
          eventResult: event,
          paymentSession: session,
        };
      }

      // subscription status transitions — update period/status on file
      case 'subscription.renewed':
      case 'subscription.recovered':
      case 'subscription.uncanceled':
      case 'subscription.plan_changed':
      case 'subscription.plan_change_scheduled':
      case 'subscription.plan_change_failed':
      case 'subscription.canceling':
      case 'subscription.past_due': {
        if (!data.currentPeriodStart || !data.currentPeriodEnd) {
          throw new WebhookIgnoredError(
            `No period data on waffo event: ${eventType}`
          );
        }
        return {
          eventType: PaymentEventType.SUBSCRIBE_UPDATED,
          eventResult: event,
          paymentSession: {
            provider: this.name,
            subscriptionId: data.orderId,
            subscriptionInfo: this.buildSubscriptionInfo({
              subscriptionId: data.orderId,
              status: data.orderStatus,
              billingPeriod: data.billingPeriod,
              currentPeriodStart: data.currentPeriodStart,
              currentPeriodEnd: data.currentPeriodEnd,
              displayAmount: data.planPrice?.total,
              currency: data.currency,
              description: data.productName,
              canceledAt: data.canceledAt,
            }),
            subscriptionResult: data,
            paymentResult,
          },
        };
      }

      case 'subscription.canceled': {
        if (!data.currentPeriodStart || !data.currentPeriodEnd) {
          throw new WebhookIgnoredError(
            `No period data on waffo event: ${eventType}`
          );
        }
        return {
          eventType: PaymentEventType.SUBSCRIBE_CANCELED,
          eventResult: event,
          paymentSession: {
            provider: this.name,
            subscriptionId: data.orderId,
            subscriptionInfo: this.buildSubscriptionInfo({
              subscriptionId: data.orderId,
              status: data.orderStatus || 'canceled',
              billingPeriod: data.billingPeriod,
              currentPeriodStart: data.currentPeriodStart,
              currentPeriodEnd: data.currentPeriodEnd,
              displayAmount: data.planPrice?.total,
              currency: data.currency,
              description: data.productName,
              canceledAt: data.canceledAt,
            }),
            subscriptionResult: data,
            paymentResult,
          },
        };
      }

      // no routed handler in the template yet; mapped for the record
      case 'refund.succeeded':
        return {
          eventType: PaymentEventType.PAYMENT_REFUNDED,
          eventResult: event,
          paymentSession: {
            provider: this.name,
            paymentResult,
          },
        };

      default:
        throw new WebhookIgnoredError(`Not handle waffo event: ${eventType}`);
    }
  }

  // cancel subscription — subscriptionId is the Waffo order id
  async cancelSubscription({
    subscriptionId,
  }: {
    subscriptionId: string;
  }): Promise<PaymentSession> {
    if (!subscriptionId) {
      throw new Error('subscriptionId is required');
    }

    const result = await this.client.orders.cancelSubscription({
      orderId: subscriptionId,
    });

    // cancel response carries no period dates; the template only reads
    // status/canceledAt here, so placeholder dates keep the type intact
    return {
      provider: this.name,
      subscriptionId: result.orderId,
      subscriptionInfo: {
        subscriptionId: result.orderId,
        currentPeriodStart: new Date(0),
        currentPeriodEnd: new Date(0),
        status:
          result.status === 'canceling'
            ? SubscriptionStatus.PENDING_CANCEL
            : SubscriptionStatus.CANCELED,
        canceledAt: new Date(),
      },
      subscriptionResult: result,
    };
  }

  // --- GraphQL queries (documented fields only) ---

  private async queryOrdersByExternalRef(ref: string): Promise<{
    onetimeOrders?: Array<{
      id: string;
      status: string;
      buyerEmail: string;
      currency: string;
      priceSnapshot?: { total?: string; currency?: string };
      createdAt?: string;
    }>;
    subscriptionOrders?: Array<{
      id: string;
      status: string;
      buyerEmail: string;
      currentPeriodStart?: string;
      currentPeriodEnd?: string;
      billingPeriod?: string;
      createdAt?: string;
    }>;
    payments?: Array<{
      id: string;
      orderId: string;
      status: string;
      createdAt?: string;
    }>;
  } | null> {
    const storeArg = this.configs.storeId ? 'storeId: $storeId, ' : '';
    const query = `query($ref: String!${
      this.configs.storeId ? ', $storeId: String!' : ''
    }) {
      onetimeOrders(${storeArg}filter: {orderMerchantExternalId: {eq: $ref}}, limit: 1) {
        id status buyerEmail currency priceSnapshot { currency total } createdAt
      }
      subscriptionOrders(${storeArg}filter: {orderMerchantExternalId: {eq: $ref}}, limit: 1) {
        id status buyerEmail currentPeriodStart currentPeriodEnd billingPeriod createdAt
      }
      payments(filter: {orderMerchantExternalId: {eq: $ref}}, limit: 1) {
        id orderId status createdAt
      }
    }`;

    const variables: Record<string, unknown> = { ref };
    if (this.configs.storeId) {
      variables.storeId = this.configs.storeId;
    }

    const result = await this.client.graphql.query({
      query,
      variables,
    });
    if (result.errors && result.errors.length > 0) {
      throw new Error(
        `waffo graphql query failed: ${result.errors[0].message}`
      );
    }
    return (result.data as any) || null;
  }

  private async findSubscriptionByExternalRef(ref: string): Promise<{
    id: string;
    status: string;
    buyerEmail: string;
    currentPeriodStart?: string;
    currentPeriodEnd?: string;
    billingPeriod?: string;
  } | null> {
    const data = await this.queryOrdersByExternalRef(ref);
    return data?.subscriptionOrders?.[0] ?? null;
  }

  // --- mappers ---

  private mapOnetimeStatus(status?: string): PaymentStatus {
    switch (status) {
      case 'completed':
        return PaymentStatus.SUCCESS;
      case 'canceled':
        return PaymentStatus.CANCELED;
      default:
        return PaymentStatus.PROCESSING;
    }
  }

  private mapSubscriptionToPaymentStatus(status?: string): PaymentStatus {
    switch (status) {
      case 'active':
      case 'canceling':
        return PaymentStatus.SUCCESS;
      case 'closed':
        return PaymentStatus.FAILED;
      case 'canceled':
      case 'expired':
        return PaymentStatus.CANCELED;
      default:
        return PaymentStatus.PROCESSING;
    }
  }

  private mapSubscriptionStatus(
    status?: string
  ): SubscriptionStatus | undefined {
    switch (status) {
      case 'active':
        return SubscriptionStatus.ACTIVE;
      case 'canceling':
        return SubscriptionStatus.PENDING_CANCEL;
      case 'canceled':
        return SubscriptionStatus.CANCELED;
      case 'expired':
        return SubscriptionStatus.EXPIRED;
      // closest template status: suspended but recoverable
      case 'past_due':
        return SubscriptionStatus.PAUSED;
      default:
        return undefined;
    }
  }

  private buildPaymentInfo({
    transactionId,
    displayAmount,
    currency,
    buyerEmail,
    paidAt,
    subscriptionCycleType,
  }: {
    transactionId?: string;
    displayAmount?: string;
    currency?: string;
    buyerEmail?: string;
    paidAt?: string;
    subscriptionCycleType?: SubscriptionCycleType;
  }): PaymentSession['paymentInfo'] {
    const amount = displayAmount
      ? WaffoProvider.toMinorUnits(displayAmount, currency || '')
      : 0;
    return {
      transactionId,
      amount,
      currency: currency || '',
      discountCode: '',
      discountAmount: 0,
      discountCurrency: currency || '',
      paymentAmount: amount,
      paymentCurrency: currency || '',
      paymentEmail: buyerEmail,
      paidAt: paidAt ? new Date(paidAt) : undefined,
      subscriptionCycleType,
    };
  }

  private buildSubscriptionInfo({
    subscriptionId,
    status,
    billingPeriod,
    currentPeriodStart,
    currentPeriodEnd,
    displayAmount,
    currency,
    description,
    buyerEmail,
    canceledAt,
  }: {
    subscriptionId: string;
    status?: string;
    billingPeriod?: string;
    currentPeriodStart: string;
    currentPeriodEnd: string;
    displayAmount?: string;
    currency?: string;
    description?: string;
    buyerEmail?: string;
    canceledAt?: string;
  }): SubscriptionInfo {
    const { interval, intervalCount } = this.mapBillingPeriod(billingPeriod);

    const info: SubscriptionInfo = {
      subscriptionId,
      description,
      amount: displayAmount
        ? WaffoProvider.toMinorUnits(displayAmount, currency || '')
        : undefined,
      currency,
      interval,
      intervalCount,
      currentPeriodStart: new Date(currentPeriodStart),
      currentPeriodEnd: new Date(currentPeriodEnd),
      metadata: { provider: this.name, ...(buyerEmail ? { buyerEmail } : {}) },
    };

    const mappedStatus = this.mapSubscriptionStatus(status);
    if (mappedStatus) {
      info.status = mappedStatus;
    }
    if (canceledAt) {
      info.canceledAt = new Date(canceledAt);
    }
    if (mappedStatus === SubscriptionStatus.PENDING_CANCEL) {
      // cancel applies at the end of the current period
      info.canceledEndAt = new Date(currentPeriodEnd);
    }

    return info;
  }

  private mapBillingPeriod(period?: string): {
    interval: PaymentInterval;
    intervalCount: number;
  } {
    switch (period) {
      case 'weekly':
        return { interval: PaymentInterval.WEEK, intervalCount: 1 };
      case 'quarterly':
        return { interval: PaymentInterval.MONTH, intervalCount: 3 };
      case 'yearly':
        return { interval: PaymentInterval.YEAR, intervalCount: 1 };
      case 'monthly':
      default:
        return { interval: PaymentInterval.MONTH, intervalCount: 1 };
    }
  }

  /**
   * Waffo reports amounts as display strings in major units ("29.00" USD,
   * "4500" JPY). The template stores minor units (cents) like Stripe/Creem.
   */
  private static toMinorUnits(displayAmount: string, currency: string): number {
    const value = parseFloat(displayAmount);
    if (Number.isNaN(value)) return 0;
    const zeroDecimal = /^(JPY|KRW|VND|CLP|ISK|TWD)$/.test(
      currency.toUpperCase()
    );
    return Math.round(zeroDecimal ? value : value * 100);
  }
}

/**
 * Create Waffo provider with configs
 */
export function createWaffoProvider(configs: WaffoConfigs): WaffoProvider {
  return new WaffoProvider(configs);
}
