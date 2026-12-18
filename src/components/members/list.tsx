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
      <CardContent>
        <div className="flex flex-row items-center justify-between gap-2 md:gap-4">
          {leadingContent}

          {mainContent && <div className="flex-1 min-w-0">{mainContent}</div>}

          {endContent}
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
