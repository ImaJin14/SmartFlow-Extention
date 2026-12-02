// Sample data and a tiny local web server, shared by the screenshot script.
// Every site is fictional (*.test), so listing images never show a real brand.
const http = require('node:http');

const SITES = {
  'tracker.acme.test': { color: '#2f7de1', letter: 'T' },
  'docs.acme.test': { color: '#23935a', letter: 'D' },
  'design.acme.test': { color: '#d0429a', letter: 'F' },
  'mail.acme.test': { color: '#d8463a', letter: 'M' },
  'code.acme.test': { color: '#17212b', letter: 'C' },
  'library.uni.test': { color: '#9253e0', letter: 'L' },
  'papers.uni.test': { color: '#e8823a', letter: 'P' },
  'notes.app.test': { color: '#d69a00', letter: 'N' },
  'learn.dev.test': { color: '#0f93a3', letter: 'W' },
  'video.dev.test': { color: '#d8463a', letter: 'V' },
  'stays.travel.test': { color: '#0f93a3', letter: 'S' },
  'maps.travel.test': { color: '#23935a', letter: 'G' },
  'rail.travel.test': { color: '#2f7de1', letter: 'R' },
};

function favicon(host) {
  const site = SITES[host] ?? { color: '#6b7280', letter: host[0].toUpperCase() };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="4" fill="${site.color}"/><text x="8" y="11.6" font-family="Arial" font-size="9.5" font-weight="700" fill="#fff" text-anchor="middle">${site.letter}</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

/** Serves a titled page with a favicon for any host and path; `?t=Title` sets the title. */
function startServer() {
  const server = http.createServer((request, response) => {
    const host = (request.headers.host || '').split(':')[0];
    const url = new URL(request.url, `http://${host}`);
    const title = url.searchParams.get('t') || host;
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end(`<!doctype html><html><head><title>${title}</title><link rel="icon" href="${favicon(host)}"></head><body><h1>${title}</h1></body></html>`);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const page = (host, title, path = '/') => ({ host, title, url: `http://${host}${path}?t=${encodeURIComponent(title)}` });

const OPEN_TABS = [
  { ...page('mail.acme.test', 'Inbox (3)'), pinned: true },
  { ...page('tracker.acme.test', 'PORTAL-214 Billing page redesign', '/214'), group: 'Client Portal' },
  { ...page('tracker.acme.test', 'PORTAL-220 Invoice export', '/220'), group: 'Client Portal' },
  { ...page('design.acme.test', 'Billing flows, v3'), group: 'Client Portal' },
  { ...page('code.acme.test', 'Pull request #482: invoice table', '/482'), group: 'Client Portal' },
  { ...page('docs.acme.test', 'Portal API reference', '/api') },
  { ...page('docs.acme.test', 'Release checklist', '/release') },
  { ...page('docs.acme.test', 'Team handbook', '/handbook') },
  { ...page('learn.dev.test', 'CSS container queries, a practical guide') },
  { ...page('docs.acme.test', 'Release checklist', '/release') },
];

let n = 0;
const id = () => `demo-${++n}`;
const saved = (host, title, extra = {}) => ({ id: id(), url: `https://${host}/${n}`, title, favIconUrl: favicon(host), pinned: false, ...extra });
const HOUR = 3600e3;
const DAY = 24 * HOUR;

function demoStore(now) {
  const portal = { id: id(), title: 'Client Portal', color: 'blue', collapsed: false };
  const reading = { id: id(), title: 'Reading', color: 'purple', collapsed: false };
  const writing = { id: id(), title: 'Draft', color: 'green', collapsed: false };
  const workspaces = [
    {
      id: 'ws-portal', name: 'Client Portal', description: 'Billing redesign for the Q1 release. Tickets, designs and the open pull request.',
      createdAt: now - 12 * DAY, updatedAt: now - 2 * HOUR, lastOpenedAt: now - 3 * HOUR,
      windows: [{ id: id(), groups: [portal], tabs: [
        saved('mail.acme.test', 'Inbox', { pinned: true }),
        saved('tracker.acme.test', 'PORTAL-214 Billing page redesign', { groupId: portal.id }),
        saved('tracker.acme.test', 'PORTAL-220 Invoice export', { groupId: portal.id }),
        saved('design.acme.test', 'Billing flows, v3', { groupId: portal.id }),
        saved('code.acme.test', 'Pull request #482: invoice table', { groupId: portal.id }),
        saved('docs.acme.test', 'Portal API reference'),
        saved('docs.acme.test', 'Release checklist'),
      ] }],
    },
    {
      id: 'ws-thesis', name: 'Thesis Research', description: 'Chapter 3 sources on urban heat islands, plus the working draft.',
      createdAt: now - 30 * DAY, updatedAt: now - 1 * DAY, lastOpenedAt: now - 1 * DAY,
      windows: [{ id: id(), groups: [reading, writing], tabs: [
        saved('library.uni.test', 'Search: urban heat island mitigation', { groupId: reading.id }),
        saved('papers.uni.test', 'Cool roofs and surface albedo: a review', { groupId: reading.id }),
        saved('papers.uni.test', 'Tree canopy and night-time temperature', { groupId: reading.id }),
        saved('papers.uni.test', 'Measuring heat exposure in dense districts', { groupId: reading.id }),
        saved('notes.app.test', 'Chapter 3 outline', { groupId: writing.id }),
        saved('docs.acme.test', 'Thesis draft, chapter 3', { groupId: writing.id }),
        saved('library.uni.test', 'Citation manager'),
        saved('papers.uni.test', 'Green corridors case study'),
        saved('notes.app.test', 'Supervisor meeting notes'),
      ] }],
    },
    {
      id: 'ws-frontend', name: 'Frontend Learning', description: '',
      createdAt: now - 9 * DAY, updatedAt: now - 3 * DAY,
      windows: [{ id: id(), groups: [], tabs: [
        saved('learn.dev.test', 'CSS container queries, a practical guide'),
        saved('learn.dev.test', 'Understanding the view transitions API'),
        saved('video.dev.test', 'Talk: state machines in the UI'),
        saved('code.acme.test', 'playground / grid-experiments'),
        saved('learn.dev.test', 'Accessible dialogs, step by step'),
      ] }],
    },
    {
      id: 'ws-travel', name: 'Travel Planning', description: 'Lisbon in May. Compare the two apartments before booking.',
      createdAt: now - 6 * DAY, updatedAt: now - 5 * DAY,
      windows: [{ id: id(), groups: [], tabs: [
        saved('stays.travel.test', 'Alfama apartment with terrace'),
        saved('stays.travel.test', 'Bairro Alto loft'),
        saved('maps.travel.test', 'Lisbon: saved places'),
        saved('rail.travel.test', 'Lisbon to Porto timetable'),
      ] }, { id: id(), groups: [], tabs: [
        saved('notes.app.test', 'Packing list'),
        saved('maps.travel.test', 'Day trip to Sintra'),
      ] }],
    },
  ];
  const plan = [[0, 9, 25, 25, 'Invoice table review'], [0, 11, 50, 50, 'Billing page layout'], [1, 10, 25, 25, 'Chapter 3 outline'], [1, 14, 45, 31, 'Reading: cool roofs'], [1, 16, 25, 25, ''], [2, 9, 50, 50, 'Portal API docs'], [3, 13, 25, 25, 'Inbox zero'], [3, 15, 90, 90, 'Thesis draft'], [4, 10, 25, 12, ''], [5, 11, 45, 45, 'Container queries tutorial'], [6, 9, 25, 25, 'Sprint planning prep'], [6, 14, 50, 50, 'Chapter 2 edits']];
  const midnight = new Date(now); midnight.setHours(0, 0, 0, 0);
  const history = plan.map(([daysAgo, hour, planned, focused, label]) => {
    const startedAt = midnight.getTime() - daysAgo * DAY + hour * HOUR;
    return { id: id(), label, startedAt, endedAt: startedAt + focused * 60e3, plannedMs: planned * 60e3, focusedMs: focused * 60e3, completed: focused >= planned };
  }).filter((h) => h.endedAt < now).sort((a, b) => b.startedAt - a.startedAt);
  return { 'sf.workspaces': workspaces, 'sf.history': history, 'sf.trash': [] };
}

module.exports = { startServer, OPEN_TABS, demoStore, favicon };
