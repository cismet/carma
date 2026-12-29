import type { FeatureInfoboxActions } from "@carma-appframeworks/portals";
import { InfoBoxActionButton } from "../components/InfoBoxActionButton";

export interface LeerstandActions {
  link?: string;
  onEdit: () => void;
  editTooltip?: string;
  onDiscard?: () => void;
}

interface LeerstandInfoFeature {
  properties?: { info?: { leerstandActions?: LeerstandActions } };
}

export const getLeerstandActionLinks = (
  feature: unknown,
  { zoomToFeature, openSecondaryInfo }: FeatureInfoboxActions
) => {
  const actions = (feature as LeerstandInfoFeature).properties?.info
    ?.leerstandActions;
  if (!actions) return undefined;
  return [
    <InfoBoxActionButton
      key="zoom"
      iconname="search-location"
      tooltip="Auf Leerstand zoomen"
      onClick={zoomToFeature}
    />,
    openSecondaryInfo && (
      <InfoBoxActionButton
        key="info"
        iconname="info"
        tooltip="Datenblatt anzeigen"
        onClick={openSecondaryInfo}
      />
    ),
    actions.link && (
      <InfoBoxActionButton
        key="open"
        iconname="external-link-square"
        tooltip="Link öffnen"
        href={actions.link}
        target="_blank"
      />
    ),
    <InfoBoxActionButton
      key="edit"
      iconname="edit"
      tooltip={actions.editTooltip ?? "Leerstand bearbeiten"}
      onClick={actions.onEdit}
    />,
    actions.onDiscard && (
      <InfoBoxActionButton
        key="discard"
        iconname="trash"
        tooltip="Entwurf verwerfen"
        onClick={actions.onDiscard}
      />
    ),
  ].filter((link): link is JSX.Element => !!link);
};
