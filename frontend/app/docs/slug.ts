/** The address of a heading: "Check the signature" is #check-the-signature. Code marks and punctuation are dropped. */
export const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
