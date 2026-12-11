import { getEnv } from '../config/env.js';
import { logger } from '../config/logger.js';

let smtp;
async function transport() {
  const env = getEnv();
  if (env.MAIL_TRANSPORT === 'smtp') {
    if (!smtp) {
      const { default: nodemailer } = await import('nodemailer');
      smtp = nodemailer.createTransport({
        host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_SECURE, requireTLS: env.isProd && !env.SMTP_SECURE,
        connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
        auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      });
    }
    return (msg) => smtp.sendMail({ from: env.MAIL_FROM, ...msg });
  }
  // console transport: development only (env validation forbids it in production)
  return async (msg) => { logger.info('mail_console', { to: msg.to, subject: msg.subject, text: msg.text }); };
}

async function send(to, subject, text) {
  try {
    await (await transport())({ to, subject, text });
    return true;
  } catch (err) {
    logger.error('mail_send_failed', { subject, error: err.message });
    return false;
  }
}

const link = (path, token) => `${getEnv().CLIENT_URL}${path}?token=${encodeURIComponent(token)}`;
const sign = '\n\n— AXIOM HealthAI\nIntelligent Healthcare. Connected Future.';

export const sendVerificationEmail = (user, token) => send(user.email, 'Verify your AXIOM HealthAI email',
  `Hi ${user.firstName},\n\nConfirm your email address to finish setting up your account:\n${link('/verify-email', token)}\n\nThis link expires in 24 hours. If you did not create this account, ignore this message.${sign}`);

export const sendEmailChangeVerification = (user, token) => send(user.email, 'Verify your new AXIOM HealthAI email',
  `Hi ${user.firstName},\n\nYour AXIOM HealthAI sign-in email was changed to this address. Verify it here:\n${link('/verify-email', token)}\n\nThis link expires in 24 hours. If you did not make this change, sign in and update your account email or contact your organization administrator.${sign}`);

export const sendPasswordReset = (user, token) => send(user.email, 'Reset your AXIOM HealthAI password',
  `Hi ${user.firstName},\n\nUse this link to choose a new password:\n${link('/reset-password', token)}\n\nThe link expires in 1 hour. If you did not ask for this, you can ignore it; your password has not changed.${sign}`);

export const sendInvite = (user, token, orgName, inviterName) => send(user.email, `${inviterName} invited you to ${orgName} on AXIOM HealthAI`,
  `Hi ${user.firstName},\n\n${inviterName} added you to ${orgName}. Set your password to accept the invitation:\n${link('/accept-invite', token)}\n\nThe link expires in 7 days.${sign}`);

export const sendNewDeviceAlert = (user, ctx) => send(user.email, 'New sign-in to your AXIOM HealthAI account',
  `Hi ${user.firstName},\n\nWe noticed a sign-in from a new device.\nTime: ${new Date().toISOString()}\nIP address: ${ctx.ip}\nDevice: ${ctx.userAgent?.slice(0, 120) || 'unknown'}\n\nIf this was you, no action is needed. If not, reset your password and sign out other sessions from Account > Security.${sign}`);

export const sendRegistrationNotice = (email) => send(email, 'Someone tried to register with your email',
  `Someone tried to create an AXIOM HealthAI account with this email address, but an account already exists.\n\nIf it was you, sign in or reset your password. If not, you can ignore this message.${sign}`);
