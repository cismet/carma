const link = (url: string, name: string) =>
  `<a href="${url}" target="_blank" rel="noopener noreferrer">${name}</a>`;

/** licences as links, for the "Informationen" of the base maps */
export const licence = {
  zero: link(
    "https://www.govdata.de/dl-de/zero-2-0",
    "Datenlizenz Deutschland – Zero – Version 2.0"
  ),
  by: link(
    "https://www.govdata.de/dl-de/by-2-0",
    "Datenlizenz Deutschland – Namensnennung – Version 2.0"
  ),
  ccBy: link(
    "https://creativecommons.org/licenses/by/4.0/deed.de",
    "CC BY 4.0"
  ),
  freiburg: link(
    "https://geoportal.freiburg.de/docs/freigis_terms_of_service.html",
    "Nutzungsbedingungen des Geoportals der Stadt Freiburg"
  ),
};
