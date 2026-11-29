// All amounts are integer pence. Format only for display (emails, notifications).
const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });

export const formatGBP = (pence) => gbp.format((pence ?? 0) / 100);
