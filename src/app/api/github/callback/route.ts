import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { CONNECT_COOKIE, connectCookieOptions, openConnect, sealConnect, userLogin, userToken } from "@/lib/github";

/** GitHub sends the person back here. The state must match the one this browser started with. */
export async function GET(request: NextRequest) {
  const { supabase, user } = await requireUser();
  const connect = openConnect(request.cookies.get(CONNECT_COOKIE)?.value);
  const params = request.nextUrl.searchParams;
  if (!connect || connect.user !== user.id || params.get("state") !== connect.state) {
    return new NextResponse("This GitHub sign-in expired or didn't start here. Go back to the project's Code tab and try again.", { status: 400 });
  }
  const code = `/w/${connect.slug}/projects/${connect.project}/code`;
  const back = (path: string) => NextResponse.redirect(new URL(path, process.env.NEXT_PUBLIC_SITE_URL));

  const given = params.get("code");
  const token = given ? await userToken(given).catch(() => null) : null;
  if (!token) return back(`${code}?error=${encodeURIComponent("GitHub sign-in was cancelled or failed.")}`);

  // They have just proved who they are on GitHub, so fill in an empty username.
  const login = await userLogin(token).catch(() => null);
  if (login) await supabase.from("profiles").update({ github_username: login }).eq("id", user.id).is("github_username", null);

  const response = back(`${code}/connect`);
  response.cookies.set(CONNECT_COOKIE, sealConnect({ ...connect, token }), connectCookieOptions());
  return response;
}
