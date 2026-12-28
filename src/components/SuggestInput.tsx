"use client";

import { useState, type ChangeEvent, type KeyboardEvent, type Ref } from "react";

export type SuggestOption = { key: string; label: string };

interface Props {
  id: string;
  name?: string;
  /** Accessible name for the suggestion list. Usually the field label. */
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  options: SuggestOption[];
  onSelect: (option: SuggestOption) => void;
  inputRef?: Ref<HTMLInputElement>;
  describedBy?: string;
  invalid?: boolean;
  maxLength?: number;
  className?: string;
}

/**
 * Text input with a suggestion list (ARIA combobox pattern). Arrow keys move the
 * highlighted option, Enter selects it, Escape closes the list. The parent owns the
 * options and the value. Options are 44px tall for touch.
 */
export default function SuggestInput({
  id,
  name,
  label,
  value,
  onValueChange,
  options,
  onSelect,
  inputRef,
  describedBy,
  invalid,
  maxLength,
  className,
}: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const listId = `${id}-listbox`;
  const showList = open && options.length > 0;
  const activeIndex = showList && active < options.length ? active : -1;
  const activeId = activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined;

  function choose(option: SuggestOption) {
    onSelect(option);
    setOpen(false);
    setActive(-1);
  }

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    onValueChange(e.target.value);
    setOpen(true);
    setActive(-1);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    const count = options.length;
    if (e.key === "ArrowDown" && count > 0) {
      e.preventDefault();
      setOpen(true);
      setActive(activeIndex < 0 || activeIndex >= count - 1 ? 0 : activeIndex + 1);
    } else if (e.key === "ArrowUp" && count > 0) {
      e.preventDefault();
      setOpen(true);
      setActive(activeIndex <= 0 ? count - 1 : activeIndex - 1);
    } else if (e.key === "Enter" && activeIndex >= 0) {
      // Enter picks the highlighted option. It must not submit the form.
      e.preventDefault();
      choose(options[activeIndex]);
    } else if (e.key === "Escape" && showList) {
      e.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  }

  return (
    <div className="relative">
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="text"
        role="combobox"
        value={value}
        maxLength={maxLength}
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={activeId}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        onChange={handleChange}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          setActive(-1);
        }}
        onKeyDown={handleKeyDown}
        className={className}
      />
      <ul
        id={listId}
        role="listbox"
        aria-label={label}
        hidden={!showList}
        className="absolute left-0 right-0 z-20 mt-1 max-h-72 overflow-y-auto rounded-xl border border-border bg-card p-1 shadow-lg"
      >
        {showList &&
          options.map((option, i) => (
            <li
              key={option.key}
              id={`${id}-option-${i}`}
              role="option"
              aria-selected={i === activeIndex}
              // Keep focus in the input while the user taps or clicks an option.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(option)}
              className={`flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-sm text-text-primary ${
                i === activeIndex
                  ? "bg-side-card font-medium outline-2 -outline-offset-2 outline-accent outline-solid"
                  : "hover:bg-secondary"
              }`}
            >
              {option.label}
            </li>
          ))}
      </ul>
    </div>
  );
}
