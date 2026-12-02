import { Desk } from "@/components/desk";
import { getRecordedAtlas } from "@/lib/atlas";

export default function Page() {
  return <Desk initial={getRecordedAtlas()} view="home" />;
}
