"use client";

import { useRef, useState } from "react";

import { SelectField } from "@/components/ui/SelectField";
import { BUSINESS_TYPES } from "@/lib/onboarding";

const OTHER = "other";
const OPTIONS = [...BUSINESS_TYPES.map((type) => ({ value: type, label: type })), { value: OTHER, label: "Other" }];

/**
 * The kind of business: one from the list, or Other and a box to type it in. `value` is the
 * type itself either way, so a saved type that isn't listed comes back as Other with its text.
 */
export function BusinessTypeField({
  value,
  onChange,
  id,
  labelledBy,
  describedBy,
  size = "sm",
  selectClassName,
  inputClassName,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  labelledBy: string;
  describedBy?: string;
  size?: "sm" | "lg";
  selectClassName: string;
  inputClassName: string;
  disabled?: boolean;
}) {
  const box = useRef<HTMLInputElement>(null);
  const [pickedOther, setPickedOther] = useState(false);
  const listed = BUSINESS_TYPES.find((type) => type.toLowerCase() === value.trim().toLowerCase());
  const other = pickedOther || (value.trim() !== "" && !listed);

  return (
    <div className={size === "lg" ? "space-y-3" : "space-y-2"}>
      <SelectField
        id={id}
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        size={size}
        value={other ? OTHER : (listed ?? "")}
        options={OPTIONS}
        placeholder="Pick one"
        disabled={disabled}
        className={selectClassName}
        onChange={(choice) => {
          if (choice === OTHER) {
            setPickedOther(true);
            // A listed type isn't theirs; text they typed under Other before stays.
            if (listed) onChange("");
            requestAnimationFrame(() => box.current?.focus());
          } else {
            setPickedOther(false);
            onChange(choice);
          }
        }}
      />
      {other ? (
        <input
          ref={box}
          type="text"
          aria-label="Your type of business"
          maxLength={80}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Type your business, like Gym or Salon"
          disabled={disabled}
          className={inputClassName}
        />
      ) : null}
    </div>
  );
}
