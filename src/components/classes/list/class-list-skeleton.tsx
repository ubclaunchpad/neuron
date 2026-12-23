import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ClassCardGrid } from "./components/class-card-grid";

const ClassCardSkeleton = () => (
  <Card size="sm" className="w-full max-w-64.5">
    <CardContent>
      <div className="flex flex-col gap-2">
        <Skeleton className="w-full aspect-square rounded-md" />
        <div className="flex flex-col items-start mb-4">
          <Skeleton className="h-3 w-16 mb-1" />
          <Skeleton className="h-5 w-3/4 mb-1" />
          <Skeleton className="h-3 w-full mb-1" />
          <Skeleton className="h-3 w-4/5" />
        </div>
      </div>
    </CardContent>
  </Card>
);

export function ClassListSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-7 items-stretch">
        <div className="pt-4 pb-2 border-b border-border">
          <Skeleton className="w-40 h-7" />
        </div>
        <ClassCardGrid>
          {[1, 2, 3].map((i) => (
            <ClassCardSkeleton key={i} />
          ))}
        </ClassCardGrid>
        <div className="flex flex-col gap-3 scroll-mt-9 items-stretch px-5">
          <div className="pt-4 pb-2 border-b border-border">
            <Skeleton className="w-40 h-7" />
          </div>
          <ClassCardGrid>
            {[1, 2, 3].map((i) => (
              <ClassCardSkeleton key={i} />
            ))}
          </ClassCardGrid>
        </div>
      </section>
    </div>
  );
}
