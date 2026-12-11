"use client";

import NiceModal from "@ebay/nice-modal-react";
import {
  CalendarPlus,
  MoreHorizontal,
  Pencil,
  Plus,
  Users,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/primitives/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { usePermission } from "@/hooks/use-permission";
import { TermFormDialog } from "../content/term-form/term-form-dialog";

export function ClassesAdminActions({
  termId,
  category,
  onSelectTerm,
}: {
  termId: string | null;
  category: string | null;
  onSelectTerm: (termId: string) => void;
}) {
  const canCreateClass = usePermission({
    permission: { classes: ["create"] },
  });
  const canPlanVolunteers = usePermission({
    permission: { classes: ["update"] },
  });
  const canManageTerms = usePermission({ permission: { terms: ["create"] } });
  const showPlanning = canPlanVolunteers && !!termId;
  const showAdminMenu = showPlanning || canManageTerms;

  if (!canCreateClass && !showAdminMenu) return null;

  return (
    <ButtonGroup aria-label="Classes administration" className="w-fit">
      {canCreateClass &&
        (termId ? (
          <Button asChild>
            <Link href={{ pathname: "/classes/edit", query: { term: termId } }}>
              <Plus />
              Create Class
            </Link>
          </Button>
        ) : (
          <Button disabled>
            <Plus />
            Create Class
          </Button>
        ))}
      {showAdminMenu && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="icon-lg"
              aria-label="Administration tools"
              tooltip="Administration tools"
              startIcon={<MoreHorizontal />}
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Administration tools</DropdownMenuLabel>
              {showPlanning && (
                <DropdownMenuItem
                  render={
                    <Link
                      href={{
                        pathname: "/classes/assignments",
                        query: {
                          term: termId,
                          category: category ?? undefined,
                        },
                      }}
                    />
                  }
                >
                  <Users />
                  Volunteer planning
                </DropdownMenuItem>
              )}
              {showPlanning && canManageTerms && <DropdownMenuSeparator />}
              {canManageTerms && (
                <>
                  {termId && (
                    <DropdownMenuItem
                      onSelect={() =>
                        NiceModal.show(TermFormDialog, {
                          editingId: termId,
                          onCreated: onSelectTerm,
                        })
                      }
                    >
                      <Pencil />
                      Edit selected term
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    onSelect={() =>
                      NiceModal.show(TermFormDialog, {
                        editingId: null,
                        onCreated: onSelectTerm,
                      })
                    }
                  >
                    <CalendarPlus />
                    New Term
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </ButtonGroup>
  );
}
