import { SearchInput as BaseSearchInput } from "@/components/ui/search-input";

export function SearchInput({
  placeholder = "Search by name or email...",
  "aria-label": ariaLabel = "Search members by name or email",
  ...props
}: React.ComponentProps<typeof BaseSearchInput>) {
  return (
    <BaseSearchInput
      placeholder={placeholder}
      aria-label={ariaLabel}
      {...props}
    />
  );
}
