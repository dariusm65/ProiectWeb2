import nodemailer from 'nodemailer';
import type pg from 'pg';
import type { AppConfig } from '../config.js';
import type { IngestSeismicEventResult, ParsedInfpEvent } from '../ingest/infp.js';

export interface MailTransport {
  sendMail: (options: {
    from: string;
    to: string;
    subject: string;
    text: string;
  }) => Promise<{ messageId?: string }>;
}

function sanitizeHeaderAndText(value: string, maxLen = 120): string {
  let out = '';
  for (let i = 0; i < value.length && out.length < maxLen; i += 1) {
    const code = value.charCodeAt(i);
    out += code < 0x20 || code === 0x7f ? ' ' : value[i];
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function createMailTransport(config: AppConfig): MailTransport | null {
  if (!config.smtp.host) {
    return null;
  }

  return nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port ?? 1025,
    secure: (config.smtp.port ?? 1025) === 465,
    auth:
      config.smtp.user && config.smtp.pass
        ? {
            user: config.smtp.user,
            pass: config.smtp.pass
          }
        : undefined
  });
}

interface ActiveSubscriptionRow {
  id: string;
  email: string;
  preferred_sector: string;
  min_magnitude: string;
  notify_felt_in_bucharest: boolean;
}

interface DeliveryBatchRow {
  subscriptionId: string;
  recipientEmail: string;
  status: 'sent' | 'suppressed' | 'failed';
  sentAt: string | null;
  errorMessage: string | null;
}

export async function dispatchSeismicAlerts(
  pool: pg.Pool,
  config: AppConfig,
  ingested: IngestSeismicEventResult,
  event: ParsedInfpEvent,
  injectedTransport?: MailTransport | null
): Promise<{ sentCount: number; suppressedCount: number; failedCount: number }> {
  if (!ingested.shouldAlert) {
    return { sentCount: 0, suppressedCount: 0, failedCount: 0 };
  }

  const deliveryReason =
    ingested.alertReason === 'aftershock_escalation'
      ? 'aftershock_escalation'
      : ingested.alertReason === 'felt_in_bucharest'
        ? 'felt_in_bucharest'
        : 'initial_threshold';

  const sequenceRootId = ingested.parentEventId ?? ingested.id;
  const transport = injectedTransport !== undefined ? injectedTransport : createMailTransport(config);
  const fromAddress = config.smtp.from ?? 'alerte@p39-bucuresti.local';

  // Fetch only active subscriptions that do not already have a delivery record for this event
  const subsRes = await pool.query<ActiveSubscriptionRow>(
    `SELECT s.id, s.email, s.preferred_sector, s.min_magnitude, s.notify_felt_in_bucharest
     FROM subscriptions s
     LEFT JOIN alert_deliveries ad
       ON ad.subscription_id = s.id AND ad.seismic_event_id = $1
     WHERE s.is_active = TRUE
       AND ad.id IS NULL`,
    [ingested.id]
  );

  if (subsRes.rows.length === 0) {
    return { sentCount: 0, suppressedCount: 0, failedCount: 0 };
  }

  const regionLabel = sanitizeHeaderAndText(event.region ?? 'România', 120) || 'România';
  const magTypeLabel = sanitizeHeaderAndText(event.magnitudeType, 16) || 'ML';
  const subject = `[Seismo București] Cutremur ${event.magnitude.toFixed(1)} ${magTypeLabel} · ${regionLabel}`;

  let sentCount = 0;
  let suppressedCount = 0;
  let failedCount = 0;
  const deliveries: DeliveryBatchRow[] = [];

  for (const sub of subsRes.rows) {
    const matchesMagnitude = event.magnitude >= Number(sub.min_magnitude);
    const matchesFelt = sub.notify_felt_in_bucharest && ingested.feltInBucharest;
    if (!matchesMagnitude && !matchesFelt) {
      deliveries.push({
        subscriptionId: sub.id,
        recipientEmail: sub.email,
        status: 'suppressed',
        sentAt: null,
        errorMessage: null
      });
      suppressedCount += 1;
      continue;
    }

    if (!transport) {
      deliveries.push({
        subscriptionId: sub.id,
        recipientEmail: sub.email,
        status: 'failed',
        sentAt: null,
        errorMessage: 'SMTP transport not configured'
      });
      failedCount += 1;
      continue;
    }

    const sectorLabel =
      sub.preferred_sector === 'all' ? 'Toate sectoarele' : `Sector ${sub.preferred_sector}`;
    const text = [
      `Eveniment seismic detectat: ${event.magnitude.toFixed(1)} ${magTypeLabel} (${regionLabel})`,
      `Data/Ora (UTC): ${event.occurredAt.toISOString()}`,
      `Adâncime focală: ${event.depthKm.toFixed(1)} km`,
      `Distanță față de București (${config.referenceCity.lat}, ${config.referenceCity.lng}): ${ingested.distanceToBucharestKm.toFixed(1)} km`,
      `Intensitate estimată în București: ${ingested.estimatedIntensityBucharest.toFixed(1)} EMS`,
      `Sector preferat: ${sectorLabel}`,
      `Motiv alertă: ${deliveryReason}`
    ].join('\n');

    try {
      await transport.sendMail({
        from: fromAddress,
        to: sub.email,
        subject,
        text
      });
      deliveries.push({
        subscriptionId: sub.id,
        recipientEmail: sub.email,
        status: 'sent',
        sentAt: new Date().toISOString(),
        errorMessage: null
      });
      sentCount += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      deliveries.push({
        subscriptionId: sub.id,
        recipientEmail: sub.email,
        status: 'failed',
        sentAt: null,
        errorMessage: msg.slice(0, 500)
      });
      failedCount += 1;
    }
  }

  if (deliveries.length > 0) {
    await pool.query(
      `INSERT INTO alert_deliveries (
         seismic_event_id, sequence_root_event_id, subscription_id,
         recipient_email, delivery_reason, status, sent_at, error_message
       )
       SELECT $1, $2, d.sub_id, d.email, $3, d.status, d.sent_at, d.err_msg
       FROM UNNEST(
         $4::uuid[],
         $5::text[],
         $6::text[],
         $7::timestamptz[],
         $8::text[]
       ) AS d(sub_id, email, status, sent_at, err_msg)
       ON CONFLICT (seismic_event_id, subscription_id) DO NOTHING`,
      [
        ingested.id,
        sequenceRootId,
        deliveryReason,
        deliveries.map((d) => d.subscriptionId),
        deliveries.map((d) => d.recipientEmail),
        deliveries.map((d) => d.status),
        deliveries.map((d) => d.sentAt),
        deliveries.map((d) => d.errorMessage)
      ]
    );
  }

  if (sentCount > 0) {
    await pool.query(
      `UPDATE seismic_events
       SET alert_sent_at = COALESCE(alert_sent_at, NOW())
       WHERE id = $1`,
      [ingested.id]
    );
  }

  return { sentCount, suppressedCount, failedCount };
}
