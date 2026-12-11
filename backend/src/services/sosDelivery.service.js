import { getEnv } from '../config/env.js';

export function sosChannels(env = getEnv()) {
  const reachable = new URL(env.CLIENT_URL).protocol === 'https:';
  const configured = reachable && !!env.SOS_TWILIO_ACCOUNT_SID && !!env.SOS_TWILIO_AUTH_TOKEN;
  return {
    sms: configured && !!env.SOS_TWILIO_MESSAGING_SERVICE_SID,
    call: configured && !!env.SOS_TWILIO_VOICE_FROM,
  };
}

async function submit(env, resource, fields, transport) {
  try {
    const response = await transport(
      `https://api.twilio.com/2010-04-01/Accounts/${env.SOS_TWILIO_ACCOUNT_SID}/${resource}.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${env.SOS_TWILIO_ACCOUNT_SID}:${env.SOS_TWILIO_AUTH_TOKEN}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams(fields),
        redirect: 'error',
        signal: AbortSignal.timeout(6000),
      },
    );
    if (!response.ok) return response.status >= 500 ? 'unknown' : 'rejected';
    const receipt = await response.json();
    if (['failed', 'undelivered', 'canceled', 'busy', 'no-answer'].includes(receipt.status)) return 'rejected';
    return receipt.sid ? 'accepted' : 'unknown';
  } catch {
    // A timeout may follow provider acceptance. Never retry an ambiguous submission automatically.
    return 'unknown';
  }
}

export async function deliverSos(contact, link, env = getEnv(), transport = fetch) {
  const channels = sosChannels(env);
  const [sms, call] = await Promise.all([
    channels.sms ? submit(env, 'Messages', {
      To: contact.phone,
      MessagingServiceSid: env.SOS_TWILIO_MESSAGING_SERVICE_SID,
      Body: `Axiom HealthAI SOS: A saved contact requested urgent help. Check on them. Location: ${link}`,
    }, transport) : 'unconfigured',
    channels.call ? submit(env, 'Calls', {
      To: contact.phone,
      From: env.SOS_TWILIO_VOICE_FROM,
      Timeout: '25',
      Twiml: '<Response><Say>This is an Axiom Health A I emergency alert. A contact requested urgent help. Please check on them now. Check your text messages for the location if available.</Say></Response>',
    }, transport) : 'unconfigured',
  ]);
  return { name: contact.name, phone: contact.phone, sms, call };
}
