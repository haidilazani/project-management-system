import { NextResponse, type NextRequest } from "next/server";
import { CONNECT_COOKIE, authorizeUrl, openConnect } from "@/lib/github";

/**
 * GitHub's "setup URL", opened after someone installs the app or changes its repos. The installation_id it carries
 * can be faked, so it is ignored: signing in again shows which repos they really have.
 */
export async function GET(request: NextRequest) {
  const connect = openConnect(request.cookies.get(CONNECT_COOKIE)?.value);
  return NextResponse.redirect(connect ? authorizeUrl(connect.state) : new URL("/", process.env.NEXT_PUBLIC_SITE_URL));
}
