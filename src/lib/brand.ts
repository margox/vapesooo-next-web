// URL-safe brand slug. Keeps the display/brand key unchanged (e.g. "AL Fakher") while the route uses
// a hyphenated slug ("al-fakher") so static hosting never sees URL-encoded spaces.
export const brandToSlug = (brand: string) =>
  brand
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
