import { useState } from "react";
import { Button, Space, Typography } from "antd";

import { BASEMAP_METROPOLRUHR_WMS_EXTRALIGHT } from "@carma-commons/resources";
import {
  buildHashLaunchModeParams,
  DEFAULT_HASH_LAUNCH_ALTITUDE_KEYS,
  DEFAULT_HASH_LAUNCH_LEGACY_FLAG_3D_KEY,
  getHashParams,
  HASH_LAUNCH_MODE,
  readHashLaunchMode,
} from "@carma-commons/utils";
import { getFromWGS84ToWebMercator } from "@carma-geo/proj";

/**
 * lost: the browser took the map's graphics context away while it ran;
 * unavailable: the browser gave the page no WebGL context at all.
 */
export type GraphicsProblem = "lost" | "unavailable";

interface LostGraphicsNoticeProps {
  problem: GraphicsProblem;
  version: string;
  /** switches to the full error page with stack and problem report */
  onShowReport: () => void;
}

type Wgs84Pair = Parameters<typeof getFromWGS84ToWebMercator>[0];

const STILL_MAP_SERVICE = BASEMAP_METROPOLRUHR_WMS_EXTRALIGHT;
const EARTH_CIRCUMFERENCE_METERS = 2 * Math.PI * 6378137;
/** WMS servers refuse very large pictures; the browser scales it up */
const MAX_PICTURE_SIDE = 2048;

const isThreeDimensionalView = (): boolean =>
  readHashLaunchMode(getHashParams()) === HASH_LAUNCH_MODE.THREE_D;

/**
 * A still picture of the place the map showed, as an ordinary image from the
 * RVR city map service: it needs no graphics context, so it still loads when
 * the map cannot draw. Top-down, also for a tilted 3D view. null when the
 * address holds no position.
 */
const stillMapPictureUrl = (): string | null => {
  const params = getHashParams();
  const lat = Number(params["lat"]);
  const lng = Number(params["lng"]);
  const zoom = Number(params["zoom"]);
  if (![lat, lng, zoom].every(Number.isFinite)) {
    return null;
  }
  const [x, y] = getFromWGS84ToWebMercator([lng, lat] as unknown as Wgs84Pair);
  // the map's zoom counts 512 px tiles; this is mercator metres per CSS pixel
  const resolution = EARTH_CIRCUMFERENCE_METERS / (512 * 2 ** zoom);
  const { innerWidth: width, innerHeight: height } = window;
  const halfWidth = (width / 2) * resolution;
  const halfHeight = (height / 2) * resolution;
  const scale = Math.min(1, MAX_PICTURE_SIDE / Math.max(width, height));
  const query = new URLSearchParams({
    SERVICE: "WMS",
    VERSION: "1.1.1",
    REQUEST: "GetMap",
    LAYERS: STILL_MAP_SERVICE.layers,
    STYLES: "",
    SRS: "EPSG:3857",
    BBOX: [x - halfWidth, y - halfHeight, x + halfWidth, y + halfHeight].join(
      ","
    ),
    WIDTH: String(Math.round(width * scale)),
    HEIGHT: String(Math.round(height * scale)),
    FORMAT: "image/png",
  });
  return `${STILL_MAP_SERVICE.url}?${query.toString()}`;
};

/**
 * Reloads the same place as a 2D map: the 3D markers (`3d`, `is3d`, the
 * camera height) leave the address and `2d` comes in. lat/lng/zoom and
 * everything else in the address stay, so the view and the layers come back.
 */
const reloadAsTwoDimensionalMap = (): void => {
  const [route, query = ""] = window.location.hash.replace(/^#/, "").split("?");
  const params = new URLSearchParams(query);
  [
    DEFAULT_HASH_LAUNCH_LEGACY_FLAG_3D_KEY,
    ...DEFAULT_HASH_LAUNCH_ALTITUDE_KEYS,
  ].forEach((key) => params.delete(key));
  Object.entries(buildHashLaunchModeParams(HASH_LAUNCH_MODE.TWO_D)).forEach(
    ([key, value]) =>
      value === undefined ? params.delete(key) : params.set(key, value)
  );
  // a flag is written bare (`2d`, not `2d=`), as the app writes its own
  const nextQuery = [...params]
    .map(([key, value]) =>
      value === ""
        ? encodeURIComponent(key)
        : `${encodeURIComponent(key)}=${encodeURIComponent(value)}`
    )
    .join("&");
  window.history.replaceState(null, "", `#${route}?${nextQuery}`);
  window.location.reload();
};

/**
 * Shown instead of the error page when the browser took the map's graphics
 * context away. Nothing in the app is broken then, so a problem report helps
 * nobody; a reload gets a fresh context and the URL keeps the view. From 3D
 * it also offers the 2D map, which needs far less graphics memory than the
 * mesh and the 3D tiles. Behind it a dimmed still picture of the same place,
 * plain grey when that picture does not load.
 *
 * Also shown when the browser gives the page no WebGL at all. Then the 2D map
 * cannot draw either, so the notice lists what usually brings WebGL back.
 */
const LostGraphicsNotice = ({
  problem,
  version,
  onShowReport,
}: LostGraphicsNoticeProps) => {
  const [offerTwoDimensionalMap] = useState(
    () => problem === "lost" && isThreeDimensionalView()
  );
  const [pictureUrl] = useState(stillMapPictureUrl);
  const [pictureFailed, setPictureFailed] = useState(false);

  return (
    <div className="relative flex items-center justify-center w-full min-h-screen p-6 overflow-hidden bg-gray-100">
      {pictureUrl && !pictureFailed && (
        <img
          src={pictureUrl}
          alt=""
          aria-hidden
          className="absolute inset-0 object-cover w-full h-full opacity-70"
          onError={() => setPictureFailed(true)}
        />
      )}
      <div className="relative max-w-lg p-8 rounded-lg shadow-xl bg-white/95">
        {problem === "unavailable" ? (
          <>
            <Typography.Title level={3} className="!mt-0">
              Ihr Browser kann die Karte gerade nicht darstellen
            </Typography.Title>
            <Typography.Paragraph>
              Die Karte im Geoportal braucht WebGL, also den Zugriff des
              Browsers auf die Grafikkarte. Dieser Zugriff ist im Moment nicht
              möglich.
            </Typography.Paragraph>
            <Typography.Paragraph className="!mb-1">
              Das hilft meistens:
            </Typography.Paragraph>
            <ul className="pl-5 mb-4 list-disc">
              <li>Seite neu laden</li>
              <li>
                Hardwarebeschleunigung einschalten: Chrome: Einstellungen ›
                System; Edge: Einstellungen › System und Leistung; Firefox:
                Einstellungen › Allgemein › Leistung
              </li>
              <li>Browser neu starten oder einen anderen Browser versuchen</li>
            </ul>
            <Typography.Paragraph>
              Auf Dienstrechnern, in virtuellen Maschinen oder bei Fernzugriff
              ist die Grafikkarte oft gesperrt. Dann kann Ihre IT-Abteilung
              helfen.
            </Typography.Paragraph>
          </>
        ) : (
          <>
            <Typography.Title level={3} className="!mt-0">
              Die Karte kann nicht mehr gezeichnet werden
            </Typography.Title>
            <Typography.Paragraph>
              Der Browser hat der Karte den Zugriff auf die Grafikkarte
              entzogen. Das passiert meist, wenn der Grafikspeicher knapp wird,
              etwa weil viele Tabs mit Karten oder 3D-Ansichten offen sind.
            </Typography.Paragraph>
            <Typography.Paragraph>
              {offerTwoDimensionalMap
                ? "Laden Sie die Seite neu oder wechseln Sie zur 2D-Karte, die viel weniger Grafikspeicher braucht. Der Kartenausschnitt bleibt in beiden Fällen erhalten."
                : "Laden Sie die Seite neu, der Kartenausschnitt bleibt dabei erhalten."}{" "}
              Hilft das nicht, schließen Sie andere Tabs mit Karten oder
              starten Sie den Browser neu.
            </Typography.Paragraph>
          </>
        )}
        <Space size="middle" wrap>
          <Button
            type="primary"
            size="large"
            onClick={() => window.location.reload()}
          >
            Seite neu laden
          </Button>
          {offerTwoDimensionalMap && (
            <Button size="large" onClick={reloadAsTwoDimensionalMap}>
              2D-Karte öffnen
            </Button>
          )}
          <Button type="link" onClick={onShowReport}>
            Fehlerbericht anzeigen
          </Button>
        </Space>
      </div>
      <div className="absolute bottom-0 right-0 m-1 text-[9px] text-gray-500">
        {version}
      </div>
    </div>
  );
};

export default LostGraphicsNotice;
