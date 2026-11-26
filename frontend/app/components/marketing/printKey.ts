/** Shared by the landing page (server: the inline script) and PrintOnce (client). Kept out of the 'use client' file so the server can read it. */
export const PRINT_KEY = 'fs-hero-printed'
/** Longest time the print can take: the last line's delay (landing.css: 240 ms plus 70 ms a line, 16 lines) plus its own 380 ms run, with room. */
export const PRINT_MS = 2200
