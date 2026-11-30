import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Fuse from "fuse.js/basic";
import { Check, ChevronDown, Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import "./search-select.css";

const searchKey = (value: string) => value.normalize("NFD").replace(/\p{Mark}/gu, "").toLowerCase();

function exactRank(query: string, label: string, keywords: string) {
  if (label === query || keywords === query) return 0;
  if (label.startsWith(query) || keywords.startsWith(query)) return 1;
  if (`${label} ${keywords}`.includes(query)) return 2;
  return 3;
}

function positionPopup(trigger: HTMLButtonElement, popup: HTMLDivElement) {
  const gap = 7;
  const gutter = 8;
  const viewport = window.visualViewport;
  const left = (viewport?.offsetLeft ?? 0) + gutter;
  const top = (viewport?.offsetTop ?? 0) + gutter;
  const right = left + (viewport?.width ?? document.documentElement.clientWidth) - gutter * 2;
  const bottom = top + (viewport?.height ?? document.documentElement.clientHeight) - gutter * 2;
  const anchor = trigger.getBoundingClientRect();
  const alignRight = trigger.closest(".search-select--language") !== null;
  const width = Math.min(Math.max(anchor.width, alignRight ? 155 : 190), right - left);
  popup.style.width = `${width}px`;
  popup.style.left = `${Math.max(left, Math.min(alignRight ? anchor.right - width : anchor.left, right - width))}px`;

  const list = popup.querySelector("ul")!;
  const desiredHeight = popup.offsetHeight - list.offsetHeight + Math.min(list.scrollHeight, 220);
  const downFrom = Math.max(top, anchor.bottom) + gap;
  const upFrom = Math.min(bottom, anchor.top) - gap;
  const below = Math.max(0, bottom - downFrom);
  const above = Math.max(0, upFrom - top);
  const openAbove = below < desiredHeight && above > below;
  popup.style.maxHeight = `${openAbove ? above : below}px`;
  popup.style.top = `${openAbove ? upFrom - popup.offsetHeight : downFrom}px`;
}

/** A disabled option stays visible and searchable but cannot be chosen; `detail` should say why. */
export type SelectOption = {
  value: string; label: string; keywords?: string; detail?: string; icon?: ReactNode; disabled?: boolean;
};

export type SearchSelectProps = {
  options: SelectOption[];
  value: string;
  onSelect: (value: string) => void;
  label: string;
  placeholder: string;
  searchLabel?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  icon?: ReactNode;
  className?: string;
  includeValueInLabel?: boolean;
  labelledBy?: string;
  id?: string;
  name?: string;
  disabled?: boolean;
  required?: boolean;
  invalid?: boolean;
  describedBy?: string;
};

export function SearchSelect({
  options, value, onSelect, label, placeholder, searchLabel, searchPlaceholder,
  emptyMessage, icon, className, includeValueInLabel, labelledBy, id: triggerId, name,
  disabled, required, invalid, describedBy,
}: SearchSelectProps) {
  const { t } = useTranslation();
  const id = useId();
  const popupId = `${id}-popup`;
  const listId = `${id}-options`;
  const valueId = `${id}-value`;
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const activeOption = useRef<HTMLLIElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const selected = options.find((option) => option.value === value);
  const controlId = triggerId ?? id;
  const filter = searchKey(query.trim());
  const searchable = useMemo(() => options.map((option) => ({
    option,
    label: searchKey(option.label),
    keywords: searchKey(option.keywords ?? ""),
  })), [options]);
  const fuzzy = useMemo(() => new Fuse(searchable, {
    keys: ["label"],
    ignoreLocation: true,
    threshold: 0.34,
  }), [searchable]);
  const matches = useMemo(() => {
    if (!filter) return options;
    const direct = searchable.map(({ option, label, keywords }) => ({
      option,
      rank: exactRank(filter, label, keywords),
    })).filter(({ rank }) => rank < 3).sort((a, b) => a.rank - b.rank).map(({ option }) => option);
    if (filter.length < 3) return direct;
    const matched = new Set(direct);
    return [...direct, ...fuzzy.search(filter).map(({ item }) => item.option)
      .filter((option) => !matched.has(option))];
  }, [filter, fuzzy, options, searchable]);

  useLayoutEffect(() => {
    const control = trigger.current;
    const panel = popup.current;
    if (!open || !control || !panel) return;

    panel.showPopover?.();
    const place = () => positionPopup(control, panel);
    place();
    search.current?.focus({ preventScroll: true });

    const viewport = window.visualViewport;
    const observer = new ResizeObserver(place);
    observer.observe(control);
    observer.observe(panel);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    viewport?.addEventListener("resize", place);
    viewport?.addEventListener("scroll", place);
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      viewport?.removeEventListener("resize", place);
      viewport?.removeEventListener("scroll", place);
      document.removeEventListener("pointerdown", dismiss);
      panel.hidePopover?.();
    };
  }, [open]);

  useEffect(() => {
    const option = activeOption.current;
    const list = option?.parentElement;
    if (!open || !option || !list) return;
    const bounds = list.getBoundingClientRect();
    const item = option.getBoundingClientRect();
    if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
    else if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
  }, [open, active, query]);

  function show() {
    setQuery("");
    setActive(Math.max(0, options.findIndex((option) => option.value === value)));
    setOpen(true);
  }

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function select(option: SelectOption) {
    if (option.disabled) return;
    onSelect(option.value);
    close();
  }

  function handleSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (matches[active]) select(matches[active]);
    } else if (matches.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      const offset = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) => (index + offset + matches.length) % matches.length);
    }
  }

  return (
    <div className={`search-select${className ? ` ${className}` : ""}`} ref={root} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
        {name && (
          <input type="hidden" name={name} value={selected?.value ?? ""} required={required}
            data-validation-target={controlId} disabled={disabled} />
        )}
        <button
          ref={trigger}
          id={controlId}
          className="search-select-trigger"
          type="button"
          aria-labelledby={labelledBy && (includeValueInLabel ? `${labelledBy} ${valueId}` : labelledBy)}
          aria-label={labelledBy ? undefined : includeValueInLabel ? `${label} ${selected?.label ?? placeholder}` : label}
          aria-invalid={invalid || undefined}
          aria-describedby={[describedBy, selected?.detail && `${id}-detail`].filter(Boolean).join(" ") || undefined}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? popupId : undefined}
          disabled={disabled || !options.length}
          onClick={() => open ? close() : show()}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              show();
            }
          }}
        >
          {selected?.icon ?? icon}
          <span id={valueId}>{selected?.label ?? placeholder}</span>
          {selected?.detail && <small className="select-detail" id={`${id}-detail`}>{selected.detail}</small>}
          <ChevronDown size={16} aria-hidden="true" />
        </button>
        {open && (
          <div ref={popup} popover="manual" className="search-select-popup" id={popupId} role="dialog" aria-label={label}>
            <div className="search-select-search">
              <Search size={16} aria-hidden="true" />
              <input
                ref={search}
                type="text"
                role="combobox"
                aria-label={searchLabel ?? t("Search options")}
                aria-expanded="true"
                aria-autocomplete="list"
                aria-controls={listId}
                aria-activedescendant={matches[active] ? `${listId}-${active}` : undefined}
                placeholder={searchPlaceholder ?? t("Search options")}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActive(0);
                }}
                onKeyDown={handleSearchKey}
              />
            </div>
            <ul className="search-select-options" id={listId} role="listbox" aria-label={label}>
              {matches.map((option, index) => (
                <li
                  key={option.value}
                  id={`${listId}-${index}`}
                  ref={index === active ? activeOption : null}
                  className={index === active ? "is-active" : undefined}
                  role="option"
                  aria-disabled={option.disabled || undefined}
                  aria-label={option.detail ? option.label : undefined}
                  aria-description={option.detail}
                  aria-selected={option.value === value}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => select(option)}
                >
                  <span className="search-select-option-label">
                    {option.icon}
                    {option.label}
                  </span>
                  {option.detail && <small className="select-detail">{option.detail}</small>}
                  {option.value === value && <Check size={17} aria-hidden="true" />}
                </li>
              ))}
            </ul>
            {!matches.length && <p className="search-select-empty" role="status">{emptyMessage ?? t("No matches")}</p>}
          </div>
        )}
    </div>
  );
}
