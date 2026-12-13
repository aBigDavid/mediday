// Retrieved from the deployed Lambda `mediday-cron-dispatch`
// (us-east-2, nodejs22.x) on 2026-12-13 so the trigger is versioned with
// the repo. The shared secret comes from the CRON_SECRET environment
// variable only — never commit its value. See ../README.md.
// MediDay push dispatcher trigger: EventBridge Scheduler (rate 1 minute)
// invokes this; it calls the MediDay API cron endpoint with the shared secret.
export const handler = async () => {
  const url = process.env.TARGET_URL || "https://mediday.amplify.app/api/cron/dispatch";
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-cron-secret": process.env.CRON_SECRET || "" },
    body: "{}",
  });
  const text = await res.text();
  console.log("dispatch", res.status, text.slice(0, 200));
  return { statusCode: res.status };
};
