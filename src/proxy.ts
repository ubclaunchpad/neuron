import { NextResponse } from "next/server";

// Reject before root-layout streaming can commit a 200 response. The page also
// calls notFound so this development surface stays guarded at both boundaries.
export function proxy() {
  if (process.env.NODE_ENV !== "development") {
    return new NextResponse(null, { status: 404 });
  }
  return NextResponse.next();
}

export const config = { matcher: "/dev/ui/:path*" };
