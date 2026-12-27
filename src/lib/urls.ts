/**
 * Utility function to generate public site URLs for live website routes.
 *
 * In the AI Studio development environment (`ais-dev-*.run.app`), opening links in a new tab to `ais-dev-`
 * triggers Google AI Studio's applet-auth-bridge redirect which produces a 403 error because new tabs lack
 * the iframe authentication session.
 * Replacing `ais-dev-` with `ais-pre-` constructs the public shared applet URL, allowing live site links to open
 * in new tabs seamlessly without 403 errors or requiring developer authentication.
 */
export function getPublicSiteUrl(relativePath: string = ''): string {
  const origin = window.location.origin;
  const isDev = origin.includes('ais-dev-') || origin.includes('localhost') || origin.includes('127.0.0.1');
  const cleanPath = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
  
  if (isDev) {
    return `${origin}${cleanPath}`;
  }

  const publicOrigin = origin
    .replace('https://ais-dev-', 'https://ais-pre-')
    .replace('http://ais-dev-', 'http://ais-pre-');

  return `${publicOrigin}${cleanPath}`;
}
