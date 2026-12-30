import { Slider, type SliderSingleProps } from "antd";
import { useDispatch } from "react-redux";
import {
  changeBackground3dMainOpacity,
  changeBackground3dOpacity,
  changeBackgroundOpacity,
  changeBackgroundVisibility,
  changeOpacity,
  changePaleOpacity,
  setFocusMode,
} from "../../store/slices/mapping";
import { useContext } from "react";
import { TopicMapContext } from "react-cismap/contexts/TopicMapContextProvider";

interface OpacitySliderProps {
  isBackgroundLayer?: boolean;
  /**
   * maplibre 3D: drives the background's models, or the top slider scaling
   * base map and models, instead of the base map alone
   */
  background3d?: "models" | "main";
  isVisible?: boolean;
  opacity: number;
  id: string;
  disabled?: boolean;
}

const formatter: NonNullable<SliderSingleProps["tooltip"]>["formatter"] = (
  value
) => `${Math.round(100 - value * 100)}%`;

const OpacitySlider = ({
  isBackgroundLayer,
  background3d,
  opacity,
  isVisible,
  id,
  disabled,
}: OpacitySliderProps) => {
  const dispatch = useDispatch();
  const { routedMapRef } = useContext<typeof TopicMapContext>(TopicMapContext);

  return (
    <Slider
      min={0}
      max={1}
      tooltip={{ formatter: formatter }}
      onFocus={() => {
        routedMapRef?.leafletMap?.leafletElement.dragging.disable();
      }}
      step={0.05}
      disabled={!isVisible || disabled}
      onChange={(value) => {
        if (background3d === "models") {
          dispatch(changeBackground3dOpacity(value));
        } else if (background3d === "main") {
          dispatch(changeBackground3dMainOpacity(value));
        } else if (isBackgroundLayer) {
          dispatch(changeBackgroundOpacity({ opacity: value }));
          if (value !== 1) {
            dispatch(changePaleOpacity({ paleOpacityValue: value }));
            dispatch(setFocusMode(true));
          } else {
            dispatch(setFocusMode(false));
          }

          if (value !== 0) {
            dispatch(changeBackgroundVisibility(true));
          }
        } else {
          dispatch(changeOpacity({ id: id, opacity: value }));
        }
      }}
      className="w-full"
      value={opacity}
      onChangeComplete={() => {
        routedMapRef?.leafletMap?.leafletElement.dragging.enable();
      }}
    />
  );
};

export default OpacitySlider;
