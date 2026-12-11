import type { NextRequest, NextResponse } from "next/server";

export function extendRequestHeaders(_request: NextRequest, _headers: Headers): void {}
export function extendRequestRedirect(_request: NextRequest): NextResponse | null {
  return null;
}
export function extendResponse(_request: NextRequest, response: NextResponse): NextResponse {
  return response;
}
