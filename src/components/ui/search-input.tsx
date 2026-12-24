"use client";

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

export type SearchInputState = {
  syncedQuery: string;
  draft: string;
  isDirty: boolean;
  pendingPublished: string[];
};

export function createSearchInputState(query: string): SearchInputState {
  return {
    syncedQuery: query,
    draft: query,
    isDirty: false,
    pendingPublished: [],
  };
}

export function reconcileExternalQuery(
  state: SearchInputState,
  nextQuery: string,
): SearchInputState {
  if (state.syncedQuery === nextQuery) return state;

  const ackIndex = state.pendingPublished.indexOf(nextQuery);
  if (ackIndex !== -1) {
    return {
      ...state,
      syncedQuery: nextQuery,
      pendingPublished: state.pendingPublished.slice(ackIndex + 1),
    };
  }

  return createSearchInputState(nextQuery);
}

export function applyLocalSearchInput(
  state: SearchInputState,
  nextDraft: string,
): SearchInputState {
  const latestCommitted = state.pendingPublished.at(-1) ?? state.syncedQuery;
  return {
    ...state,
    draft: nextDraft,
    isDirty: nextDraft !== latestCommitted,
  };
}

export function markSearchPublished(
  state: SearchInputState,
  published: string,
): SearchInputState {
  return {
    ...state,
    isDirty: state.draft !== published,
    pendingPublished: [...state.pendingPublished, published],
  };
}

export function clearSearchState(state: SearchInputState): {
  state: SearchInputState;
  shouldPublish: boolean;
} {
  const latestCommitted = state.pendingPublished.at(-1) ?? state.syncedQuery;
  const shouldPublish = latestCommitted !== "";
  return {
    shouldPublish,
    state: {
      ...state,
      draft: "",
      isDirty: false,
      pendingPublished: shouldPublish
        ? [...state.pendingPublished, ""]
        : state.pendingPublished,
    },
  };
}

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
  const [state, setState] = useState(() => createSearchInputState(query));

  if (state.syncedQuery !== query) {
    setState(reconcileExternalQuery(state, query));
  }

  const emitQuery = useEffectEvent((nextQuery: string) => {
    onQueryChange(nextQuery);
  });

  useEffect(() => {
    if (!state.isDirty) return;
    const valueToPublish = state.draft;
    const timer = setTimeout(() => {
      emitQuery(valueToPublish);
      setState((prev) => markSearchPublished(prev, valueToPublish));
    }, 250);
    return () => clearTimeout(timer);
  }, [state.draft, state.isDirty]);

  const hasText = state.draft.length > 0;

  return (
    <InputGroup
      data-slot="search-input"
      data-size={size}
      className={cn(size === "sm" && "h-8", className)}
      {...rest}
    >
      <InputGroupAddon align="inline-start" className="py-0">
        {state.isDirty ? (
          <span className="shrink-0 opacity-50">
            <Spinner />
          </span>
        ) : (
          <Search className="shrink-0 opacity-50" />
        )}
      </InputGroupAddon>

      <InputGroupInput
        ref={inputRef}
        value={state.draft}
        onChange={(e) => {
          const nextValue = e.currentTarget.value;
          setState((prev) => applyLocalSearchInput(prev, nextValue));
        }}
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
              const { state: cleared, shouldPublish } = clearSearchState(state);
              setState(cleared);
              if (shouldPublish) onQueryChange("");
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
