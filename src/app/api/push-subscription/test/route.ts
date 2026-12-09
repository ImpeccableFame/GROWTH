import { sendNotification, setVapidDetails } from "web-push";
import { requireWorkspaceContext } from "@/lib/workspace-context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const { supabase, userId, workspaceId } = await requireWorkspaceContext();
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return Response.json({ error: "Phone delivery is missing VAPID configuration." }, { status: 503 });
  setVapidDetails(subject, publicKey, privateKey);

  const { data: devices, error } = await supabase.from("push_subscriptions")
    .select("id,endpoint,p256dh,auth").eq("user_id", userId).eq("workspace_id", workspaceId);
  if (error) return Response.json({ error: "Could not check this device registration." }, { status: 500 });
  if (!devices?.length) return Response.json({ error: "Enable phone notifications on this device first." }, { status: 409 });

  const results = await Promise.all(devices.map(async (device) => {
    try {
      await sendNotification({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, JSON.stringify({
        title: "GROWTH notification test",
        body: "Phone notifications are reaching this device.",
        url: "/settings",
        tag: "growth-notification-test",
      }));
      return { id: device.id, delivered: true };
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) await supabase.from("push_subscriptions").delete().eq("id", device.id).eq("user_id", userId).eq("workspace_id", workspaceId);
      return { id: device.id, delivered: false, statusCode };
    }
  }));
  const delivered = results.filter((result) => result.delivered).length;
  if (!delivered) return Response.json({ error: "Push delivery failed. Re-enable this device and confirm the VAPID keys match." }, { status: 502 });
  return Response.json({ delivered, devices: results.length });
}
