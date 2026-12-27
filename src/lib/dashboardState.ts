import { WeddingSite } from '../types';

let cachedWebsites: WeddingSite[] | null = null;

export function getCachedWebsites(): WeddingSite[] | null {
  return cachedWebsites;
}

export function setCachedWebsites(sites: WeddingSite[]) {
  cachedWebsites = sites;
}
