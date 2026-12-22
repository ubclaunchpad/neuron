import type { JSX } from "react";
import { Card, CardContent } from "../ui/card";

export function ListItem({
  leadingContent,
  mainContent,
  endContent,
}: {
  leadingContent?: React.ReactNode;
  mainContent?: React.ReactNode;
  endContent?: React.ReactNode;
}) {
  return (
    <Card size="sm">
      <CardContent className="@container/member-row">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 @min-[28rem]/member-row:grid-cols-[auto_minmax(0,1fr)_auto]">
          {leadingContent}

          {mainContent && <div className="flex-1 min-w-0">{mainContent}</div>}

          {endContent && (
            <div className="col-span-2 flex flex-wrap items-center justify-end gap-2 @min-[28rem]/member-row:col-span-1">
              {endContent}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function ListBody<TItem>({
  items,
  children,
}: {
  items: TItem[];
  children: (value: TItem, index: number, array: TItem[]) => JSX.Element;
}) {
  return <div className="space-y-2">{items.map(children)}</div>;
}
