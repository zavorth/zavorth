import React from 'react';

export interface MentionOption {
  readonly id: string;
  readonly handle: string;
  readonly label: string;
  readonly type: 'person' | 'agent';
}

export interface MentionAutocompleteProps {
  readonly options: readonly MentionOption[];
  readonly activeIndex: number;
  readonly onSelect: (option: MentionOption) => void;
}

export const MentionAutocomplete: React.FC<MentionAutocompleteProps> = ({
  options,
  activeIndex,
  onSelect,
}) => {
  if (options.length === 0) return null;

  return (
    <ul
      role="listbox"
      aria-label="Mention candidates"
      className="mb-1 max-h-48 overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-900 p-1 shadow-lg"
    >
      {options.map((option, index) => {
        const selected = index === activeIndex;
        return (
          <li
            key={`${option.type}:${option.id}`}
            role="option"
            aria-selected={selected}
            className={`flex cursor-pointer items-center justify-between rounded px-2 py-1 text-xs ${
              selected ? 'bg-zv-accent-solid text-zv-accent-contrast' : 'text-zinc-200 hover:bg-zinc-800'
            }`}
            onMouseDown={(event) => {
              event.preventDefault();
              onSelect(option);
            }}
          >
            <span>@{option.handle} — {option.label}</span>
            <span className="text-[10px] uppercase opacity-75">{option.type}</span>
          </li>
        );
      })}
    </ul>
  );
};
