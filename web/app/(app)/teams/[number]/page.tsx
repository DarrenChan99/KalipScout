import { Suspense } from "react";
import { ScoutTeam } from "@/scout/Root";

// A team's history across seasons (scout/views/TeamHistory), like a Blue Alliance team page. Public.
export const generateStaticParams = async () => [{ number: "23346" }];
export default function Page() {
  return <Suspense><ScoutTeam /></Suspense>;
}
