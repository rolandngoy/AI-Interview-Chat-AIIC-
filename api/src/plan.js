// The Free and Pro plans. Pro is a paid Stripe subscription (billing/{uid}) or the site admin. Kept free of Azure/Firebase.
const PRO_STATUSES = ['active', 'trialing', 'past_due'];
const LIMITS = { free: { interviewsPerMonth: 3, templates: 3, team: 1 }, pro: { interviewsPerMonth: 100, templates: Infinity, team: 10 } };

const isPaid = (billing) => !!(billing && PRO_STATUSES.indexOf(billing.status) !== -1);
const limitsFor = (pro) => (pro ? LIMITS.pro : LIMITS.free);
const monthKey = (ms) => new Date(ms).toISOString().slice(0, 7).replace('-', '');   // 202612

module.exports = { PRO_STATUSES, LIMITS, isPaid, limitsFor, monthKey };
