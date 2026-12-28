"use client";

import { useEffect, useRef } from "react";
import { isDate } from "@/app/raspored-trenera/schedule";

function displayDate(iso: string) {
  return isDate(iso) ? iso.split("-").reverse().join(".") : "";
}

function parseDate(value: string) {
  const match = /^(\d{1,2})\s*\.\s*(\d{1,2})\s*\.\s*(\d{4})\.?$/.exec(value.trim());
  if (!match) return "";
  const [, day, month, year] = match;
  const iso = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  return isDate(iso) ? iso : "";
}

function validationMessage(value: string, iso: string, min?: string, max?: string) {
  if (value && !iso) return "Unesite valjani datum u formatu DD.MM.GGGG.";
  if (iso && min && iso < min) return `Najraniji datum je ${displayDate(min)}.`;
  if (iso && max && iso > max) return `Najkasniji datum je ${displayDate(max)}.`;
  return "";
}

type Props = {
  id?: string;
  calendarLabel?: string;
  name?: string;
  className?: string;
  required?: boolean;
  min?: string;
  max?: string;
  defaultValue?: string;
  value?: string;
  onDateChange?: (value: string) => void;
};

export function EuropeanDateInput({ id, calendarLabel, name, className, required, min, max, defaultValue = "", value, onDateChange }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const submitted = useRef<HTMLInputElement>(null);
  const calendar = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const field = input.current;
    if (!field) return;
    const iso = parseDate(field.value);
    const message = validationMessage(field.value, iso, min, max);
    if (value !== undefined && (message ? "" : iso) !== value) {
      field.value = displayDate(value);
      field.setCustomValidity(validationMessage(field.value, value, min, max));
      if (submitted.current) submitted.current.value = value;
    } else {
      field.setCustomValidity(message);
    }
  }, [value, min, max]);

  function updateDate(field: HTMLInputElement) {
    const iso = parseDate(field.value);
    const message = validationMessage(field.value, iso, min, max);
    field.setCustomValidity(message);
    if (submitted.current) submitted.current.value = message ? "" : iso;
    if (calendar.current) calendar.current.value = message ? "" : iso;
    onDateChange?.(message ? "" : iso);
  }

  return (
    <span className={calendarLabel ? "flex items-stretch gap-2" : "contents"}>
      <input id={id} ref={input} className={className} type="text" required={required}
        placeholder="DD.MM.GGGG" defaultValue={displayDate(value ?? defaultValue)}
        onChange={(event) => updateDate(event.currentTarget)}
      />
      {name && <input ref={submitted} type="text" hidden readOnly name={name} defaultValue={value ?? defaultValue} />}
      {calendarLabel && (
        <span className="relative grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg border border-slate-300 text-lg focus-within:ring-2 focus-within:ring-blue-500 dark:border-slate-600">
          <span aria-hidden="true">🗓</span>
          <input ref={calendar} type="date" aria-label={calendarLabel} min={min} max={max} defaultValue={value ?? defaultValue}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full"
            onChange={(event) => {
              if (!input.current) return;
              input.current.value = displayDate(event.currentTarget.value);
              updateDate(input.current);
            }} />
        </span>
      )}
    </span>
  );
}
