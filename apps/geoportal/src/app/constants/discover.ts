import type { DiscoverProps, LayerCatalogConfig } from "@carma-mapping/layers";

import { twin } from "../twin";

export const apiUrl = twin.services.apiUrl;

export const layerCatalogConfig: LayerCatalogConfig = {
  ...twin.catalog.config,
  openDataLinkText: twin.texts.openDataLink,
};

/** undefined for an instance without discover maps */
export const discoverProps: DiscoverProps | undefined =
  layerCatalogConfig.discoverProps;
