type City = {
  id: string;
  name: string;
  text: string;
  /** who owns what the picture shows */
  credit: string;
};

/** what `importer/import.ts` noted about a city */
type ImportNote = {
  portal: string;
  layers: number;
  queryable: number;
  objects: number;
};

const cities: City[] = [
  {
    id: "hamburg",
    name: "Hamburg",
    text: "3D-Mesh, Gebäude mit Fassadenfotos und die Themen der Urban Data Platform.",
    credit: "© Freie und Hansestadt Hamburg, LGV",
  },
  {
    id: "solingen",
    name: "Solingen",
    text: "Der Stadtplan der Klingenstadt, ergänzt um Karten von Land, Bund und Region.",
    credit: "© Geobasis NRW",
  },
  {
    id: "remscheid",
    name: "Remscheid",
    text: "Nur Karten von Land, Bund und Region. Das Portal der Stadt lässt keinen automatischen Zugriff zu.",
    credit: "© Geobasis NRW",
  },
  {
    id: "bremen",
    name: "Bremen",
    text: "Bremen und Bremerhaven mit Gebäudemodellen, Bäumen und Brücken in 3D.",
    credit: "© Landesamt GeoInformation Bremen",
  },
  {
    id: "freiburg",
    name: "Freiburg",
    text: "FreiGIS mit dem Oberflächenmodell von 2025, dahinter der Schwarzwald.",
    credit: "Geodaten © Stadt Freiburg, geoportal.freiburg.de",
  },
];

const base = import.meta.env.BASE_URL;
const count = new Intl.NumberFormat("de-DE");

const element = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  properties: Partial<HTMLElementTagNameMap[K]>,
  children: (Node | string)[] = []
) => {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
};

const card = ({ id, name, text, credit }: City) => {
  const facts = element("p", { className: "facts" });

  void fetch(`${base}twins/${id}/data/import.json`)
    .then((response) => response.json() as Promise<ImportNote>)
    .then(({ layers, queryable, objects }) => {
      facts.textContent = [
        `${count.format(layers)} Kartenebenen`,
        `${count.format(queryable)} davon abfragbar`,
        ...(objects ? [`${objects} eigene 3D-Modelle`] : []),
      ].join(", ");
    });

  return element("a", { className: "card", href: `${base}${id}/` }, [
    element("img", {
      src: `${base}previews/${id}.jpg`,
      alt: `Ausschnitt aus dem Geoportal ${name}`,
      width: 640,
      height: 400,
    }),
    element("div", { className: "text" }, [
      element("h2", {}, [
        element("img", {
          src: `${base}marks/${id}.svg`,
          alt: "",
          width: 28,
          height: 28,
        }),
        name,
      ]),
      element("p", {}, [text]),
      facts,
      element("p", { className: "credit" }, [`Bild: ${credit}`]),
    ]),
  ]);
};

document.getElementById("cities")?.append(...cities.map(card));
