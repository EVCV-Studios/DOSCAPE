/// <reference types="vite/client" />

declare module 'virtual:chapters' {
  /** Every chapter's number and title (site/vite.config.ts). Nothing else from the chapter files. */
  const chapters: { n: number; title: string }[];
  export default chapters;
}
