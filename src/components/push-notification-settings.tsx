"use client";

import { useEffect, useState } from "react";
import { BellRing, LoaderCircle } from "lucide-react";

function decodeVapidKey(value: string) {
  const padding = "=".repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replaceAll("-", "+").replaceAll("_", "/");
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

export function PushNotificationSettings({ deliveryConfigured, vapidConfigured }: { deliveryConfigured: boolean; vapidConfigured: boolean }) {
  const [enabled, setEnabled] = useState(false);
  const [supported, setSupported] = useState(false);
  const [pending, setPending] = useState(true);
  const [message, setMessage] = useState("");
  const [testPending, setTestPending] = useState(false);
  const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

  useEffect(() => {
    const browserSupported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && window.isSecureContext;
    let active = true;
    void (async () => {
      await Promise.resolve();
      if (!active) return;
      setSupported(browserSupported);
      if (!browserSupported) { setPending(false); return; }
      try {
        const response = await fetch("/api/push-subscription", { cache: "no-store" });
        const data = response.ok ? await response.json() : null;
        if (active) setEnabled(Boolean(data?.enabled));
      } catch { if (active) setMessage("Could not load your device notification status."); }
      finally { if (active) setPending(false); }
    })();
    return () => { active = false; };
  }, [vapidKey]);

  async function toggle() {
    setPending(true); setMessage("");
    try {
      if (enabled) {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) {
          const response = await fetch("/api/push-subscription", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: subscription.endpoint }) });
          if (!response.ok) throw new Error("Could not turn off notifications.");
          await subscription.unsubscribe();
        }
        setEnabled(false); setMessage("Push notifications have been turned off for this device."); return;
      }
      if (!vapidKey) throw new Error("Phone notifications are not configured on the app yet.");
      // Request permission while this is still a direct user gesture.
      const permission = await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Allow notifications in your browser settings to turn them on.");
      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeVapidKey(vapidKey) });
      const response = await fetch("/api/push-subscription", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(subscription.toJSON()) });
      if (!response.ok) { await subscription.unsubscribe(); throw new Error("Could not register this device. Please try again."); }
      setEnabled(true); setMessage("Phone notifications are enabled on this device.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update notifications.");
    } finally { setPending(false); }
  }

  async function sendTest() {
    setTestPending(true); setMessage("");
    try {
      const response = await fetch("/api/push-subscription/test", { method: "POST" });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof data?.error === "string" ? data.error : "The test notification could not be sent.");
      setMessage("A test notification was sent. Check this device’s notification tray.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The test notification could not be sent.");
    } finally { setTestPending(false); }
  }

  return <section className="mt-5 rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-5 sm:p-7"><div className="flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--sabbath-tint)] text-[var(--sabbath-foreground)]"><BellRing size={19}/></span><div className="min-w-0 flex-1"><h2 className="font-serif text-2xl text-[var(--forest)]">Phone notifications</h2><p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">Get a quiet push reminder for upcoming tasks and calendar events. Notification text stays private and only says what type of reminder is waiting.</p>{!supported && <p className="mt-3 text-sm text-[#8a382e]">This browser does not support push notifications, or the app needs to be opened over HTTPS.</p>}{supported && !vapidKey && <p className="mt-3 text-sm text-[#8a382e]">Push delivery needs the app administrator to configure VAPID keys.</p>}{enabled&&!deliveryConfigured&&<p className="mt-3 text-sm text-[#8a382e]">This device is registered, but scheduled delivery is not fully configured. Add the Supabase service key, VAPID keys and CRON_SECRET to Vercel.</p>}{message && <p role="status" className="mt-3 text-sm text-[var(--muted)]">{message}</p>}</div></div><div className="mt-5 flex flex-col gap-2 sm:flex-row"><button type="button" onClick={toggle} disabled={pending || !supported || (!enabled && !vapidKey)} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--forest)] px-5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">{pending ? <LoaderCircle size={16} className="animate-spin"/> : null}{pending ? "Loading…" : enabled ? "Turn off on this device" : "Enable phone notifications"}</button>{enabled&&<button type="button" onClick={sendTest} disabled={testPending||!vapidConfigured} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--line)] px-5 text-sm font-semibold text-[var(--forest)] disabled:opacity-50 sm:w-auto">{testPending&&<LoaderCircle size={16} className="animate-spin"/>}{testPending?"Sending test…":"Send test notification"}</button>}</div><p className="mt-3 text-xs leading-relaxed text-[var(--muted)]">Scheduled reminders are checked daily. Push works on supported Android and desktop browsers. On iPhone or iPad, add GROWTH to your Home Screen first. HTTPS and browser permission are required.</p></section>;
}
