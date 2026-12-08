/** localStorage key of the chosen address (shared with the pre-hydration script, so no 'use client'). */
export const LOCATION_KEY = 'rdk.location.v1';

/**
 * Runs in <head> before hydration: marks <html data-has-address> when an address is saved, so CSS can
 * swap the server-rendered home hero for a skeleton without waiting for React (keeps LCP on the hero).
 */
export const HAS_ADDRESS_SCRIPT = `try{var l=JSON.parse(localStorage.getItem('${LOCATION_KEY}')||'null');if(l&&l.address)document.documentElement.setAttribute('data-has-address','')}catch(e){}`;
