import { cn } from "@/lib/utils";
import { FieldGroup, FieldSeparator } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";

function FormFieldRow({ labelWidth = "w-20" }: { labelWidth?: string }) {
  return (
    <div>
      <Skeleton className={cn(labelWidth, "h-4 mb-2")} />
      <Skeleton className="w-full h-9" />
    </div>
  );
}

export function TermFormSkeleton() {
  return (
    <FieldGroup>
      <FormFieldRow labelWidth="w-16" />

      <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
        <FormFieldRow labelWidth="w-20" />
        <FormFieldRow labelWidth="w-24" />
      </div>

      <FieldSeparator />

      <FormFieldRow labelWidth="w-14" />

      <div>
        <Skeleton className="w-24 h-4 mb-2" />
        <Skeleton className="w-full h-24" />
      </div>
    </FieldGroup>
  );
}
