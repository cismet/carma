/** address of a 3D model the importer took from the city's portal */
export const modelOf = (city: string) => (name: string) =>
  `${import.meta.env.BASE_URL}twins/${city}/data/3d/${name}.style.json`;

/** what the four usual kinds of model are good for */
export const suits = {
  lod2: "Die Gebäude haben einfache Formen mit standardisierten Dächern (Level of Detail 2). Man erkennt Höhe, Lage und Dachform, aber keine Fassaden.",
  textured:
    "Fotos auf Wänden und Dächern machen die Gebäude leichter erkennbar. Das Laden dauert länger als beim Modell ohne Fotos.",
  mesh: "Gelände, Gebäude und Bäume sind eine zusammenhängende Oberfläche mit aufgelegten Fotos. Einzelne Gebäude lassen sich nicht anklicken, und unter Brücken oder Bäumen kann die Oberfläche Fehler haben.",
};
