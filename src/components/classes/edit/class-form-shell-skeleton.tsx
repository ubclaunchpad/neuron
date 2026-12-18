import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { FormFieldSkeleton, Skeleton } from "@/components/ui/skeleton";
import { FieldGroup } from "@/components/ui/field";

export function ClassFormShellSkeleton() {
  return (
    <>
      {/* General Card */}
      <Card className="w-full">
        <CardHeader>
          <Skeleton className="h-6 w-24" />
          <Skeleton className="h-4 w-56" />
        </CardHeader>

        <CardContent>
          <FieldGroup>
            <FormFieldSkeleton labelWidth="sm" />

            <div className="flex flex-col gap-4 sm:flex-row">
              <div className="flex-1">
                <FormFieldSkeleton labelWidth="md" />
              </div>
              <div className="flex-1">
                <FormFieldSkeleton labelWidth="lg" />
              </div>
            </div>

            <FormFieldSkeleton labelWidth="xs" />

            <div>
              <Skeleton className="w-24 h-4 mb-2" />
              <Skeleton className="w-full h-24" />
            </div>

            <FormFieldSkeleton labelWidth="xl" />

            <div>
              <Skeleton className="w-28 h-4 mb-2" />
              <Skeleton className="w-full h-32" />
            </div>
          </FieldGroup>
        </CardContent>
      </Card>

      {/* Schedules Card */}
      <Card className="w-full">
        <CardHeader>
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-4 w-72" />
        </CardHeader>

        <CardContent>
          <FieldGroup>
            <FormFieldSkeleton labelWidth="md" />
            <FormFieldSkeleton labelWidth="lg" />

            <div className="flex justify-end gap-2 pt-2">
              <Skeleton className="w-24 h-9" />
              <Skeleton className="w-24 h-9" />
            </div>
          </FieldGroup>
        </CardContent>
      </Card>
    </>
  );
}
