import { useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faLayerGroup, faMap } from "@fortawesome/free-solid-svg-icons";

import type { BackgroundLayer, Layer } from "@carma-mapping/layers";

import { ICON_PREFIX } from "../../config/app.config";
import { iconColorMap, iconMap } from "./items";
import { FontAwesomeLikeIcon } from "@carma-mapping/components";

interface LayerIconProps {
  layer: Layer | BackgroundLayer;
  fallbackIcon?: string;
  isBaseLayer?: boolean;
  id?: string;
}

const LayerIcon = ({
  layer,
  fallbackIcon,
  isBaseLayer,
  id,
}: LayerIconProps) => {
  const icon = (layer.layerInfo?.icon as string) || layer.other?.icon;
  const [imgError, setImgError] = useState(!icon);

  const iconName =
    icon || layer.other?.path?.toLowerCase() + "/" + layer.other?.name;
  // an instance without an icon folder has no image to look for
  const iconUrl =
    ICON_PREFIX && iconName ? `${ICON_PREFIX}${iconName}.png` : undefined;

  useEffect(() => {
    if (iconUrl) {
      const img = new Image();
      img.onload = () => setImgError(false);
      img.onerror = () => setImgError(true);
      img.src = iconUrl;
    }
  }, [iconUrl]);

  return (
    <>
      {iconUrl && !imgError ? (
        <FontAwesomeLikeIcon
          src={iconUrl}
          alt="Layer Icon"
          className="text-base"
          id={id}
        />
      ) : (
        <FontAwesomeIcon
          icon={
            fallbackIcon
              ? iconMap[fallbackIcon]
              : isBaseLayer
              ? faLayerGroup
              : faMap
          }
          className="text-base"
          style={{ color: iconColorMap[fallbackIcon] }}
          id={id}
        />
      )}
    </>
  );
};

export default LayerIcon;
