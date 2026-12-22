import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { cn } from "@/lib/utils";
import { Search, X } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "../ui/input-group";
import { Spinner } from "../ui/spinner";

export function SearchInput({
  query,
  onQueryChange,
  className,
  ...rest
}: React.ComponentProps<"div"> & {
  query: string;
  onQueryChange: (value: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [internalQuery, setInternalQuery] = useState(query);
  const [debouncedQuery, isDebouncing, setDebouncedInstantly] =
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
    setInternalQuery(query);
  }

  return (
    <InputGroup className={className} {...rest}>
      <InputGroupAddon align="inline-start">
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
        aria-label="Search members by name or email"
        placeholder="Search by name or email..."
      />

      <InputGroupAddon align="inline-end">
        <div
          aria-hidden={!query}
          inert={!query}
          className={cn(
            "transition-opacity",
            query ? "opacity-60" : "opacity-0 pointer-events-none",
          )}
        >
          <InputGroupButton
            variant="ghost"
            size="icon-sm"
            aria-label="Clear search"
            onClick={() => {
              // Reset both and keep focus in the search box once the button becomes inert.
              setDebouncedInstantly("");
              inputRef.current?.focus();
            }}
          >
            <X />
          </InputGroupButton>
        </div>
      </InputGroupAddon>
    </InputGroup>
  );
}
