import type { ReactNode } from "react";
import type {
  FlaechenKlasse,
  LeerstandPhoto,
  LeerstandProperties,
} from "../types/leerstand";
import type { BuildingInfo, NearestAddress } from "../types/location";
import type { DraftMeta } from "../leerstandForm/draftStore";
import { DRAFT_STYLE, leerstandStatus, STATUS_STYLE } from "./status";

const EURO = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
});

export const formatEuro = (value: number) => EURO.format(value);

export const kaltmieteProQm = (
  kaltmiete?: number | null,
  flaeche?: number | null
) =>
  kaltmiete != null && flaeche != null && flaeche > 0
    ? kaltmiete / flaeche
    : undefined;

type Range = Pick<FlaechenKlasse, "min" | "max">;

const bound = (n: number | null) => (n !== null && n > 0 ? n : undefined);

export const kaltmieteProQmRange = (
  kaltmiete?: number | null,
  klasse?: Range | null
) => {
  if (kaltmiete == null || !klasse) return undefined;
  const min = bound(klasse.min);
  const max = bound(klasse.max);
  const low = max !== undefined ? kaltmiete / max : undefined;
  const high = min !== undefined ? kaltmiete / min : undefined;
  if (low !== undefined && high !== undefined) {
    return `${formatEuro(low)} – ${formatEuro(high)}`;
  }
  if (low !== undefined) return `ab ${formatEuro(low)}`;
  if (high !== undefined) return `bis ${formatEuro(high)}`;
  return undefined;
};

export const flaecheIdOfQm = (
  klassen: (Range & { id: number })[],
  qm?: number | null
) => {
  if (qm == null || isNaN(qm)) return undefined;
  const whole = Math.floor(qm);
  return klassen.find((k) => {
    const min = bound(k.min);
    const max = bound(k.max);
    return (
      (min !== undefined || max !== undefined) &&
      (min === undefined || whole >= min) &&
      (max === undefined || whole <= max)
    );
  })?.id;
};

export const present = (value: ReactNode) =>
  value !== null && value !== undefined && value !== "";

const asNumber = (value: unknown): number | null => {
  if (typeof value === "number" && !isNaN(value)) return value;
  if (
    typeof value === "string" &&
    value.trim() !== "" &&
    !isNaN(Number(value))
  ) {
    return Number(value);
  }
  return null;
};

const asText = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text === "" ? null : text;
};

const parseAddresses = (props: Record<string, unknown>): string[] => {
  const adressen = asText(props.adressen);
  if (!adressen) return [];
  const codes = (asText(props.strschl) ?? "").split(",");
  const names = (asText(props.strname) ?? "").split(",");
  const streetOf = new Map(
    codes.map((code, i) => [code.trim(), names[i]?.trim() || code.trim()])
  );
  return adressen.split(",").flatMap((entry) => {
    const [strschl = "", hausnr = ""] = entry.split("_");
    if (!strschl || !hausnr) return [];
    return [
      `${streetOf.get(strschl.trim()) ?? strschl.trim()} ${hausnr.trim()}`,
    ];
  });
};

const withoutOthersSuffix = (address: string | null): string | null =>
  asText(address?.replace(/\s*\(u\.\s*a\.\)\s*$/, ""));

export const buildingInfoFromProperties = (
  props: Record<string, unknown>
): BuildingInfo | undefined => {
  const alkisId = asText(props.id);
  if (!alkisId) return undefined;
  return {
    alkisId,
    typ: asText(props.geb_typ),
    funktion: asText(props.geb_fkt),
    geschosseOberirdisch: asNumber(props.og_geschosse),
    mainAddress: withoutOthersSuffix(asText(props.main_address)),
    addressCount: asNumber(props.anz_adress) ?? (props.main_address ? 1 : 0),
    addresses: parseAddresses(props),
    grundflaeche: asNumber(props.flaeche),
    geschosseUnterirdisch: asNumber(props.ug_geschosse),
    gemarkungsnummer: asNumber(props.gemarkungsnummer),
    oeffentlich: asText(props.oeffentl) === "1",
    baudenkmal:
      props.baudenkmal === true || props.baudenkmal === "true"
        ? {
            nummer:
              asText(props.baudenkmalnummer) ?? asText(props.baudenkmal_nr),
            eintragung: asText(props.baudenkmal_eintragung),
            vid: asText(props.baudenkmal_vid),
          }
        : null,
  };
};

export const parseLink = (raw: string): string | undefined => {
  const s = raw.trim();
  if (s === "") return "";
  if (/\s/.test(s)) return undefined;
  const withScheme = /^[a-z][a-z\d+.-]*:/i.test(s) ? s : `https://${s}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return undefined;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
  const tld = url.hostname.split(".").slice(1).pop();
  if (!tld || !/^([a-z]{2,}|xn--[a-z\d-]+)$/i.test(tld)) return undefined;
  const bare = url.pathname === "/" && !url.search && !url.hash;
  return bare ? url.href.slice(0, -1) : url.href;
};

export const isLinkReachable = async (url: string, timeoutMs = 8000) => {
  const target =
    window.location.protocol === "https:" && url.startsWith("http:")
      ? `https:${url.slice(5)}`
      : url;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    await fetch(target, {
      method: "HEAD",
      mode: "no-cors",
      cache: "no-store",
      signal: controller.signal,
    });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
};

/**
 * MapLibre hands GeoJSON properties back with nested values serialised, so
 * the photo list arrives as a JSON string and nulls as "null". Normalises
 * the object in place.
 */
export const parseLeerstandProperties = (
  props: Record<string, unknown>
): LeerstandProperties => {
  // null values come back as the string "null" from the tile encoding
  for (const key of Object.keys(props)) {
    if (props[key] === "null" || props[key] === "undefined") props[key] = null;
  }
  if (typeof props.fotos === "string") {
    try {
      props.fotos = JSON.parse(props.fotos);
    } catch {
      props.fotos = [];
    }
  }
  if (!Array.isArray(props.fotos)) props.fotos = [];
  if (typeof props.flaeche === "string") {
    try {
      props.flaeche = JSON.parse(props.flaeche);
    } catch {
      props.flaeche = null;
    }
  }
  return props as unknown as LeerstandProperties;
};

const formatDate = (value: string | null | undefined) => {
  if (!value) return "";
  const d = new Date(value);
  return isNaN(d.getTime()) ? value : d.toLocaleDateString("de-DE");
};

const photoCaption = (photo: LeerstandPhoto) =>
  [...new Set([photo.artName, photo.beschreibung])].filter(Boolean).join(" · ");

/** info box control object for a stored Leerstand, see tzb createInfoBoxControlObject */
export const createLeerstandInfoBoxControlObject = (
  properties: LeerstandProperties,
  onBearbeiten: () => void
) => {
  const puretitle = properties.nutzungsart
    ? `Leerstand: ${properties.nutzungsart}`
    : `Leerstand ${properties.id}`;
  const flaecheName =
    properties.flaeche?.name?.toLowerCase() === "unbekannt"
      ? null
      : properties.flaeche?.name;
  const details = [
    properties.adresse,
    flaecheName ??
      (properties.flaechengroesse != null
        ? `${properties.flaechengroesse} m²`
        : null),
    properties.geschosse != null ? `${properties.geschosse} Geschosse` : null,
    properties.zus_adressangabe,
  ].filter(Boolean);
  const fotos = properties.fotos.map((f) => f.link);
  const link = parseLink(properties.link ?? "");

  const status =
    STATUS_STYLE[leerstandStatus(properties.nachnutzung_anlass_key)];

  return {
    headerColor: status.fill,
    header: status.label,
    puretitle,
    title: '<html><h3 class="ls-infobox-title">' + puretitle + "</h3></html>",
    subtitle: details.join(", "),
    additionalInfo: `erfasst von ${properties.erfasser ?? "?"} am ${formatDate(
      properties.erfassungsdatum
    )}`,
    modal: true,
    foto: fotos[0],
    fotos: fotos.length > 0 ? fotos : undefined,
    fotoCaptions:
      fotos.length > 0 ? properties.fotos.map(photoCaption) : undefined,
    leerstandActions: { link, onEdit: onBearbeiten },
  };
};

/**
 * info box control object for a tapped ALKIS building. Same layout as the
 * ALKIS info box of the geoportal: header = Gebäudetyp, title = Adresse,
 * body = Funktion and Grundfläche. `modal: true` adds the info button that
 * opens the building datasheet (BuildingModal); the plus link opens the
 * capture dialog.
 */
const formatDateTime = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString("de-DE")} ${d.toLocaleTimeString("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
};

export const createDraftInfoBoxControlObject = (
  meta: DraftMeta,
  onResume: () => void,
  onDiscard: () => void
) => {
  const puretitle =
    meta.kind === "edit"
      ? "Entwurf: Änderungen an Leerstand"
      : "Entwurf: neuer Leerstand";
  const details = [
    meta.adresse,
    `${meta.photoCount} ${meta.photoCount === 1 ? "Foto" : "Fotos"}`,
    meta.missingCount > 0
      ? `${meta.missingCount} ${
          meta.missingCount === 1 ? "Angabe fehlt" : "Angaben fehlen"
        }`
      : "vollständig",
  ].filter(Boolean);
  return {
    headerColor: DRAFT_STYLE.fill,
    header: DRAFT_STYLE.label,
    puretitle,
    title: '<html><h3 class="ls-infobox-title">' + puretitle + "</h3></html>",
    subtitle: details.join(", "),
    additionalInfo: `Zuletzt geändert am ${formatDateTime(meta.savedAt)}`,
    modal: false,
    leerstandActions: {
      onEdit: onResume,
      editTooltip: "Entwurf fortsetzen",
      onDiscard,
    },
  };
};

export const createBuildingInfoBoxControlObject = (
  building: BuildingInfo,
  onErfassen: () => void
) => {
  const puretitle = building.mainAddress ?? "Gebäude ohne Adresse";
  const lines = [
    `Funktion: ${building.funktion ?? "-"}`,
    building.grundflaeche != null
      ? `Grundfläche: ${building.grundflaeche} m²`
      : null,
  ].filter(Boolean);

  return {
    header: building.typ ?? "Gebäude",
    puretitle,
    title: "<html><h3>" + puretitle + "</h3></html>",
    subtitle: lines.join("\n"),
    modal: true,
    genericLinks: [
      {
        action: onErfassen,
        tooltip: "Leerstand in diesem Gebäude erfassen",
        iconname: "plus-square",
      },
    ],
  };
};

const nearestAddressLine = (nearest: NearestAddress) => {
  if (nearest === "loading") return "Nächste Adresse wird ermittelt …";
  if (nearest === "none") return "Keine Adresse in der Nähe gefunden";
  if (nearest === "failed")
    return "Nächste Adresse konnte nicht ermittelt werden";
  return `Nächste Adresse: ${`${nearest.street} ${nearest.number}`.trim()}, ${Math.round(
    nearest.distance
  )} m entfernt`;
};

/**
 * info box control object for a tap on open ground. No datasheet behind it,
 * so no `modal`; the plus link opens the capture dialog without a building.
 */
export const createFreePointInfoBoxControlObject = (
  nearest: NearestAddress,
  onErfassen: () => void
) => {
  const puretitle = "Kein ALKIS-Gebäude an dieser Stelle";

  return {
    headerColor: "#8a4708",
    header: "Freier Punkt",
    puretitle,
    title: "<html><h3>" + puretitle + "</h3></html>",
    subtitle: nearestAddressLine(nearest),
    genericLinks: [
      {
        action: onErfassen,
        tooltip: "Leerstand an diesem Punkt erfassen",
        iconname: "plus-square",
      },
    ],
  };
};
