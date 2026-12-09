import { Suspense } from "react";
import { ScoutEvent } from "@/scout/Root";

// One persistent client app per event: switching tabs (child routes) keeps the loaded event and model.
export default function EventLayout() {
  return <Suspense><ScoutEvent /></Suspense>;
}
