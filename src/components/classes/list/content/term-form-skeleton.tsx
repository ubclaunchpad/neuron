import { FieldGroup, FieldSeparator } from "@/components/ui/field";
import { FormFieldSkeleton, Skeleton } from "@/components/ui/skeleton";

export function TermFormSkeleton() {
  return (
    <FieldGroup>
      <FormFieldSkeleton labelWidth="sm" />

      <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
        <FormFieldSkeleton labelWidth="md" />
        <FormFieldSkeleton labelWidth="lg" />
      </div>

      <FieldSeparator />

      <FormFieldSkeleton labelWidth="xs" />

      <div>
        <Skeleton className="w-24 h-4 mb-2" />
        <Skeleton className="w-full h-24" />
      </div>
    </FieldGroup>
  );
}
