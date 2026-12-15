import type { ReactNode } from "react";
import { DatePicker } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import type { Option } from "../types/form";

/** touch-sized form pieces of the capture wizard, styled by the ls-* classes in styles.css */

export const Label = ({
  children,
  required,
  htmlFor,
}: {
  children: ReactNode;
  required?: boolean;
  htmlFor?: string;
}) => (
  <label className="ls-lbl" htmlFor={htmlFor}>
    {children} {required && <span className="ls-req">Pflicht</span>}
  </label>
);

export const Field = ({
  children,
  full,
}: {
  children: ReactNode;
  full?: boolean;
}) => (
  <div className={"ls-field" + (full ? " ls-field-full" : "")}>{children}</div>
);

export const Chips = <T extends string | number>({
  options,
  value,
  onChange,
  grid,
  seg,
}: {
  options: Option<T>[];
  value?: T;
  onChange: (value: T) => void;
  grid?: boolean;
  seg?: boolean;
}) => (
  <div
    className={
      "ls-chips" + (grid ? " ls-chips-grid" : "") + (seg ? " ls-chips-seg" : "")
    }
  >
    {options.map((o) => (
      <button
        key={o.value}
        type="button"
        className="ls-chip"
        aria-pressed={o.value === value}
        onClick={() => onChange(o.value)}
      >
        {o.label}
      </button>
    ))}
  </div>
);

export const OptionList = <T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: Option<T>[];
  value?: T;
  onChange: (value: T) => void;
}) => (
  <div className="ls-opts">
    {options.map((o) => (
      <button
        key={o.value}
        type="button"
        className="ls-opt"
        aria-pressed={o.value === value}
        onClick={() => onChange(o.value)}
      >
        {o.label}
      </button>
    ))}
  </div>
);

const TextInput = ({
  id,
  value,
  onChange,
  area,
  short,
  placeholder,
  inputMode,
}: TextProps) =>
  area ? (
    <textarea
      id={id}
      className="ls-inp"
      rows={3}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ) : (
    <input
      id={id}
      className={"ls-inp" + (short ? " ls-inp-short" : "")}
      inputMode={inputMode}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );

interface TextProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  area?: boolean;
  short?: boolean;
  placeholder?: string;
  inputMode?: "decimal";
}

/** labelled text input or textarea; optional fields get the "optional" placeholder */
export const TextField = ({
  label,
  required,
  full,
  children,
  placeholder = required ? undefined : "optional",
  ...input
}: TextProps & {
  label: ReactNode;
  required?: boolean;
  full?: boolean;
  children?: ReactNode;
}) => (
  <Field full={full}>
    <Label htmlFor={input.id} required={required}>
      {label}
    </Label>
    <TextInput {...input} placeholder={placeholder} />
    {children}
  </Field>
);

/** required text that appears below a choice, e.g. a reason for "ja" */
export const CondText = ({
  label,
  ...input
}: TextProps & { label: string }) => (
  <div className="ls-cond">
    <label className="ls-cond-title ls-cond-label" htmlFor={input.id}>
      {label} <span className="ls-req">Pflicht</span>
    </label>
    <TextInput {...input} />
  </div>
);

const MONTH_FORMATS = ["MM/YYYY", "M/YYYY", "MM.YYYY", "M.YYYY", "MMYYYY"];

/** mode chips plus a month picker when the mode is "monat" */
export const DatumField = <M extends string>({
  label,
  options,
  modus,
  monat,
  onModus,
  onMonat,
  noFuture,
}: {
  label: string;
  options: Option<M>[];
  modus?: M;
  monat?: Dayjs;
  onModus: (modus: M) => void;
  onMonat: (monat: Dayjs | undefined) => void;
  noFuture?: boolean;
}) => (
  <Field>
    <Label required>{label}</Label>
    <Chips seg options={options} value={modus} onChange={onModus} />
    {modus === "monat" && (
      <div className="ls-cond ls-cond-month">
        <div className="ls-cond-title">Monat und Jahr</div>
        <DatePicker
          className="ls-month"
          picker="month"
          format={MONTH_FORMATS}
          placeholder="MM/JJJJ"
          disabledDate={
            noFuture ? (d) => d.isAfter(dayjs(), "month") : undefined
          }
          value={monat}
          onChange={(value) => onMonat(value ?? undefined)}
        />
      </div>
    )}
  </Field>
);
