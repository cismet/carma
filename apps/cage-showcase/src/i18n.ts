/**
 * The page's language: German at the root, English under /en/, as on
 * www.cismet.de. Each language has its own index.html, which sets
 * `<html lang>`; the language is fixed for the page, there is no switch at
 * runtime. The link in the bar leads to the other page.
 */

export type Lang = "de" | "en";

export const lang: Lang = document.documentElement.lang === "en" ? "en" : "de";

/** the German or the English text, whichever the page speaks */
export const t = <T>(de: T, en: T): T => (lang === "en" ? en : de);

/** for toLocaleString and toLocaleDateString */
export const locale = t("de-DE", "en-GB");

/** the same page in the other language; both pages share their anchors */
export const otherLang = {
  lang: t<Lang>("en", "de"),
  label: t("English", "Deutsch"),
  href: `${import.meta.env.BASE_URL}${t("en/", "")}`,
};
