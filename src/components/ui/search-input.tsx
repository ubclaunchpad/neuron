"use client";

import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { cn } from "@/lib/utils";
import { Search, X } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "./input-group";
import { Spinner } from "./spinner";

export function SearchInput({
  query,
  onQueryChange,
  size = "default",
  placeholder = "Search...",
  "aria-label": ariaLabel = "Search",
  className,
  ...rest
}: Omit<React.ComponentProps<"div">, "aria-label"> & {
  query: string;
  onQueryChange: (value: string) => void;
  size?: "default" | "sm";
  placeholder?: string;
  "aria-label"?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [internalQuery, setInternalQuery] = useState(query);
  const [debouncedQuery, rawIsDebouncing, setDebouncedInstantly] =
    useDebouncedValue(internalQuery, 250);

  // Publish only debounced changes; new parent props must not replay stale input.
  const publishQuery = useEffectEvent((nextQuery: string) => {
    if (query !== nextQuery) onQueryChange(nextQuery);
  });
  useEffect(() => {
    publishQuery(debouncedQuery);
  }, [debouncedQuery]);

  const [previousQuery, setPreviousQuery] = useState(query);
  if (previousQuery !== query) {
    setPreviousQuery(query);
    // Ignore async echoes of our own published debouncedQuery so keystrokes
    // typed while URL state settles are not overwritten.
    if (query !== debouncedQuery) {
      setInternalQuery(query);
    }
  }

  // Only show the debounce spinner when local edits differ from the synced URL query.
  const isDebouncing = rawIsDebouncing && internalQuery !== query;
  const hasText = internalQuery.length > 0;

  return (
    <InputGroup
      data-slot="search-input"
      data-size={size}
      className={cn(size === "sm" && "h-8", className)}
      {...rest}
    >
      <InputGroupAddon align="inline-start" className="py-0">
        {isDebouncing ? (
          <span className="shrink-0 opacity-50">
            <Spinner />
          </span>
        ) : (
          <Search className="shrink-0 opacity-50" />
        )}
      </InputGroupAddon>

      <InputGroupInput
        ref={inputRef}
        value={internalQuery}
        onChange={(e) => setInternalQuery(e.currentTarget.value)}
        aria-label={ariaLabel}
        placeholder={placeholder}
      />

      {hasText && (
        <InputGroupAddon align="inline-end" className="py-0 pr-1">
          <InputGroupButton
            variant="ghost"
            size="icon-xs"
            aria-label="Clear search"
            onClick={() => {
              // Reset both and keep focus in the search box.
              setInternalQuery("");
              setDebouncedInstantly("");
              inputRef.current?.focus();
            }}
          >
            <X />
          </InputGroupButton>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}
