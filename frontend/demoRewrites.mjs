/**
 * What the site answers itself, so a visitor never waits for the API to wake up (its free plan stops it when idle). These rules run before
 * the rule that sends /api to the API:
 *  - a demo account's reads go to the stored answers (app/demo-answers); a request with a login is left alone, since the API reads the
 *    login and not the address;
 *  - "is this visitor logged in?" from a browser without the login cookie is answered no;
 *  - the check of the committed sample file is stored too.
 * None of them under the e2e flag: those tests reshape the demo data and must see the API's own answers.
 */
const DEMO = 'demo-(?:disciplined|moderate|aggressive)'
const signedOut = [{ type: 'header', key: 'authorization' }]

export const demoRewrites = (vars) => (vars.FILLSCORE_E2E ? [] : [
  { source: '/api/audit/share/:id(demo-disciplined|demo-moderate|demo-aggressive)', destination: '/demo-answers/audit/share/:id' },
  { source: '/api/audit/:path*', has: [{ type: 'query', key: 'userId', value: DEMO }], missing: signedOut, destination: '/demo-answers/audit/:path*' },
  { source: '/api/auth/refresh', missing: [{ type: 'cookie', key: 'refreshToken' }], destination: '/demo-answers/no-session' },
  { source: '/api/check/sample', destination: '/demo-answers/sample-check' },
])
