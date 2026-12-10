import {
  InfoBoxFotoPreview,
  LightBoxDispatchContext,
} from "@carma-mapping/lightbox";

import { useContext, useState, useCallback, useEffect, useRef } from "react";
import { TopicMapContext } from "react-cismap/contexts/TopicMapContextProvider";

import { additionalInfoFactory } from "@carma-collab/wuppertal/geoportal";
import { genericSecondaryInfoFooterFactory } from "@carma-collab/wuppertal/commons";
import {
  getApplicationVersion,
  updateUrl,
  type VersionData,
} from "@carma-commons/utils";
import {
  InfoBox,
  utils,
  getActionLinksForFeature,
} from "@carma-appframeworks/portals";
import {
  fetchRouteOptions,
  displaySelectedRouteOnMap,
  positionToMotisPlace,
  InlineRouteOptions,
  type RouteOption,
} from "@carma-mapping/routing";
import { useLocate } from "@carma-mapping/contexts";
import { PanoramaLightBox } from "./PanoramaLightBox";
import { PanoramaPreview } from "./PanoramaPreview";

export interface FeatureInfoboxActions {
  zoomToFeature: () => void;
  /** set when the feature has a datasheet (`modal` in its control object) */
  openSecondaryInfo?: () => void;
}

interface InfoboxProps {
  selectedFeature: any;
  versionData: VersionData;
  bigMobileIconsInsteadOfCollapsing?: boolean;
  collapsible?: boolean;
  Modal?: React.ComponentType<any> | null;
  libreMap?: maplibregl.Map;
  /** replaces the default action links; returning undefined keeps them */
  getActionLinks?: (
    feature: unknown,
    actions: FeatureInfoboxActions
  ) => JSX.Element[] | undefined;
}

export const FeatureInfobox = ({
  selectedFeature,
  versionData,
  bigMobileIconsInsteadOfCollapsing = false,
  collapsible = true,
  Modal = additionalInfoFactory(
    (selectedFeature?.properties?.info || selectedFeature?.properties)?.modal
  ) as React.ComponentType<any> | null,
  libreMap,
  getActionLinks,
}: InfoboxProps) => {
  const infoBoxControlObject =
    selectedFeature?.properties?.info || selectedFeature?.properties;
  const [openModal, setOpenModal] = useState(false);
  const [openPanorama, setOpenPanorama] = useState(false);
  const [routeModalOpen, setRouteModalOpen] = useState(false);
  const [routeOptions, setRouteOptions] = useState<RouteOption[]>([]);
  const [routeLoading, setRouteLoading] = useState(false);
  const pendingDestinationRef = useRef<{ lat: number; lng: number } | null>(
    null
  );

  const { routedMapRef } = useContext<typeof TopicMapContext>(TopicMapContext);
  const lightBoxDispatchContext = useContext(LightBoxDispatchContext);
  const { currentPosition, activate: activateLocation } = useLocate();

  const fetchRoutesWithLocation = useCallback(
    async (
      from: { lat: number; lng: number },
      to: { lat: number; lng: number }
    ) => {
      try {
        const options = await fetchRouteOptions({ from, to });
        setRouteOptions(options);
      } catch (error) {
        console.error("Error fetching route options:", error);
      } finally {
        setRouteLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (currentPosition && pendingDestinationRef.current && routeLoading) {
      const fromLocation = positionToMotisPlace(currentPosition);
      if (fromLocation) {
        fetchRoutesWithLocation(fromLocation, pendingDestinationRef.current);
        pendingDestinationRef.current = null;
      }
    }
  }, [currentPosition, routeLoading, fetchRoutesWithLocation]);

  const handleRouteAction = useCallback(
    async (routeParams: { to: { lat: number; lng: number } }) => {
      if (routeModalOpen) {
        setRouteModalOpen(false);
        return;
      }

      setRouteModalOpen(true);
      setRouteLoading(true);
      setRouteOptions([]);

      const fromLocation = positionToMotisPlace(currentPosition);
      if (fromLocation) {
        fetchRoutesWithLocation(fromLocation, routeParams.to);
      } else {
        activateLocation();
        pendingDestinationRef.current = routeParams.to;
      }
    },
    [currentPosition, activateLocation, fetchRoutesWithLocation, routeModalOpen]
  );

  const handleSelectRoute = (route: RouteOption) => {
    if (libreMap) {
      displaySelectedRouteOnMap({
        mapInstance: libreMap,
        route,
      });
    }
    // setRouteModalOpen(false);
  };

  if (!selectedFeature) {
    return null;
  }

  const zoomToFeature = () => {
    utils.zoomToFeature({
      selectedFeature,
      leafletMap: routedMapRef?.leafletMap?.leafletElement,
      libreMap,
    });
  };
  const openSecondaryInfo = () => {
    setOpenModal(true);
  };

  const links =
    getActionLinks?.(selectedFeature, {
      zoomToFeature,
      openSecondaryInfo: infoBoxControlObject?.modal
        ? openSecondaryInfo
        : undefined,
    }) ??
    getActionLinksForFeature(selectedFeature, {
      displaySecondaryInfoAction: !!infoBoxControlObject?.modal,
      setVisibleStateOfSecondaryInfo: openSecondaryInfo,
      displayZoomToFeature: true,
      zoomToFeature,
      onRouteAction: handleRouteAction,
    });

  const truncateString = (text: string, num: number) => {
    if (text.length > num) {
      return text.slice(0, num) + "...";
    }
    return text;
  };

  const routeContent = routeModalOpen ? (
    <InlineRouteOptions
      onSelectRoute={handleSelectRoute}
      routes={routeOptions}
      loading={routeLoading}
    />
  ) : null;

  return (
    <>
      {" "}
      <InfoBox
        pixelwidth={350}
        currentFeature={selectedFeature}
        hideNavigator={true}
        {...infoBoxControlObject}
        headerColor={
          infoBoxControlObject.headerColor
            ? infoBoxControlObject.headerColor
            : "#0078a8"
        }
        title={
          infoBoxControlObject?.title?.includes("undefined")
            ? undefined
            : infoBoxControlObject?.title
        }
        subtitle={
          routeModalOpen ? routeContent : infoBoxControlObject?.subtitle
        }
        additionalInfo={
          routeModalOpen ? undefined : infoBoxControlObject?.additionalInfo
        }
        noCurrentFeatureTitle={
          "Auf die Karte klicken um Informationen abzurufen"
        }
        header={
          routeModalOpen ? (
            "Routenoptionen"
          ) : (
            <div
              className="w-full"
              style={{
                backgroundColor: infoBoxControlObject.headerColor
                  ? selectedFeature.properties.headerColor
                  : "#0078a8",
              }}
            >
              {infoBoxControlObject.header
                ? truncateString(infoBoxControlObject.header, 66)
                : "Informationen"}
            </div>
          )
        }
        noCurrentFeatureContent=""
        secondaryInfoBoxElements={[
          ...(infoBoxControlObject.panorama
            ? [
                <PanoramaPreview
                  key="infobox-panorama-preview"
                  src={infoBoxControlObject.panorama}
                  onExpand={() => setOpenPanorama(true)}
                />,
              ]
            : []),
          ...(infoBoxControlObject.foto || infoBoxControlObject.fotos
            ? [
                <InfoBoxFotoPreview
                  key="infobox-foto-preview"
                  currentFeature={selectedFeature}
                  getPhotoUrl={(feature) =>
                    feature?.properties?.info?.foto || feature?.properties?.foto
                  }
                  getPhotoSeriesArray={(feature) =>
                    feature?.properties?.info?.fotos ||
                    feature?.properties?.fotos
                  }
                  lightBoxDispatchContext={lightBoxDispatchContext}
                  urlManipulation={updateUrl}
                />,
              ]
            : []),
        ]}
        links={links}
        bigMobileIconsInsteadOfCollapsing={bigMobileIconsInsteadOfCollapsing}
        collapsible={collapsible}
      />
      {openModal && Modal && (
        <Modal
          setOpen={() => setOpenModal(false)}
          feature={{
            properties:
              infoBoxControlObject?.sourceProps || selectedFeature.properties,
            targetProperties: selectedFeature.targetProperties,
            carmaInfo: selectedFeature.carmaInfo,
          }}
          versionString={getApplicationVersion(versionData)}
          Footer={genericSecondaryInfoFooterFactory()}
        />
      )}
      {openPanorama && infoBoxControlObject.panorama && (
        <PanoramaLightBox
          src={infoBoxControlObject.panorama}
          title={infoBoxControlObject.title}
          onClose={() => setOpenPanorama(false)}
        />
      )}
    </>
  );
};
