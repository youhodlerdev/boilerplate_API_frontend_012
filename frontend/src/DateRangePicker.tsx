import { Close, Content, Portal, Root, Trigger } from "@radix-ui/react-popover";
import { ArrowRight, CalendarDays, X } from "lucide-react";
import { useSyncExternalStore } from "react";
import { DayPicker } from "react-day-picker";
import { enUS, es } from "react-day-picker/locale";
import { useTranslation } from "react-i18next";
import "./date-range-picker.css";
import { describeDateRange } from "./historyDates";
import { Button } from "./ui/button";

const compactCalendar = "(max-width: 600px)";

function subscribeToViewport(onChange: () => void) {
  const viewport = window.matchMedia(compactCalendar);
  viewport.addEventListener("change", onChange);
  return () => viewport.removeEventListener("change", onChange);
}

function calendarMonths() {
  return window.matchMedia(compactCalendar).matches ? 1 : 2;
}

function localDay(date?: Date) {
  if (!date) return "";
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0")).join("-");
}

export default function DateRangePicker({ id, start, end, onChange }: {
  id: string;
  start: string;
  end: string;
  onChange: (start: string, end: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const numberOfMonths = useSyncExternalStore(subscribeToViewport, calendarMonths);
  const spanish = i18n.resolvedLanguage === "es";
  const { from, to, dateFormat, label } = describeDateRange(start, end, i18n.resolvedLanguage ?? "en", t);

  return (
    <Root>
      <Trigger id={id} className="date-range-trigger" type="button" title={label}>
        <CalendarDays size={16} aria-hidden="true" />
        <span>{label}</span>
      </Trigger>
      <Portal>
        <Content className="date-range-popup" align="start" sideOffset={7} collisionPadding={12}
          aria-label={t("Choose date range")}>
          <div className="date-range-summary" aria-live="polite">
            <span>
              {t("From date")} <strong>{from ? dateFormat.format(from) : "—"}</strong>
              {from && <button type="button" aria-label={t("Clear start date")} onClick={() => onChange("", end)}>
                <X size={14} aria-hidden="true" />
              </button>}
            </span>
            <ArrowRight size={16} aria-hidden="true" />
            <span>
              {t("To date")} <strong>{to ? dateFormat.format(to) : "—"}</strong>
              {to && <button type="button" aria-label={t("Clear end date")} onClick={() => onChange(start, "")}>
                <X size={14} aria-hidden="true" />
              </button>}
            </span>
          </div>
          <DayPicker mode="range" numberOfMonths={numberOfMonths} defaultMonth={from ?? to}
            selected={from ? { from, to } : to ? { from: to, to } : undefined}
            locale={spanish ? es : enUS} resetOnSelect
            onSelect={(range) => onChange(localDay(range?.from), localDay(range?.to))} />
          <div className="date-range-actions">
            <Button variant="text" type="button" disabled={!from && !to}
              onClick={() => onChange("", "")}>{t("Clear dates")}</Button>
            <Close asChild><Button type="button" className="min-h-[34px] px-[14px] py-[5px]">{t("Done")}</Button></Close>
          </div>
        </Content>
      </Portal>
    </Root>
  );
}
