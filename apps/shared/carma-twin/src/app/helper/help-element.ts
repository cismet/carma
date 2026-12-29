import { twin } from "../twin";
import type { CarmaTwinHelpElement } from "../../twin/types";

/** one control's entry of the help overlay, in the shape `useOverlayHelper` takes */
export const helpElement = (
  key: string
):
  | {
      primary: CarmaTwinHelpElement;
      secondary?: CarmaTwinHelpElement["secondary"];
    }
  | undefined => {
  const primary = Object.values(twin.texts.helpElements).find(
    (element) => element.key === key
  );
  return (
    primary && {
      primary,
      ...(primary.secondary && { secondary: primary.secondary }),
    }
  );
};
