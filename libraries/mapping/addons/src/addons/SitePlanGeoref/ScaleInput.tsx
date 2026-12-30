import { InputNumber, Segmented } from "antd";

const COMMON_SCALES = [200, 250, 500, 1000];

type ScaleInputProps = {
  value: number;
  disabled?: boolean;
  onChange: (scale: number) => void;
};

/** the scale printed on a plan: the usual ones to click, any other to type */
export const ScaleInput = ({ value, disabled, onChange }: ScaleInputProps) => (
  <div className="flex flex-wrap items-center gap-2">
    <Segmented
      // the app's own margin for labels makes it too tall
      className="[&_label]:mb-0"
      disabled={disabled}
      // lights up none when the plan lies at another scale
      value={value}
      options={COMMON_SCALES.map((scale) => ({
        value: scale,
        label: `1:${scale}`,
      }))}
      onChange={onChange}
    />
    <InputNumber
      aria-label="Eigener Maßstab"
      className="w-[110px]"
      prefix="1:"
      disabled={disabled}
      min={50}
      max={10000}
      precision={0}
      value={value}
      onChange={(next) => {
        if (next) {
          onChange(next);
        }
      }}
    />
  </div>
);
