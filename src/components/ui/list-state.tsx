import type * as React from "react";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyContent,
  EmptyTitle,
} from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

function ListStateWrapper({
  className,
  tone = "muted",
  ...props
}: React.ComponentProps<"div"> & { tone?: "default" | "muted" }) {
  return (
    <div
      data-slot="list-state"
      data-tone={tone}
      className={cn(
        "py-6 text-center text-sm",
        tone === "muted" ? "text-muted-foreground" : "text-foreground",
        className,
      )}
      {...props}
    />
  );
}

function ListEmptyState({
  query,
  title,
  description,
  children,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Empty>, "title"> & {
  query?: string;
  title?: React.ReactNode;
  description?: React.ReactNode;
}) {
  const content = children ?? description;

  return (
    <Empty
      data-slot="list-empty-state"
      size="sm"
      className={cn("py-6", className)}
      {...props}
    >
      <EmptyHeader>
        {title != null && <EmptyTitle>{title}</EmptyTitle>}
        <EmptyDescription>
          {content ?? (
            <>
              No results found
              {query ? (
                <>
                  {" "}
                  for <span className="font-medium">&quot;{query}&quot;</span>
                </>
              ) : null}
              .
            </>
          )}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

function ListLoadingState({
  className,
  children = "Loading...",
  ...props
}: React.ComponentProps<typeof ListStateWrapper>) {
  return (
    <ListStateWrapper
      data-slot="list-loading-state"
      role="status"
      aria-live="polite"
      tone="muted"
      className={cn("flex items-center justify-center gap-2", className)}
      {...props}
    >
      <Spinner aria-hidden="true" />
      <span>{children}</span>
    </ListStateWrapper>
  );
}

function ListErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <Empty size="sm" role="status">
      <EmptyHeader>
        <EmptyTitle>Couldn’t load results</EmptyTitle>
        <EmptyDescription>
          Check your connection and try again.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" onClick={onRetry}>
          Try again
        </Button>
      </EmptyContent>
    </Empty>
  );
}

export { ListEmptyState, ListLoadingState, ListStateWrapper, ListErrorState };
