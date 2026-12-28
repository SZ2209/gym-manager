"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { Member } from "./calendar";

function nameOf(member: Member) {
  return `${member.first_name} ${member.last_name}`;
}

function normalize(value: string) {
  return value.toLocaleLowerCase("hr").normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
}

export function MemberPicker({ members, initialMember, inputClass, onSelect }: {
  members: Member[];
  initialMember: Member | null | undefined;
  inputClass: string;
  onSelect?: (member: Member) => void;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const input = useRef<HTMLInputElement>(null);
  const activeOption = useRef<HTMLLIElement>(null);
  const [selected, setSelected] = useState(initialMember ?? null);
  const [value, setValue] = useState(initialMember ? nameOf(initialMember) : "");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const terms = selected ? [] : normalize(value).trim().split(/\s+/).filter(Boolean);
  const matches = members.filter((member) => {
    const fullName = normalize(nameOf(member));
    return terms.every((term) => fullName.includes(term));
  });
  const highlighted = open ? matches[activeIndex] : undefined;

  useEffect(() => {
    activeOption.current?.scrollIntoView({ block: "nearest" });
  }, [highlighted]);

  function close() {
    setOpen(false);
    setActiveIndex(-1);
  }

  function select(member: Member) {
    if (onSelect) {
      close();
      onSelect(member);
      return;
    }

    setSelected(member);
    setValue(nameOf(member));
    input.current?.setCustomValidity("");
    close();
  }

  return (
    <div className="relative space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">Član</label>
      {!onSelect && <input type="hidden" name="client_id" value={selected?.id ?? ""} />}
      <input
        ref={input}
        id={id}
        className={inputClass}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={highlighted ? `${id}-${highlighted.id}` : undefined}
        autoComplete="off"
        placeholder="Upišite ime ili prezime"
        required={!onSelect}
        value={value}
        onFocus={(event) => {
          if (selected) event.currentTarget.select();
          setOpen(true);
        }}
        onClick={() => setOpen(true)}
        onBlur={close}
        onChange={(event) => {
          const text = event.currentTarget.value;
          setValue(text);
          setSelected(null);
          setActiveIndex(-1);
          setOpen(true);
          event.currentTarget.setCustomValidity(!onSelect && text ? "Odaberite člana s padajućeg popisa." : "");
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && open) {
            event.preventDefault();
            event.stopPropagation();
            close();
          } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
            if (!matches.length) return;
            if (event.key === "ArrowDown") setActiveIndex(Math.min(activeIndex + 1, matches.length - 1));
            else setActiveIndex(activeIndex < 0 ? matches.length - 1 : Math.max(activeIndex - 1, 0));
          } else if (event.key === "Enter" && open) {
            event.preventDefault();
            if (highlighted) select(highlighted);
            else if (matches.length === 1) select(matches[0]);
          }
        }}
      />
      {open && (
        <div className="absolute inset-x-0 top-full z-20 max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-950">
          <ul id={listId} role="listbox" aria-label="Članovi">
            {matches.map((member) => {
              const active = member.id === highlighted?.id;
              return (
                <li key={member.id}
                  ref={active ? activeOption : undefined}
                  id={`${id}-${member.id}`}
                  role="option"
                  aria-selected={member.id === selected?.id}
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => select(member)}
                  className={`cursor-pointer px-3 py-2 text-sm hover:bg-blue-50 dark:hover:bg-blue-950 ${active ? "bg-blue-100 dark:bg-blue-900" : ""}`}>
                  {nameOf(member)}
                </li>
              );
            })}
          </ul>
          {matches.length === 0 && <p role="status" className="px-3 py-2 text-sm text-slate-600 dark:text-slate-300">Nema članova za prikaz.</p>}
        </div>
      )}
    </div>
  );
}
