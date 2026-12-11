/** Helpers shared by the online-consultation screens. Money is integer paise on the wire (`amountMinor`) and rupees in `amount`. */
export const formatMoney = (amount, currency = 'INR') => new Intl.NumberFormat('en-IN', { style: 'currency', currency, minimumFractionDigits: Number.isInteger(Number(amount)) ? 0 : 2 }).format(Number(amount) || 0);

export const MODE_LABEL = { in_person: 'In-person', chat: 'Chat consultation', video: 'Video consultation', audio: 'Audio consultation' };
export const MODE_SHORT = { in_person: 'In-person', chat: 'Chat', video: 'Video', audio: 'Audio' };
export const ALL_MODES = ['in_person', 'chat', 'video'];
export const MODE_TITLE = { in_person: 'In-person visit', chat: 'Chat consultation', video: 'Video consultation' };
export const MODE_NOTE = { in_person: 'Visit the clinic', chat: 'Text chat + share reports', video: 'Live video call + chat' };
export const isOnline = (mode) => mode === 'chat' || mode === 'video';

export const PAYMENT_LABEL = { not_required: 'No payment needed', pending: 'Payment pending', offline_due: 'Pay at clinic', paid: 'Paid', refunded: 'Refunded', void: 'Payment expired' };
export const PAYMENT_TONE = { not_required: 'neutral', pending: 'warning', offline_due: 'info', paid: 'success', refunded: 'info', void: 'neutral' };

export const REQUEST_LABEL = { pending: 'Awaiting doctor', accepted: 'Confirmed', declined: 'Declined' };
export const REQUEST_TONE = { pending: 'warning', accepted: 'success', declined: 'danger' };

export const PAY_METHODS = [
  { id: 'upi', label: 'UPI', hint: 'Pay with any UPI app (demo)' },
  { id: 'card', label: 'Credit / debit card', hint: 'Demo card, no real card is used' },
  { id: 'netbanking', label: 'Net banking', hint: 'Demo bank page' },
  { id: 'wallet', label: 'Wallet', hint: 'Demo wallet balance' },
];

export const fileSize = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Browser-side file -> base64 (without the data: prefix), what the attachments endpoint expects. */
export const readAsBase64 = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1]);
  r.onerror = () => reject(new Error('Could not read the file'));
  r.readAsDataURL(file);
});

export const mmss = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
