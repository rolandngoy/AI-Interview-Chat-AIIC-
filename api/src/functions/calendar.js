// GET /api/calendar-feed?t=TOKEN — a company's calendar (iCalendar) that Google Calendar, Outlook and Apple Calendar can subscribe to.
// The secret token is made in Company Settings → Integrations → Calendar and stored in companies/{uid}.integrations.calendarToken.
const { app } = require('@azure/functions');
const { makeCalendarHandler } = require('../calendar');
const infra = require('../infra');

const handle = makeCalendarHandler({ findCompany: infra.findCompanyByCalendarToken, loadAssessments: infra.loadAssessmentsForCalendar, isPro: infra.isProUid });

app.http('calendarFeed', {
  methods: ['GET'],
  authLevel: 'anonymous', // the secret token in the address is the access control
  route: 'calendar-feed',
  handler: async (request, context) => {
    const out = await handle(new URL(request.url).searchParams.get('t'));
    if (out.status >= 500) context.log('calendar-feed unavailable');
    return {
      status: out.status, body: out.text,
      headers: { 'Content-Type': out.status === 200 ? 'text/calendar; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control': out.status === 200 ? 'private, max-age=300' : 'no-store' }
    };
  }
});
